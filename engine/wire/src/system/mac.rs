//! macOS.
use super::Usage;
use std::ffi::{OsString, c_void};
use std::io;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::os::unix::ffi::OsStringExt;
use std::os::unix::fs::MetadataExt;
use std::path::PathBuf;

/// Nothing to do: each pipe and socket says for itself that it wants no signal.
pub fn settle() {}

/// `keeper/child.blood` starts processes here itself: macOS has a flag for all that is needed.
pub fn start(_: &str, _: &[&str], _: &[&str], _: i32, _: i32, _: Option<[i32; 2]>) -> io::Result<i32> {
    Err(io::Error::from_raw_os_error(libc::ENOSYS))
}

/// The size of the memory between a page and the process of the graphics card: `SIZE` in `box/src/line.rs`.
const LINE: libc::off_t = 9 * (4096 + (2 << 20));

/// What a page needs to speak to a process for the graphics card: shared memory, the page's end of a socket, and the card's. The memory has no
/// name any more when this returns, and macOS lets its size be set only once, so neither side can take it from under the other one. All three
/// have high numbers: 3 and 4 are where the page finds its own.
pub fn line() -> io::Result<[OwnedFd; 3]> {
    let good = |n: i32| if n < 0 { Err(io::Error::last_os_error()) } else { Ok(n) };
    // SAFETY: plain calls to the system; each number belongs to one `OwnedFd` as soon as it is known.
    unsafe {
        let own = |n: i32| -> io::Result<OwnedFd> { Ok(OwnedFd::from_raw_fd(good(n)?)) };
        let high = |f: OwnedFd| own(libc::fcntl(f.as_raw_fd(), libc::F_DUPFD_CLOEXEC, 10));
        let mut n = [0u8; 12];
        libc::arc4random_buf(n.as_mut_ptr().cast(), n.len());
        let name = n.iter().fold(String::from("/owl"), |s, b| format!("{s}{b:02x}"));
        let name = std::ffi::CString::new(name)?;
        let memory = own(libc::shm_open(name.as_ptr(), libc::O_RDWR | libc::O_CREAT | libc::O_EXCL, 0o600))?;
        good(libc::shm_unlink(name.as_ptr()))?;
        good(libc::ftruncate(memory.as_raw_fd(), LINE))?;
        let mut s = [0; 2];
        good(libc::socketpair(libc::AF_UNIX, libc::SOCK_STREAM, 0, s.as_mut_ptr()))?;
        let s = s.map(|n| OwnedFd::from_raw_fd(n));
        for f in &s {
            good(libc::setsockopt(f.as_raw_fd(), libc::SOL_SOCKET, libc::SO_NOSIGPIPE, (&raw const ONE).cast(), 4))?;
        }
        let [page, card] = s;
        Ok([high(memory)?, high(page)?, high(card)?])
    }
}
static ONE: i32 = 1;

/// The number that Activity Monitor shows as memory.
pub fn usage(pid: i32) -> Option<Usage> {
    // SAFETY: plain numbers, for which 0 is a good value.
    let (mut u, mut base) = unsafe { (std::mem::zeroed::<libc::rusage_info_v4>(), std::mem::zeroed::<libc::mach_timebase_info>()) };
    // SAFETY: both places are ours and of the kind that is asked for.
    #[allow(deprecated)] // the advice is another package for one number
    let bad = unsafe { libc::proc_pid_rusage(pid, libc::RUSAGE_INFO_V4, (&raw mut u).cast()) != 0 || libc::mach_timebase_info(&raw mut base) != 0 };
    if bad || base.denom == 0 {
        return None;
    }
    let ticks = u128::from(u.ri_user_time) + u128::from(u.ri_system_time);
    let ms = ticks * u128::from(base.numer) / u128::from(base.denom) / 1_000_000;
    Some(Usage { now: u.ri_phys_footprint, most: u.ri_lifetime_max_phys_footprint, ms: ms as u64 })
}

/// The path of the program that runs here.
pub fn own_path() -> Option<PathBuf> {
    let mut room = vec![0u8; libc::PROC_PIDPATHINFO_MAXSIZE as usize];
    // SAFETY: the place is ours, with its size.
    let n = unsafe { libc::proc_pidpath(libc::getpid(), room.as_mut_ptr().cast::<c_void>(), room.len() as u32) };
    room.truncate(usize::try_from(n).ok().filter(|n| *n > 0)?);
    Some(OsString::from_vec(room).into())
}

/// The same, but nothing when another file lies there now. (To start it by its number, `/.vol/disk/file`, would be surer, but then Apple's
/// check of certificates does not work.)
pub fn own_file() -> Option<PathBuf> {
    // `struct proc_regionwithpathinfo`: the first piece of memory is the program itself. The numbers of its disk and its file are in it.
    let mut room = [0u8; 1272];
    // SAFETY: the place is ours, with its size.
    let n = unsafe { libc::proc_pidinfo(libc::getpid(), 8, 0, room.as_mut_ptr().cast::<c_void>(), room.len() as i32) };
    if n != room.len() as i32 {
        return None;
    }
    let disk = u32::from_le_bytes(room[96..100].try_into().ok()?);
    let file = u64::from_le_bytes(room[104..112].try_into().ok()?);
    let path = own_path()?;
    let m = path.metadata().ok()?;
    (file != 0 && m.ino() == file && m.dev() as u32 == disk).then_some(path)
}

/// The folder for caches of this person. Nobody else may write there.
pub fn caches() -> Option<PathBuf> {
    let mut room = vec![0u8; 1024];
    // SAFETY: the place is ours, with its size.
    let n = unsafe { libc::confstr(libc::_CS_DARWIN_USER_CACHE_DIR, room.as_mut_ptr().cast(), room.len()) };
    // With the zero at its end.
    if n < 3 || n > room.len() {
        return None;
    }
    room.truncate(n - 1);
    room.starts_with(b"/").then(|| OsString::from_vec(room).into())
}
