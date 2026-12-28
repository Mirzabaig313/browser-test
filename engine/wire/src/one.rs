//! HTTP/1.1, with `ureq` on connections of ours.

use std::cell::{Cell, RefCell};
use std::fmt;
use std::io::{self, Read, Write};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use bytes::Bytes;
use ureq::config::Config;
use ureq::http::{Request, Uri};
use ureq::unversioned::resolver::{ResolvedSocketAddrs, Resolver};
use ureq::unversioned::transport::{Buffers, ConnectionDetails, Connector, LazyBuffers, NextTimeout, Transport};
use ureq::{Agent, Error};
use ureq_proto::client::header_raw;

use crate::dial::Line;
use crate::doors;
use crate::fetch::{Failure, Job, MAX_HEAD, Why, is_end};
use crate::slow::What;

/// Longest silence while a body arrives, or while nothing of a form can be sent. Never shorter than the time for the
/// headers: ureq has one limit for all reads, and a server may think that long about a form.
const SILENCE: Duration = Duration::from_secs(10);
/// Must have room for the whole head of a request: the address (up to 48,000 bytes when escaped), the referrer (4096) and
/// the cookies (12,000), see `net.blood`.
const MAX_ASK: usize = 65_536;

thread_local! {
    /// The request that this thread sends. Each has its own thread.
    static JOB: RefCell<Option<Arc<Job>>> = const { RefCell::new(None) };
    /// Did this thread open a connection of its own, or was a kept one used?
    static DIALLED: Cell<bool> = const { Cell::new(false) };
    /// The first line of the answer, which ureq throws away but for the number.
    static FIRST: RefCell<FirstLine> = const { RefCell::new(FirstLine::new()) };
}

fn job() -> Option<Arc<Job>> {
    JOB.with_borrow(Clone::clone)
}

/// Takes the words after the number out of `HTTP/1.1 404 Not Found`, whatever pieces it comes in. Answers from 100 to 199 come before the real one.
struct FirstLine {
    line: Vec<u8>,
    /// In the headers of an answer that is not the real one yet.
    skips: bool,
    done: bool,
}

impl FirstLine {
    /// No server says more here. The rest of a longer one is left out.
    const MOST: usize = 1024;

    const fn new() -> FirstLine {
        FirstLine { line: Vec::new(), skips: false, done: false }
    }

    fn take(&mut self, came: &[u8]) {
        for &b in came {
            if self.done {
                return;
            }
            if b != b'\n' {
                if self.line.len() < FirstLine::MOST {
                    self.line.push(b);
                }
                continue;
            }
            if self.line.last() == Some(&b'\r') {
                self.line.pop();
            }
            if self.skips {
                self.skips = !self.line.is_empty();
            } else if self.line.get(8..10) == Some(b" 1") {
                self.skips = true;
            } else if !self.line.is_empty() {
                self.done = true;
                return;
            }
            self.line.clear();
        }
    }

    /// Each byte is one letter, as `fetch` wants it.
    fn words(&self) -> String {
        if self.done { self.line.get(13..).unwrap_or_default().iter().map(|&b| char::from(b)).collect() } else { String::new() }
    }
}

/// A reason of ours, carried through ureq.
#[derive(Debug)]
struct Ours(Failure);

impl fmt::Display for Ours {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0.text)
    }
}
impl std::error::Error for Ours {}

/// ureq wants to know the addresses before each request. Ours are looked up when a connection is opened, and a kept
/// connection knows whether it is a local one.
#[derive(Debug)]
struct Names;

impl Resolver for Names {
    fn resolve(&self, _: &Uri, _: &Config, _: NextTimeout) -> Result<ResolvedSocketAddrs, Error> {
        let mut out = self.empty();
        out.push(([0, 0, 0, 0], 0).into());
        Ok(out)
    }
}

#[derive(Debug)]
struct Dial;

impl Connector for Dial {
    type Out = Wire;

    fn connect(&self, details: &ConnectionDetails, _: Option<()>) -> Result<Option<Wire>, Error> {
        DIALLED.set(true);
        let job = job().ok_or(Error::ConnectionFailed)?;
        let ours = |f| Error::Other(Box::new(Ours(f)));
        let o = doors::take(&job.place, &job).map_err(ours)?;
        job.set_local(o.local);
        job.life().used.store(false, std::sync::atomic::Ordering::Relaxed);
        job.watch(o.line.socket()).map_err(ours)?;
        let buffers = LazyBuffers::new(details.config.input_buffer_size(), details.config.output_buffer_size());
        Ok(Some(Wire { line: o.line, local: o.local, user: job.place.user, buffers }))
    }
}

struct Wire {
    line: Line,
    local: bool,
    user: u32,
    buffers: LazyBuffers,
}

impl fmt::Debug for Wire {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Wire")
    }
}

fn time(t: &NextTimeout) -> Option<Duration> {
    // A limit of nothing would mean none at all.
    if t.after.is_not_happening() { None } else { Some((*t.after).max(Duration::from_millis(1))) }
}

fn lost(e: io::Error, t: &NextTimeout) -> Error {
    if matches!(e.kind(), io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut) { Error::Timeout(t.reason) } else { Error::Io(e) }
}

impl Transport for Wire {
    fn buffers(&mut self) -> &mut dyn Buffers {
        &mut self.buffers
    }

    fn transmit_output(&mut self, amount: usize, timeout: NextTimeout) -> Result<(), Error> {
        // macOS refuses new limits when the other side has closed. Then writing says so.
        let _ = self.line.socket().set_write_timeout(time(&timeout));
        if let Some(j) = job() {
            j.saw(What::Sent);
        }
        let out = &self.buffers.output()[..amount];
        match &mut self.line {
            Line::Plain(s) => s.write_all(out),
            Line::Safe(tls, s) => rustls::Stream::new(tls.as_mut(), s).write_all(out),
        }
        .map_err(|e| lost(e, &timeout))
    }

    fn await_input(&mut self, timeout: NextTimeout) -> Result<bool, Error> {
        let _ = self.line.socket().set_read_timeout(time(&timeout));
        let to = self.buffers.input_append_buf();
        let n = loop {
            let got = match &mut self.line {
                Line::Plain(s) => s.read(to),
                Line::Safe(tls, s) => rustls::Stream::new(tls.as_mut(), s).read(to),
            };
            match got {
                Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
                other => break other.map_err(|e| lost(e, &timeout))?,
            }
        };
        FIRST.with_borrow_mut(|f| f.take(&to[..n]));
        if n > 0 && let Some(j) = job() {
            j.saw(What::Line);
        }
        self.buffers.input_appended(n);
        Ok(n > 0)
    }

    /// ureq asks this before it uses a kept connection, and before it keeps one.
    fn is_open(&mut self) -> bool {
        let Some(job) = job() else { return false };
        if job.place.user != self.user || !job.place.side.takes(self.local) || !self.line.is_open() {
            return false;
        }
        job.set_local(self.local);
        // An error only says that the request was given up, which is no fault of the connection.
        let _ = job.watch(self.line.socket());
        job.life().used.store(true, std::sync::atomic::Ordering::Relaxed);
        true
    }

    fn is_tls(&self) -> bool {
        self.line.is_tls()
    }
}

/// The agent holds the kept connections.
fn agent() -> &'static Agent {
    static AGENT: OnceLock<Agent> = OnceLock::new();
    AGENT.get_or_init(|| {
        let config = Agent::config_builder()
            .http_status_as_error(false)
            .max_redirects(0)
            // Not from the environment either.
            .proxy(None)
            // Nothing is added to the headers that the caller gives.
            .user_agent("")
            .accept("")
            .accept_encoding("")
            .allow_non_standard_methods(true)
            .max_response_header_size(MAX_HEAD)
            // Must have room for more than the longest headers, or ureq cannot see that they are too long.
            .input_buffer_size(MAX_HEAD + 16_384)
            .output_buffer_size(MAX_ASK)
            .max_idle_connections(24)
            .max_idle_connections_per_host(6)
            .build();
        Agent::with_parts(config, Dial, Names)
    })
}

fn request(job: &Job, body: Option<usize>) -> Option<Request<()>> {
    let a = job.ask();
    let mut r = header_raw(Request::builder().method(a.method.clone()), "Host", a.uri.authority()?.as_str().as_bytes());
    if let Some(n) = body {
        r = header_raw(r, "Content-Length", n.to_string().as_bytes());
    }
    for (k, v) in &a.head {
        r = header_raw(r, k, v.as_bytes());
    }
    r.uri(a.uri.clone()).body(()).ok()
}

/// Sends the request and receives the answer. `false`: a kept connection turned out to be closed, so it may be tried again.
pub fn talk(job: &Arc<Job>, body: Option<&Bytes>) -> Result<bool, Failure> {
    let ask = request(job, body.map(Bytes::len)).ok_or_else(|| Failure::of(Why::Broken, "this cannot be sent"))?;
    JOB.set(Some(job.clone()));
    let _after = Forget;
    DIALLED.set(false);
    FIRST.set(FirstLine::new());
    let total = job.left().max(Duration::from_millis(1));
    let silence = SILENCE.max(total);
    // These limits only end this thread. The ones that count are in `Job`.
    let r = agent().configure_request(ask).timeout_global(Some(job.whole())).timeout_per_read(Some(silence)).timeout_per_write(Some(silence)).build();
    let got = match body {
        Some(b) => agent().run(r.map(|()| &b[..])),
        None => agent().run(r),
    };
    let answer = match got {
        Ok(a) => a,
        // What changes something is never sent twice: nobody knows whether the first one arrived.
        Err(Error::Io(e)) if job.is_safe() && !DIALLED.get() && is_end(&e) => return Ok(false),
        Err(e) => return Err(explain(e)),
    };
    let (parts, body) = answer.into_parts();
    let mut body = body.into_reader();
    if !job.begin(parts.status, &FIRST.with_borrow(FirstLine::words), &parts.headers) {
        // Reading a little keeps the connection.
        let _ = io::copy(&mut body.take(65_536), &mut io::sink());
        return Ok(true);
    }
    let mut room = vec![0; 32_768];
    loop {
        match body.read(&mut room) {
            Ok(0) => break job.end(Ok(())),
            Ok(n) if !job.more(&room[..n]) => break,
            Ok(_) => job.wait_for_room(),
            Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
            // Its answer has begun, so no other one can help any more.
            Err(e) => break job.end(Err(explain(Error::from(e)))),
        }
    }
    Ok(true)
}

struct Forget;

impl Drop for Forget {
    fn drop(&mut self) {
        JOB.set(None);
    }
}

fn explain(e: Error) -> Failure {
    match e {
        Error::Io(e) => Failure::from_io(&e),
        Error::Timeout(_) => Failure::of(Why::Late, "no answer in time"),
        Error::Other(o) => match o.downcast::<Ours>() {
            Ok(f) => f.0,
            Err(o) => Failure::of(Why::Broken, &o.to_string()),
        },
        Error::ConnectionFailed => Failure::of(Why::Dead, &e.to_string()),
        Error::Protocol(_) | Error::Http(_) | Error::LargeResponseHeader(..) | Error::BodyStalled => Failure::of(Why::Garbled, &e.to_string()),
        e => Failure::of(Why::Broken, &e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::FirstLine;

    #[test]
    fn the_first_line() {
        let long = format!("HTTP/1.1 200 {}\r\n", "x".repeat(5000));
        for (all, want) in [
            ("HTTP/1.1 200 OK\r\nA: b\r\n\r\nHTTP/1.1 300 no\r\n", "OK"),
            ("HTTP/1.1 404 Not  Found \r\n", "Not  Found "),
            ("HTTP/1.1 200\r\nA: b\r\n", ""),
            ("HTTP/1.1 200 \r\n", ""),
            ("HTTP/1.0 200 with\nonly", "with"),
            ("HTTP/1.1 103 Early Hints\r\nLink: <a>\r\n\r\nHTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 201 Made\r\n\r\n", "Made"),
            ("HTTP/1.1 200 never ends", ""),
            ("\n\n\n", ""),
            (&long, &"x".repeat(FirstLine::MOST - 13)),
        ] {
            for size in [1, 2, 7, 10_000] {
                let mut f = FirstLine::new();
                all.as_bytes().chunks(size).for_each(|c| f.take(c));
                assert_eq!(f.words(), want, "{size}");
            }
        }
        let mut f = FirstLine::new();
        f.take(b"HTTP/1.1 200 \xe9\xff\r\n");
        assert_eq!(f.words(), "\u{e9}\u{ff}");
    }
}
