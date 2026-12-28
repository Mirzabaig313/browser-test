//! Linux.
use super::Usage;
use std::fs;
use std::io;
use std::os::fd::BorrowedFd;
use std::os::unix::fs::MetadataExt;
use std::os::unix::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};

/// What a program sets for itself at its start.
pub fn settle() {
    // SAFETY: before there are other threads. A pipe that nobody reads any more is an error here and no signal that ends the program: Linux
    // has no such switch for a single pipe. Processes that are started get the usual way back.
    //
    // Memory that is given back goes back to the system. Without this glibc takes larger and larger blocks from its own store, and keeps them.
    unsafe {
        libc::signal(libc::SIGPIPE, libc::SIG_IGN);
        #[cfg(target_env = "gnu")]
        {
            libc::mallopt(libc::M_MMAP_THRESHOLD, 128 << 10);
            libc::mallopt(libc::M_TRIM_THRESHOLD, 128 << 10);
            libc::mallopt(libc::M_ARENA_MAX, 2);
        }
    }
}

/// Starts a page process with nothing but these three pipes and this environment. It ends when the thread that started it ends, so nothing is
/// left when the keeper is killed, not even a process that is stopped. (The signal of a group without anybody to look after it, which does
/// this on macOS, does not come when the first process of a container takes the orphans.) So only the first thread may start one.
pub fn start(program: &str, args: &[&str], env: &[&str], from: i32, to: i32) -> io::Result<i32> {
    // SAFETY: the caller has both open until this returns. They are copied.
    let pipe = |fd: i32| -> io::Result<Stdio> { Ok(unsafe { BorrowedFd::borrow_raw(fd) }.try_clone_to_owned()?.into()) };
    let mut c = Command::new(program);
    c.args(args).env_clear().envs(env.iter().filter_map(|e| e.split_once('='))).process_group(0);
    c.stdin(pipe(from)?).stdout(pipe(to)?).stderr(Stdio::inherit());
    let keeper = std::process::id() as i32;
    let bare = move || {
        // SAFETY: only calls of the system that are allowed between `fork` and `exec`, and nothing takes memory.
        unsafe {
            if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL as libc::c_ulong) != 0 {
                return Err(io::Error::last_os_error());
            }
            // It may have ended just before.
            if libc::getppid() != keeper {
                return Err(io::Error::from_raw_os_error(libc::ESRCH));
            }
            // All else that is open is closed with `exec`. Rust opens everything like that; this is for what others opened.
            let all = libc::syscall(libc::SYS_close_range, 3 as libc::c_uint, libc::c_uint::MAX, libc::CLOSE_RANGE_CLOEXEC);
            if all != 0 {
                for fd in 3..4096 {
                    libc::fcntl(fd, libc::F_SETFD, libc::FD_CLOEXEC);
                }
            }
        }
        Ok(())
    };
    // SAFETY: as said in `bare`.
    unsafe { c.pre_exec(bare) };
    Ok(c.spawn()?.id() as i32)
}

/// `/proc/PID/status` has counters that the system keeps anyway. `smaps_rollup` is exact, but it goes through all pages of the process each
/// time, and that process waits meanwhile when it wants memory.
pub fn usage(pid: i32) -> Option<Usage> {
    let text = fs::read_to_string(format!("/proc/{pid}/status")).ok()?;
    let of = |name: &str| {
        let line = text.lines().find_map(|l| l.strip_prefix(name)?.strip_prefix(':'))?;
        line.split_whitespace().next()?.parse::<u64>().ok().map(|kb| kb * 1024)
    };
    // One that is over but not yet asked for its end has none of them.
    let now = of("RssAnon")? + of("RssShmem").unwrap_or(0) + of("VmSwap").unwrap_or(0);
    // The most is only known together with the pages of files. Those are mostly the program itself, and they stay.
    let most = of("VmHWM").unwrap_or(0).saturating_sub(of("RssFile").unwrap_or(0)).max(now);
    Some(Usage { now, most, ms: time(pid).unwrap_or(0) })
}

/// Time of the processor, in milliseconds.
fn time(pid: i32) -> Option<u64> {
    let (mut clock, mut t) = (0, libc::timespec { tv_sec: 0, tv_nsec: 0 });
    // SAFETY: both places are ours.
    let good = unsafe { libc::clock_getcpuclockid(pid, &raw mut clock) == 0 && libc::clock_gettime(clock, &raw mut t) == 0 };
    good.then(|| t.tv_sec as u64 * 1000 + t.tv_nsec as u64 / 1_000_000)
}

/// The path of the program that runs here.
pub fn own_path() -> Option<PathBuf> {
    fs::read_link("/proc/self/exe").ok()
}

/// The same, but nothing when another file lies there now.
pub fn own_file() -> Option<PathBuf> {
    let (path, is) = (own_path()?, fs::metadata("/proc/self/exe").ok()?);
    let m = path.metadata().ok()?;
    ((m.dev(), m.ino()) == (is.dev(), is.ino())).then_some(path)
}

/// The folder for caches of this person. Nothing when others may write there.
pub fn caches() -> Option<PathBuf> {
    let set = |name: &str| std::env::var_os(name).map(PathBuf::from).filter(|p| p.is_absolute());
    let at = set("XDG_CACHE_HOME").or_else(|| Some(set("HOME")?.join(".cache")))?;
    let m = at.metadata().ok()?;
    // SAFETY: a number, nothing else.
    (m.is_dir() && m.uid() == unsafe { libc::geteuid() } && m.mode() & 0o022 == 0).then_some(at)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;
    use std::os::fd::AsRawFd;
    use std::time::{Duration, Instant};

    #[test]
    fn what_the_exact_number_would_cost() {
        let mut large = vec![1u8; 400 << 20];
        large.iter_mut().step_by(4096).for_each(|b| *b = std::hint::black_box(2));
        let of = |f: &dyn Fn()| {
            let t = Instant::now();
            (0..20).for_each(|_| f());
            t.elapsed() / 20
        };
        let cheap = of(&|| { usage(std::process::id() as i32); });
        let exact = of(&|| drop(fs::read_to_string("/proc/self/smaps_rollup")));
        println!("with 400 MB: status {cheap:?}, smaps_rollup {exact:?}");
        std::hint::black_box(large);
    }

    /// The page process gets three pipes, the environment that was named, and nothing else.
    #[test]
    fn a_page_process_gets_only_what_is_named() {
        let (inp, _keep) = io::pipe().unwrap();
        let (mut out, end) = io::pipe().unwrap();
        // Open for everybody, as somebody else may have opened it.
        let open = fs::File::open("/etc/passwd").unwrap();
        // SAFETY: a number of ours.
        unsafe { libc::fcntl(open.as_raw_fd(), libc::F_SETFD, 0) };
        let pid = start("/bin/sh", &["-c", "ls /proc/$$/fd | tr '\\n' ' '; tr '\\0' ' ' < /proc/$$/environ; cat /proc/$$/stat | cut -d' ' -f5; echo $$"], &["A=1", "B=x=y"], inp.as_raw_fd(), end.as_raw_fd()).unwrap();
        drop(end);
        let mut text = String::new();
        out.read_to_string(&mut text).unwrap();
        // SAFETY: a process of ours.
        unsafe { libc::waitpid(pid, std::ptr::null_mut(), 0) };
        assert_eq!(text, format!("0 1 2 A=1 B=x=y {pid}\n{pid}\n"));
        assert!(start("/no/such/program", &[], &[], inp.as_raw_fd(), 1).is_err());
    }

    /// Also one that is stopped, and that can do nothing for itself.
    #[test]
    fn nothing_is_left_of_a_page_process_when_its_keeper_is_gone() {
        let (inp, _keep) = io::pipe().unwrap();
        let (_out, end) = io::pipe().unwrap();
        let (a, b) = (inp.as_raw_fd(), end.as_raw_fd());
        // The thread ends, and with it what it started, just as with a whole keeper.
        let pid = std::thread::spawn(move || {
            let pid = start("/bin/sleep", &["60"], &[], a, b).unwrap();
            // SAFETY: a process of ours.
            unsafe { libc::kill(pid, libc::SIGSTOP) };
            std::thread::sleep(Duration::from_millis(200));
            assert!(usage(pid).is_some_and(|u| u.now > 0));
            pid
        })
        .join()
        .unwrap();
        let mut how = 0;
        // SAFETY: as above.
        assert_eq!(unsafe { libc::waitpid(pid, &raw mut how, 0) }, pid);
        assert!(libc::WIFSIGNALED(how) && libc::WTERMSIG(how) == libc::SIGKILL);
    }
}
