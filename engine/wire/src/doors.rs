//! Which connection a request takes. Each website has a door: with HTTP/2 there is one connection for all requests, with HTTP/1.1
//! up to six, and only the first request of all finds out which of the two it is.

use std::collections::HashMap;
use std::sync::mpsc::RecvTimeoutError;
use std::sync::{Arc, Condvar, LazyLock, Mutex};
use std::time::{Duration, Instant};

use crate::dial::{self, Line, Side};
use crate::fetch::{Failure, Job, Stage, Why};
use crate::h2::Link;
use crate::lock;

/// Requests at a time to one website with HTTP/1.1, as in browsers.
const EACH: usize = 6;
/// Connections with HTTP/2 that are kept, and websites that are remembered.
const LINKS: usize = 12;
const DOORS: usize = 300;
/// A connection that was opened ahead and is not used is given up after this time.
const PARKED: Duration = Duration::from_secs(10);

/// Host, port, TLS, and where it may lead: a connection to this computer or the local network must not serve a request that has to
/// stay away from them, nor the other way round.
#[derive(Clone, PartialEq, Eq, Hash, Debug)]
pub struct Place {
    pub host: String,
    pub port: u16,
    pub tls: bool,
    pub side: Side,
    /// Whose request it is. Two users have nothing in common, or a website could tell that both are here: no connection, no ticket.
    pub user: u32,
}

#[derive(Default)]
enum Kind {
    #[default]
    Unknown,
    /// Somebody is finding out.
    Opening,
    One,
    Two(Arc<Link>),
}

#[derive(Default)]
struct Door {
    kind: Kind,
    /// Requests with HTTP/1.1 on their way.
    busy: usize,
    /// Opened, but not used yet.
    parked: Vec<(Opened, Instant)>,
    /// How often somebody tried to open it, and why that failed the last time.
    tries: u64,
    lost: Option<Failure>,
    used: Option<Instant>,
    /// The server wants no HTTP/2 for some of its answers.
    only_one: bool,
}

pub struct Opened {
    pub line: Line,
    pub local: bool,
}

pub enum Way {
    One(Slot),
    Two(Arc<Link>),
}

static ALL: LazyLock<Mutex<HashMap<Place, Door>>> = LazyLock::new(Mutex::default);
static NEWS: Condvar = Condvar::new();

/// A place among the requests with HTTP/1.1, given back at the end.
pub struct Slot(Place);

impl Drop for Slot {
    fn drop(&mut self) {
        if let Some(d) = lock(&ALL).get_mut(&self.0) {
            d.busy = d.busy.saturating_sub(1);
        }
        NEWS.notify_all();
    }
}

/// Those who wait look again, because a request was given up.
pub fn look_again() {
    NEWS.notify_all();
}

/// Waits for a way to the website and opens a connection when it takes one.
pub fn way(place: &Place, job: &Job) -> Result<Way, Failure> {
    let mut all = lock(&ALL);
    if all.len() >= DOORS && !all.contains_key(place) {
        all.retain(|_, d| d.busy > 0 || matches!(d.kind, Kind::Opening) || matches!(&d.kind, Kind::Two(l) if l.is_open()));
    }
    let mut seen = None;
    loop {
        job.still_wanted()?;
        let d = all.entry(place.clone()).or_default();
        d.used = Some(Instant::now());
        match &d.kind {
            // Without TLS there is nothing to agree on.
            Kind::Unknown if !place.tls => d.kind = Kind::One,
            Kind::Unknown => {
                // All who waited for the same try share what came of it. Otherwise each would wait for a dead server in turn.
                if seen.is_some_and(|n| n != d.tries) && let Some(f) = &d.lost {
                    return Err(f.clone());
                }
                d.kind = Kind::Opening;
                let two = !d.only_one;
                drop(all);
                // A panic must not leave the door shut for ever.
                let mut mine = Trying(place, None);
                let got = open(place, two, job);
                all = lock(&ALL);
                let d = all.entry(place.clone()).or_default();
                d.tries += 1;
                mine.1 = Some(());
                (d.kind, d.lost) = match got {
                    Ok((o, true)) => match Link::start(o.line, o.local) {
                        Ok(l) => (Kind::Two(l), None),
                        Err(f) => (Kind::Unknown, Some(f)),
                    },
                    Ok((o, false)) => {
                        d.parked.push((o, Instant::now()));
                        (Kind::One, None)
                    }
                    // Given up: that says nothing about the website.
                    Err(f) if job.still_wanted().is_err() => {
                        d.kind = Kind::Unknown;
                        d.lost = None;
                        NEWS.notify_all();
                        return Err(f);
                    }
                    Err(f) => (Kind::Unknown, Some(f)),
                };
                NEWS.notify_all();
                if let Some(f) = &d.lost {
                    return Err(f.clone());
                }
                tidy(&mut all);
            }
            Kind::Two(l) if l.is_open() => return Ok(Way::Two(l.clone())),
            Kind::Two(_) => (d.kind, d.lost) = (Kind::Unknown, None),
            Kind::One if d.busy < EACH => {
                d.busy += 1;
                return Ok(Way::One(Slot(place.clone())));
            }
            Kind::One | Kind::Opening => {
                seen.get_or_insert(d.tries);
                job.at(Stage::Turn);
                all = NEWS.wait_timeout(all, job.left().min(Duration::from_millis(500))).unwrap_or_else(|e| e.into_inner()).0;
            }
        }
    }
}

/// A new connection, whatever there is already. With HTTP/2 the next requests take it, too, and the old one ends when it has nothing to do.
pub fn fresh(place: &Place, job: &Job) -> Result<Way, Failure> {
    let two = lock(&ALL).get(place).is_none_or(|d| !d.only_one);
    let (o, two) = open(place, two, job)?;
    if two {
        let link = Link::start(o.line, o.local)?;
        let old = std::mem::replace(&mut lock(&ALL).entry(place.clone()).or_default().kind, Kind::Two(link.clone()));
        if let Kind::Two(l) = old {
            l.close();
        }
        NEWS.notify_all();
        return Ok(Way::Two(link));
    }
    let mut all = lock(&ALL);
    let d = all.entry(place.clone()).or_default();
    d.parked.push((o, Instant::now()));
    d.busy += 1;
    Ok(Way::One(Slot(place.clone())))
}

struct Trying<'a>(&'a Place, Option<()>);

impl Drop for Trying<'_> {
    fn drop(&mut self) {
        if self.1.is_none() {
            if let Some(d) = lock(&ALL).get_mut(self.0) {
                d.kind = Kind::Unknown;
            }
            NEWS.notify_all();
        }
    }
}

/// Too many connections: the one that rested longest goes.
fn tidy(all: &mut HashMap<Place, Door>) {
    let mut open: Vec<_> = all.values().filter_map(|d| if let Kind::Two(l) = &d.kind { (l.is_open()).then(|| (d.used, l.clone())) } else { None }).collect();
    open.sort_by_key(|o| o.0);
    let much = open.len().saturating_sub(LINKS);
    for (_, l) in open.into_iter().filter(|o| o.1.is_idle()).take(much) {
        l.close();
    }
    for d in all.values_mut() {
        d.parked.retain(|p| p.1.elapsed() < PARKED);
    }
}

/// The server answers this one only with HTTP/1.1.
pub fn only_one(place: &Place) {
    if let Some(d) = lock(&ALL).get_mut(place) {
        (d.only_one, d.kind) = (true, Kind::Unknown);
    }
}

/// A connection for HTTP/1.1: one that was opened ahead, or a new one.
pub fn take(place: &Place, job: &Job) -> Result<Opened, Failure> {
    loop {
        let parked = lock(&ALL).get_mut(place).and_then(|d| d.parked.pop());
        match parked {
            Some((mut o, since)) => {
                if since.elapsed() < PARKED && o.line.is_open() {
                    return Ok(o);
                }
            }
            None => return open(place, false, job).map(|o| o.0),
        }
    }
}

/// The first try to open a connection may take so long, the second twice that, and the third all the time there is. After bytes
/// were lost, the system waits longer and longer before it sends them again: a new connection is there sooner than an old one that
/// may never come back.
const SHORT: Duration = Duration::from_secs(3);

fn patient<T>(end: Instant, mut each: impl FnMut(usize, Instant) -> Result<T, Failure>) -> Result<T, Failure> {
    for n in 0..2 {
        let until = Instant::now() + SHORT * (n as u32 + 1);
        if until >= end {
            break;
        }
        match each(n, until) {
            Err(f) if f.why == Why::Late && Instant::now() < end => {}
            other => return other,
        }
    }
    each(2, end)
}

/// For questions to the system that cannot be interrupted: the address of a name, and whether a certificate is good. Each is asked in
/// a thread of its own, so that one that is stuck costs a new try and not the whole time. That thread ends when the system answers.
fn apart<T: Send + 'static>(until: Instant, ask: impl FnOnce() -> Result<T, Failure> + Send + 'static) -> Result<T, Failure> {
    let (tell, news) = std::sync::mpsc::sync_channel(1);
    let run = move || drop(tell.send(ask()));
    std::thread::Builder::new().name("owl-ask".into()).stack_size(512 << 10).spawn(run).map_err(|e| Failure::of(Why::Broken, &e.to_string()))?;
    news.recv_timeout(until.saturating_duration_since(Instant::now())).unwrap_or_else(|e| Err(match e {
        RecvTimeoutError::Timeout => Failure::of(Why::Late, "no answer in time"),
        RecvTimeoutError::Disconnected => Failure::of(Why::Broken, "a thread ended too early"),
    }))
}

/// `true`: it speaks HTTP/2.
fn open(place: &Place, two: bool, job: &Job) -> Result<(Opened, bool), Failure> {
    job.note("name", &place.host);
    job.at(Stage::Name);
    let (addrs, local) = patient(job.until(), |_, until| {
        let p = place.clone();
        apart(until, move || dial::look_up(&p.host, p.port, p.side))
    })?;
    job.still_wanted()?;
    job.note("named", "");
    let (line, two) = patient(job.until(), |n, until| {
        // The next time with another address first.
        let mut addrs = addrs.clone();
        let len = addrs.len();
        addrs.rotate_left(n % len);
        job.at(Stage::Connecting);
        let socket = dial::dial(&addrs, until)?;
        job.note("tcp", "");
        job.watch(&socket)?;
        if !place.tls {
            return Ok((Line::Plain(socket), false));
        }
        job.at(Stage::Greeting);
        let (host, user) = (place.host.clone(), place.user);
        apart(until, move || dial::secure(socket, &host, user, two, until))
    })?;
    job.note("tls", if two { "h2" } else { "" });
    job.at(Stage::Answer);
    job.still_wanted()?;
    Ok((Opened { line, local }, two))
}

/// A connection for a WebSocket, which nobody else can use after that.
pub fn alone(place: &Place, job: &Job) -> Result<Opened, Failure> {
    open(place, false, job).map(|o| o.0)
}

/// Opens a connection before anybody needs it. Does nothing when there is one.
pub fn ahead(place: &Place, job: &Job) {
    let is_new = lock(&ALL).get(place).is_none_or(|d| match &d.kind {
        Kind::Unknown => true,
        Kind::Two(l) => !l.is_open(),
        _ => false,
    });
    // For HTTP/1.1 it waits in `parked` for the first who needs it.
    if is_new && place.tls {
        let _ = way(place, job);
    }
}

impl Failure {
    pub fn given_up() -> Failure {
        Failure::of(Why::Late, "given up")
    }
}

#[cfg(test)]
#[test]
fn a_question_that_is_stuck_is_asked_again() {
    // The first time the system says nothing for a long time, as when a server for names is gone.
    let begun = Instant::now();
    let r = patient(begun + Duration::from_secs(20), |n, until| apart(until, move || {
        std::thread::sleep(Duration::from_secs(if n == 0 { 15 } else { 0 }));
        Ok(n)
    }));
    assert_eq!(r.unwrap(), 1);
    assert!((3..5).contains(&begun.elapsed().as_secs()));
    // A thread that panics is a failure at once, not a wait.
    let r: Result<(), _> = apart(Instant::now() + Duration::from_secs(9), || panic!("on purpose"));
    assert!(r.unwrap_err().why == Why::Broken && begun.elapsed() < Duration::from_secs(5));
}

#[cfg(test)]
#[test]
fn a_connection_that_is_stuck_is_opened_again() {
    use std::io::{Read, Write};
    // Takes the first connection and never says a word on it, as when its bytes are lost.
    let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let a = l.local_addr().unwrap();
    std::thread::spawn(move || {
        let _first = l.accept().unwrap();
        let mut s = l.accept().unwrap().0;
        s.write_all(b"x").unwrap();
        std::thread::sleep(Duration::from_secs(1));
    });
    let begun = Instant::now();
    let hear = |_, until: Instant| {
        let mut s = dial::dial(&[a], until)?;
        s.set_read_timeout(Some(until.saturating_duration_since(Instant::now()))).unwrap();
        s.read(&mut [0]).map_err(|e| Failure::from_io(&e))
    };
    assert_eq!(patient(begun + Duration::from_secs(20), hear).unwrap(), 1);
    assert!((3..5).contains(&begun.elapsed().as_secs()));
    // Other failures count at once, and the time of the request is never stretched.
    let mut tries = 0;
    let r: Result<(), _> = patient(Instant::now() + Duration::from_secs(20), |_, _| { tries += 1; Err(Failure::of(Why::Tls, "")) });
    assert!(r.is_err() && tries == 1);
    let end = Instant::now() + Duration::from_secs(2);
    let r: Result<(), _> = patient(end, |n, until| { assert!(n == 2 && until == end); Err(Failure::of(Why::Late, "")) });
    assert!(r.is_err());
}
