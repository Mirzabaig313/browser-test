//! What the keeper asks of the system itself: how much memory a process uses, where its own program lies, how a page process is started.
//! Each system has its own half with the same functions, so that nobody else has to know which one this is.
#[cfg(target_os = "linux")]
#[path = "system/linux.rs"]
mod half;
#[cfg(target_os = "macos")]
#[path = "system/mac.rs"]
mod half;

pub use half::{caches, own_file, own_path, settle, start};
pub use half::line;
use std::path::Path;

/// Memory now and at most, in bytes, and the time of the processor in milliseconds. Memory is what the process alone keeps from others:
/// not the pages of programs and files, which the system can take back at any time.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Usage {
    pub now: u64,
    pub most: u64,
    pub ms: u64,
}

/// All 0 for a process that is over, or that may not be looked at.
pub fn usage(pid: i32) -> Usage {
    if pid > 0 { half::usage(pid).unwrap_or_default() } else { Usage::default() }
}

/// Removes a folder with all that is in it. Links in it are removed and never followed, also when somebody changes it meanwhile: that is
/// how `remove_dir_all` works.
pub fn remove(at: &Path) -> bool {
    std::fs::remove_dir_all(at).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    #[test]
    fn memory_that_is_used_is_counted_and_given_back() {
        let me = std::process::id() as i32;
        let before = usage(me);
        let mut large = vec![1u8; 200 << 20];
        large.iter_mut().step_by(4096).for_each(|b| *b = std::hint::black_box(2));
        let with = usage(me);
        let begun = Instant::now();
        for _ in 0..100 {
            std::hint::black_box(usage(me));
        }
        let each = begun.elapsed() / 100;
        drop(std::hint::black_box(large));
        let after = usage(me);
        println!("before {} MB, with 200 MB more {} MB, after {} MB, most {} MB; asking takes {each:?}", before.now >> 20, with.now >> 20, after.now >> 20, after.most >> 20);
        // Other tests run at the same time, so this is not exact.
        assert!(before.now > 0 && with.now >= before.now + (150 << 20) && after.most + (50 << 20) >= with.now);
        // macOS keeps large blocks for a while.
        assert!(cfg!(target_os = "macos") || after.now + (100 << 20) < with.now);
        // It is asked every 50 ms, for each page.
        assert!(each < Duration::from_millis(1), "{each:?}");
    }

    #[test]
    fn nobody_uses_nothing() {
        let mut c = std::process::Command::new("sleep").arg("60").spawn().unwrap();
        let pid = c.id() as i32;
        std::thread::sleep(Duration::from_millis(100));
        assert!(usage(pid).now > 0);
        c.kill().unwrap();
        c.wait().unwrap();
        assert_eq!(usage(pid), Usage::default());
        assert_eq!(usage(0), Usage::default());
        assert_eq!(usage(-1), Usage::default());
    }

    #[test]
    fn the_program_knows_its_file() {
        let is = std::env::current_exe().unwrap().canonicalize().unwrap();
        assert_eq!(own_path().unwrap().canonicalize().unwrap(), is);
        assert_eq!(own_file().unwrap().canonicalize().unwrap(), is);
    }

    #[test]
    fn links_are_not_followed_when_a_folder_goes() {
        let d = std::env::temp_dir().join(format!("owl-remove-{}", std::process::id()));
        std::fs::create_dir_all(d.join("goes/in")).unwrap();
        std::fs::create_dir_all(d.join("stays")).unwrap();
        std::fs::write(d.join("stays/file"), "mine").unwrap();
        std::fs::write(d.join("goes/in/file"), "x").unwrap();
        std::os::unix::fs::symlink(d.join("stays"), d.join("goes/link")).unwrap();
        assert!(remove(&d.join("goes")));
        assert!(!d.join("goes").exists());
        assert_eq!(std::fs::read(d.join("stays/file")).unwrap(), b"mine");
        assert!(!remove(&d.join("goes")));
        std::fs::remove_dir_all(&d).unwrap();
    }
}
