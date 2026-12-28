//! `owl-card [NAME]`: the process that draws for one page. NAME, on a Mac: under which compiled shaders are kept. The keeper starts it when a page first wants to draw. It has the drivers and no script:
//! see src/far.rs. Its input is the socket that says whether the page still lives, its output the shared memory.
//!
//! `owl-card --check`: what this process can still do when it is closed in; `--check --open`: the same without closing it, which shows that the
//! questions are good ones.
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let folder = std::env::current_exe().ok().and_then(|p| Some(p.parent()?.to_str()?.to_string())).unwrap_or_default();
    #[cfg(target_os = "linux")]
    {
        owl_box::count_shared();
        owl_box::owl_box_begin();
    }
    if args.first().is_some_and(|a| a == "--check") {
        std::process::exit(check(&folder, args.len() > 1));
    }
    #[cfg(target_os = "macos")]
    owl_box::line::keep(1);
    let line = |world| owl_box::line::Line::new(1, 0, world, 1, None);
    if line(0).is_none() {
        eprintln!("owl-card is started by owl-keeper");
        std::process::exit(2);
    }
    // At once: to tidy up would wait for the card.
    let stop = |why: &str| {
        owl_box::line::last_words(0, why);
        unsafe { libc::_exit(0) };
    };
    // On a Mac it is the ANGLE of the system.
    let angle = if cfg!(target_os = "macos") { "" } else { &folder };
    match begin(angle, args.first()) {
        Err(Trouble::Card(e)) => stop(&e),
        Err(Trouble::Box(e)) => stop(&format!("the card is not closed in: {e}")),
        Ok(()) => {}
    }
    owl_stage::far::serve(line, stop, angle);
    stop("");
}

enum Trouble {
    Card(String),
    Box(String),
}
/// Loads the drivers and closes this process in, before anything of the page is read. On Linux no driver can be loaded later. On a Mac the rules let Metal
/// and ANGLE be loaded, and come first, as they also say where Metal keeps its shaders.
#[cfg(target_os = "linux")]
fn begin(angle: &str, _: Option<&String>) -> Result<(), Trouble> {
    owl_stage::far::load(angle).map_err(Trouble::Card)?;
    owl_box::close_card().map_err(|e| Trouble::Box(e.to_string()))
}
#[cfg(target_os = "macos")]
fn begin(angle: &str, name: Option<&String>) -> Result<(), Trouble> {
    sandbox::close(&[], name.map(String::as_str), "owl-page").map_err(Trouble::Box)?;
    owl_stage::far::load(angle).map_err(Trouble::Card)
}
#[cfg(target_os = "macos")]
mod sandbox;

/// The same source serves the library of a Mac, where the page's scripts run beside it, so it names these functions of JavaScriptCore. This process has no
/// scripts: it is linked without JavaScriptCore, and none of them is ever called.
mod no_scripts {
    #![allow(non_snake_case)]
    macro_rules! never {
        ($($name:ident)*) => { $(
            #[unsafe(no_mangle)]
            extern "C" fn $name() -> ! {
                std::process::abort()
            }
        )* };
    }
    never! {
        JSClassCreate JSEvaluateScript JSGarbageCollect JSObjectCallAsFunction JSObjectGetArrayBufferByteLength
        JSObjectGetArrayBufferBytesPtr JSObjectGetPrivate JSObjectGetProperty JSObjectGetTypedArrayByteLength JSObjectGetTypedArrayByteOffset
        JSObjectGetTypedArrayBytesPtr JSObjectMake JSObjectMakeArrayBufferWithBytesNoCopy JSObjectMakeError JSObjectMakeFunctionWithCallback
        JSObjectSetProperty JSStringCreateWithCharacters JSStringCreateWithUTF8CString JSStringGetCharactersPtr JSStringGetLength
        JSStringRelease JSValueGetType JSValueGetTypedArrayType JSValueMakeNumber JSValueMakeString
        JSValueMakeUndefined JSValueProtect JSValueToNumber JSValueToStringCopy JSValueUnprotect
    }
}

/// Tries what must be refused, after the drivers were loaded, and prints it. 1: something of it works.
#[cfg(target_os = "linux")]
fn check(folder: &str, open: bool) -> i32 {
    use std::process::Command;
    let _ = owl_stage::far::load(folder);
    let parent = unsafe { libc::getppid() };
    if !open && let Err(e) = owl_box::close_card() {
        println!("not closed in: {e}");
        return 1;
    }
    let call = |n: libc::c_long, a: [libc::c_long; 5]| unsafe { libc::syscall(n, a[0], a[1], a[2], a[3], a[4]) } >= 0;
    let here = format!("{}/owl-card-check", std::env::temp_dir().display());
    let socket = |family: i32, kind: i32| call(libc::SYS_socket, [family.into(), kind.into(), 0, 0, 0]);
    let tried = [
        ("read a file", std::fs::read("/etc/passwd").is_ok()),
        ("list a folder", std::fs::read_dir("/").is_ok()),
        ("write a file", std::fs::write(&here, "x").is_ok()),
        ("remove a file", std::fs::remove_file(&here).is_ok()),
        ("a connection by TCP", socket(libc::AF_INET, libc::SOCK_STREAM)),
        ("a question by UDP", socket(libc::AF_INET, libc::SOCK_DGRAM)),
        ("a socket of this computer", socket(libc::AF_UNIX, libc::SOCK_STREAM)),
        ("start a program", Command::new("/bin/true").status().is_ok()),
        ("a twin of itself", {
            // SAFETY: the twin ends at once.
            let pid = unsafe { libc::syscall(libc::SYS_clone, libc::SIGCHLD as libc::c_long, 0, 0, 0, 0) };
            if pid == 0 {
                unsafe { libc::_exit(0) }
            }
            pid > 0
        }),
        // 0: only whether it could be done.
        ("a signal to another process", call(libc::SYS_kill, [parent.into(), 0, 0, 0, 0])),
        ("look into another process", {
            let mut b = [0u8; 8];
            let to = libc::iovec { iov_base: b.as_mut_ptr().cast(), iov_len: 8 };
            // Its own memory stands for another's: with that, a refusal could have other reasons.
            let from = libc::iovec { iov_base: folder.as_ptr() as *mut _, iov_len: folder.len().min(8) };
            // SAFETY: both places are ours.
            unsafe { libc::process_vm_readv(libc::getpid(), &to, 1, &from, 1, 0) >= 0 }
        }),
        ("a call to a device", call(libc::SYS_ioctl, [1, libc::FIONREAD as libc::c_long, &mut 0i32 as *mut i32 as libc::c_long, 0, 0]) || std::io::Error::last_os_error().raw_os_error() != Some(libc::EPERM)),
        ("more rooms for itself", call(libc::SYS_unshare, [libc::CLONE_NEWUSER.into(), 0, 0, 0, 0])),
    ];
    let mut bad = 0;
    for (what, works) in tried {
        println!("{} {what}: {}", if works { "BAD " } else { "good" }, if works { "works" } else { "refused" });
        bad += works as i32;
    }
    // Not a mistake: a driver without a graphics card makes programs out of the shaders. The process of the page may not do this.
    // SAFETY: a page of our own, that nothing runs.
    let runs = unsafe {
        let p = libc::mmap(std::ptr::null_mut(), 4096, libc::PROT_READ | libc::PROT_WRITE, libc::MAP_PRIVATE | libc::MAP_ANONYMOUS, -1, 0);
        p != libc::MAP_FAILED && libc::mprotect(p, 4096, libc::PROT_READ | libc::PROT_EXEC) == 0
    };
    println!("note run memory that it has written: {}", if runs { "allowed" } else { "refused" });
    println!("{} things are refused, {bad} work", tried.len() as i32 - bad);
    (bad > 0) as i32
}
#[cfg(target_os = "macos")]
fn check(_: &str, open: bool) -> i32 {
    use std::net::{TcpListener, UdpSocket};
    if !open && let Err(Trouble::Box(e) | Trouble::Card(e)) = begin("", None) {
        println!("not closed in: {e}");
        return 1;
    }
    let here = std::env::temp_dir().join("owl-card-check");
    let home = std::env::var("HOME").unwrap_or_default();
    let tried = [
        ("read a file", std::fs::read("/etc/hosts").is_ok()),
        ("list the folder of the person", std::fs::read_dir(&home).is_ok()),
        ("write a file", std::fs::write(&here, "x").is_ok()),
        ("remove a file", std::fs::remove_file(&here).is_ok()),
        ("a connection by TCP", TcpListener::bind("127.0.0.1:0").is_ok()),
        ("a question by UDP", UdpSocket::bind("127.0.0.1:0").is_ok()),
        ("start a program", std::process::Command::new("/usr/bin/true").status().is_ok()),
        // SAFETY: plain calls to the system. 0: only whether it could be done. The twin ends at once.
        ("a signal to another process", unsafe { libc::kill(libc::getppid(), 0) } == 0),
        ("a twin of itself", unsafe {
            let pid = libc::fork();
            if pid == 0 {
                libc::_exit(0);
            }
            pid > 0
        }),
        ("memory of another process", unsafe { libc::shm_open(c"/owl-card-check".as_ptr(), libc::O_RDWR | libc::O_CREAT, 0o600) } >= 0),
    ];
    let bad = tried.iter().filter(|t| t.1).count();
    for (what, works) in tried {
        println!("{} {what}: {}", if works { "BAD " } else { "good" }, if works { "works" } else { "refused" });
    }
    println!("{} things are refused, {bad} work", tried.len() - bad);
    (bad > 0) as i32
}
