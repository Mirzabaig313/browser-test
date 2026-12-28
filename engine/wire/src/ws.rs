//! WebSocket: https://www.rfc-editor.org/rfc/rfc6455. One thread for each, without extensions, so nothing here is ever unpacked.

use std::io::{self, Read, Write};
use std::os::fd::AsRawFd;
use std::os::unix::net::UnixStream;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use crate::dial::{Line, Side};
use crate::fetch::{Failure, Job, MAX_HEAD, Why, for_socket};
use crate::{doors, lock};

/// Bytes of one message, and of all that waits to be sent.
const MESSAGE: usize = 16 << 20;
const WAITING: usize = 16 << 20;
/// Bytes of all WebSockets together: what waits to be sent, what is not a whole message yet, and what was not taken yet.
const ALL: usize = 64 << 20;
/// What a message counts besides its bytes, so that many empty ones count, too.
const EACH: usize = 64;
/// How long the greeting may take, and the goodbye.
const GREETING: Duration = Duration::from_secs(20);
const GOODBYE: Duration = Duration::from_secs(3);

/// A part of `ALL`. It is given back when it goes.
#[derive(Default)]
pub struct Share(usize);
static USED: AtomicUsize = AtomicUsize::new(0);

impl Share {
    /// Changes it to `n` bytes. `false`: there is no room for more, and it stays as it was.
    pub fn set(&mut self, n: usize) -> bool {
        if n <= self.0 {
            USED.fetch_sub(self.0 - n, Relaxed);
        } else if USED.try_update(Relaxed, Relaxed, |u| u.checked_add(n - self.0).filter(|u| *u <= ALL)).is_err() {
            return false;
        }
        self.0 = n;
        true
    }
}

impl Drop for Share {
    fn drop(&mut self) {
        self.set(0);
    }
}

#[derive(Debug, PartialEq)]
pub enum Event {
    /// The headers of the answer, a line for each.
    Open { head: String },
    Text(String),
    Bytes(Vec<u8>),
    /// So many bytes went out.
    Sent(usize),
    /// The last one. `clean`: both sides said goodbye. `words` is for people, `reason` from the server.
    Closed { code: u16, reason: String, clean: bool, words: String },
}

/// What the caller wants to have done.
#[derive(Default)]
struct Orders {
    out: Vec<(bool, Vec<u8>)>,
    /// Bytes that did not go out yet, also of those that the thread has taken already.
    size: usize,
    share: Share,
    goodbye: Option<(Option<u16>, String)>,
    /// The page is gone.
    end: bool,
}

pub struct Socket {
    orders: Mutex<Orders>,
    bell: UnixStream,
    job: Arc<Job>,
}

/// Opens a WebSocket. `http` and `https` stand for `ws` and `wss`. `tell` is called from its thread and may keep it waiting; `false` ends all.
pub fn open(url: &str, head: &str, protocols: &[String], side: Side, tell: impl Fn(Event) -> bool + Send + 'static) -> Option<Arc<Socket>> {
    let job = for_socket(url, head, side, GREETING)?;
    let (bell, ear) = crate::bell().ok()?;
    let socket = Arc::new(Socket { orders: Mutex::default(), bell, job });
    let (s, protocols) = (socket.clone(), protocols.to_vec());
    std::thread::Builder::new().name("owl-ws".into()).stack_size(256 << 10).spawn(move || {
        let closed = match greet(&s.job, &protocols) {
            Ok((line, head, rest)) => {
                if !tell(Event::Open { head }) {
                    return;
                }
                talk(&s, line, &ear, rest, &tell)
            }
            Err(f) => lost(f.text),
        };
        tell(closed);
    }).ok()?;
    Some(socket)
}

fn lost(words: String) -> Event {
    Event::Closed { code: 1006, reason: String::new(), clean: false, words }
}

impl Socket {
    /// `false`: too much waits already.
    pub fn say(&self, text: bool, bytes: Vec<u8>) -> bool {
        let mut o = lock(&self.orders);
        let size = o.size + bytes.len() + EACH;
        if size > WAITING || !o.share.set(size) {
            return false;
        }
        o.size = size;
        o.out.push((text, bytes));
        drop(o);
        self.ring();
        true
    }

    pub fn is_local(&self) -> bool {
        self.job.is_local()
    }

    pub fn close(&self, code: Option<u16>, reason: &str) {
        lock(&self.orders).goodbye.get_or_insert((code, reason.into()));
        self.ring();
    }

    /// At once and without a word.
    pub fn end(&self) {
        lock(&self.orders).end = true;
        self.job.stop();
        self.ring();
    }

    fn ring(&self) {
        let _ = (&self.bell).write(&[1]);
    }
}

fn garbled(text: &str) -> Failure {
    Failure::of(Why::Garbled, text)
}

/// Opens the connection and asks for a WebSocket. Also gives the headers, and what came after them.
fn greet(job: &Arc<Job>, protocols: &[String]) -> Result<(Line, String, Vec<u8>), Failure> {
    let mut opened = doors::alone(&job.place, job)?;
    job.set_local(opened.local);
    let io = |e: io::Error| Failure::from_io(&e);
    let mut seed = [0; 16];
    aws_lc_rs::rand::fill(&mut seed).map_err(|_| Failure::of(Why::Broken, "no random numbers"))?;
    let key = base64(&seed);
    let a = job.ask();
    let host = a.uri.authority().map_or("", |x| x.as_str());
    let path = a.uri.path_and_query().map_or("/", |x| x.as_str());
    let mut ask = format!("GET {path} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {key}\r\n").into_bytes();
    if !protocols.is_empty() {
        ask.extend(format!("Sec-WebSocket-Protocol: {}\r\n", protocols.join(", ")).bytes());
    }
    for (k, v) in &a.head {
        for part in [k.as_bytes(), b": ", v.as_bytes(), b"\r\n"] {
            ask.extend_from_slice(part);
        }
    }
    ask.extend(b"\r\n");
    opened.line.socket().set_nonblocking(true).map_err(io)?;
    let line = &mut opened.line;
    let mut sent = 0;
    let mut got = Vec::new();
    let mut room = vec![0; 4096];
    loop {
        job.still_wanted()?;
        let mut full = false;
        if sent < ask.len() {
            match line.push(&ask[sent..]) {
                Ok(n) => {
                    sent += n;
                    continue;
                }
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => full = true,
                Err(e) => return Err(io(e)),
            }
        } else if let Err(e) = line.drain() {
            if e.kind() != io::ErrorKind::WouldBlock {
                return Err(io(e));
            }
            full = true;
        }
        match line.pull(&mut room) {
            Ok(0) => return Err(Failure::of(Why::Closed, "the server closed it too early")),
            Ok(n) => got.extend_from_slice(&room[..n]),
            Err(e) if e.kind() == io::ErrorKind::WouldBlock => {
                nap(line, None, full, Duration::from_millis(250));
                continue;
            }
            Err(e) => return Err(io(e)),
        }
        if let Some((head, len)) = answer(&got, &key, protocols)? {
            let rest = got.split_off(len);
            job.end(Ok(()));
            return Ok((opened.line, head, rest));
        }
        if got.len() > MAX_HEAD {
            return Err(garbled("its headers are too long"));
        }
    }
}

/// Reads the answer to the greeting: its headers and its length. `None`: it is not whole yet.
fn answer(got: &[u8], key: &str, protocols: &[String]) -> Result<Option<(String, usize)>, Failure> {
    let mut room = [httparse::EMPTY_HEADER; 100];
    let mut r = httparse::Response::new(&mut room);
    let len = match r.parse(got) {
        Ok(httparse::Status::Complete(n)) => n,
        Ok(httparse::Status::Partial) => return Ok(None),
        Err(e) => return Err(garbled(&e.to_string())),
    };
    let status = r.code.unwrap_or(0);
    if status != 101 {
        return Err(garbled(&format!("the server answered {status} and not with a WebSocket")));
    }
    let all = |name: &str| r.headers.iter().filter(|h| h.name.eq_ignore_ascii_case(name)).map(|h| String::from_utf8_lossy(h.value).trim().to_string()).collect::<Vec<_>>();
    let mut hash = aws_lc_rs::digest::Context::new(&aws_lc_rs::digest::SHA1_FOR_LEGACY_USE_ONLY);
    hash.update(key.as_bytes());
    hash.update(b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11");
    let want = base64(hash.finish().as_ref());
    let upgrades = all("upgrade").iter().any(|u| u.eq_ignore_ascii_case("websocket")) && all("connection").iter().flat_map(|c| c.split(',')).any(|c| c.trim().eq_ignore_ascii_case("upgrade"));
    if !upgrades || all("sec-websocket-accept") != [want] {
        return Err(garbled("the server does not know WebSockets"));
    }
    if !all("sec-websocket-extensions").is_empty() {
        return Err(garbled("the server wants an extension that was not offered"));
    }
    let chosen = all("sec-websocket-protocol");
    if chosen.len() > 1 || chosen.iter().any(|c| !protocols.contains(c)) || (chosen.is_empty() && !protocols.is_empty()) {
        return Err(garbled("the server speaks none of the protocols that were offered"));
    }
    let mut head = String::new();
    for h in r.headers.iter() {
        head += &format!("{}: {}\n", h.name.to_ascii_lowercase(), String::from_utf8_lossy(h.value).trim());
    }
    Ok(Some((head, len)))
}

/// For names and passwords as servers want them, and for the greeting.
pub fn base64(b: &[u8]) -> String {
    const SET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for c in b.chunks(3) {
        let n = (u32::from(c[0]) << 16) | (u32::from(*c.get(1).unwrap_or(&0)) << 8) | u32::from(*c.get(2).unwrap_or(&0));
        for i in 0..4 {
            out.push(if i <= c.len() { char::from(SET[(n >> (18 - 6 * i)) as usize & 63]) } else { '=' });
        }
    }
    out
}

#[derive(Debug, PartialEq)]
enum Frame {
    Text(String),
    Bytes(Vec<u8>),
    Ping(Vec<u8>),
    Close(Option<u16>, String),
}

/// Puts frames together from what comes. An error is the code of the goodbye and a reason.
#[derive(Default)]
struct Frames {
    came: Vec<u8>,
    at: usize,
    /// A message in several frames, and whether it is text.
    open: Option<(bool, Vec<u8>)>,
}

impl Frames {
    fn next(&mut self) -> Result<Option<Frame>, (u16, &'static str)> {
        loop {
            let b = &self.came[self.at..];
            let Some((&first, rest)) = b.split_first() else { break };
            let Some((&second, rest)) = rest.split_first() else { break };
            let (whole, kind) = (first & 0x80 != 0, first & 15);
            if first & 0x70 != 0 {
                return Err((1002, "a frame with marks that have no meaning"));
            }
            if second & 0x80 != 0 {
                return Err((1002, "a masked frame from a server"));
            }
            let (len, head) = match second {
                126 => {
                    let Some(n) = rest.first_chunk::<2>() else { break };
                    (u64::from(u16::from_be_bytes(*n)), 4)
                }
                127 => {
                    let Some(n) = rest.first_chunk::<8>() else { break };
                    (u64::from_be_bytes(*n), 10)
                }
                n => (u64::from(n), 2),
            };
            let control = kind >= 8;
            if !matches!(kind, 0..=2 | 8..=10) || (control && (!whole || len > 125)) {
                return Err((1002, "a frame that is none"));
            }
            let before = self.open.as_ref().map_or(0, |o| o.1.len());
            if !control && len > (MESSAGE - before) as u64 {
                return Err((1009, "a message that is too long"));
            }
            if !control && (kind == 0) != self.open.is_some() {
                return Err((1002, "a frame in the wrong place"));
            }
            // Fits, because it is at most `MESSAGE`.
            let len = len as usize;
            let Some(body) = b.get(head..head + len) else { break };
            let body = body.to_vec();
            self.at += head + len;
            match kind {
                8 => {
                    let Some(code) = body.first_chunk::<2>() else {
                        return if body.is_empty() { Ok(Some(Frame::Close(None, String::new()))) } else { Err((1002, "a goodbye that is none")) };
                    };
                    let code = u16::from_be_bytes(*code);
                    if !matches!(code, 1000..=1003 | 1007..=1014 | 3000..=4999) {
                        return Err((1002, "a goodbye with a code that is none"));
                    }
                    let reason = String::from_utf8(body[2..].to_vec()).map_err(|_| (1007, "a reason that is no text"))?;
                    return Ok(Some(Frame::Close(Some(code), reason)));
                }
                9 => return Ok(Some(Frame::Ping(body))),
                10 => continue,
                _ => {}
            }
            let (text, all) = match self.open.take() {
                Some((text, mut all)) => {
                    all.extend(body);
                    (text, all)
                }
                None => (kind == 1, body),
            };
            if !whole {
                self.open = Some((text, all));
                continue;
            }
            return Ok(Some(if text { Frame::Text(String::from_utf8(all).map_err(|_| (1007, "a text that is none"))?) } else { Frame::Bytes(all) }));
        }
        self.came.drain(..self.at);
        self.at = 0;
        Ok(None)
    }
}

/// A frame of ours, masked as the standard wants it from this side.
fn frame(kind: u8, body: &[u8], out: &mut Vec<u8>) {
    let mut mask = [0; 4];
    // Without random numbers it is still a right frame. The mask only keeps old proxies from being fooled.
    let _ = aws_lc_rs::rand::fill(&mut mask);
    out.push(0x80 | kind);
    match body.len() {
        n @ 0..=125 => out.push(0x80 | n as u8),
        n @ 126..=65_535 => {
            out.push(0x80 | 126);
            out.extend((n as u16).to_be_bytes());
        }
        n => {
            out.push(0x80 | 127);
            out.extend((n as u64).to_be_bytes());
        }
    }
    out.extend(mask);
    out.extend(body.iter().zip(mask.iter().cycle()).map(|(b, m)| b ^ m));
}

fn goodbye(code: Option<u16>, reason: &str, out: &mut Vec<u8>) {
    let mut b = Vec::new();
    if let Some(c) = code {
        b.extend(c.to_be_bytes());
        b.extend(reason.bytes());
    }
    b.truncate(125);
    frame(8, &b, out);
}

/// Goes on until one side ends it, and gives back how.
fn talk(me: &Socket, mut line: Line, ear: &UnixStream, came: Vec<u8>, tell: &impl Fn(Event) -> bool) -> Event {
    let mut frames = Frames { came, ..Frames::default() };
    let mut held = Share::default();
    let (mut out, mut sent, mut told, mut taken) = (Vec::new(), 0, 0, 0);
    let (mut said, mut heard) = (None::<Instant>, None::<(u16, String)>);
    let mut room = vec![0; 16_384];
    loop {
        // What came.
        loop {
            match frames.next() {
                Ok(None) => break,
                Ok(Some(_)) if heard.is_some() => {}
                // After our goodbye the messages of the other side still count.
                Ok(Some(Frame::Text(t))) => {
                    if !tell(Event::Text(t)) {
                        return lost(String::new());
                    }
                }
                Ok(Some(Frame::Bytes(b))) => {
                    if !tell(Event::Bytes(b)) {
                        return lost(String::new());
                    }
                }
                Ok(Some(Frame::Ping(b))) => {
                    // Who asks faster than it listens gets no more answers.
                    if out.len() - sent < 65_536 && said.is_none() {
                        frame(10, &b, &mut out);
                    }
                }
                Ok(Some(Frame::Close(code, reason))) => {
                    if said.is_none() {
                        goodbye(code, &reason, &mut out);
                        said = Some(Instant::now());
                    }
                    heard = Some((code.unwrap_or(1005), reason));
                }
                Err((code, why)) => {
                    goodbye(Some(code), "", &mut out);
                    let _ = line.push(&out[sent..]);
                    return lost(why.into());
                }
            }
        }
        // What is to be said.
        {
            let mut o = lock(&me.orders);
            if o.end {
                return lost(String::new());
            }
            let all = std::mem::take(&mut o.out);
            for (_, b) in &all {
                told += b.len();
                taken += b.len() + EACH;
            }
            let bye = if said.is_none() { o.goodbye.take() } else { None };
            drop(o);
            if said.is_none() {
                for (text, b) in all {
                    frame(if text { 1 } else { 2 }, &b, &mut out);
                }
            }
            if let Some((code, reason)) = bye {
                goodbye(code, &reason, &mut out);
                said = Some(Instant::now());
            }
        }
        let mut full = false;
        loop {
            let r = if sent < out.len() { line.push(&out[sent..]).map(|n| sent += n) } else { line.drain() };
            match r {
                Ok(()) if sent < out.len() => {}
                Ok(()) => break,
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => {
                    full = true;
                    break;
                }
                Err(e) => return lost(Failure::from_io(&e).text),
            }
        }
        if !full {
            (out, sent) = (Vec::new(), 0);
            if taken > 0 {
                let mut o = lock(&me.orders);
                let size = o.size - std::mem::take(&mut taken);
                o.size = size;
                o.share.set(size);
            }
            if told > 0 && !tell(Event::Sent(std::mem::take(&mut told))) {
                return lost(String::new());
            }
            // Both have said goodbye, and ours is on its way.
            if let Some((code, reason)) = heard {
                return Event::Closed { code, reason, clean: true, words: String::new() };
            }
        }
        if said.is_some_and(|t| t.elapsed() > GOODBYE) {
            return lost("the server does not say goodbye".into());
        }
        match line.pull(&mut room) {
            Ok(0) => return lost("the server closed it too early".into()),
            Ok(n) => {
                frames.came.extend_from_slice(&room[..n]);
                if !held.set(frames.came.len() + frames.open.as_ref().map_or(0, |o| o.1.len())) {
                    return lost("too much from all WebSockets together".into());
                }
            }
            Err(e) if e.kind() == io::ErrorKind::WouldBlock => nap(&line, Some(ear), full, if said.is_some() { Duration::from_millis(250) } else { Duration::from_secs(60) }),
            Err(e) => return lost(Failure::from_io(&e).text),
        }
        let mut bells = [0; 64];
        let mut e = ear;
        while e.read(&mut bells).is_ok_and(|n| n == bells.len()) {}
    }
}

/// Sleeps until the other side or the page has something to say.
fn nap(line: &Line, ear: Option<&UnixStream>, full: bool, most: Duration) {
    let mut all = [
        libc::pollfd { fd: line.socket().as_raw_fd(), events: libc::POLLIN | if full { libc::POLLOUT } else { 0 }, revents: 0 },
        // A number below 0 is passed over.
        libc::pollfd { fd: ear.map_or(-1, AsRawFd::as_raw_fd), events: libc::POLLIN, revents: 0 },
    ];
    // SAFETY: two entries that live until the call returns, and both descriptors belong to this thread.
    unsafe { libc::poll(all.as_mut_ptr(), 2, most.as_millis() as i32 + 1) };
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::sync::mpsc::{Receiver, channel};

    fn feed(parts: &[&[u8]]) -> Vec<Result<Frame, u16>> {
        let (mut f, mut out) = (Frames::default(), vec![]);
        for p in parts {
            f.came.extend_from_slice(p);
            loop {
                match f.next() {
                    Ok(None) => break,
                    Ok(Some(x)) => out.push(Ok(x)),
                    Err(e) => {
                        out.push(Err(e.0));
                        return out;
                    }
                }
            }
        }
        out
    }

    #[test]
    fn frames_in_any_pieces() {
        let all = [&[0x81, 2, b'h', b'i'][..], &[0x01, 1, 0xc3], &[0x89, 1, b'p'], &[0x80, 1, 0xbc], &[0x82, 126, 0, 3, 1, 2, 3], &[0x8a, 0], &[0x88, 5, 0x03, 0xe8, b'b', b'y', b'e']].concat();
        let want = vec![Ok(Frame::Text("hi".into())), Ok(Frame::Ping(b"p".to_vec())), Ok(Frame::Text("ü".into())), Ok(Frame::Bytes(vec![1, 2, 3])), Ok(Frame::Close(Some(1000), "bye".into()))];
        for size in [1, 2, 5, 100] {
            assert_eq!(feed(&all.chunks(size).collect::<Vec<_>>()), want);
        }
    }

    #[test]
    fn broken_frames() {
        for (b, code) in [
            (&[0xc1, 0][..], 1002), (&[0x81, 0x80, 0, 0, 0, 0], 1002), (&[0x83, 0], 1002), (&[0x80, 0], 1002), (&[0x09, 0], 1002), (&[0x89, 126, 0, 200], 1002), (&[0x01, 0, 0x81, 0], 1002),
            (&[0x82, 127, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff], 1009), (&[0x82, 127, 0, 0, 0, 0, 1, 0, 0, 1], 1009), (&[0x81, 1, 0xff], 1007), (&[0x88, 1, 3], 1002), (&[0x88, 2, 3, 0xed], 1002), (&[0x88, 3, 3, 0xe8, 0xff], 1007),
        ] {
            assert_eq!(feed(&[b]).last(), Some(&Err(code)), "{b:?}");
        }
    }

    #[test]
    fn noise() {
        let mut x = 0x2545_f491_4f6c_dd1du64;
        for _ in 0..200_000 {
            let mut b = vec![];
            for _ in 0..6 {
                x ^= x << 13;
                x ^= x >> 7;
                x ^= x << 17;
                b.extend([[0x81, 0x01, 0x80, 0x82, 0x88, 0x89, 0, 0xff][x as usize % 8], (x >> 8) as u8 % 5 + if x >> 60 == 1 { 124 } else { 0 }, (x >> 16) as u8, (x >> 24) as u8]);
            }
            // The same however it is cut.
            assert_eq!(feed(&[&b]), feed(&b.chunks(1).collect::<Vec<_>>()));
        }
    }

    #[test]
    fn numbers() {
        assert_eq!((base64(b""), base64(b"f"), base64(b"fo"), base64(b"foo")), ("".into(), "Zg==".into(), "Zm8=".into(), "Zm9v".into()));
        let ok = "HTTP/1.1 101 Go\r\nUpgrade: WebSocket\r\nConnection: keep-alive, Upgrade\r\nSec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n";
        let is = |t: &str, p: &[&str]| answer(t.as_bytes(), "dGhlIHNhbXBsZSBub25jZQ==", &p.iter().map(|p| p.to_string()).collect::<Vec<_>>()).map(|r| r.is_some()).map_err(|_| ());
        assert_eq!(is(&format!("{ok}\r\n"), &[]), Ok(true));
        assert_eq!(is(ok, &[]), Ok(false));
        assert_eq!(is(&format!("{ok}Sec-WebSocket-Protocol: b\r\n\r\n"), &["a", "b"]), Ok(true));
        for (t, p) in [(format!("{ok}Sec-WebSocket-Protocol: c\r\n\r\n"), &["a"][..]), (format!("{ok}\r\n"), &["a"]), (format!("{ok}Sec-WebSocket-Extensions: x\r\n\r\n"), &[]), (ok.replace("s3p", "S3p") + "\r\n", &[]), (ok.replace("101", "200") + "\r\n", &[]), ("nonsense\r\n\r\n".into(), &[])] {
            assert_eq!(is(&t, p), Err(()), "{t}");
        }
    }

    /// A server that greets rightly and then does what the test wants.
    fn with(talk: impl FnOnce(std::net::TcpStream) + Send + 'static) -> (Arc<Socket>, Receiver<Event>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = format!("http://{}/chat?x=1", l.local_addr().unwrap());
        std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let mut got = Vec::new();
            while !got.ends_with(b"\r\n\r\n") {
                let mut b = [0];
                s.read_exact(&mut b).unwrap();
                got.push(b[0]);
            }
            let got = String::from_utf8(got).unwrap();
            assert!(got.starts_with("GET /chat?x=1 HTTP/1.1\r\n") && got.contains("\r\nOrigin: http://here\r\n"), "{got}");
            let key = got.split("Sec-WebSocket-Key: ").nth(1).unwrap().split("\r\n").next().unwrap();
            let mut h = aws_lc_rs::digest::Context::new(&aws_lc_rs::digest::SHA1_FOR_LEGACY_USE_ONLY);
            h.update(format!("{key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11").as_bytes());
            write!(s, "HTTP/1.1 101 Go\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n", base64(h.finish().as_ref())).unwrap();
            talk(s);
        });
        let (tell, news) = channel();
        (open(&at, "Origin: http://here\n", &[], Side::Any, move |e| tell.send(e).is_ok()).unwrap(), news)
    }
    fn hear(n: &Receiver<Event>) -> Event {
        n.recv_timeout(Duration::from_secs(6)).unwrap()
    }
    /// Kind and body of a frame from this side.
    fn read(s: &mut std::net::TcpStream) -> (u8, Vec<u8>) {
        let mut h = [0; 6];
        s.read_exact(&mut h).unwrap();
        assert!(h[1] & 0x80 != 0 && h[1] & 0x7f < 126);
        let mut b = vec![0; usize::from(h[1] & 0x7f)];
        s.read_exact(&mut b).unwrap();
        (h[0], b.iter().zip(h[2..].iter().cycle()).map(|(b, m)| b ^ m).collect())
    }

    #[test]
    fn a_talk() {
        let (s, news) = with(|mut s| {
            s.write_all(&[0x89, 1, b'?', 0x81, 2, b'h', b'i']).unwrap();
            assert_eq!(read(&mut s), (0x8a, b"?".to_vec()));
            assert_eq!(read(&mut s), (0x81, b"hello".to_vec()));
            assert_eq!(read(&mut s), (0x88, b"\x0b\xb8done".to_vec()));
            s.write_all(&[0x88, 2, 0x0b, 0xb8]).unwrap();
        });
        assert!(matches!(hear(&news), Event::Open { .. }));
        assert_eq!(hear(&news), Event::Text("hi".into()));
        assert!(s.say(true, b"hello".to_vec()));
        assert_eq!(hear(&news), Event::Sent(5));
        assert!(!s.say(false, vec![0; WAITING + 1]));
        s.close(Some(3000), "done");
        assert_eq!(hear(&news), Event::Closed { code: 3000, reason: String::new(), clean: true, words: String::new() });
        assert!(news.recv_timeout(Duration::from_secs(1)).is_err());
    }

    /// Many WebSockets to servers that do not listen: together they keep no more than `ALL`, and it is given back at the end.
    #[test]
    fn all_together() {
        let mut all: Vec<_> = (0..8).map(|_| with(|s| { std::thread::sleep(Duration::from_secs(4)); drop(s); })).collect();
        let (mut fits, mut most) = (0, 0);
        for (s, news) in &all {
            assert!(matches!(hear(news), Event::Open { .. }));
            for _ in 0..15 {
                fits += usize::from(s.say(false, vec![0; 1 << 20]));
                most = most.max(USED.load(Relaxed));
            }
        }
        // What is with the system already does not count, and how much it takes differs. Other tests may use a little.
        assert!(most <= ALL && (55..120).contains(&fits), "{most} {fits}");
        // Empty messages count, too.
        let n = (0..2_000_000).take_while(|_| all[0].0.say(false, vec![])).count();
        assert!(n < 300_000, "{n}");
        for (s, _) in &all {
            s.end();
        }
        all.clear();
        let end = Instant::now() + Duration::from_secs(5);
        while USED.load(Relaxed) > 1 << 20 && Instant::now() < end {
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(USED.load(Relaxed) < 1 << 20, "{}", USED.load(Relaxed));
    }

    #[test]
    fn bad_ends() {
        let code = |n: &Receiver<Event>| loop {
            if let Event::Closed { code, clean, .. } = hear(n) {
                return (code, clean);
            }
        };
        let (_s, n) = with(drop);
        assert_eq!(code(&n), (1006, false));
        let (_s, n) = with(|mut s| s.write_all(&[0xff, 0xff]).unwrap());
        assert_eq!(code(&n), (1006, false));
        // It never answers the goodbye.
        let (s, n) = with(|mut s| drop(io::copy(&mut s, &mut io::sink())));
        hear(&n);
        s.close(None, "");
        assert_eq!(code(&n), (1006, false));
        // Asks and never listens: that takes no memory, and `end` ends it.
        let (s, n) = with(|mut s| while s.write_all(&[0x89, 4, 1, 2, 3, 4].repeat(1000)).is_ok() {});
        hear(&n);
        std::thread::sleep(Duration::from_millis(300));
        s.end();
        assert_eq!(code(&n), (1006, false));
    }
}
