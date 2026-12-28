//! HTTP/2: one connection and one thread for all requests to a website.
//!
//! The crate `h2` knows the protocol and its limits. It is made for tokio, but needs only its traits, so there is no runtime here:
//! the thread asks everything that is open whether it can go on, and sleeps until the socket or a new request wakes it.

use std::future::Future;
use std::io::{self, Read, Write};
use std::os::fd::AsRawFd;
use std::os::unix::net::UnixStream;
use std::pin::Pin;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll, Wake, Waker};
use std::time::{Duration, Instant};

use bytes::Bytes;
use h2::client::{Builder, Connection, ResponseFuture, SendRequest};
use h2::{Ping, PingPong, Reason, RecvStream, SendStream};
use http::Request;
use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};

use crate::dial::Line;
use crate::fetch::{Failure, Job, MAX_HEAD, Why};
use crate::lock;
use crate::slow::What;

/// Bytes that may be on their way for one answer and for all, so that a server never waits for our word at usual speeds.
const WINDOW: u32 = 1 << 20;
const WINDOWS: u32 = 12 << 20;
/// Without a request for so long, a connection is closed.
const IDLE: Duration = Duration::from_secs(60);
/// After this silence it is not certain that the connection still leads anywhere, so the server is asked, and has a moment to answer.
const DOUBT: Duration = Duration::from_secs(5);
const PONG: Duration = Duration::from_secs(3);
/// The same as long as no answer has begun, so that nothing is lost when all is asked for again on a new connection.
const DOUBT_EARLY: Duration = Duration::from_millis(1500);
const PONG_EARLY: Duration = Duration::from_millis(1500);
/// Bytes that are no part of an answer: pings, settings, empty frames, answers to what was given up. More than these is no
/// conversation any more.
const WASTE: u64 = 4 << 20;
/// Bytes that are read before the thread looks again at the time and at new requests.
const ROUND: u64 = 256 << 10;

pub struct Order {
    pub job: Arc<Job>,
    pub ask: Request<()>,
    pub body: Option<Bytes>,
}

pub struct Link {
    /// Requests that the thread has not seen yet. `None`: nothing more goes this way.
    orders: Mutex<Option<Vec<Order>>>,
    bell: UnixStream,
    open: AtomicUsize,
    /// Requests that took this way.
    pub served: AtomicU64,
    pub local: bool,
}

impl Link {
    pub fn start(line: Line, local: bool) -> Result<Arc<Link>, Failure> {
        let broken = |e: io::Error| Failure::of(Why::Broken, &e.to_string());
        let (bell, ear) = crate::bell().map_err(broken)?;
        line.socket().set_nonblocking(true).map_err(broken)?;
        let link = Arc::new(Link { orders: Mutex::new(Some(Vec::new())), bell, open: AtomicUsize::new(0), served: AtomicU64::new(0), local });
        let l = link.clone();
        std::thread::Builder::new().name("owl-h2".into()).stack_size(256 << 10).spawn(move || {
            // Also when the thread panics, nobody waits for it.
            let _last = Closed(&l);
            run(&l, line, ear);
        }).map_err(broken)?;
        Ok(link)
    }

    pub fn is_open(&self) -> bool {
        lock(&self.orders).is_some()
    }

    pub fn is_idle(&self) -> bool {
        self.open.load(Relaxed) == 0 && lock(&self.orders).as_ref().is_none_or(Vec::is_empty)
    }

    /// Hands over a request, or gives it back when the connection has ended.
    pub fn give(&self, o: Order) -> Result<(), Box<Order>> {
        match &mut *lock(&self.orders) {
            Some(all) => all.push(o),
            None => return Err(Box::new(o)),
        }
        self.ring();
        Ok(())
    }

    /// Wakes the thread. When there is no room for one more byte, it has enough to wake up from.
    pub fn ring(&self) {
        let _ = (&self.bell).write(&[1]);
    }

    /// Takes no more requests, and ends when those that run are done.
    pub fn close(&self) {
        let left = lock(&self.orders).take();
        again(left.into_iter().flatten());
        self.ring();
    }
}

struct Closed<'a>(&'a Link);

impl Drop for Closed<'_> {
    fn drop(&mut self) {
        self.0.close();
    }
}

/// Requests that were not sent go another way.
fn again(all: impl Iterator<Item = Order>) {
    for o in all {
        Job::again(o.job, o.body);
    }
}

/// Remembers that something can go on.
#[derive(Default)]
struct Flag(AtomicBool);

impl Wake for Flag {
    fn wake(self: Arc<Self>) {
        self.0.store(true, Relaxed);
    }
}

/// A socket that never blocks, as `h2` wants it. Nobody is woken here: the loop below looks at the socket itself.
struct Io {
    line: Line,
    /// Bytes that came.
    came: Arc<AtomicU64>,
    /// How many may have come before this is no conversation any more, and before the thread has to look around.
    most: Arc<AtomicU64>,
    round: Arc<AtomicU64>,
    /// Something waits until the socket takes more.
    full: Arc<AtomicBool>,
}

fn waits(e: &io::Error) -> bool {
    e.kind() == io::ErrorKind::WouldBlock
}

impl Io {
    /// An error, or `Pending` when the socket has no room.
    fn waiting<T>(&self, r: io::Result<T>) -> Poll<io::Result<T>> {
        if r.as_ref().is_err_and(waits) {
            self.full.store(true, Relaxed);
            return Poll::Pending;
        }
        Poll::Ready(r)
    }
}

impl AsyncRead for Io {
    fn poll_read(mut self: Pin<&mut Self>, cx: &mut Context<'_>, to: &mut ReadBuf<'_>) -> Poll<io::Result<()>> {
        let came = self.came.load(Relaxed);
        if came > self.most.load(Relaxed) {
            return Poll::Ready(Err(io::Error::new(io::ErrorKind::InvalidData, "the server talks without an answer")));
        }
        if came > self.round.load(Relaxed) {
            cx.waker().wake_by_ref();
            return Poll::Pending;
        }
        match self.line.pull(to.initialize_unfilled()) {
            Ok(n) => {
                self.came.fetch_add(n as u64, Relaxed);
                to.advance(n);
                Poll::Ready(Ok(()))
            }
            Err(e) if waits(&e) => Poll::Pending,
            Err(e) => Poll::Ready(Err(e)),
        }
    }
}

impl AsyncWrite for Io {
    fn poll_write(mut self: Pin<&mut Self>, _: &mut Context<'_>, from: &[u8]) -> Poll<io::Result<usize>> {
        let r = self.line.push(from);
        self.waiting(r)
    }

    fn poll_flush(mut self: Pin<&mut Self>, _: &mut Context<'_>) -> Poll<io::Result<()>> {
        let r = self.line.drain();
        self.waiting(r)
    }

    fn poll_shutdown(mut self: Pin<&mut Self>, _: &mut Context<'_>) -> Poll<io::Result<()>> {
        if let Line::Safe(tls, _) = &mut self.line {
            tls.send_close_notify();
        }
        let _ = self.line.drain();
        let _ = self.line.socket().shutdown(std::net::Shutdown::Write);
        Poll::Ready(Ok(()))
    }
}

/// A request that was sent.
struct Open {
    job: Arc<Job>,
    answer: Option<ResponseFuture>,
    out: Option<(SendStream<Bytes>, Bytes)>,
    body: Option<RecvStream>,
    /// Bytes that came and for which the server was not yet given new room, because nobody takes them.
    owed: usize,
    /// Kept for a second try.
    form: Option<Bytes>,
}

enum Next {
    Wait,
    Done,
    /// The server says that it did not touch the request, or that it wants HTTP/1.1.
    Again,
    OnlyOne,
}

impl Open {
    fn step(&mut self, cx: &mut Context<'_>, useful: &mut u64) -> Next {
        if self.job.is_late() {
            return Next::Done;
        }
        if let Some((to, left)) = &mut self.out {
            loop {
                if left.is_empty() {
                    self.out = None;
                    break;
                }
                to.reserve_capacity(left.len());
                match to.poll_capacity(cx) {
                    Poll::Ready(Some(Ok(n))) if n > 0 => {
                        let part = left.split_to(n.min(left.len()));
                        if to.send_data(part, left.is_empty()).is_err() {
                            self.out = None;
                            break;
                        }
                    }
                    Poll::Ready(Some(Ok(_))) | Poll::Pending => break,
                    // The server may refuse the rest of a form and answer all the same.
                    Poll::Ready(_) => {
                        self.out = None;
                        break;
                    }
                }
            }
        }
        // Asked twice, and the other one was first.
        if self.answer.is_some() && self.job.has_begun() {
            return Next::Done;
        }
        if let Some(a) = &mut self.answer {
            match Pin::new(a).poll(cx) {
                Poll::Pending => return Next::Wait,
                Poll::Ready(Err(e)) => return self.lost(&e),
                Poll::Ready(Ok(r)) => {
                    let (parts, body) = r.into_parts();
                    self.answer = None;
                    *useful += 1000;
                    if !self.job.begin(parts.status, "", &parts.headers, false) {
                        return Next::Done;
                    }
                    self.body = Some(body);
                }
            }
        }
        let Some(body) = &mut self.body else { return Next::Done };
        if self.owed > 0 && !self.job.is_full() {
            let _ = body.flow_control().release_capacity(std::mem::take(&mut self.owed));
        }
        loop {
            match body.poll_data(cx) {
                Poll::Pending => return Next::Wait,
                Poll::Ready(None) => {
                    self.job.end(Ok(()));
                    return Next::Done;
                }
                Poll::Ready(Some(Ok(b))) => {
                    *useful += b.len() as u64;
                    if !self.job.more(&b) {
                        return Next::Done;
                    }
                    self.owed += b.len();
                    if !self.job.is_full() {
                        let _ = body.flow_control().release_capacity(std::mem::take(&mut self.owed));
                    }
                }
                Poll::Ready(Some(Err(e))) => return self.lost(&e),
            }
        }
    }

    fn lost(&self, e: &h2::Error) -> Next {
        let begun = self.answer.is_none();
        if !begun && e.reason() == Some(Reason::HTTP_1_1_REQUIRED) {
            return Next::OnlyOne;
        }
        // Never touched by the server: safe also for forms. Otherwise only what changes nothing is asked for again.
        let refused = e.is_remote() && (e.reason() == Some(Reason::REFUSED_STREAM) || (e.is_go_away() && e.reason() == Some(Reason::NO_ERROR)));
        if !begun && (refused || (self.job.is_safe() && (e.is_go_away() || e.is_io()))) {
            return Next::Again;
        }
        self.job.lost(begun, explain(e));
        Next::Done
    }
}

fn explain(e: &h2::Error) -> Failure {
    match e.get_io() {
        Some(i) if i.kind() != io::ErrorKind::InvalidData => Failure::from_io(i),
        Some(i) => Failure::of(Why::Garbled, &i.to_string()),
        None if e.is_remote() => Failure::of(Why::Closed, "the server closed it too early"),
        None => Failure::of(Why::Garbled, &e.to_string()),
    }
}

/// Ends the conversation, with one reason for all.
fn all_lost(open: &mut Vec<Open>, link: &Link, why: Option<&Failure>) {
    link.close();
    for o in open.drain(..) {
        let begun = o.answer.is_none();
        if !begun && o.job.is_safe() {
            Job::again(o.job, o.form);
        } else {
            o.job.lost(begun, why.cloned().unwrap_or_else(|| Failure::of(Why::Closed, "the server closed it too early")));
        }
    }
}

fn bytes_of(came: &AtomicU64) -> String {
    format!("{} bytes came", came.load(Relaxed))
}

fn run(link: &Link, line: Line, mut ear: UnixStream) {
    let flag = Arc::new(Flag::default());
    let waker = Waker::from(flag.clone());
    let mut cx = Context::from_waker(&waker);
    let (came, full) = (Arc::new(AtomicU64::new(0)), Arc::new(AtomicBool::new(false)));
    let socket = line.socket().as_raw_fd();
    let (most, round) = (Arc::new(AtomicU64::new(WASTE)), Arc::new(AtomicU64::new(ROUND)));
    let io = Io { line, came: came.clone(), most: most.clone(), round: round.clone(), full: full.clone() };
    let mut builder = Builder::new();
    builder.enable_push(false).initial_window_size(WINDOW).initial_connection_window_size(WINDOWS).max_header_list_size(MAX_HEAD as u32)
        // Nothing of ours is sent before the server says how much it takes at a time, but for the first ones.
        .initial_max_send_streams(100).max_send_buffer_size(256 << 10);
    let mut greeting = Box::pin(builder.handshake::<_, Bytes>(io));
    let mut talk: Option<(SendRequest<Bytes>, Connection<Io, Bytes>, PingPong)> = None;
    let mut open: Vec<Open> = Vec::new();
    let mut queue: Vec<Order> = Vec::new();
    let (mut useful, mut rested, mut heard) = (0u64, Instant::now(), Instant::now());
    let (mut last, mut doubt) = (0u64, None::<Instant>);
    loop {
        flag.0.store(false, Relaxed);
        full.store(false, Relaxed);
        let mut room = [0; 64];
        while ear.read(&mut room).is_ok_and(|n| n == room.len()) {}
        match &mut *lock(&link.orders) {
            Some(new) => queue.append(new),
            None if open.is_empty() && queue.is_empty() => break,
            None => {}
        }
        queue.retain(|o| !o.job.is_late());
        let Some((send, connection, pings)) = &mut talk else {
            match greeting.as_mut().poll(&mut cx) {
                Poll::Ready(Ok((send, mut c))) => {
                    let Some(p) = c.ping_pong() else { break };
                    talk = Some((send, c, p));
                    continue;
                }
                Poll::Ready(Err(_)) => break,
                Poll::Pending => {
                    nap(socket, &ear, full.load(Relaxed), Duration::from_millis(250));
                    continue;
                }
            }
        };
        // A server that is gone without a word does not even answer a ping.
        if pings.poll_pong(&mut cx).is_ready() {
            open.iter().for_each(|o| o.job.saw(What::Pong));
        }
        let early = open.iter().all(|o| o.answer.is_some() && o.job.is_safe());
        let (most_quiet, most_waiting) = if early { (DOUBT_EARLY, PONG_EARLY) } else { (DOUBT, PONG) };
        if !(open.is_empty() && queue.is_empty()) && heard.elapsed() > most_quiet && doubt.is_none() {
            // Refused while the answer to the last one is still out. Then the doubt is all the greater.
            let sent = pings.send_ping(Ping::opaque()).is_ok();
            open.iter().for_each(|o| {
                o.job.note(if sent { "ping" } else { "no pong" }, &bytes_of(&came));
                o.job.saw(What::Ping);
            });
            doubt = Some(Instant::now());
        }
        let mut end = None;
        while !queue.is_empty() {
            match send.poll_ready(&mut cx) {
                Poll::Pending => break,
                Poll::Ready(Err(e)) => {
                    end = Some(explain(&e));
                    break;
                }
                Poll::Ready(Ok(())) => {
                    let o = queue.remove(0);
                    let body = o.body.clone();
                    match send.send_request(o.ask, body.as_ref().is_none_or(|b| b.is_empty())) {
                        Ok((answer, out)) => {
                            o.job.note("sent", "");
                            o.job.saw(What::Sent);
                            open.push(Open { job: o.job, answer: Some(answer), out: body.clone().filter(|b| !b.is_empty()).map(|b| (out, b)), body: None, owed: 0, form: body });
                        }
                        // It cannot be said in HTTP/2 at all.
                        Err(e) if e.reason().is_none() && !e.is_io() => o.job.end(Err(Failure::of(Why::Broken, &e.to_string()))),
                        Err(_) => Job::again(o.job, o.body),
                    }
                }
            }
        }
        let mut i = 0;
        while i < open.len() {
            let next = open[i].step(&mut cx, &mut useful);
            if matches!(next, Next::Wait) {
                i += 1;
                continue;
            }
            // Dropping it tells the server when the answer was not taken to its end. What was under way still comes.
            let o = open.swap_remove(i);
            let ended = o.body.as_ref().is_some_and(RecvStream::is_end_stream);
            if !ended {
                useful += u64::from(WINDOW);
            }
            match next {
                Next::Again => Job::again(o.job, o.form),
                Next::OnlyOne => Job::only_one(o.job, o.form),
                _ => {}
            }
            rested = Instant::now();
        }
        link.open.store(open.len() + queue.len(), Relaxed);
        if end.is_none() {
            match Pin::new(connection).poll(&mut cx) {
                Poll::Pending => {}
                Poll::Ready(Ok(())) => end = Some(Failure::of(Why::Closed, "the server closed it too early")),
                Poll::Ready(Err(e)) => end = Some(explain(&e)),
            }
            // What came with the last bytes is still handed out.
            if end.is_some() {
                open.retain_mut(|o| !matches!(o.step(&mut cx, &mut useful), Next::Done));
            }
        }
        let bytes = came.load(Relaxed);
        if bytes != last {
            (last, heard, doubt) = (bytes, Instant::now(), None);
            open.iter().for_each(|o| o.job.saw(What::Line));
        }
        // Of what is useful, the windows let that much come before it is counted here.
        most.store(WASTE + u64::from(WINDOWS) + useful + useful / 2, Relaxed);
        round.store(bytes + ROUND, Relaxed);
        if doubt.is_some_and(|d| d.elapsed() > most_waiting) {
            end = Some(Failure::of(Why::Late, "no answer in time"));
        }
        if let Some(why) = end {
            if why.why == Why::Garbled {
                // Asking again would only begin the same.
                open.drain(..).for_each(|o| o.job.lost(o.answer.is_none(), why.clone()));
            }
            all_lost(&mut open, link, Some(&why));
            again(queue.drain(..));
            return;
        }
        if flag.0.load(Relaxed) {
            continue;
        }
        if open.is_empty() && queue.is_empty() && rested.elapsed() > IDLE {
            link.close();
            continue;
        }
        // Requests that are late or given up are noticed at the latest after this time.
        nap(socket, &ear, full.load(Relaxed), if open.is_empty() && queue.is_empty() { IDLE } else { Duration::from_millis(250) });
    }
    all_lost(&mut open, link, None);
    again(queue.drain(..));
}

/// Sleeps until one of the two has something to say.
fn nap(socket: i32, ear: &UnixStream, full: bool, most: Duration) {
    let mut all = [
        libc::pollfd { fd: socket, events: libc::POLLIN | if full { libc::POLLOUT } else { 0 }, revents: 0 },
        libc::pollfd { fd: ear.as_raw_fd(), events: libc::POLLIN, revents: 0 },
    ];
    // SAFETY: two entries that live until the call returns, and both descriptors belong to this thread.
    unsafe { libc::poll(all.as_mut_ptr(), 2, most.as_millis() as i32 + 1) };
}
