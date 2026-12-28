//! Closes the page process in before it reads anything of a stranger. `sandbox_init` is marked as outdated by Apple and its profiles
//! are not documented, but Chrome and Safari use the same mechanism.
//!
//! The process may read the libraries of the system and talk to the one that started it, through the pipes that it already has.
//! No network, no files of the person, no writing, no programs, no other processes. All that it wants from the network, it has to ask for.
use std::ffi::{CStr, CString, c_char};

unsafe extern "C" {
    fn sandbox_init(profile: *const c_char, flags: u64, error: *mut *mut c_char) -> i32;
}

const PROFILE: &str = r#"(version 1)
(deny default)
(allow file-read-metadata (subpath "/System") (subpath "/usr/lib"))
(allow file-read* (literal "/") (subpath "/System/Library") (subpath "/System/Volumes/Preboot/Cryptexes") (subpath "/usr/lib") (subpath "/usr/share/icu") (subpath "/usr/share/zoneinfo") (subpath "/private/var/db/timezone") (subpath "/private/var/db/dyld") (literal "/dev/urandom") (literal "/dev/random"))
(allow file-map-executable (subpath "/System/Library") (subpath "/usr/lib"))
(allow sysctl-read)
(allow process-info* (target self))
(allow signal (target self))
(allow dynamic-code-generation)
"#;

pub fn close() -> Result<(), String> {
    let profile = CString::new(PROFILE).unwrap();
    let mut e = std::ptr::null_mut();
    if unsafe { sandbox_init(profile.as_ptr(), 0, &mut e) } == 0 {
        return Ok(());
    }
    Err(if e.is_null() { "the sandbox did not start".into() } else { unsafe { CStr::from_ptr(e) }.to_string_lossy().into() })
}

/// What is still possible, for the test. All of these should be `no`.
pub fn check() -> String {
    let yes = |ok: bool| if ok { "yes" } else { "no" };
    let home = std::env::var("HOME").unwrap_or_default();
    format!(
        "read the home folder: {}, read a settings file: {}, read the hosts file: {}, write a file: {}, listen: {}, connect: {}, look up a name: {}, start a program: {}",
        yes(std::fs::read_dir(&home).is_ok()),
        yes(std::fs::read(format!("{home}/.zshrc")).is_ok()),
        yes(std::fs::read("/etc/hosts").is_ok()),
        yes(std::fs::write("/tmp/owl-world-check", "x").is_ok()),
        yes(std::net::TcpListener::bind("127.0.0.1:0").is_ok()),
        yes(std::net::TcpStream::connect_timeout(&"1.1.1.1:443".parse().unwrap(), std::time::Duration::from_secs(2)).is_ok()),
        yes(std::net::ToSocketAddrs::to_socket_addrs("example.com:80").is_ok()),
        yes(std::process::Command::new("/usr/bin/true").status().is_ok()),
    )
}
