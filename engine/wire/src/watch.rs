//! Ends the program when it takes too much memory, or when the one that started it is gone.
//! A thread of its own, so that it works while a page is taken apart too.

use std::os::unix::process::parent_id;
use std::thread;
use std::time::Duration;

unsafe extern "C" {
    fn _exit(code: i32) -> !;
    #[cfg(target_os = "macos")]
    fn proc_pid_rusage(pid: i32, flavor: i32, room: *mut u8) -> i32;
}

/// Bytes that a process takes, counted as `watch.py` of Owl Headless does.
#[cfg(target_os = "macos")]
fn taken(pid: u32) -> u64 {
    let mut room = [0u8; 512];
    // SAFETY: flavor 2 writes 160 bytes, and there is room for 512.
    if unsafe { proc_pid_rusage(pid as i32, 2, room.as_mut_ptr()) } != 0 {
        return 0;
    }
    // The footprint is the field at 72.
    u64::from_ne_bytes(room[72..80].try_into().unwrap())
}

#[cfg(not(target_os = "macos"))]
fn taken(pid: u32) -> u64 {
    let status = std::fs::read_to_string(format!("/proc/{pid}/status")).unwrap_or_default();
    let own = status.lines().filter(|l| ["RssAnon:", "RssShmem:", "VmSwap:"].iter().any(|k| l.starts_with(k)));
    own.filter_map(|l| l.split_whitespace().nth(1)?.parse::<u64>().ok()).sum::<u64>() * 1024
}

/// Exit code 90, as there: more than `most` bytes together with the program that started this one.
pub fn begin(most: u64) {
    let parent = parent_id();
    thread::spawn(move || {
        loop {
            let code = if parent_id() != parent {
                0
            } else if taken(std::process::id()) + taken(parent) > most {
                90
            } else {
                thread::sleep(Duration::from_millis(50));
                continue;
            };
            // SAFETY: nothing here is written to a file that would have to be closed.
            unsafe { _exit(code) }
        }
    });
}
