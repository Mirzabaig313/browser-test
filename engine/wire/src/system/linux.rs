//! Linux.
use super::Usage;
use std::fs;
use std::io;
use std::os::fd::{AsRawFd, BorrowedFd, FromRawFd, OwnedFd};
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

/// The size of the memory between a page and the process of the graphics card: `SIZE` in `box/src/line.rs`.
const LINE: libc::off_t = 9 * (4096 + (2 << 20));

/// What a page needs to speak to a process for the graphics card: shared memory, the page's end of a socket, and the card's. The memory can
/// never become smaller or larger, so neither side can make the other one touch what is not there. All three are closed with `exec`.
pub fn line() -> io::Result<[OwnedFd; 3]> {
    let good = |n: i32| if n < 0 { Err(io::Error::last_os_error()) } else { Ok(n) };
    // SAFETY: plain calls to the system; each number belongs to one `OwnedFd` as soon as it is known.
    unsafe {
        let memory = OwnedFd::from_raw_fd(good(libc::memfd_create(c"owl-line".as_ptr(), libc::MFD_CLOEXEC | libc::MFD_ALLOW_SEALING))?);
        good(libc::ftruncate(memory.as_raw_fd(), LINE))?;
        good(libc::fcntl(memory.as_raw_fd(), libc::F_ADD_SEALS, libc::F_SEAL_SHRINK | libc::F_SEAL_GROW | libc::F_SEAL_SEAL))?;
        let mut s = [0; 2];
        good(libc::socketpair(libc::AF_UNIX, libc::SOCK_STREAM | libc::SOCK_CLOEXEC, 0, s.as_mut_ptr()))?;
        Ok([memory, OwnedFd::from_raw_fd(s[0]), OwnedFd::from_raw_fd(s[1])])
    }
}

/// Starts a page process, or one for the graphics card, with nothing but these three pipes, `more` and this environment. `more`: the numbers of
/// two files that it finds as 3 and 4, or nothing. It ends when the thread that started it ends, so nothing is
/// left when the keeper is killed, not even a process that is stopped. (The signal of a group without anybody to look after it, which does
/// this on macOS, does not come when the first process of a container takes the orphans.) So only the first thread may start one.
pub fn start(program: &str, args: &[&str], env: &[&str], from: i32, to: i32, more: Option<[i32; 2]>) -> io::Result<i32> {
    // SAFETY: the caller has both open until this returns. They are copied.
    let pipe = |fd: i32| -> io::Result<Stdio> { Ok(unsafe { BorrowedFd::borrow_raw(fd) }.try_clone_to_owned()?.into()) };
    let mut c = Command::new(program);
    c.args(args).env_clear().envs(env.iter().filter_map(|e| e.split_once('='))).process_group(0);
    c.stdin(pipe(from)?).stdout(pipe(to)?).stderr(Stdio::inherit());
    // Copies with high numbers: what lies at 3 and 4 is written over, and that could be one of them, or the pipe on which Rust hears that `exec`
    // failed. So 3 and 4 are taken while that pipe is made.
    let copy = |fd: i32| -> io::Result<OwnedFd> {
        // SAFETY: as above.
        let n = unsafe { libc::fcntl(fd, libc::F_DUPFD_CLOEXEC, 10) };
        if n < 0 { Err(io::Error::last_os_error()) } else { Ok(unsafe { OwnedFd::from_raw_fd(n) }) }
    };
    let more = more.map(|m| Ok::<_, io::Error>([copy(m[0])?, copy(m[1])?])).transpose()?;
    let mut held = Vec::new();
    while more.is_some() {
        let f = OwnedFd::from(fs::File::open("/dev/null")?);
        if f.as_raw_fd() > 4 {
            break;
        }
        held.push(f);
    }
    let more = more.as_ref().map(|m| m.each_ref().map(|f| f.as_raw_fd()));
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
            let mut from = 3;
            for fd in more.into_iter().flatten() {
                if libc::dup2(fd, from) < 0 {
                    return Err(io::Error::last_os_error());
                }
                from += 1;
            }
            let all = libc::syscall(libc::SYS_close_range, from as libc::c_uint, libc::c_uint::MAX, libc::CLOSE_RANGE_CLOEXEC);
            if all != 0 {
                for fd in from..4096 {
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
        let pid = start("/bin/sh", &["-c", "ls /proc/$$/fd | tr '\\n' ' '; tr '\\0' ' ' < /proc/$$/environ; cat /proc/$$/stat | cut -d' ' -f5; echo $$"], &["A=1", "B=x=y"], inp.as_raw_fd(), end.as_raw_fd(), None).unwrap();
        drop(end);
        let mut text = String::new();
        out.read_to_string(&mut text).unwrap();
        // SAFETY: a process of ours.
        unsafe { libc::waitpid(pid, std::ptr::null_mut(), 0) };
        assert_eq!(text, format!("0 1 2 A=1 B=x=y {pid}\n{pid}\n"));
        assert!(start("/no/such/program", &[], &[], inp.as_raw_fd(), 1, None).is_err());
    }

    /// The memory and the socket are 3 and 4, whatever number they have here, and nothing of them stays open here.
    #[test]
    fn a_page_process_finds_its_line() {
        let count = || fs::read_dir("/proc/self/fd").unwrap().filter(|e| fs::read_link(e.as_ref().unwrap().path()).is_ok_and(|p| p.to_string_lossy().contains("owl-line"))).count();
        for _ in 0..50 {
            let (inp, _keep) = io::pipe().unwrap();
            let (mut out, end) = io::pipe().unwrap();
            let [m, page, card] = line().unwrap();
            let s = "ls /proc/$$/fd | tr '\\n' ' '; readlink /proc/$$/fd/3; readlink /proc/$$/fd/4 | cut -c1-7; echo hello >&4";
            let pid = start("/bin/sh", &["-c", s], &[], inp.as_raw_fd(), end.as_raw_fd(), Some([m.as_raw_fd(), page.as_raw_fd()])).unwrap();
            drop((end, page));
            let mut text = String::new();
            out.read_to_string(&mut text).unwrap();
            assert_eq!(text, "0 1 2 3 4 /memfd:owl-line (deleted)\nsocket:\n");
            // SAFETY: a process of ours; the memory cannot change its size any more.
            unsafe {
                libc::waitpid(pid, std::ptr::null_mut(), 0);
                assert_eq!((libc::ftruncate(m.as_raw_fd(), 0), libc::ftruncate(m.as_raw_fd(), LINE + 1)), (-1, -1));
            }
            let mut said = String::new();
            std::os::unix::net::UnixStream::from(card).read_to_string(&mut said).unwrap();
            assert_eq!(said, "hello\n");
            assert!(start("/no/such/program", &[], &[], inp.as_raw_fd(), 1, Some([m.as_raw_fd(), inp.as_raw_fd()])).is_err());
        }
        assert_eq!(count(), 0);
    }

    /// Also one that is stopped, and that can do nothing for itself.
    #[test]
    fn nothing_is_left_of_a_page_process_when_its_keeper_is_gone() {
        let (inp, _keep) = io::pipe().unwrap();
        let (_out, end) = io::pipe().unwrap();
        let (a, b) = (inp.as_raw_fd(), end.as_raw_fd());
        // The thread ends, and with it what it started, just as with a whole keeper.
        let pid = std::thread::spawn(move || {
            let pid = start("/bin/sleep", &["60"], &[], a, b, None).unwrap();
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
