//! Answers and WebSockets for a caller with a single thread: it is woken by a bell and takes what is there. Answers are unpacked while they
//! come. Who does not take them holds up the server, not our memory.

use std::cell::{Cell, RefCell};
use std::collections::VecDeque;
use std::io::{self, Read, Write};
use std::os::fd::AsRawFd;
use std::os::unix::net::UnixStream;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{Arc, Condvar, LazyLock, Mutex};
use std::time::Duration;

use crate::dial::Side;
use crate::fetch::{self, Body, Failure, Job, Wanted, Why};
use crate::lock;
use crate::unpack::unpacked;
use crate::ws::{self, Event, Share, Socket};

/// Bytes of one answer, and of the messages of one WebSocket, that wait to be taken.
const ROOM: usize = 256 << 10;
/// Above so many bytes, what is unpacked may not be more than so many times what came.
const FREE: u64 = 16 << 20;
const TIMES: u64 = 100;
const MESSAGES: usize = 4 << 20;
/// What a message counts besides its bytes.
const EACH: usize = 200;

struct Bell {
    ours: UnixStream,
    theirs: UnixStream,
    rung: AtomicBool,
}
static BELL: LazyLock<Option<Bell>> = LazyLock::new(|| {
    let (ours, theirs) = crate::bell().ok()?;
    Some(Bell { ours, theirs, rung: AtomicBool::new(false) })
});

fn ring() {
    if let Some(b) = &*BELL && !b.rung.swap(true, SeqCst) {
        let _ = (&b.ours).write(&[1]);
    }
}

/// Can be read when something has come. -1 when there is none.
pub fn bell() -> i32 {
    BELL.as_ref().map_or(-1, |b| b.theirs.as_raw_fd())
}

/// Makes the bell quiet. Only after this the caller looks what there is, so nothing is missed.
pub fn heard() {
    if let Some(b) = &*BELL {
        let mut room = [0; 64];
        while (&b.theirs).read(&mut room).is_ok_and(|n| n == room.len()) {}
        b.rung.store(false, SeqCst);
    }
}

/// Bytes on their way, a copy of which may be kept.
struct Copied<'a> {
    from: &'a mut Body,
    copy: &'a RefCell<Option<Vec<u8>>>,
    most: usize,
    /// All bytes until now, also those of which there is no copy.
    seen: &'a Cell<u64>,
}
impl Read for Copied<'_> {
    fn read(&mut self, to: &mut [u8]) -> io::Result<usize> {
        let n = self.from.read(to)?;
        self.seen.set(self.seen.get() + n as u64);
        let mut copy = self.copy.borrow_mut();
        if let Some(c) = &mut *copy {
            if c.len() + n <= self.most { c.extend_from_slice(&to[..n]) } else { *copy = None }
        }
        Ok(n)
    }
}

#[derive(Default)]
struct Came {
    status: u16,
    head: Vec<u8>,
    out: Vec<u8>,
    /// How far `out` was taken.
    at: usize,
    /// The body as it came, still packed, for a cache. None when it is not wanted or too long.
    packed: Option<Vec<u8>>,
    over: Option<Result<(), Failure>>,
}

pub struct Flow {
    /// None: it only unpacks.
    job: Option<Arc<Job>>,
    came: Mutex<Came>,
    room: Condvar,
    gone: AtomicBool,
}

impl Flow {
    /// `plain`: the most bytes when it is unpacked. `keep`: up to so many bytes, what came stays there as it came. 0: not.
    pub fn start(w: Wanted, plain: u64, keep: usize) -> Option<Arc<Flow>> {
        let job = fetch::start(w)?;
        job.flows();
        Flow::go(Some(job), move |me| me.fetch(plain, keep))
    }

    /// Only unpacks what was kept.
    pub fn again(how: String, packed: Vec<u8>, plain: u64) -> Option<Arc<Flow>> {
        Flow::go(None, move |me| {
            lock(&me.came).status = 200;
            let all = packed.len() as u64;
            me.run(&packed[..], &how, plain, || all).map(|_| ())
        })
    }

    fn go(job: Option<Arc<Job>>, work: impl FnOnce(&Flow) -> Result<(), Failure> + Send + 'static) -> Option<Arc<Flow>> {
        let f = Arc::new(Flow { job, came: Mutex::default(), room: Condvar::new(), gone: AtomicBool::new(false) });
        let me = f.clone();
        std::thread::Builder::new().name("owl-flow".into()).stack_size(256 << 10).spawn(move || {
            // Unpacking is work with the bytes of strangers. A mistake there ends this answer and nothing else.
            let how = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| work(&me)));
            lock(&me.came).over = Some(how.unwrap_or_else(|_| Err(Failure::of(Why::Broken, "a mistake in this program"))));
            ring();
        }).ok()?;
        Some(f)
    }

    fn fetch(&self, plain: u64, keep: usize) -> Result<(), Failure> {
        let Some(job) = &self.job else { return Ok(()) };
        let (status, head) = job.head()?;
        let how: Vec<_> = head.split(|b| *b == b'\n').filter(|l| l.len() > 17 && l[..17].eq_ignore_ascii_case(b"content-encoding:")).map(|l| String::from_utf8_lossy(&l[17..]).into_owned()).collect();
        {
            let mut c = lock(&self.came);
            (c.status, c.head) = (status, head);
        }
        ring();
        let copy = RefCell::new((keep > 0).then(Vec::new));
        // It lives until the end of the answer: when it is dropped before, that gives the request up.
        let mut body = Body::of(job.clone());
        let seen = Cell::new(0);
        let whole = self.run(Copied { from: &mut body, copy: &copy, most: keep, seen: &seen }, &how.join(","), plain, || seen.get()).map_err(|f| job.head().err().unwrap_or(f))?;
        // The end of the packing may come before that of the answer. Then the connection is only good when nothing follows.
        let more = job.next()?;
        if whole && more.is_empty() {
            lock(&self.came).packed = copy.into_inner();
        }
        Ok(())
    }

    /// `false`: somebody gave it up. `came`: so many bytes were read from the network until now.
    fn run<'a>(&self, from: impl Read + 'a, how: &str, plain: u64, came: impl Fn() -> u64) -> Result<bool, Failure> {
        let garbled = |t: &str| Failure::of(Why::Garbled, t);
        let mut from = unpacked(from, how).map_err(|e| garbled(&e))?;
        let mut room = vec![0; 32_768];
        let mut size = 0;
        loop {
            let n = match from.read(&mut room) {
                Ok(0) => break,
                Ok(n) => n,
                Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                Err(_) => return Err(garbled("the answer cannot be unpacked")),
            };
            size += n as u64;
            if size > plain {
                return Err(Failure::of(Why::Large, "more than the limit when it is unpacked"));
            }
            // A file that is mostly zeros may be packed very well, but not one of this size.
            if size > FREE && size / TIMES > came() {
                return Err(Failure::of(Why::Large, "it unpacks to more than a hundred times its size"));
            }
            let mut c = lock(&self.came);
            while c.out.len() - c.at >= ROOM && !self.gone.load(SeqCst) {
                c = self.room.wait(c).unwrap_or_else(|e| e.into_inner());
            }
            if self.gone.load(SeqCst) {
                return Err(garbled("given up"));
            }
            if c.at > 0 {
                let at = std::mem::take(&mut c.at);
                c.out.drain(..at);
            }
            c.out.extend_from_slice(&room[..n]);
            drop(c);
            ring();
        }
        Ok(true)
    }

    /// 0: nothing yet. Above: the status. Below: why nothing came.
    pub fn state(&self) -> i32 {
        let c = lock(&self.came);
        match &c.over {
            Some(Err(f)) => f.why as i32,
            _ => c.status.into(),
        }
    }

    /// Bytes of the body. 0: nothing now. -1: that was all. -2: it failed.
    pub fn read(&self, to: &mut [u8]) -> i64 {
        let mut c = lock(&self.came);
        let n = to.len().min(c.out.len() - c.at);
        if n == 0 {
            return match &c.over {
                Some(Ok(())) if c.at == c.out.len() => -1,
                Some(Err(_)) => -2,
                _ => 0,
            };
        }
        to[..n].copy_from_slice(&c.out[c.at..c.at + n]);
        c.at += n;
        if c.at == c.out.len() {
            (c.out, c.at) = (Vec::new(), 0);
        }
        self.room.notify_all();
        n as i64
    }

    pub fn part(&self, part: u32) -> Vec<u8> {
        let c = lock(&self.came);
        match (part, &c.over) {
            (0, _) => c.head.clone(),
            (4, _) => self.job.as_ref().map_or_else(Vec::new, |j| j.words().into_bytes()),
            (1, Some(Ok(()))) => c.packed.clone().unwrap_or_default(),
            (2, Some(Err(f))) => f.text.clone().into_bytes(),
            _ => Vec::new(),
        }
    }

    pub fn number(&self, part: u32) -> u64 {
        match part {
            3 => self.job.as_ref().is_some_and(|j| j.is_local()).into(),
            // What it waits for: see `Stage`.
            8 => self.job.as_ref().map_or(0, |j| j.stage().into()),
            // Was it asked for a second time?
            9 => self.job.as_ref().is_some_and(|j| j.was_twice()).into(),
            1 => lock(&self.came).packed.as_ref().map_or(0, |p| p.len() as u64),
            _ => self.part(part).len() as u64,
        }
    }

    /// What is known of it, when it still runs after a long time.
    pub fn slow(&self) -> Option<String> {
        self.job.as_ref()?.slow()
    }

    pub fn ask_twice(&self, after: std::time::Duration) {
        if let Some(j) = &self.job {
            crate::fetch::Job::ask_twice(j, after);
        }
    }

    pub fn stop(&self) {
        self.gone.store(true, SeqCst);
        if let Some(j) = &self.job {
            j.stop();
        }
        // The lock makes sure that the other thread is either before its question or asleep.
        drop(lock(&self.came));
        self.room.notify_all();
    }
}

#[derive(Default)]
struct Heard {
    events: VecDeque<Event>,
    size: usize,
    share: Share,
    now: Option<Event>,
}

/// A WebSocket whose messages are taken one by one.
pub struct Talk {
    socket: Arc<Socket>,
    heard: Arc<(Mutex<Heard>, Condvar, AtomicBool)>,
}

fn weight(e: &Event) -> usize {
    EACH + match e {
        Event::Text(t) => t.len(),
        Event::Bytes(b) => b.len(),
        _ => 0,
    }
}

impl Talk {
    pub fn open(url: &str, head: &str, protocols: &[String], side: Side) -> Option<Arc<Talk>> {
        let heard: Arc<(Mutex<Heard>, Condvar, AtomicBool)> = Arc::default();
        let h = heard.clone();
        let socket = ws::open(url, head, protocols, side, move |e| {
            let mut all = lock(&h.0);
            while all.size > MESSAGES && !h.2.load(SeqCst) {
                all = h.1.wait(all).unwrap_or_else(|e| e.into_inner());
            }
            if h.2.load(SeqCst) {
                return false;
            }
            // With all other WebSockets it may be too much. Then this one ends, and that is told always.
            let size = all.size + weight(&e);
            if !all.share.set(size) && !matches!(e, Event::Closed { .. }) {
                return false;
            }
            all.size = size;
            all.events.push_back(e);
            drop(all);
            ring();
            true
        })?;
        Some(Arc::new(Talk { socket, heard }))
    }

    /// Goes on to the next event. 0: there is none. 1 open, 2 text, 3 bytes, 4 sent, 5 closed.
    pub fn next(&self) -> i32 {
        let mut all = lock(&self.heard.0);
        all.now = all.events.pop_front();
        let Some(e) = &all.now else { return 0 };
        let kind = match e {
            Event::Open { .. } => 1,
            Event::Text(_) => 2,
            Event::Bytes(_) => 3,
            Event::Sent(_) => 4,
            Event::Closed { .. } => 5,
        };
        let size = all.size - weight(e);
        all.size = size;
        all.share.set(size);
        self.heard.1.notify_all();
        kind
    }

    /// Of the event that `next` went to: 0 the headers, 1 the message, 2 what went wrong in words, 7 the reason from the server.
    pub fn part(&self, part: u32) -> Vec<u8> {
        match (part, &lock(&self.heard.0).now) {
            (0, Some(Event::Open { head })) => head.clone().into_bytes(),
            (1, Some(Event::Text(t))) => t.clone().into_bytes(),
            (1, Some(Event::Bytes(b))) => b.clone(),
            (2, Some(Event::Closed { words, .. })) => words.clone().into_bytes(),
            (7, Some(Event::Closed { reason, .. })) => reason.clone().into_bytes(),
            _ => Vec::new(),
        }
    }

    /// 3: 1 when it leads to this computer or the local network, 4: the code of the goodbye, 5: 1 when both said it, 6: bytes that went out. Otherwise the size of the part.
    pub fn number(&self, part: u32) -> u64 {
        if part == 3 {
            return self.socket.is_local().into();
        }
        if !(4..=6).contains(&part) {
            return self.part(part).len() as u64;
        }
        match (part, &lock(&self.heard.0).now) {
            (4, Some(Event::Closed { code, .. })) => u64::from(*code),
            (5, Some(Event::Closed { clean, .. })) => u64::from(*clean),
            (6, Some(Event::Sent(n))) => *n as u64,
            _ => 0,
        }
    }

    pub fn say(&self, text: bool, b: &[u8]) -> bool {
        (!text || std::str::from_utf8(b).is_ok()) && self.socket.say(text, b.to_vec())
    }

    /// Code 0: without one.
    pub fn close(&self, code: u16, reason: &str) {
        self.socket.close((code != 0).then_some(code), reason);
    }

    pub fn stop(&self) {
        self.heard.2.store(true, SeqCst);
        self.socket.end();
        drop(lock(&self.heard.0));
        self.heard.1.notify_all();
    }
}

pub fn wanted<'a>(url: &'a [u8], method: &'a str, head: &'a [u8], body: Option<&'a [u8]>, side: Side, max_body: u64, first: u64, total: u64) -> Wanted<'a> {
    Wanted { url, method, head, body, side, max_body, first: Duration::from_millis(first), total: Duration::from_millis(total) }
}
