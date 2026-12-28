//! One request and its answer. No redirects, cookies or unpacking: those belong to the caller.

use std::io::{self, Read, Write};
use std::net::{Shutdown, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU8, AtomicU32, AtomicU64, Ordering::Relaxed};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use bytes::Bytes;
use http::{HeaderMap, HeaderName, HeaderValue, Method, Request, StatusCode, Uri, header};

use crate::dial::Side;
use crate::doors::{self, Place, Way};
use crate::h2::{Link, Order};
use crate::slow::{self, Life, What};
use crate::{lock, one};

/// Bytes of the headers of an answer.
pub const MAX_HEAD: usize = 65_536;
/// How often a request is sent when servers close connections just then.
const TRIES: u32 = 3;
/// Bytes of a body that wait for a caller who takes it while it comes.
const HELD: usize = 512 << 10;

/// Why nothing came. The numbers are known in `wire.blood`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(i32)]
pub enum Why {
    /// No such name.
    Name = -1,
    /// An address of this computer or the local network, which was not wanted.
    Local = -2,
    /// Nobody answers there.
    Dead = -3,
    Certificate = -4,
    Tls = -5,
    Late = -6,
    /// The connection ended too early. What was sent may have arrived.
    Closed = -7,
    /// Not HTTP, or not as it should be.
    Garbled = -8,
    Large = -9,
    /// Our own fault.
    Broken = -10,
    /// No address of this computer or the local network, where only one of those was wanted.
    Far = -11,
}

/// Why nothing came, with words for people.
#[derive(Clone, Debug)]
pub struct Failure {
    pub why: Why,
    pub text: String,
}

impl Failure {
    pub fn of(why: Why, text: &str) -> Failure {
        Failure { why, text: text.into() }
    }

    pub fn from_io(e: &io::Error) -> Failure {
        match e.kind() {
            // rustls and the system have many words for this one.
            _ if is_end(e) => Failure::of(Why::Closed, "the server closed it too early"),
            io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock => Failure::of(Why::Late, "no answer in time"),
            // A record that cannot be decrypted, or a chunk that is not one.
            io::ErrorKind::InvalidData => Failure::of(Why::Garbled, &e.to_string()),
            _ => Failure::of(Why::Dead, &e.to_string()),
        }
    }
}

/// The other side hung up.
pub fn is_end(e: &io::Error) -> bool {
    use io::ErrorKind::*;
    matches!(e.kind(), UnexpectedEof | ConnectionReset | ConnectionAborted | BrokenPipe | NotConnected)
}

pub struct Wanted<'a> {
    pub url: &'a [u8],
    pub method: &'a str,
    /// A line `Name: value` for each header.
    pub head: &'a [u8],
    /// What to send. `None` is not the same as nothing: that has a length of 0.
    pub body: Option<&'a [u8]>,
    pub side: Side,
    pub max_body: u64,
    /// How long the headers may take, and everything.
    pub first: Duration,
    pub total: Duration,
}

#[derive(Default)]
struct State {
    local: bool,
    /// Status and headers, as soon as they are there.
    head: Option<(u16, Vec<u8>)>,
    /// The words beside the status. HTTP/2 has none.
    words: String,
    /// What has come of the body and was not fetched yet, and how much came in all.
    body: Vec<u8>,
    came: u64,
    /// The end, good or bad. The first one counts.
    over: Option<Result<(), Failure>>,
}

pub struct Job {
    pub place: Place,
    ask: Ask,
    state: Mutex<State>,
    news: Condvar,
    /// When the headers, and when everything must be there.
    first: Instant,
    end: Instant,
    max: u64,
    tries: AtomicU32,
    /// What ends the request on its way: the socket, or the connection that carries it with others. Two when it was asked twice.
    way: Mutex<[Option<Carrier>; 2]>,
    /// Asked a second time, and how many of the two can still bring an answer.
    twice: AtomicBool,
    hopes: AtomicU32,
    /// The caller takes the body while it comes, so no more than `HELD` of it has to wait here.
    flows: AtomicBool,
    begun: Instant,
    number: u64,
    stage: AtomicU8,
    /// Since when it waits for an answer, in ms since it began.
    asked: AtomicU64,
    life: Life,
}

/// What a request waits for. When its time is up, that is the first question. The numbers are known in `load.blood`.
#[derive(Clone, Copy)]
#[repr(u8)]
pub enum Stage {
    Name = 1,
    Connecting = 2,
    /// TLS, with the check of the certificate by the system.
    Greeting = 3,
    /// Somebody else opens the connection, or all of them are busy.
    Turn = 4,
    Answer = 5,
}

thread_local! {
    /// This thread asks for the second time.
    static SECOND: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

enum Carrier {
    Socket(TcpStream),
    Link(Arc<Link>),
}

/// The request as the caller gave it.
pub struct Ask {
    pub uri: Uri,
    pub method: Method,
    /// Names as they were written.
    /// Their values with control characters hidden, see `odd.rs`.
    pub head: Vec<(String, HeaderValue)>,
}

fn look_through(w: &Wanted) -> Option<(Place, Ask)> {
    let uri: Uri = w.url.try_into().ok()?;
    let host = uri.host()?.to_ascii_lowercase();
    let tls = match uri.scheme_str()? {
        "https" => true,
        "http" => false,
        _ => return None,
    };
    // A name and a password in the address would be sent as part of the host.
    if host.is_empty() || uri.authority()?.as_str().contains('@') {
        return None;
    }
    let port = uri.port_u16().unwrap_or(if tls { 443 } else { 80 });
    let method = Method::from_bytes(w.method.as_bytes()).ok().filter(|m| m != Method::CONNECT)?;
    let mut head = Vec::new();
    for line in w.head.split(|b| *b == b'\n').filter(|l| !l.is_empty()) {
        let at = line.windows(2).position(|p| p == b": ")?;
        let name = std::str::from_utf8(&line[..at]).ok()?;
        HeaderName::from_bytes(name.as_bytes()).ok()?;
        // Refuses what ends a line, so no value can become a header of its own.
        head.push((name.to_string(), HeaderValue::from_bytes(&crate::odd::hide(&line[at + 2..])?).ok()?));
    }
    Some((Place { host, port, tls, side: w.side, user: crate::user() }, Ask { uri, method, head }))
}

impl Ask {
    /// For HTTP/2, where the address says the host and nothing is said about the connection.
    fn two(&self, body: Option<usize>) -> Option<Request<()>> {
        let mut r = Request::builder().method(self.method.clone()).uri(self.uri.clone()).version(http::Version::HTTP_2);
        for (k, v) in &self.head {
            let low = k.to_ascii_lowercase();
            if !matches!(low.as_str(), "connection" | "keep-alive" | "proxy-connection" | "transfer-encoding" | "upgrade" | "host" | "content-length") {
                // The library for HTTP/2 takes no control characters, so a request with them is not sent there.
                r = r.header(low, crate::odd::show(v.as_bytes()));
            }
        }
        if let Some(n) = body {
            r = r.header(header::CONTENT_LENGTH, n);
        }
        r.body(()).ok()
    }
}

/// Begins a request. `None` when it cannot be sent as it is.
pub fn start(w: Wanted) -> Option<Arc<Job>> {
    let (place, ask) = look_through(&w)?;
    let job = Job::new(place, ask, &w)?;
    Job::go(job.clone(), w.body.map(Bytes::copy_from_slice));
    Some(job)
}

/// Opens a connection that will be needed soon.
pub fn ahead(url: &[u8], side: Side) {
    let most = Duration::from_secs(10);
    let w = Wanted { url, method: "GET", head: b"", body: None, side, max_body: 0, first: most, total: most };
    if let Some((place, ask)) = look_through(&w) && let Some(job) = Job::new(place, ask, &w) {
        let _ = std::thread::Builder::new().name("owl-ahead".into()).stack_size(STACK).spawn(move || doors::ahead(&job.place, &job));
    }
}

const STACK: usize = 512 << 10;

impl Job {
    fn new(place: Place, ask: Ask, w: &Wanted) -> Option<Arc<Job>> {
        static NUMBERS: AtomicU64 = AtomicU64::new(1);
        let now = Instant::now();
        let job = Job {
            place, ask, state: Mutex::default(), news: Condvar::new(), first: now.checked_add(w.first)?, end: now.checked_add(w.total)?,
            max: w.max_body, tries: AtomicU32::new(0), way: Mutex::default(), twice: AtomicBool::new(false), hopes: AtomicU32::new(1), flows: AtomicBool::new(false), begun: now, number: NUMBERS.fetch_add(1, Relaxed), stage: AtomicU8::new(0), asked: AtomicU64::new(0), life: Life::default(),
        };
        job.note("go", std::str::from_utf8(w.url).unwrap_or(""));
        Some(Arc::new(job))
    }

    /// Sends it from a thread of its own, so that the caller can give up at any time: neither the lookup of a name nor
    /// the check of a certificate by the system can be interrupted.
    fn go(job: Arc<Job>, body: Option<Bytes>) {
        let j = job.clone();
        let run = move || {
            // Tells the caller also when this thread panics.
            let mut last = Last(Some(j));
            let Some(job) = &last.0 else { return };
            match Job::run(job, body, false) {
                // Now the connection with HTTP/2 has it.
                Ok(true) => last.0 = None,
                Ok(false) => {}
                Err(f) => {
                    job.lost(false, f);
                    last.0 = None;
                }
            }
        };
        if let Err(e) = std::thread::Builder::new().name("owl-wire".into()).stack_size(STACK).spawn(run) {
            job.end(Err(Failure::of(Why::Broken, &e.to_string())));
        }
    }

    /// A net under everything else: when nothing of the answer is there after so long, it is asked for once more on a new connection, and
    /// the first answer counts. Only for what changes nothing.
    pub fn ask_twice(job: &Arc<Job>, after: Duration) {
        if job.ask.method != Method::GET {
            return;
        }
        let j = job.clone();
        let _ = std::thread::Builder::new().name("owl-twice".into()).stack_size(STACK).spawn(move || {
            loop {
                let s = lock(&j.state);
                if s.over.is_some() || s.head.is_some() {
                    return;
                }
                // While the first is still looking for a connection, a second one helps nobody: those are tried again by themselves. So this
                // counts from the moment when it was sent.
                let waited = if j.stage() == Stage::Answer as u8 { j.age().saturating_sub(Duration::from_millis(j.asked.load(Relaxed))) } else { Duration::ZERO };
                let left = after.saturating_sub(waited);
                if left.is_zero() {
                    break;
                }
                drop(j.news.wait_timeout(s, left));
            }
            if j.twice.swap(true, Relaxed) {
                return;
            }
            j.life.again(j.begun);
            j.hopes.fetch_add(1, Relaxed);
            j.note("twice", "");
            SECOND.set(true);
            match Job::run(&j, None, true) {
                Ok(_) => {}
                Err(f) => j.lost(false, f),
            }
        });
    }

    pub fn was_twice(&self) -> bool {
        self.twice.load(Relaxed)
    }

    /// The answer has begun, or everything is over.
    pub fn has_begun(&self) -> bool {
        let s = lock(&self.state);
        s.head.is_some() || s.over.is_some()
    }

    /// One way failed. That is the end of the request when its answer had begun there, or when there is no other way.
    pub fn lost(&self, begun: bool, f: Failure) {
        let left = self.hopes.fetch_sub(1, Relaxed).saturating_sub(1);
        if begun || (left == 0 && !self.has_begun()) {
            self.end(Err(f));
        } else {
            self.note("one lost", &f.text);
        }
    }

    /// `true`: somebody else will end it. `fresh`: on a new connection.
    fn run(job: &Arc<Job>, body: Option<Bytes>, fresh: bool) -> Result<bool, Failure> {
        let (mut body, mut fresh) = (body, fresh);
        loop {
            job.still_wanted()?;
            // Asked twice, and the other one was first: that this connection ended was our own doing, and no reason to ask a third time.
            if job.was_twice() && job.has_begun() {
                return Err(Failure::given_up());
            }
            if job.tries.fetch_add(1, Relaxed) >= TRIES {
                return Err(Failure::of(Why::Closed, "the server closes every connection"));
            }
            let way = if std::mem::take(&mut fresh) { doors::fresh(&job.place, job)? } else { doors::way(&job.place, job)? };
            match way {
                Way::Two(link) => {
                    let ask = job.ask.two(body.as_ref().map(Bytes::len)).ok_or_else(|| Failure::of(Why::Broken, "this cannot be sent"))?;
                    lock(&job.state).local = link.local;
                    job.carried(Some(Carrier::Link(link.clone())));
                    job.life.version.store(2, Relaxed);
                    job.life.used.store(link.served.fetch_add(1, Relaxed) > 0, Relaxed);
                    job.at(Stage::Answer);
                    match link.give(Order { job: job.clone(), ask, body }) {
                        Ok(()) => return Ok(true),
                        // It ended just now, and nothing was sent.
                        Err(o) => body = o.body,
                    }
                }
                Way::One(slot) => {
                    job.life.version.store(1, Relaxed);
                    job.at(Stage::Answer);
                    let done = one::talk(job, body.as_ref());
                    drop(slot);
                    // From here on a stop must not touch the connection, which may serve somebody else.
                    job.carried(None);
                    if done? {
                        return Ok(false);
                    }
                }
            }
        }
    }

    /// Once more on another connection. Whoever calls this knows that it does no harm.
    pub fn again(job: Arc<Job>, body: Option<Bytes>) {
        if !job.is_late() {
            Job::go(job, body);
        }
    }

    pub fn only_one(job: Arc<Job>, body: Option<Bytes>) {
        doors::only_one(&job.place);
        Job::again(job, body);
    }

    pub fn at(&self, s: Stage) {
        self.asked.store(self.age().as_millis() as u64, Relaxed);
        self.stage.store(s as u8, Relaxed);
    }

    pub fn life(&self) -> &Life {
        &self.life
    }

    /// For what is told of a request that took very long.
    pub fn saw(&self, what: What) {
        self.life.now(what, self.begun);
    }

    pub fn born(&self) -> Instant {
        self.begun
    }

    pub fn age(&self) -> Duration {
        self.begun.elapsed()
    }

    /// What is known of it, when it still runs after a long time.
    pub fn slow(&self) -> Option<String> {
        let (over, came) = { let s = lock(&self.state); (s.over.is_some(), s.came) };
        (!over && slow::is_slow(self)).then(|| slow::line(self, came, "still on its way"))
    }

    pub fn stage(&self) -> u8 {
        self.stage.load(Relaxed)
    }

    pub fn ask(&self) -> &Ask {
        &self.ask
    }

    /// May be sent twice, because it changes nothing.
    pub fn is_safe(&self) -> bool {
        matches!(self.ask.method, Method::GET | Method::HEAD | Method::OPTIONS)
    }

    /// When the next thing must have happened.
    pub fn until(&self) -> Instant {
        if lock(&self.state).head.is_some() { self.end } else { self.first.min(self.end) }
    }

    pub fn left(&self) -> Duration {
        self.until().saturating_duration_since(Instant::now())
    }

    /// Until everything must be there.
    pub fn whole(&self) -> Duration {
        self.end.saturating_duration_since(Instant::now()).max(Duration::from_millis(1))
    }

    /// Is it over, or its time up? In the second case this ends it.
    pub fn is_late(&self) -> bool {
        if lock(&self.state).over.is_some() {
            return true;
        }
        let late = self.left().is_zero();
        if late {
            self.end(Err(Failure::of(Why::Late, "no answer in time")));
        }
        late
    }

    pub fn still_wanted(&self) -> Result<(), Failure> {
        if self.is_late() { Err(Failure::given_up()) } else { Ok(()) }
    }

    fn carried(&self, c: Option<Carrier>) {
        lock(&self.way)[usize::from(SECOND.get())] = c;
    }

    /// From now on a stop ends this socket.
    pub fn watch(&self, s: &TcpStream) -> Result<(), Failure> {
        self.carried(Some(Carrier::Socket(s.try_clone().map_err(|e| Failure::from_io(&e))?)));
        // It may have been given up just before.
        self.still_wanted()
    }

    pub fn set_local(&self, local: bool) {
        lock(&self.state).local = local;
    }

    /// The headers are there. `false`: the body is not wanted.
    /// `hidden`: control characters in the values are, see `odd.rs`.
    pub fn begin(&self, status: StatusCode, words: &str, all: &HeaderMap, hidden: bool) -> bool {
        self.note("head", status.as_str());
        self.saw(What::Byte);
        let mut head = Vec::new();
        for (name, value) in all {
            let shown = if hidden { crate::odd::show(value.as_bytes()) } else { value.as_bytes().to_vec() };
            for piece in [name.as_str().as_bytes(), b": ", &shown, b"\n"] {
                head.extend_from_slice(piece);
            }
        }
        {
            let mut s = lock(&self.state);
            if s.over.is_some() || s.head.is_some() {
                return false;
            }
            s.head = Some((status.as_u16(), head));
            s.words = words.into();
            self.news.notify_all();
        }
        // Asked twice: the other one is not needed any more. A connection with HTTP/2 sees that by itself.
        if self.was_twice() {
            if let Some(Carrier::Socket(s)) = &lock(&self.way)[usize::from(!SECOND.get())] {
                let _ = s.shutdown(Shutdown::Both);
            }
        }
        // What a redirect says besides where to go is not needed.
        let leads_on = matches!(status.as_u16(), 301 | 302 | 303 | 307 | 308) && all.contains_key(header::LOCATION);
        if leads_on {
            self.end(Ok(()));
        }
        !leads_on
    }

    /// More of the body. `false`: no more is wanted.
    pub fn more(&self, b: &[u8]) -> bool {
        let mut s = lock(&self.state);
        if s.over.is_some() {
            return false;
        }
        s.came += b.len() as u64;
        self.saw(What::Byte);
        if s.came > self.max {
            drop(s);
            self.end(Err(Failure::of(Why::Large, &format!("more than {} bytes", self.max))));
            return false;
        }
        s.body.extend_from_slice(b);
        self.news.notify_all();
        true
    }

    /// From now on the caller takes the body with `next`.
    pub fn flows(&self) {
        self.flows.store(true, Relaxed);
    }

    /// Has the caller enough to do?
    pub fn is_full(&self) -> bool {
        self.flows.load(Relaxed) && {
            let s = lock(&self.state);
            s.over.is_none() && s.body.len() >= HELD
        }
    }

    /// Waits until there is room. Only for a thread that carries nothing else.
    pub fn wait_for_room(&self) {
        while self.is_full() {
            let s = lock(&self.state);
            if s.over.is_none() && s.body.len() >= HELD {
                drop(self.sleep(s, self.end));
            }
        }
    }

    /// The first end counts.
    pub fn end(&self, how: Result<(), Failure>) {
        let mut s = lock(&self.state);
        if s.over.is_none() {
            self.note("end", &s.came.to_string());
            slow::keep(self, s.came, how.as_ref().map_or_else(|f| f.text.as_str(), |()| "good"));
            s.over = Some(how);
            self.news.notify_all();
        }
    }

    /// Waits until everything is there. 0: not yet, then the status, or a `Why`.
    pub fn wait(&self, most: Duration) -> i32 {
        let until = Instant::now().checked_add(most).unwrap_or(self.end);
        let mut s = lock(&self.state);
        loop {
            match (&s.over, &s.head) {
                (Some(Ok(())), Some((status, _))) => return i32::from(*status),
                (Some(Ok(())), None) => return Why::Broken as i32,
                (Some(Err(f)), _) => return f.why as i32,
                (None, _) => {}
            }
            if Instant::now() >= until {
                return 0;
            }
            s = self.sleep(s, until);
        }
    }

    /// Waits for news, and gives up when the time of the request is over.
    fn sleep<'a>(&'a self, s: std::sync::MutexGuard<'a, State>, until: Instant) -> std::sync::MutexGuard<'a, State> {
        let limit = if s.head.is_some() { self.end } else { self.first.min(self.end) };
        let now = Instant::now();
        if now < limit {
            return self.news.wait_timeout(s, limit.min(until).saturating_duration_since(now)).unwrap_or_else(|e| e.into_inner()).0;
        }
        drop(s);
        self.give_up("no answer in time");
        lock(&self.state)
    }

    /// Waits for the headers: the status, and a line for each.
    pub fn head(&self) -> Result<(u16, Vec<u8>), Failure> {
        let mut s = lock(&self.state);
        loop {
            if let Some(Err(f)) = &s.over {
                return Err(f.clone());
            }
            if let Some(h) = &s.head {
                return Ok(h.clone());
            }
            s = self.sleep(s, self.end);
        }
    }

    /// Waits for the next bytes of the body. None at its end.
    pub fn next(&self) -> Result<Vec<u8>, Failure> {
        let mut s = lock(&self.state);
        loop {
            if !s.body.is_empty() {
                let b = std::mem::take(&mut s.body);
                drop(s);
                if b.len() >= HELD {
                    // Whoever brings it may have stopped.
                    self.news.notify_all();
                    for w in lock(&self.way).iter().flatten() {
                        if let Carrier::Link(l) = w {
                            l.ring();
                        }
                    }
                }
                return Ok(b);
            }
            match &s.over {
                Some(Ok(())) => return Ok(Vec::new()),
                Some(Err(f)) => return Err(f.clone()),
                None => s = self.sleep(s, self.end),
            }
        }
    }

    /// Ends a request that still runs.
    pub fn stop(&self) {
        self.give_up("given up");
    }

    fn give_up(&self, words: &str) {
        if lock(&self.state).over.is_some() {
            return;
        }
        self.end(Err(Failure::of(Why::Late, words)));
        for w in lock(&self.way).iter().flatten() {
            match w {
                Carrier::Socket(s) => drop(s.shutdown(Shutdown::Both)),
                Carrier::Link(l) => l.ring(),
            }
        }
        doors::look_again();
    }

    /// The words beside the status, as soon as the headers are there.
    pub fn words(&self) -> String {
        lock(&self.state).words.clone()
    }

    pub fn is_local(&self) -> bool {
        lock(&self.state).local
    }

    /// 0 the headers, 1 the body, 2 a failure in words. Only when it is over.
    pub fn take(&self, part: u32) -> Vec<u8> {
        let mut s = lock(&self.state);
        match (part, &s.over) {
            (0, Some(Ok(()))) => s.head.as_mut().map_or_else(Vec::new, |h| std::mem::take(&mut h.1)),
            (1, Some(Ok(()))) => std::mem::take(&mut s.body),
            (2, Some(Err(_))) => match &mut s.over {
                Some(Err(f)) => std::mem::take(&mut f.text).into_bytes(),
                _ => Vec::new(),
            },
            _ => Vec::new(),
        }
    }

    pub fn size(&self, part: u32) -> usize {
        let s = lock(&self.state);
        match (part, &s.over) {
            (0, Some(Ok(()))) => s.head.as_ref().map_or(0, |h| h.1.len()),
            (1, Some(Ok(()))) => s.body.len(),
            (2, Some(Err(f))) => f.text.len(),
            _ => 0,
        }
    }

    /// For the timeline of a page: `OWL_WIRE_TRACE=1`, only in builds for tests.
    pub fn note(&self, what: &str, more: &str) {
        #[cfg(feature = "for-tests")]
        if std::env::var_os("OWL_WIRE_TRACE").is_some() {
            crate::trace(self.number, what, more);
        }
        let _ = (what, more, self.begun, self.number);
    }
}

/// A request that a test gives to a connection of its own.
#[cfg(test)]
pub fn for_link(w: Wanted) -> Order {
    let (place, ask) = look_through(&w).unwrap();
    let ask2 = ask.two(w.body.map(<[u8]>::len)).unwrap();
    let job = Job::new(place, ask, &w).unwrap();
    // There is no other way to try again.
    job.tries.store(TRIES, Relaxed);
    Order { job, ask: ask2, body: w.body.map(Bytes::copy_from_slice) }
}

/// A job that only stands for the time that opening a connection may take.
pub fn for_socket(url: &str, head: &str, side: Side, most: Duration) -> Option<Arc<Job>> {
    let w = Wanted { url: url.as_bytes(), method: "GET", head: head.as_bytes(), body: None, side, max_body: 0, first: most, total: most };
    let (place, ask) = look_through(&w)?;
    Job::new(place, ask, &w)
}

struct Last(Option<Arc<Job>>);

impl Drop for Last {
    fn drop(&mut self) {
        // Does nothing when there is an answer.
        if let Some(j) = &self.0 {
            j.end(Err(Failure::of(Why::Broken, "a mistake in the engine")));
        }
    }
}

/// The body of an answer as it comes. What is dropped before its end is stopped.
pub struct Body {
    pub job: Arc<Job>,
    now: Vec<u8>,
    at: usize,
    /// Why it ended, for who only sees an error of reading.
    pub lost: Option<Failure>,
}

impl Body {
    pub fn of(job: Arc<Job>) -> Body {
        Body { job, now: Vec::new(), at: 0, lost: None }
    }
}

impl Read for Body {
    fn read(&mut self, to: &mut [u8]) -> io::Result<usize> {
        if self.at == self.now.len() {
            self.at = 0;
            self.now = self.job.next().map_err(|f| {
                let e = io::Error::other(f.text.clone());
                self.lost = Some(f);
                e
            })?;
        }
        let n = (&mut &mut *to).write(&self.now[self.at..])?;
        self.at += n;
        Ok(n)
    }
}

impl Drop for Body {
    fn drop(&mut self) {
        self.job.stop();
    }
}
