//! The line between the page process and the process of the graphics card (`../../stage/program/card.rs`): one piece of shared memory with a ring
//! in each direction, and a socket that only says whether the other side still lives. Both sides use this file.
//!
//! Neither side believes what lies in the shared memory. Each counts for itself how far it has written and read, looks at every number that the
//! other one wrote before it is used, and copies bytes out once before anybody looks at them.
use std::cell::{Cell, RefCell};
use std::sync::Mutex;
use std::sync::atomic::{AtomicPtr, AtomicU32, AtomicU64, Ordering::SeqCst};
use std::time::{Duration, Instant};

use libc::c_int;
#[cfg(target_os = "linux")]
use libc::c_long;

/// Bytes of each ring. Longer things go through in pieces.
const ROOM: u64 = 1 << 20;
const HEAD: usize = 4096;
const PART: usize = HEAD + 2 * ROOM as usize;
/// The page and the workers that draw each have a line of their own in the shared memory, and on the other side a thread. More workers than that cannot draw.
pub const WORLDS: usize = 9;
/// The size of the shared memory. The keeper makes it so, see `line` in `wire/src/system`. What nobody touches takes no memory.
pub const SIZE: usize = WORLDS * PART;
/// So much may wait before the other side hears of it: a call to the system for each small thing would cost more than the thing.
const PIECE: u64 = 32 << 10;
/// How often it is looked before this side goes to sleep: some 50 microseconds.
const SPINS: u32 = 2000;
/// So long it sleeps at once. Then it looks whether the other side still lives.
const TURN: Duration = Duration::from_millis(100);

pub struct Line {
    at: *mut u8,
    /// 0: the page. 1: the card.
    me: usize,
    wrote: u64,
    told: u64,
    read: u64,
    life: c_int,
    /// Longer than this nobody waits for the other side.
    patience: Option<Duration>,
    dead: bool,
    /// The memory is a part of `KEPT`, and stays.
    kept: bool,
}

/// All lines in one piece, where the system gives no more memory of a file once the process is closed in: on a Mac.
static KEPT: AtomicPtr<u8> = AtomicPtr::new(std::ptr::null_mut());
/// Takes the shared memory for all lines. Whether it worked is told by `kept`.
pub fn keep(shared: c_int) {
    let at = map(shared, SIZE, 0);
    if at != libc::MAP_FAILED.cast() {
        KEPT.store(at, SeqCst);
    }
}
pub fn kept() -> bool {
    !KEPT.load(SeqCst).is_null()
}
/// A piece of the shared memory, or `MAP_FAILED`.
fn map(shared: c_int, n: usize, from: usize) -> *mut u8 {
    // SAFETY: a new piece of memory, for reading and writing, and nothing in it is ever run. Touching it past the end of the file would end
    // this process, so its size is looked at; nobody can make it smaller later: on Linux it is sealed, on a Mac its size is set only once.
    unsafe {
        let mut s: libc::stat = std::mem::zeroed();
        if libc::fstat(shared, &mut s) != 0 || (s.st_size as usize) < SIZE {
            return libc::MAP_FAILED.cast();
        }
        libc::mmap(std::ptr::null_mut(), n, libc::PROT_READ | libc::PROT_WRITE, libc::MAP_SHARED, shared, from as libc::off_t).cast()
    }
}

/// The head of the first line. It stays for as long as the process lives, as every thread may ask for it at any time.
static FIRST: AtomicPtr<u8> = AtomicPtr::new(std::ptr::null_mut());
/// In the head of the first line: KB of memory that the process of the card takes, as it says itself. 0: it has said nothing yet.
fn taken() -> Option<&'static AtomicU32> {
    let at = FIRST.load(SeqCst);
    // SAFETY: inside the head, and straight; the piece is never given back.
    (!at.is_null()).then(|| unsafe { &*at.add(640).cast() })
}
/// For the card: so many bytes it takes now. The page counts them with its own, see `owl_line_card`.
pub fn takes(bytes: u64) {
    if let Some(t) = taken() {
        t.store((bytes >> 10).clamp(1, u32::MAX.into()) as u32, SeqCst);
    }
}

/// The other side is gone, or what it wrote makes no sense.
#[derive(Debug)]
pub struct Gone;

impl Line {
    /// `shared`: memory of at least `SIZE` bytes. `life`: the socket. `world`: which of the lines.
    pub fn new(shared: c_int, life: c_int, world: usize, me: usize, patience: Option<Duration>) -> Option<Line> {
        if world >= WORLDS {
            return None;
        }
        let kept = kept();
        if world == 0 && FIRST.load(SeqCst).is_null() {
            let head = if kept { KEPT.load(SeqCst) } else { map(shared, HEAD, 0) };
            // Without it the memory of the card would not be counted.
            if head == libc::MAP_FAILED.cast() {
                return None;
            }
            FIRST.store(head, SeqCst);
        }
        // SAFETY: inside the piece that `keep` has taken.
        let at = if kept { unsafe { KEPT.load(SeqCst).add(world * PART) } } else { map(shared, PART, world * PART) };
        (at != libc::MAP_FAILED.cast()).then_some(Line { at, me, wrote: 0, told: 0, read: 0, life, patience, dead: false, kept })
    }
    /// Numbers of the head, each in a line of the cache of its own. 0, 1: how much side 0 has written, and how much of it was read. 2, 3: the same
    /// of side 1.
    fn count(&self, i: usize) -> &AtomicU64 {
        // SAFETY: inside the head, and straight.
        unsafe { &*self.at.add(64 + i * 64).cast() }
    }
    /// 1: that side sleeps, or is about to.
    fn asleep(&self, who: usize) -> &AtomicU32 {
        // SAFETY: as above.
        unsafe { &*self.at.add(320 + who * 64).cast() }
    }
    /// What a side sleeps on. It counts up when that side is woken.
    fn bell(&self, who: usize) -> &AtomicU32 {
        // SAFETY: as above.
        unsafe { &*self.at.add(448 + who * 64).cast() }
    }
    /// In the first line: how many lines the page has begun, one after the other. The process of the card sleeps on it.
    fn begun(&self) -> &AtomicU32 {
        // SAFETY: as above.
        unsafe { &*self.at.add(576).cast() }
    }
    /// For the page, on its first line: `n` lines are used now.
    pub fn begin(&self, n: usize) {
        self.begun().fetch_max(n as u32, SeqCst);
        ring_up(self.begun());
    }
    /// For the card, on the first line: waits until there are more than `had`, and tells how many. Never more than there can be.
    pub fn more_than(&self, had: usize) -> usize {
        loop {
            let n = self.begun().load(SeqCst);
            if n as usize > had {
                return (n as usize).min(WORLDS);
            }
            sleep_on(self.begun(), n, Duration::from_secs(60));
        }
    }
    fn ring(&self, who: usize) -> *mut u8 {
        // SAFETY: inside the shared memory.
        unsafe { self.at.add(HEAD + who * ROOM as usize) }
    }
    fn wake(&self) {
        let you = 1 - self.me;
        if self.asleep(you).swap(0, SeqCst) == 1 {
            self.bell(you).fetch_add(1, SeqCst);
            ring_up(self.bell(you));
        }
    }
    /// Is the other side still there? Nothing is read from the socket: a text in it says why somebody went.
    fn lives(&self) -> bool {
        let mut p = libc::pollfd { fd: self.life, events: libc::POLLIN, revents: 0 };
        // SAFETY: one entry, and it is ours.
        unsafe { libc::poll(&mut p, 1, 0) == 0 }
    }
    fn wait(&mut self, ready: impl Fn(&Line) -> bool) -> Result<(), Gone> {
        let since = Instant::now();
        let r = self.wait_for(ready);
        WAITED.set(WAITED.get() + since.elapsed());
        r
    }
    fn wait_for(&mut self, ready: impl Fn(&Line) -> bool) -> Result<(), Gone> {
        for _ in 0..SPINS {
            if ready(self) {
                return Ok(());
            }
            std::hint::spin_loop();
        }
        // Only what was really waited counts: a process that is stopped for a while, as the keeper does with pages that rest, loses no patience by that.
        let mut waited = Duration::ZERO;
        loop {
            let seen = self.bell(self.me).load(SeqCst);
            self.asleep(self.me).store(1, SeqCst);
            if ready(self) {
                self.asleep(self.me).store(0, SeqCst);
                return Ok(());
            }
            if sleep_on(self.bell(self.me), seen, TURN) {
                waited += TURN;
                LATELY.store(now(), SeqCst);
            }
            if ready(self) {
                self.asleep(self.me).store(0, SeqCst);
                return Ok(());
            }
            if !self.lives() || self.patience.is_some_and(|p| waited > p) {
                self.dead = true;
                // What a process that has ended took is free again.
                if self.me == 0 && !self.lives() {
                    takes(0);
                }
                return Err(Gone);
            }
        }
    }
    /// How much of the own ring is free. The other side could say anything.
    fn free(&self) -> u64 {
        ROOM.wrapping_sub(self.wrote.wrapping_sub(self.count(self.me * 2 + 1).load(SeqCst)))
    }
    fn there(&self) -> u64 {
        self.count((1 - self.me) * 2).load(SeqCst).wrapping_sub(self.read)
    }
    /// Lets the other side see all that was written.
    pub fn tell(&mut self) {
        if self.told != self.wrote {
            self.told = self.wrote;
            self.count(self.me * 2).store(self.wrote, SeqCst);
            self.wake();
        }
    }
    /// # Safety
    /// `n` bytes can be read from `from`.
    pub unsafe fn put(&mut self, mut from: *const u8, mut n: usize) -> Result<(), Gone> {
        if self.dead {
            return Err(Gone);
        }
        while n > 0 {
            if self.free() == 0 {
                self.tell();
                self.wait(|l| l.free() != 0)?;
            }
            let free = self.free();
            if free > ROOM {
                self.dead = true;
                return Err(Gone);
            }
            let at = self.wrote % ROOM;
            let k = (n as u64).min(free).min(ROOM - at) as usize;
            // SAFETY: inside the ring; the caller vouches for the other place.
            unsafe {
                std::ptr::copy_nonoverlapping(from, self.ring(self.me).add(at as usize), k);
                from = from.add(k);
            }
            n -= k;
            self.wrote += k as u64;
            if self.wrote - self.told >= PIECE {
                self.tell();
            }
        }
        Ok(())
    }
    /// # Safety
    /// `n` bytes can be written to `to`.
    pub unsafe fn get(&mut self, mut to: *mut u8, mut n: usize) -> Result<(), Gone> {
        if self.dead {
            return Err(Gone);
        }
        self.tell();
        while n > 0 {
            self.wait(|l| l.there() != 0)?;
            let there = self.there();
            if there > ROOM {
                self.dead = true;
                return Err(Gone);
            }
            let at = self.read % ROOM;
            let k = (n as u64).min(there).min(ROOM - at) as usize;
            // SAFETY: as in `put`.
            unsafe {
                std::ptr::copy_nonoverlapping(self.ring(1 - self.me).add(at as usize), to, k);
                to = to.add(k);
            }
            n -= k;
            self.read += k as u64;
            self.count((1 - self.me) * 2 + 1).store(self.read, SeqCst);
            self.wake();
        }
        Ok(())
    }
    pub fn write(&mut self, b: &[u8]) -> Result<(), Gone> {
        // SAFETY: a list of ours.
        unsafe { self.put(b.as_ptr(), b.len()) }
    }
    pub fn fill(&mut self, b: &mut [u8]) -> Result<(), Gone> {
        // SAFETY: as above.
        unsafe { self.get(b.as_mut_ptr(), b.len()) }
    }
}
/// Sleeps until somebody rings, as long as `on` still has the value `is`. True: the time was over.
#[cfg(target_os = "linux")]
fn sleep_on(on: &AtomicU32, is: u32, most: Duration) -> bool {
    let t = libc::timespec { tv_sec: most.as_secs() as libc::time_t, tv_nsec: most.subsec_nanos() as c_long };
    // SAFETY: the address stays as long as the line, and so does `t` as long as the call.
    let r = unsafe { libc::syscall(libc::SYS_futex, on.as_ptr(), libc::FUTEX_WAIT, is as c_long, &t as *const libc::timespec) };
    r != 0 && std::io::Error::last_os_error().raw_os_error() == Some(libc::ETIMEDOUT)
}
/// Wakes the one that sleeps on it, also in another process.
#[cfg(target_os = "linux")]
fn ring_up(on: &AtomicU32) {
    // SAFETY: as above.
    unsafe { libc::syscall(libc::SYS_futex, on.as_ptr(), libc::FUTEX_WAKE, 1 as c_long) };
}
#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn os_sync_wait_on_address_with_timeout(at: *mut u32, is: u64, size: usize, flags: u32, clock: u32, ns: u64) -> c_int;
    fn os_sync_wake_by_address_any(at: *mut u32, size: usize, flags: u32) -> c_int;
}
// Flag 1: between processes. Clock 32: the one of the processor, which stands still while the Mac sleeps.
#[cfg(target_os = "macos")]
fn sleep_on(on: &AtomicU32, is: u32, most: Duration) -> bool {
    // SAFETY: the address stays as long as the line.
    let r = unsafe { os_sync_wait_on_address_with_timeout(on.as_ptr(), is.into(), 4, 1, 32, most.as_nanos() as u64) };
    r < 0 && std::io::Error::last_os_error().raw_os_error() == Some(libc::ETIMEDOUT)
}
#[cfg(target_os = "macos")]
fn ring_up(on: &AtomicU32) {
    // SAFETY: as above.
    unsafe { os_sync_wake_by_address_any(on.as_ptr(), 4, 1) };
}
/// Tells the other side of the socket why this one goes.
pub fn last_words(life: c_int, why: &str) {
    // SAFETY: a text of ours.
    unsafe { libc::write(life, why.as_ptr().cast(), why.len()) };
}
impl Drop for Line {
    fn drop(&mut self) {
        if !self.kept {
            // SAFETY: nobody has the memory but this line.
            unsafe { libc::munmap(self.at.cast(), PART) };
        }
    }
}

// ---- For the page process, in Blood: `page/card.blood`. Each of its threads that draws has a line.

struct Mine {
    line: Line,
}
// SAFETY: a line belongs to one thread at a time. The address in it is good in all of them.
unsafe impl Send for Mine {}
thread_local! {
    static LINE: RefCell<Option<Mine>> = const { RefCell::new(None) };
    /// Which thread this is, from the first thing that somebody has to let go of, also without a line: a 2D canvas needs no card. 0: none yet.
    static WHO: Cell<u64> = const { Cell::new(0) };
}
struct All {
    begun: usize,
    turn: u64,
    /// Lines whose worker is over.
    free: Vec<Mine>,
    /// The turns that go on now, and what no script of theirs can reach any more: each a number that Blood gave. The garbage collector tells it.
    unused: Vec<(u64, Vec<u64>)>,
}
static ALL: Mutex<All> = Mutex::new(All { begun: 0, turn: 0, free: Vec::new(), unused: Vec::new() });
fn all() -> std::sync::MutexGuard<'static, All> {
    ALL.lock().unwrap_or_else(|e| e.into_inner())
}
/// A number that Blood gave has the turn in its highest bits.
const TURN_AT: u32 = 50;
const TURNS: u64 = 1 << (64 - TURN_AT);
fn turn() -> u64 {
    if WHO.get() == 0 {
        let mut a = all();
        a.turn = a.turn % (TURNS - 1) + 1;
        WHO.set(a.turn);
        let t = a.turn;
        a.unused.retain(|(turn, _)| *turn != t);
        a.unused.push((t, Vec::new()));
    }
    WHO.get()
}

fn with(f: impl FnOnce(&mut Line) -> Result<(), Gone>) -> bool {
    LINE.with_borrow_mut(|l| l.as_mut().is_some_and(|l| f(&mut l.line).is_ok()))
}
/// Longer than this no wait is taken off the time of one script: a page must not go on for ever by asking the card again and again. As long as the
/// patience for a single answer.
const MOST: Duration = PATIENCE;
const PATIENCE: Duration = Duration::from_secs(20);
thread_local! {
    /// How long this thread waited for the card and nobody was told yet, and how much was told since the script began.
    static WAITED: Cell<Duration> = const { Cell::new(Duration::ZERO) };
    static TOLD: Cell<Duration> = const { Cell::new(Duration::ZERO) };
}
/// When some thread was last seen waiting for long, in ms of `now`. 0: never.
static LATELY: AtomicU64 = AtomicU64::new(0);
fn now() -> u64 {
    static FIRST: std::sync::OnceLock<Instant> = std::sync::OnceLock::new();
    FIRST.get_or_init(Instant::now).elapsed().as_millis() as u64 + 1
}
/// `owl_stage_spent` of the library that draws, where the page draws itself. 0: it does not.
static SPENT: AtomicU64 = AtomicU64::new(0);
/// The page has loaded the library that draws: from now on the time inside its functions counts as waiting too.
///
/// # Safety
/// `at` is 0 or the address of a function without arguments that gives microseconds, and it stays there.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_line_spent(at: u64) {
    SPENT.store(at, SeqCst);
}
fn spent() -> Duration {
    match SPENT.load(SeqCst) {
        0 => Duration::ZERO,
        // SAFETY: only `owl_line_spent` sets it, and its caller has promised what lies there.
        at => Duration::from_micros(unsafe { std::mem::transmute::<usize, extern "C" fn() -> u64>(at as usize)() }),
    }
}
/// How many ms this thread has waited for the card since it was asked last: that is not the time of its script. `begins`: a script begins, and what was
/// before does not count.
#[unsafe(no_mangle)]
pub extern "C" fn owl_line_waited(begins: bool) -> u64 {
    let more = spent();
    if begins {
        WAITED.set(Duration::ZERO);
        TOLD.set(Duration::ZERO);
        return 0;
    }
    WAITED.set(WAITED.get() + more);
    let ms = WAITED.get().as_millis() as u64;
    // What is less than one stays for the next time.
    WAITED.set(WAITED.get() - Duration::from_millis(ms));
    let more = Duration::from_millis(ms).min(MOST - TOLD.get());
    TOLD.set(TOLD.get() + more);
    more.as_millis() as u64
}
/// Whether any thread of this process waited for the card in the last seconds: then a worker that seems to compute without an end may be the one.
#[unsafe(no_mangle)]
pub extern "C" fn owl_line_lately() -> bool {
    let l = LATELY.load(SeqCst);
    l != 0 && now() < l + 2000
}
/// Bytes that the process of the card takes, as it said last. They count as memory of the page. 0: there never was one; when it is gone, next to nothing.
#[unsafe(no_mangle)]
pub extern "C" fn owl_line_card() -> u64 {
    taken().map_or(0, |t| u64::from(t.load(SeqCst).max(1)) << 10)
}
/// Gives this thread a line. The keeper has put the shared memory and the socket at 3 and 4.
#[unsafe(no_mangle)]
pub extern "C" fn owl_line_open() -> bool {
    LINE.with_borrow_mut(|l| {
        if l.is_some() {
            return true;
        }
        let line = |world| Line::new(3, 4, world, 0, Some(PATIENCE));
        let mut a = all();
        let mine = match a.free.pop() {
            Some(m) => m,
            None => {
                let world = a.begun;
                let (Some(own), Some(first)) = (line(world), line(0)) else { return false };
                a.begun += 1;
                first.begin(a.begun);
                Mine { line: own }
            }
        };
        *l = Some(mine);
        true
    })
}
/// The number of the call that says so: what this thread had on the card goes. See `stage/src/far.rs`.
pub const END: u8 = 127;
/// This thread draws no more. Also when its script was ended in the middle: a call is always written as a whole.
#[unsafe(no_mangle)]
pub extern "C" fn owl_line_shut() {
    if let Some(mut m) = LINE.take() {
        // It answers with "good" and nothing.
        let mut answer = [0; 2];
        if m.line.write(&[0, 0, END, 0]).and_then(|_| m.line.fill(&mut answer)).is_err() {
            m.line.dead = true;
        }
        if !m.line.dead {
            all().free.push(m);
        }
    }
    let t = WHO.replace(0);
    all().unused.retain(|(turn, _)| *turn != t);
}
/// What Blood adds to the numbers that it gives to `owl_line_unused`.
#[unsafe(no_mangle)]
pub extern "C" fn owl_line_turn() -> u64 {
    turn() << TURN_AT
}
/// # Safety
/// `n` bytes can be read from `from`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_line_put(from: *const u8, n: usize) -> bool {
    with(|l| unsafe { l.put(from, n) })
}
/// # Safety
/// `n` bytes can be written to `to`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_line_get(to: *mut u8, n: usize) -> bool {
    with(|l| unsafe { l.get(to, n) })
}
#[unsafe(no_mangle)]
pub extern "C" fn owl_line_tell() {
    with(|l| {
        l.tell();
        Ok(())
    });
}
/// Why the other side has gone, if it said so. Gives the length.
///
/// # Safety
/// `to` has room for `n` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_line_why(to: *mut u8, n: usize) -> usize {
    LINE.with_borrow_mut(|l| {
        let Some(l) = l.as_mut().filter(|l| !l.line.lives()) else { return 0 };
        usize::try_from(unsafe { libc::read(l.line.life, to.cast(), n) }).unwrap_or(0)
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn owl_line_unused(what: u64) {
    // One of a worker that is over is nobody's any more.
    if let Some((_, l)) = all().unused.iter_mut().find(|(turn, _)| *turn == what >> TURN_AT) {
        l.push(what & ((1 << TURN_AT) - 1));
    }
}
/// Takes up to `n` of them. Gives how many.
///
/// # Safety
/// `to` has room for `n` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_line_take_unused(to: *mut u64, n: usize) -> usize {
    let turn = turn();
    let mut a = all();
    let Some((_, l)) = a.unused.iter_mut().find(|(t, _)| *t == turn) else { return 0 };
    let k = l.len().min(n);
    unsafe { std::ptr::copy_nonoverlapping(l.as_ptr(), to, k) };
    l.drain(..k);
    k
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[cfg(target_os = "macos")]
    fn shared() -> c_int {
        static N: AtomicU32 = AtomicU32::new(0);
        let name = std::ffi::CString::new(format!("/owl-line-test-{}-{}", std::process::id(), N.fetch_add(1, SeqCst))).unwrap();
        // SAFETY: plain calls to the system.
        unsafe {
            let m = libc::shm_open(name.as_ptr(), libc::O_RDWR | libc::O_CREAT | libc::O_EXCL, 0o600);
            libc::shm_unlink(name.as_ptr());
            m
        }
    }
    fn pair() -> (c_int, [c_int; 2]) {
        let mut s = [0; 2];
        // SAFETY: plain calls to the system.
        unsafe {
            #[cfg(target_os = "linux")]
            let m = libc::memfd_create(c"line".as_ptr(), 0);
            #[cfg(target_os = "macos")]
            let m = shared();
            assert_eq!(libc::ftruncate(m, SIZE as i64), 0);
            assert_eq!(libc::socketpair(libc::AF_UNIX, libc::SOCK_STREAM, 0, s.as_mut_ptr()), 0);
            (m, s)
        }
    }

    #[test]
    fn all_comes_in_order_also_what_is_longer_than_the_ring() {
        let (m, s) = pair();
        let t = std::thread::spawn(move || {
            let mut l = Line::new(m, s[1], 0, 1, None).unwrap();
            loop {
                let mut n = [0; 4];
                if l.fill(&mut n).is_err() {
                    return;
                }
                let mut b = vec![0; u32::from_le_bytes(n) as usize];
                l.fill(&mut b).unwrap();
                b.reverse();
                l.write(&b).unwrap();
            }
        });
        let mut l = Line::new(m, s[0], 0, 0, None).unwrap();
        for n in [0usize, 1, 7, 4096, 1 << 20, (3 << 20) + 5, 3] {
            let b: Vec<u8> = (0..n).map(|i| (i * 7 + n) as u8).collect();
            l.write(&(n as u32).to_le_bytes()).unwrap();
            // The other side answers only when it has all, so the rings are never full on both sides.
            l.write(&b).unwrap();
            let mut back = vec![0; n];
            l.fill(&mut back).unwrap();
            back.reverse();
            assert!(back == b, "{n}");
        }
        let since = Instant::now();
        for _ in 0..20_000 {
            l.write(&[0; 4]).unwrap();
            l.write(&[]).unwrap();
        }
        l.write(&1u32.to_le_bytes()).unwrap();
        l.write(&[9]).unwrap();
        let mut b = [0];
        l.fill(&mut b).unwrap();
        println!("20,000 small ones: {:?}", since.elapsed());
        // SAFETY: ours.
        unsafe { libc::close(s[0]) };
        t.join().unwrap();
    }
    #[test]
    fn nobody_waits_for_one_that_has_gone_and_it_can_say_why() {
        let (m, s) = pair();
        let mut l = Line::new(m, s[0], 0, 0, None).unwrap();
        let other = Line::new(m, s[1], 0, 1, None).unwrap();
        last_words(other.life, "too long");
        drop(other);
        let since = Instant::now();
        assert!(l.fill(&mut [0]).is_err() && since.elapsed() < Duration::from_secs(1));
        assert!(l.write(&[1]).is_err());
    }
    #[test]
    fn numbers_that_make_no_sense_end_it() {
        let (m, s) = pair();
        let mut l = Line::new(m, s[0], 0, 0, None).unwrap();
        l.count(2).store(ROOM + 1, SeqCst);
        assert!(l.fill(&mut [0]).is_err());
        let mut l = Line::new(m, s[0], 0, 0, None).unwrap();
        l.count(1).store(5, SeqCst);
        assert!(l.write(&[1]).is_err());
        // Memory that is too small is not taken. On a Mac it cannot even become smaller.
        // SAFETY: a file of ours.
        let smaller = unsafe { libc::ftruncate(m, 100) } == 0;
        assert_eq!(smaller, cfg!(target_os = "linux"));
        assert_eq!(Line::new(m, s[0], 0, 0, None).is_none(), smaller);
    }
}
