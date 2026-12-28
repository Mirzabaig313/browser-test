//! Everything of owl-engine that touches the network, behind a few C functions.
//!
//! The caller never gets a pointer. A request has a number, and a wrong or old number finds nothing.
//! Memory of the caller is read or written only while a function runs.

mod dial;
mod doors;
mod fetch;
mod files;
mod flow;
mod h2;
mod odd;
mod one;
mod slow;
mod system;
mod unpack;
mod watch;
mod ws;

use std::collections::HashMap;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use dial::Side;
use fetch::{Job, Wanted};

#[derive(Default)]
struct Jobs {
    last: u64,
    open: HashMap<u64, Thing>,
}

/// What has a number.
#[derive(Clone)]
enum Thing {
    Job(Arc<Job>),
    Flow(Arc<flow::Flow>),
    Talk(Arc<flow::Talk>),
}

static JOBS: LazyLock<Mutex<Jobs>> = LazyLock::new(Mutex::default);

/// A lock that a panic left behind is still good: every change under a lock here is a single step.
pub(crate) fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

fn thing(number: u64) -> Option<Thing> {
    lock(&JOBS).open.get(&number).cloned()
}

fn find(job: u64) -> Option<Arc<Job>> {
    if let Some(Thing::Job(j)) = thing(job) { Some(j) } else { None }
}

/// A panic must not run into Blood. It becomes `otherwise`.
fn guarded<T>(otherwise: T, f: impl FnOnce() -> T) -> T {
    catch_unwind(AssertUnwindSafe(f)).unwrap_or(otherwise)
}

/// Bytes of the caller. `None` for a length without a place, or one that no memory can have.
///
/// # Safety
/// `at` must be null or point to `len` bytes that stay readable and unchanged for `'a`.
unsafe fn bytes<'a>(at: *const u8, len: usize) -> Option<&'a [u8]> {
    if len == 0 {
        return Some(&[]);
    }
    if at.is_null() || len > isize::MAX as usize {
        return None;
    }
    // SAFETY: not null and not too long, as just checked; the caller vouches for the rest.
    Some(unsafe { std::slice::from_raw_parts(at, len) })
}

/// A line for the timeline of a page: ms since the first one, which request, what happened.
#[cfg(feature = "for-tests")]
pub(crate) fn trace(number: u64, what: &str, more: &str) {
    static BEGUN: LazyLock<std::time::Instant> = LazyLock::new(std::time::Instant::now);
    eprintln!("T {:.1} {number} {what} {more}", BEGUN.elapsed().as_secs_f64() * 1000.0);
}

/// Two ends with which one thread wakes another that waits for a socket. Ringing after the other one has gone must do nothing: a
/// program in Rust ignores the signal of macOS for that, but one in Blood would end.
fn bell() -> std::io::Result<(std::os::unix::net::UnixStream, std::os::unix::net::UnixStream)> {
    let (a, b) = std::os::unix::net::UnixStream::pair()?;
    for s in [&a, &b] {
        s.set_nonblocking(true)?;
        #[cfg(target_vendor = "apple")]
        {
            use std::os::fd::AsRawFd;
            let on: libc::c_int = 1;
            // SAFETY: a socket of ours, and a number that lives until the call returns, with its size.
            if unsafe { libc::setsockopt(s.as_raw_fd(), libc::SOL_SOCKET, libc::SO_NOSIGPIPE, (&raw const on).cast(), size_of::<libc::c_int>() as u32) } != 0 {
                return Err(std::io::Error::last_os_error());
            }
        }
    }
    Ok((a, b))
}

#[cfg(all(test, target_vendor = "apple"))]
#[test]
fn a_bell_for_nobody() {
    use std::io::Write;
    // As in a program that does not ignore the signal.
    // SAFETY: the usual way of the system for this signal, in a child that does nothing else.
    let pid = unsafe { libc::fork() };
    if pid == 0 {
        // SAFETY: only calls that a child may make.
        unsafe { libc::signal(libc::SIGPIPE, libc::SIG_DFL) };
        let gone = bell().is_ok_and(|(mut a, b)| { drop(b); a.write(&[1]).is_err() });
        unsafe { libc::_exit(if gone { 0 } else { 1 }) };
    }
    let mut how = 0;
    // SAFETY: waits for the child from above.
    unsafe { libc::waitpid(pid, &mut how, 0) };
    assert_eq!(how, 0);
}

/// Keeps a request and gives it a number.
fn keep(job: Option<Arc<Job>>) -> u64 {
    number(job.map(Thing::Job))
}

fn number(job: Option<Thing>) -> u64 {
    let Some(job) = job else { return 0 };
    let mut jobs = lock(&JOBS);
    jobs.last += 1;
    let number = jobs.last;
    jobs.open.insert(number, job);
    number
}

/// Begins a request and returns its number, or 0 when it cannot be sent as it is.
///
/// `head` has a line `Name: value` for each header, ended by a line feed. `first` is how long the headers of the
/// answer may take and `total` how long everything may, both in milliseconds.
///
/// # Safety
/// Each pointer must be null or point to as many readable bytes as the length after it says, until this returns.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_start(
    url: *const u8,
    url_len: usize,
    head: *const u8,
    head_len: usize,
    body: *const u8,
    body_len: usize,
    post: bool,
    refuse_local: bool,
    max_body: u64,
    first: u64,
    total: u64,
) -> u64 {
    guarded(0, || {
        // SAFETY: the caller vouches for these three; they are copied before this function returns.
        let (url, head, body) = unsafe { (bytes(url, url_len), bytes(head, head_len), bytes(body, body_len)) };
        let (Some(url), Some(head), Some(body)) = (url, head, body) else { return 0 };
        keep(fetch::start(Wanted {
            url,
            method: if post { "POST" } else { "GET" },
            head,
            body: post.then_some(body),
            side: Side::without_local(refuse_local),
            max_body,
            first: Duration::from_millis(first),
            total: Duration::from_millis(total),
        }))
    })
}

/// The same with any method: GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS or one of the server's own. `with_body`: a body goes along,
/// even an empty one.
///
/// # Safety
/// As for `owl_wire_start`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_ask(
    method: *const u8,
    method_len: usize,
    url: *const u8,
    url_len: usize,
    head: *const u8,
    head_len: usize,
    body: *const u8,
    body_len: usize,
    with_body: bool,
    refuse_local: bool,
    max_body: u64,
    first: u64,
    total: u64,
) -> u64 {
    guarded(0, || {
        // SAFETY: the caller vouches for these four; they are copied before this function returns.
        let all = unsafe { (bytes(method, method_len), bytes(url, url_len), bytes(head, head_len), bytes(body, body_len)) };
        let (Some(method), Some(url), Some(head), Some(body)) = all else { return 0 };
        let Ok(method) = std::str::from_utf8(method) else { return 0 };
        let (first, total) = (Duration::from_millis(first), Duration::from_millis(total));
        keep(fetch::start(Wanted { url, method, head, body: with_body.then_some(body), side: Side::without_local(refuse_local), max_body, first, total }))
    })
}

/// Opens a connection to a website that will be needed soon. Nothing is told back. `side`: 0 it may lead anywhere, 1 only to the internet,
/// 2 only to this computer and the local network.
///
/// # Safety
/// `url` must be null or point to `url_len` readable bytes, until this returns.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_ahead(url: *const u8, url_len: usize, side: u32) {
    guarded((), || {
        // SAFETY: the caller vouches for it, and it is copied before this function returns.
        if let Some(url) = unsafe { bytes(url, url_len) } {
            fetch::ahead(url, Side::of(side));
        }
    })
}

/// Waits at most `ms` milliseconds for the whole answer. 0: not yet. Above 0: the status of the answer. Below 0: why nothing came,
/// see `Why`. When the time of the request is up, it is stopped here and the answer is `Why::Late`.
#[unsafe(no_mangle)]
pub extern "C" fn owl_wire_wait(job: u64, ms: u64) -> i32 {
    guarded(fetch::Why::Broken as i32, || match find(job) {
        Some(j) => j.wait(Duration::from_millis(ms)),
        None => fetch::Why::Broken as i32,
    })
}

/// Bytes of a part of the answer: 0 the headers as lines, 1 the body, 2 a failure in words.
/// 3 is no part but a yes or no: 1 when the answer came from this computer or the local network.
#[unsafe(no_mangle)]
pub extern "C" fn owl_wire_size(job: u64, part: u32) -> u64 {
    guarded(0, || {
        match thing(job) {
            Some(Thing::Job(j)) => if part == 3 { j.is_local().into() } else { j.size(part) as u64 },
            Some(Thing::Flow(f)) => f.number(part),
            Some(Thing::Talk(t)) => t.number(part),
            None => 0,
        }
    })
}

/// Copies a part into memory of the caller and forgets it. `len` must be exactly its size, or nothing is copied.
/// Returns the bytes copied.
///
/// # Safety
/// `to` must be null or point to `len` bytes that may be written and that nobody else uses until this returns.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_take(job: u64, part: u32, to: *mut u8, len: usize) -> u64 {
    guarded(0, || {
        if to.is_null() || len == 0 {
            return 0;
        }
        let from = match thing(job) {
            Some(Thing::Job(j)) if len == j.size(part) => j.take(part),
            Some(Thing::Flow(f)) => f.part(part),
            Some(Thing::Talk(t)) => t.part(part),
            _ => return 0,
        };
        if from.len() != len {
            return 0;
        }
        // SAFETY: both have `len` bytes: `from` by the check above, `to` by the word of the caller.
        // `from` is memory of our own, so they cannot overlap.
        unsafe { std::ptr::copy_nonoverlapping(from.as_ptr(), to, len) };
        len as u64
    })
}

/// Forgets a request. One that still runs is stopped and its connection closed.
#[unsafe(no_mangle)]
pub extern "C" fn owl_wire_end(job: u64) {
    guarded((), || {
        let gone = lock(&JOBS).open.remove(&job);
        match gone {
            Some(Thing::Job(j)) => j.stop(),
            Some(Thing::Flow(f)) => f.stop(),
            Some(Thing::Talk(t)) => t.stop(),
            None => {}
        }
    })
}

// ---- For a caller with a single thread

/// Whose requests begin now.
static USER: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

pub(crate) fn user() -> u32 {
    USER.load(std::sync::atomic::Ordering::Relaxed)
}

/// All that begins from now on is for this user: it takes no connection and no ticket for a greeting that another one has used.
#[unsafe(no_mangle)]
pub extern "C" fn owl_wire_user(number: u32) {
    USER.store(number, std::sync::atomic::Ordering::Relaxed);
}

/// From now on the program ends when it and the one that started it take more than `mb` MB, or when that one is gone.
#[unsafe(no_mangle)]
pub extern "C" fn owl_wire_watch(mb: u64) {
    guarded((), || watch::begin(mb.saturating_mul(1 << 20)))
}

/// When nothing of the answer is there after `ms`, this is asked for once more on a new connection. Only for a GET.
#[unsafe(no_mangle)]
pub extern "C" fn owl_wire_twice(job: u64, ms: u64) {
    guarded((), || {
        if let Some(Thing::Flow(f)) = thing(job) {
            f.ask_twice(Duration::from_millis(ms));
        }
    });
}

/// Copies what is known of requests that took more than 5 s: those that ended in the last `ms`, and those that still run. A line for each, in
/// as much of `to` as they need. Returns the bytes copied.
///
/// # Safety
/// As for `owl_wire_take`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_slow(ms: u64, to: *mut u8, len: usize) -> u64 {
    guarded(0, || {
        if to.is_null() {
            return 0;
        }
        let open: Vec<_> = lock(&JOBS).open.values().cloned().collect();
        let mut all: Vec<_> = open.iter().filter_map(|t| match t {
            Thing::Job(j) => j.slow(),
            Thing::Flow(f) => f.slow(),
            Thing::Talk(_) => None,
        }).collect();
        // After those that run: one that ends just now is told twice and not left out.
        all.extend(slow::kept(Duration::from_millis(ms)));
        let text = all.join("\n");
        let n = text.len().min(len);
        // SAFETY: `n` is no more than either has: `text` by its length, `to` by the word of the caller. `text` is memory of our own.
        unsafe { std::ptr::copy_nonoverlapping(text.as_ptr(), to, n) };
        n as u64
    })
}

/// A descriptor to wait for: it can be read when an answer or a WebSocket has something new. Only for waiting, never to be read or closed.
#[unsafe(no_mangle)]
pub extern "C" fn owl_wire_bell() -> i32 {
    guarded(-1, flow::bell)
}

/// To be called when the bell rang, before looking what there is.
#[unsafe(no_mangle)]
pub extern "C" fn owl_wire_heard() {
    guarded((), flow::heard);
}

/// As `owl_wire_ask`, but the answer is taken piece by piece, unpacked, with `owl_wire_state` and `owl_wire_read`. `max_plain` bytes when
/// it is unpacked. The headers and a failure in words come through `owl_wire_take`. When the whole body, as it came, is not longer than `keep`,
/// it is there at the end as part 1, for a cache. `side` as for `owl_wire_ahead`.
///
/// # Safety
/// As for `owl_wire_start`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_flow(
    method: *const u8,
    method_len: usize,
    url: *const u8,
    url_len: usize,
    head: *const u8,
    head_len: usize,
    body: *const u8,
    body_len: usize,
    with_body: bool,
    side: u32,
    max_body: u64,
    max_plain: u64,
    keep: u64,
    first: u64,
    total: u64,
) -> u64 {
    guarded(0, || {
        // SAFETY: the caller vouches for these four; they are copied before this function returns.
        let all = unsafe { (bytes(method, method_len), bytes(url, url_len), bytes(head, head_len), bytes(body, body_len)) };
        let (Some(method), Some(url), Some(head), Some(body)) = all else { return 0 };
        let Ok(method) = std::str::from_utf8(method) else { return 0 };
        number(flow::Flow::start(flow::wanted(url, method, head, with_body.then_some(body), Side::of(side), max_body, first, total), max_plain, keep as usize).map(Thing::Flow))
    })
}

/// Unpacks bytes that `owl_wire_flow` kept. `how` is the header `Content-Encoding`. It is read like an answer, with the status 200.
///
/// # Safety
/// As for `owl_wire_start`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_unpack(how: *const u8, how_len: usize, packed: *const u8, packed_len: usize, max_plain: u64) -> u64 {
    guarded(0, || {
        // SAFETY: the caller vouches for these two; they are copied before this function returns.
        let all = unsafe { (bytes(how, how_len), bytes(packed, packed_len)) };
        let (Some(how), Some(packed)) = all else { return 0 };
        number(flow::Flow::again(String::from_utf8_lossy(how).into_owned(), packed.to_vec(), max_plain).map(Thing::Flow))
    })
}

/// 0: no headers yet. Above 0: the status. Below 0: it failed, see `Why`, also when the body broke off.
#[unsafe(no_mangle)]
pub extern "C" fn owl_wire_state(flow: u64) -> i32 {
    let none = fetch::Why::Broken as i32;
    guarded(none, || if let Some(Thing::Flow(f)) = thing(flow) { f.state() } else { none })
}

/// Copies what has come of the body, at most `len` bytes. 0: nothing now. -1: that was all. -2: it failed.
///
/// # Safety
/// As for `owl_wire_take`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_read(flow: u64, to: *mut u8, len: usize) -> i64 {
    guarded(-2, || {
        let Some(Thing::Flow(f)) = thing(flow) else { return -2 };
        if to.is_null() || len == 0 || len > isize::MAX as usize {
            return 0;
        }
        // SAFETY: the caller vouches that these bytes may be written and that nobody else uses them now.
        f.read(unsafe { std::slice::from_raw_parts_mut(to, len) })
    })
}

/// Opens a WebSocket. The address begins with `http` or `https` in place of `ws` and `wss`. `protocols` are divided by commas.
/// `side` as for `owl_wire_ahead`.
///
/// # Safety
/// As for `owl_wire_start`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_socket(url: *const u8, url_len: usize, head: *const u8, head_len: usize, protocols: *const u8, protocols_len: usize, side: u32) -> u64 {
    guarded(0, || {
        // SAFETY: the caller vouches for these three; they are copied before this function returns.
        let all = unsafe { (bytes(url, url_len), bytes(head, head_len), bytes(protocols, protocols_len)) };
        let (Some(url), Some(head), Some(protocols)) = all else { return 0 };
        let text = |b| std::str::from_utf8(b).ok();
        let (Some(url), Some(head), Some(protocols)) = (text(url), text(head), text(protocols)) else { return 0 };
        let protocols: Vec<String> = protocols.split(',').filter(|p| !p.is_empty()).map(String::from).collect();
        number(flow::Talk::open(url, head, &protocols, Side::of(side)).map(Thing::Talk))
    })
}

/// Goes on to the next thing that a WebSocket has to tell. 0: nothing now. 1: open, 2: text, 3: bytes, 4: something went out, 5: closed, the
/// last one. `owl_wire_size` and `owl_wire_take` have the parts of it: 0 the headers, 1 the message, 2 a failure in words, 7 the reason of
/// the server; and as numbers 3 whether it leads to this computer or the local network, 4 the code of the goodbye, 5 whether both said it, 6 the bytes that went out.
#[unsafe(no_mangle)]
pub extern "C" fn owl_wire_next(socket: u64) -> i32 {
    guarded(0, || if let Some(Thing::Talk(t)) = thing(socket) { t.next() } else { 0 })
}

/// Sends a message. `false`: too much waits already, or it is said to be text and is none.
///
/// # Safety
/// As for `owl_wire_start`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_say(socket: u64, text: bool, body: *const u8, body_len: usize) -> bool {
    guarded(false, || {
        // SAFETY: the caller vouches for it, and it is copied before this function returns.
        let Some(body) = (unsafe { bytes(body, body_len) }) else { return false };
        if let Some(Thing::Talk(t)) = thing(socket) { t.say(text, body) } else { false }
    })
}

/// Says goodbye, with a code or with 0 for none.
///
/// # Safety
/// As for `owl_wire_start`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_hang_up(socket: u64, code: u32, reason: *const u8, reason_len: usize) {
    guarded((), || {
        // SAFETY: the caller vouches for it, and it is copied before this function returns.
        let reason = unsafe { bytes(reason, reason_len) }.unwrap_or(&[]);
        if let Some(Thing::Talk(t)) = thing(socket) {
            t.close(u16::try_from(code).unwrap_or(0), std::str::from_utf8(reason).unwrap_or(""));
        }
    });
}

/// For the timeline of a page: `OWL_WIRE_TRACE=1`, only in builds for tests. Otherwise it does nothing.
///
/// # Safety
/// As for `owl_wire_start`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_note(what: *const u8, what_len: usize, more: *const u8, more_len: usize) {
    guarded((), || {
        // SAFETY: the caller vouches for these two.
        let all = unsafe { (bytes(what, what_len), bytes(more, more_len)) };
        #[cfg(feature = "for-tests")]
        if let (Some(what), Some(more)) = all && std::env::var_os("OWL_WIRE_TRACE").is_some() {
            trace(0, &String::from_utf8_lossy(what), &String::from_utf8_lossy(more));
        }
        let _ = all;
    });
}

// ---- Files

/// Copies what went well or wrong into `to`. Its length; below nothing when it went wrong.
///
/// # Safety
/// As for `owl_wire_take`.
unsafe fn tell(how: Result<String, String>, to: *mut u8, len: usize) -> i64 {
    let (text, sign) = match &how {
        Ok(t) => (t, 1),
        Err(t) => (t, -1),
    };
    let n = if to.is_null() { 0 } else { text.len().min(len) };
    if n > 0 {
        // SAFETY: `n` is no more than either has: `text` by its length, `to` by the word of the caller. `text` is memory of our own.
        unsafe { std::ptr::copy_nonoverlapping(text.as_ptr(), to, n) };
    }
    n as i64 * sign
}

/// Allows the one folder for files. 0, or below nothing with why not in `to`.
///
/// # Safety
/// As for `owl_wire_start` and `owl_wire_take`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_folder(path: *const u8, path_len: usize, to: *mut u8, len: usize) -> i64 {
    guarded(-1, || {
        // SAFETY: the caller vouches for both.
        unsafe {
            let how = bytes(path, path_len).and_then(|p| std::str::from_utf8(p).ok()).map_or(Err("this is no path".into()), |p| files::allow(p.as_ref()));
            tell(how.map(|()| String::new()), to, len)
        }
    })
}

/// Writes `data` as `name` into the folder that is allowed. Its path in `to`, or below nothing and why not. `only_ask`: it only says
/// whether that name can be had.
///
/// # Safety
/// As for `owl_wire_start` and `owl_wire_take`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_save(name: *const u8, name_len: usize, data: *const u8, data_len: usize, only_ask: bool, replace: bool, to: *mut u8, len: usize) -> i64 {
    guarded(-1, || {
        // SAFETY: the caller vouches for all three.
        unsafe {
            let how = match (bytes(name, name_len).and_then(|n| std::str::from_utf8(n).ok()), bytes(data, data_len)) {
                (Some(n), _) if only_ask => files::check(n, replace).map(|()| String::new()),
                (Some(n), Some(d)) => files::save(n, d, replace),
                _ => Err("this is no name for a file".into()),
            };
            tell(how, to, len)
        }
    })
}

/// What the program sets for itself at its start, before it has other threads.
#[unsafe(no_mangle)]
pub extern "C" fn owl_wire_settle() {
    guarded((), system::settle);
}

/// Three numbers in `to`: memory of a process now and at most, in bytes, and its time of the processor in milliseconds. All 0 when it is over.
///
/// # Safety
/// `to` must be null or have room for three numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_usage(pid: i32, to: *mut u64) {
    let u = guarded(system::Usage::default(), || system::usage(pid));
    if !to.is_null() {
        // SAFETY: the caller vouches for the room.
        unsafe { std::slice::from_raw_parts_mut(to, 3) }.copy_from_slice(&[u.now, u.most, u.ms]);
    }
}

/// A place of the system in `to`, and its length. `which`: 0 the program that runs here, 1 the same if its file still lies there, 2 the folder
/// for caches of this person. 0 when it is not known, or no text.
///
/// # Safety
/// As for `owl_wire_take`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_place(which: u32, to: *mut u8, len: usize) -> i64 {
    guarded(0, || {
        let at = match which {
            0 => system::own_path(),
            1 => system::own_file(),
            _ => system::caches(),
        };
        let text = at.and_then(|p| p.into_os_string().into_string().ok()).filter(|t| t.len() <= len).unwrap_or_default();
        // SAFETY: the caller vouches for it.
        unsafe { tell(Ok(text), to, len) }
    })
}

/// Removes a folder with all that is in it, and follows no link.
///
/// # Safety
/// As for `owl_wire_start`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_remove(path: *const u8, len: usize) -> bool {
    // SAFETY: the caller vouches for it.
    guarded(false, || unsafe { bytes(path, len) }.and_then(|p| std::str::from_utf8(p).ok()).is_some_and(|p| p.starts_with('/') && system::remove(p.as_ref())))
}

/// Starts a page process on Linux. `args` and `env`: each text ends with a zero, and the first one is the program. It reads from `from` and
/// writes to `to`. `third` and `fourth`: files that it has besides, or -1. Its number, or below nothing the error of the system. Only for the first thread: see `system/linux.rs`.
///
/// # Safety
/// As for `owl_wire_start`, and the files must be open.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_begin(args: *const u8, args_len: usize, env: *const u8, env_len: usize, from: i32, to: i32, third: i32, fourth: i32) -> i32 {
    guarded(-libc::EINVAL, || {
        // SAFETY: the caller vouches for both.
        let (args, env) = unsafe { (bytes(args, args_len), bytes(env, env_len)) };
        let list = |b: Option<&'static [u8]>| -> Option<Vec<&'static str>> { std::str::from_utf8(b?).ok().map(|t| t.split_terminator('\0').collect()) };
        let (Some(args), Some(env)) = (list(args), list(env)) else { return -libc::EINVAL };
        let Some((program, args)) = args.split_first() else { return -libc::EINVAL };
        system::start(program, args, &env, from, to, (third >= 0 && fourth >= 0).then_some([third, fourth])).unwrap_or_else(|e| -e.raw_os_error().unwrap_or(libc::EINVAL))
    })
}

/// On Linux: what a page and the process of the graphics card share, see `system/linux.rs`. `room` gets three files that the caller closes: the
/// memory, the page's end of the socket, the card's.
///
/// # Safety
/// `room` has room for three numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_wire_line(room: *mut i32) -> bool {
    guarded(false, || {
        let Ok(files) = system::line() else { return false };
        for (i, f) in files.into_iter().enumerate() {
            // SAFETY: the caller vouches for it.
            unsafe { room.add(i).write(std::os::fd::IntoRawFd::into_raw_fd(f)) };
        }
        true
    })
}

#[cfg(test)]
mod flow_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod h2_tests;
