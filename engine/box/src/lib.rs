//! Closes the page process in on Linux, before it reads anything of a stranger. The promise is the same as on a Mac (`page/sandbox.blood`): no files,
//! no network, no programs, no other processes, and no memory that was written and is then run.
//!
//! What holds it is a list of the calls to the system that are allowed (seccomp), for all threads. Everything that is not in the list is refused.
//! Below that lies Landlock, where the kernel has it: it knows no file and no address that this process may open. When the list cannot be set, the
//! process does not start.
//!
//! All files are read before: JavaScriptCore, ICU and the time zone are ready by then, and the one file that is needed later, the memory of this
//! process as the kernel counts it, stays open.
#![cfg(all(target_os = "linux", target_arch = "x86_64"))]

#[cfg(not(test))]
mod data;
pub mod line;

use std::sync::atomic::{AtomicBool, AtomicI32, Ordering::Relaxed};

use libc::{c_int, c_long, c_ulong, sock_filter, sock_fprog};

static MEMORY: AtomicI32 = AtomicI32::new(-1);
/// Memory that can be shared is counted too.
static SHARED: AtomicBool = AtomicBool::new(false);
/// For the process of the graphics card, before `owl_box_begin`: a driver that draws with the processor takes the memory for buffers and pictures as files without
/// a name, and the system calls that shared, though nobody else has it.
pub fn count_shared() {
    SHARED.store(true, Relaxed);
}
/// Files with smaller numbers stay open.
static FIRST: AtomicI32 = AtomicI32::new(3);

/// The keeper gave this process a line to one for the graphics card: two more files that stay open, see `line.rs`. Before `owl_box_begin`.
#[unsafe(no_mangle)]
pub extern "C" fn owl_box_keep_line() {
    FIRST.store(5, Relaxed);
}

#[unsafe(no_mangle)]
pub extern "C" fn owl_box_has_line() -> bool {
    FIRST.load(Relaxed) == 5
}

/// Before the first line of JavaScriptCore. What it cannot do is told by `owl_box_close`, which tries the same again.
#[unsafe(no_mangle)]
pub extern "C" fn owl_box_begin() {
    if MEMORY.load(Relaxed) >= 0 {
        return;
    }
    // SAFETY: plain calls to the system, with numbers and a text that ends with 0.
    unsafe {
        // Whoever started this process may have left more open than the pipes to the keeper.
        if libc::syscall(libc::SYS_close_range, c_long::from(FIRST.load(Relaxed)), c_long::from(u32::MAX), 0 as c_long) != 0 {
            for fd in FIRST.load(Relaxed)..4096 {
                libc::close(fd);
            }
        }
        let at = if SHARED.load(Relaxed) { c"/proc/self/status" } else { c"/proc/self/statm" };
        MEMORY.store(libc::open(at.as_ptr(), libc::O_RDONLY | libc::O_CLOEXEC), Relaxed);
    }
}

/// Bytes that belong to this process alone: what is in memory without what is shared or lies in files, see also `count_shared`. 0: not known.
#[unsafe(no_mangle)]
pub extern "C" fn owl_box_memory() -> u64 {
    let mut room = [0u8; 4096];
    // SAFETY: the kernel writes at most as much as `room` has.
    let n = unsafe { libc::pread(MEMORY.load(Relaxed), room.as_mut_ptr().cast(), room.len(), 0) };
    let text = std::str::from_utf8(&room[..usize::try_from(n).unwrap_or(0)]).unwrap_or("");
    if SHARED.load(Relaxed) {
        let of = |l: &str| l.strip_prefix("RssAnon:").or(l.strip_prefix("RssShmem:"))?.split_ascii_whitespace().next()?.parse::<u64>().ok();
        return text.lines().filter_map(of).sum::<u64>() * 1024;
    }
    let mut numbers = text.split_ascii_whitespace().skip(1).map(|x| x.parse::<u64>().unwrap_or(0));
    let (here, shared) = (numbers.next().unwrap_or(0), numbers.next().unwrap_or(0));
    here.saturating_sub(shared) * 4096
}

/// Where this program lies. Gives the length, 0 when it is not known.
///
/// # Safety
/// `to` has room for `len` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_box_program(to: *mut u8, len: usize) -> usize {
    let Ok(path) = std::fs::read_link("/proc/self/exe") else { return 0 };
    unsafe { give(path.as_os_str().as_encoded_bytes(), to, len) }
}

/// # Safety
/// `to` has room for `len` bytes.
unsafe fn give(text: &[u8], to: *mut u8, len: usize) -> usize {
    if to.is_null() || text.len() > len {
        return 0;
    }
    unsafe { std::ptr::copy_nonoverlapping(text.as_ptr(), to, text.len()) };
    text.len()
}

/// Closes the process in. Gives the length of the text that says why it did not work, 0 when it did.
///
/// # Safety
/// `why` has room for `len` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_box_close(why: *mut u8, len: usize) -> usize {
    match close(false) {
        Ok(()) => 0,
        Err(what) => {
            let text = format!("{what}: {}", std::io::Error::last_os_error());
            let text = if text.len() > len { "it did not work" } else { &text };
            // A text that does not fit must not look like success.
            unsafe { give(text.as_bytes(), why, len) }.max(1)
        }
    }
}

/// The same for the process of the graphics card. A driver that draws with the processor writes code and runs it: that is why it has a process of its
/// own, where no script is. All files of the driver have to be open and read by then.
pub fn close_card() -> Result<(), &'static str> {
    close(true)
}

fn close(card: bool) -> Result<(), &'static str> {
    owl_box_begin();
    if MEMORY.load(Relaxed) < 0 {
        return Err("the memory of this process cannot be read");
    }
    // SAFETY: plain calls to the system with numbers, and with structures that live until the call is over.
    unsafe {
        // No program that is started gets more rights than this one, which the next steps ask for.
        if libc::prctl(libc::PR_SET_NO_NEW_PRIVS, 1 as c_ulong, 0 as c_ulong, 0 as c_ulong, 0 as c_ulong) != 0 {
            return Err("it may still get new rights");
        }
        // Other processes of the same person may not look into this one, and there is no picture of its memory when it crashes.
        if libc::prctl(libc::PR_SET_DUMPABLE, 0 as c_ulong, 0 as c_ulong, 0 as c_ulong, 0 as c_ulong) != 0 {
            return Err("others may look into it");
        }
        for (what, most) in [(libc::RLIMIT_CORE, 0), (libc::RLIMIT_MEMLOCK, 0), (libc::RLIMIT_MSGQUEUE, 0), (libc::RLIMIT_NOFILE, 512)] {
            let mut now = libc::rlimit { rlim_cur: 0, rlim_max: 0 };
            if libc::getrlimit(what, &mut now) != 0 {
                return Err("its limits cannot be read");
            }
            let most = now.rlim_max.min(most);
            if libc::setrlimit(what, &libc::rlimit { rlim_cur: most, rlim_max: most }) != 0 {
                return Err("its limits cannot be set");
            }
        }
        landlock()?;
        let mut list = calls(libc::getpid() as u32, card);
        let program = sock_fprog { len: list.len() as u16, filter: list.as_mut_ptr() };
        // For all threads, also those that are there already. Above 0: the thread that could not take it.
        if libc::syscall(libc::SYS_seccomp, libc::SECCOMP_SET_MODE_FILTER as c_ulong, libc::SECCOMP_FILTER_FLAG_TSYNC as c_ulong, &program as *const sock_fprog) != 0 {
            return Err("the kernel does not take the list of calls");
        }
        // One look whether it holds.
        if libc::open(c"/".as_ptr(), libc::O_RDONLY) >= 0 {
            return Err("the list of calls does not hold");
        }
    }
    Ok(())
}

/// A second wall, for files and addresses. A kernel without it has only the first one.
unsafe fn landlock() -> Result<(), &'static str> {
    #[repr(C)]
    struct Rules {
        files: u64,
        net: u64,
        scope: u64,
    }
    const VERSION: c_ulong = 1;
    let version = unsafe { libc::syscall(libc::SYS_landlock_create_ruleset, 0 as c_ulong, 0 as c_ulong, VERSION) };
    if version < 1 {
        return Ok(());
    }
    // Every right that this version knows is asked for by nobody, so it is refused.
    let files = match version {
        1 => 13,
        2 => 14,
        3 | 4 => 15,
        _ => 16,
    };
    let rules = Rules { files: (1 << files) - 1, net: if version >= 4 { 3 } else { 0 }, scope: if version >= 6 { 3 } else { 0 } };
    let size: c_ulong = if version >= 6 { 24 } else if version >= 4 { 16 } else { 8 };
    unsafe {
        let set = libc::syscall(libc::SYS_landlock_create_ruleset, &rules as *const Rules, size, 0 as c_ulong);
        if set < 0 || libc::syscall(libc::SYS_landlock_restrict_self, set, 0 as c_ulong) != 0 {
            return Err("Landlock does not take its rules");
        }
        libc::close(set as c_int);
    }
    Ok(())
}

/// Allowed with whatever they are given: they reach only this process and what it has open.
const FREE: &[c_long] = &[
    // The pipes to the keeper and between threads.
    libc::SYS_read, libc::SYS_write, libc::SYS_readv, libc::SYS_writev, libc::SYS_pread64, libc::SYS_close, libc::SYS_fstat, libc::SYS_poll, libc::SYS_ppoll, libc::SYS_pipe, libc::SYS_pipe2,
    // Memory. What may be run is looked at below.
    libc::SYS_munmap, libc::SYS_brk, libc::SYS_mremap, libc::SYS_madvise,
    // Threads and how they wait for each other.
    libc::SYS_futex, libc::SYS_set_robust_list, libc::SYS_rseq, libc::SYS_membarrier, libc::SYS_sched_yield, libc::SYS_sched_getaffinity, libc::SYS_gettid, libc::SYS_getpid, libc::SYS_exit, libc::SYS_exit_group,
    // Signals to itself: this is how the garbage collector stops a thread.
    libc::SYS_rt_sigaction, libc::SYS_rt_sigprocmask, libc::SYS_rt_sigreturn, libc::SYS_sigaltstack, libc::SYS_restart_syscall,
    // Time and chance.
    libc::SYS_clock_gettime, libc::SYS_clock_getres, libc::SYS_clock_nanosleep, libc::SYS_nanosleep, libc::SYS_gettimeofday, libc::SYS_time, libc::SYS_getrandom, libc::SYS_getrusage,
];

/// For the card besides: what drivers were seen to need after they were loaded, and nothing on suspicion.
const CARD: &[c_long] = &[
    // Their memory for textures is a file without a name, whose size they set. The memory of the line is sealed.
    libc::SYS_memfd_create, libc::SYS_ftruncate,
    // How much memory there is.
    libc::SYS_sysinfo,
];

const LOAD: u16 = (libc::BPF_LD | libc::BPF_W | libc::BPF_ABS) as u16;
const SAME: u16 = (libc::BPF_JMP | libc::BPF_JEQ | libc::BPF_K) as u16;
const HAS: u16 = (libc::BPF_JMP | libc::BPF_JSET | libc::BPF_K) as u16;
const END: u16 = (libc::BPF_RET | libc::BPF_K) as u16;
const YES: sock_filter = step(END, libc::SECCOMP_RET_ALLOW);
const NO: sock_filter = step(END, libc::SECCOMP_RET_ERRNO | libc::EPERM as u32);
/// `AUDIT_ARCH_X86_64`. Calls of 32-bit programs have other numbers.
const HERE: u32 = 0xC000_003E;

const fn step(code: u16, k: u32) -> sock_filter {
    sock_filter { code, jt: 0, jf: 0, k }
}
/// Goes on with the next step when it is so, and leaves out `skip` steps when not.
const fn when(code: u16, k: u32, skip: u8) -> sock_filter {
    sock_filter { code, jt: 0, jf: skip, k }
}
/// The lower or upper half of one of the six values that a call is given.
const fn value(i: u32, upper: bool) -> sock_filter {
    step(LOAD, 16 + i * 8 + if upper { 4 } else { 0 })
}

/// The list, as the kernel runs it for every call.
fn calls(me: u32, card: bool) -> Vec<sock_filter> {
    // Another kind of call than those of x86-64 ends the process: the numbers below would mean something else.
    let mut l = vec![step(LOAD, 4), sock_filter { code: SAME, jt: 1, jf: 0, k: HERE }, step(END, libc::SECCOMP_RET_KILL_PROCESS), step(LOAD, 0)];
    for &n in FREE.iter().chain(if card { CARD } else { &[] }) {
        l.extend([when(SAME, n as u32, 1), YES]);
    }
    let mut look = |n: c_long, steps: &[sock_filter]| {
        l.push(when(SAME, n as u32, steps.len() as u8));
        l.extend_from_slice(steps);
    };
    // Memory that can be run is never made, and none becomes so.
    for n in [libc::SYS_mmap, libc::SYS_mprotect] {
        if card { look(n, &[YES]) } else { look(n, &[value(2, false), when(HAS, libc::PROT_EXEC as u32, 1), NO, YES]) }
    }
    // A thread, not a process: it shares its memory, its files and its signals. No rooms of its own (namespaces), which would open more of the kernel.
    let shared = (libc::CLONE_VM | libc::CLONE_FILES | libc::CLONE_SIGHAND | libc::CLONE_THREAD) as u32;
    let rooms = (libc::CLONE_NEWNS | libc::CLONE_NEWCGROUP | libc::CLONE_NEWUTS | libc::CLONE_NEWIPC | libc::CLONE_NEWUSER | libc::CLONE_NEWPID | libc::CLONE_NEWNET | libc::CLONE_PTRACE) as u32;
    let and = step((libc::BPF_ALU | libc::BPF_AND | libc::BPF_K) as u16, shared | rooms);
    look(libc::SYS_clone, &[value(0, false), and, when(SAME, shared, 1), YES, NO]);
    // Its values lie in memory, where nobody can look at them. Without it the C library takes the older one.
    look(libc::SYS_clone3, &[step(END, libc::SECCOMP_RET_ERRNO | libc::ENOSYS as u32)]);
    look(libc::SYS_tgkill, &[value(0, false), when(SAME, me, 1), YES, NO]);
    // Limits are read, for itself, and not set.
    look(
        libc::SYS_prlimit64,
        &[value(0, false), when(SAME, 0, 5), value(2, false), when(SAME, 0, 3), value(2, true), when(SAME, 0, 1), YES, NO],
    );
    // Names of threads.
    look(libc::SYS_prctl, &[value(0, false), when(SAME, libc::PR_SET_NAME as u32, 1), YES, NO]);
    look(libc::SYS_fcntl, &[value(1, false), when(SAME, libc::F_GETFL as u32, 1), YES, when(SAME, libc::F_GETFD as u32, 1), YES, NO]);
    l.push(NO);
    l
}
