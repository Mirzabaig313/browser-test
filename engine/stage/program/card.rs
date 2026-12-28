//! `owl-card`: the process that draws for one page on Linux. The keeper starts it when a page first wants to draw. It has the drivers and no script:
//! see src/far.rs. Its input is the socket that says whether the page still lives, its output the shared memory.
//!
//! `owl-card --check`: what this process can still do when it is closed in; `--check --open`: the same without closing it, which shows that the
//! questions are good ones.
#[cfg(target_os = "linux")]
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let folder = std::env::current_exe().ok().and_then(|p| Some(p.parent()?.to_str()?.to_string())).unwrap_or_default();
    owl_box::count_shared();
    owl_box::owl_box_begin();
    if args.first().is_some_and(|a| a == "--check") {
        std::process::exit(check(&folder, args.len() > 1));
    }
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
    if let Err(e) = owl_stage::far::load(&folder) {
        stop(&e);
    }
    if let Err(e) = owl_box::close_card() {
        stop(&format!("the card is not closed in: {e}"));
    }
    owl_stage::far::serve(line, stop, &folder);
    stop("");
}

/// The same source serves the library of a Mac, where the page's scripts run beside it, so it names these functions of JavaScriptCore. This process has no
/// scripts: it is built without JavaScriptCore, and none of them is ever called.
#[cfg(target_os = "linux")]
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
#[cfg(not(target_os = "linux"))]
fn main() {}
