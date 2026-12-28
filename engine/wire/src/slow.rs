//! What is remembered of a request, so that one that took very long explains itself afterwards. Nobody has to watch for that.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use crate::fetch::Job;
use crate::lock;

/// From here on a request is slow, and so many of them are kept.
const SLOW: Duration = Duration::from_secs(5);
const KEPT: usize = 8;
/// Letters of an address.
const LONG: usize = 200;

/// Moments in ms since the request began, and one more, so that 0 is never.
#[derive(Default)]
pub struct Life {
    /// 1: HTTP/1.1, 2: HTTP/2.
    pub version: AtomicU64,
    /// The connection had carried something before.
    pub used: AtomicBool,
    sent: AtomicU64,
    /// The last byte of the answer, and of anything on its connection.
    byte: AtomicU64,
    line: AtomicU64,
    ping: AtomicU64,
    pong: AtomicU64,
    /// How it was with the first try, when it was asked for a second time.
    before: Mutex<String>,
}

#[derive(Clone, Copy)]
pub enum What {
    Sent,
    Byte,
    Line,
    Ping,
    Pong,
}

impl Life {
    pub fn now(&self, what: What, begun: Instant) {
        let to = match what {
            What::Sent => &self.sent,
            What::Byte => &self.byte,
            What::Line => &self.line,
            What::Ping => &self.ping,
            What::Pong => &self.pong,
        };
        to.store(begun.elapsed().as_millis() as u64 + 1, Relaxed);
    }

    /// The next try begins.
    pub fn again(&self, begun: Instant) {
        let was = self.words(begun);
        *lock(&self.before) = was;
        for a in [&self.version, &self.sent, &self.byte, &self.line, &self.ping, &self.pong] {
            a.store(0, Relaxed);
        }
    }

    fn words(&self, begun: Instant) -> String {
        let at = |a: &AtomicU64| match a.load(Relaxed) {
            0 => "never".into(),
            n => format!("at {:.1} s", (n - 1) as f64 / 1000.0),
        };
        let mut out = match self.version.load(Relaxed) {
            0 => return format!("no connection after {:.1} s", begun.elapsed().as_secs_f64()),
            n => format!("HTTP/{} on a {} connection, sent {}", if n == 2 { "2" } else { "1.1" }, if self.used.load(Relaxed) { "used" } else { "new" }, at(&self.sent)),
        };
        out += &format!(", last byte of it {}, of the connection {}", at(&self.byte), at(&self.line));
        if self.ping.load(Relaxed) > 0 {
            out += &format!(", ping {}, answered {}", at(&self.ping), at(&self.pong));
        }
        out
    }
}

static ALL: LazyLock<Mutex<VecDeque<(Instant, String)>>> = LazyLock::new(Mutex::default);

/// One line about a request. `how`: how it ended.
pub fn line(job: &Job, came: u64, how: &str) -> String {
    // What comes after `?` can be a secret.
    let u = &job.ask().uri;
    let mut url = format!("{}://{}{}", u.scheme_str().unwrap_or(""), u.authority().map_or("", |a| a.as_str()), u.path());
    if url.len() > LONG {
        url.truncate((0..=LONG).rev().find(|n| url.is_char_boundary(*n)).unwrap_or(0));
        url += "...";
    }
    let life = job.life();
    let before = lock(&life.before).clone();
    let before = if before.is_empty() { before } else { format!("{before}; asked again: ") };
    format!("{url}: {:.1} s, {how}, {came} bytes, {before}{}", job.age().as_secs_f64(), life.words(job.born()))
}

pub fn is_slow(job: &Job) -> bool {
    job.age() >= SLOW
}

/// Keeps what is to be said about a request that has ended.
pub fn keep(job: &Job, came: u64, how: &str) {
    if is_slow(job) {
        let mut all = lock(&ALL);
        if all.len() >= KEPT {
            all.pop_front();
        }
        all.push_back((Instant::now(), line(job, came, how)));
    }
}

/// Says when the system needed long to check a certificate. It may ask other servers for that, and it can only be seen here: from outside it
/// looks as if the website did not answer.
pub fn checked(name: &str, took: Duration) {
    if took >= Duration::from_secs(2) {
        let mut all = lock(&ALL);
        if all.len() >= KEPT {
            all.pop_front();
        }
        all.push_back((Instant::now(), format!("the system took {:.1} s to check the certificate of {}", took.as_secs_f64(), name.get(..LONG).unwrap_or(name))));
    }
}

/// Those that ended in the last `most`.
pub fn kept(most: Duration) -> Vec<String> {
    lock(&ALL).iter().filter(|x| x.0.elapsed() <= most).map(|x| x.1.clone()).collect()
}
