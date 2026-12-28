//! Closes the program in before it reads the page. `sandbox_init` is marked as outdated by Apple and its profiles are not documented,
//! but Chrome and Safari use the same mechanism.
use std::ffi::{CStr, CString, c_char};

unsafe extern "C" {
    fn _set_user_dir_suffix(suffix: *const c_char) -> bool;
    fn confstr(name: i32, to: *mut c_char, size: usize) -> usize;
    fn sandbox_init(profile: *const c_char, flags: u64, error: *mut *mut c_char) -> i32;
}

/// Reading: the system and the folder of the page. The graphics card and the compiler of Metal. Nothing else: no network, no writing,
/// no other programs. `deny default` does not cover everything: macOS still answers who else runs, with which arguments, and what the
/// serial number of the Mac is. So such things are named here.
const PROFILE: &str = r#"(version 1)
(deny default)
(deny process-info* ipc-sysv* ipc-posix* nvram* sysctl* iokit-get-properties system-info)
(allow file-read-metadata (literal "/") (literal "/var") (literal "/tmp") (literal "/etc") @ABOVE)
(allow file-read* (literal "/") (subpath "/System") (subpath "/usr/lib") (subpath "/usr/share") (subpath "/Library/Apple") (subpath "/private/var/db/dyld") (literal "/dev/urandom") (literal "/dev/random") @READ)
; The same files once more, those of the user too, and what macOS keeps for its next start.
(deny file-read* (subpath "/System/Volumes"))
(allow file-map-executable (subpath "/System") (subpath "/usr/lib") @READ)
(allow sysctl-read (sysctl-name-prefix "hw.") (sysctl-name-prefix "machdep.cpu.") (sysctl-name-prefix "kern.os") (sysctl-name "kern.version" "kern.bootargs" "kern.maxfilesperproc" "kern.secure_kernel" "kern.usrstack64" "vm.footprint_suspend" "security.mac.lockdown_mode_state"))
(allow process-info* (target self))
(allow signal (target self))
; The graphics card, and no other driver. Not IOSurface: its pictures could be shared with other programs.
(allow iokit-open (iokit-user-client-class "AGXDeviceUserClient"))
; What Metal asks about the card (seen on one Mac with an M4). The registry also knows the serial number and all that is plugged in.
(allow iokit-get-properties (iokit-property "IOClassNameOverride" "SafeEjectRequested" "MetalPluginName" "MetalPluginClassName" "AAPL,slot-name" "model" "vendor-id" "gpu-core-count" "GPUConfigurationVariable"))
; The only service: the compiler for shaders, which has a sandbox of its own.
(allow mach-lookup (xpc-service-name "com.apple.MTLCompilerService"))
@STORE
"#;

/// A folder where Metal keeps the shaders it compiled, one for each `name`: without it each start of a page compiles all of them again.
/// It is in the user's folder for caches. Scripts have no way to files at all; a page that broke into this process could change only
/// the shaders of its own name. So a host should give each site a name of its own, and none in private windows.
fn store(kind: &str, name: &str) -> Result<String, String> {
    const CACHES: i32 = 65538;
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
        return Err("a name for shaders has only letters, digits and -".into());
    }
    let suffix = CString::new(format!("{kind}-{name}")).unwrap();
    let mut to = [0; 1024];
    // SAFETY: a text with an end, and a buffer with its size. `confstr` makes the folder.
    let n = unsafe { if _set_user_dir_suffix(suffix.as_ptr()) { confstr(CACHES, to.as_mut_ptr(), to.len()) } else { 0 } };
    if n == 0 || n > to.len() {
        return Err("no folder for shaders".into());
    }
    let path = unsafe { CStr::from_ptr(to.as_ptr()) }.to_string_lossy().into_owned();
    let path = std::fs::canonicalize(path).map_err(|e| e.to_string())?.display().to_string();
    // Never the folder of all programs.
    if path.contains(&format!("{kind}-{name}")) { Ok(path) } else { Err("no folder of our own for shaders".into()) }
}

/// The card of a Mac that is itself a program, as GitHub's are: another driver, and its pictures can only be reached through IOSurface.
const VIRTUAL: &str = r#"(allow iokit-open (iokit-user-client-class "AppleParavirtDeviceUserClient" "IOSurfaceRootUserClient"))"#;
fn is_virtual() -> bool {
    unsafe extern "C" {
        fn sysctlbyname(name: *const c_char, to: *mut i32, size: *mut usize, new: *const u8, n: usize) -> i32;
    }
    let (mut is, mut size) = (0, 4);
    // SAFETY: a number of ours and its size.
    unsafe { sysctlbyname(c"kern.hv_vmm_present".as_ptr(), &mut is, &mut size, std::ptr::null(), 0) == 0 && is == 1 }
}

/// `kind`: how the names of the folders for shaders begin.
pub fn close(read: &[String], shaders: Option<&str>, kind: &str) -> Result<(), String> {
    let clean = |p: &str| p.replace(['"', '\\'], "");
    // CoreFoundation wants to look at the program itself and its folder. Without that ImageIO ends the program at the first emoji.
    let own = std::env::current_exe().and_then(std::fs::canonicalize).map_err(|e| e.to_string())?;
    let own = [own.display().to_string(), own.parent().unwrap().display().to_string()];
    let list: String = own.iter().map(|p| format!("(literal \"{}\") ", clean(p))).chain(read.iter().map(|p| format!("(subpath \"{}\") ", clean(p)))).collect();
    let may = shaders.map(|n| store(kind, n)).transpose()?;
    // Whoever opens a file looks at each folder above it. Of all other files it stays unknown even whether they exist.
    let above: std::collections::BTreeSet<String> = read.iter().chain(&own).chain(&may).flat_map(|p| std::path::Path::new(p).ancestors().skip(1)).map(|p| format!("(literal \"{}\") ", clean(&p.display().to_string()))).collect();
    let may = may.map_or(String::new(), |p| format!("(allow file-read* file-write* file-issue-extension (subpath \"{}\"))", clean(&p)));
    let profile = CString::new(PROFILE.replace("@ABOVE", &above.into_iter().collect::<String>()).replace("@READ", &list).replace("@STORE", &format!("{may}{}", if is_virtual() { VIRTUAL } else { "" }))).unwrap();
    let mut e = std::ptr::null_mut();
    if unsafe { sandbox_init(profile.as_ptr(), 0, &mut e) } == 0 {
        return Ok(());
    }
    Err(if e.is_null() { "the sandbox did not start".into() } else { unsafe { CStr::from_ptr(e) }.to_string_lossy().into() })
}

/// What is still possible, for the test.
#[allow(dead_code)]
pub fn check() -> String {
    let yes = |ok: bool| if ok { "yes" } else { "no" };
    let file = std::env::temp_dir().join("owl-stage-check");
    let home = std::env::var("HOME").unwrap_or_default();
    format!(
        "read the home folder: {}, read a settings file: {}, write a file: {}, open a connection: {}, start a program: {}",
        yes(std::fs::read_dir(&home).is_ok()),
        yes(std::fs::read(format!("{home}/.zshrc")).is_ok()),
        yes(std::fs::write(&file, "x").and_then(|_| std::fs::remove_file(&file)).is_ok()),
        yes(std::net::TcpListener::bind("127.0.0.1:0").and_then(|l| std::net::TcpStream::connect(l.local_addr()?)).is_ok()),
        yes(std::process::Command::new("/usr/bin/true").status().is_ok()),
    )
}
