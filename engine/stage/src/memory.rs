//! Large pieces of memory come straight from the system and go straight back. macOS' own malloc keeps freed ones: after loading a model
//! with five textures it held 136 MB that nobody used.
use std::alloc::{GlobalAlloc, Layout, System};
use std::ffi::c_void;

unsafe extern "C" {
    fn mmap(at: *mut c_void, n: usize, protect: i32, flags: i32, file: i32, offset: i64) -> *mut c_void;
    fn munmap(at: *mut c_void, n: usize) -> i32;
}
const LARGE: usize = 1 << 20;
const ALONE: i32 = if cfg!(target_os = "macos") { 0x1002 } else { 0x22 };

/// `#[global_allocator] static MEMORY: owl_stage::Memory = owl_stage::Memory;` in the program that uses the stage.
pub struct Memory;
// SAFETY: a piece is freed the way it was made, because both look only at the layout, which is the same both times.
unsafe impl GlobalAlloc for Memory {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        if l.size() < LARGE || l.align() > 16384 {
            return unsafe { System.alloc(l) };
        }
        // 3: read and write; private, without a file. The memory is empty.
        let p = unsafe { mmap(std::ptr::null_mut(), l.size(), 3, ALONE, -1, 0) };
        if p as isize == -1 { std::ptr::null_mut() } else { p as *mut u8 }
    }
    unsafe fn alloc_zeroed(&self, l: Layout) -> *mut u8 {
        if l.size() < LARGE || l.align() > 16384 { unsafe { System.alloc_zeroed(l) } } else { unsafe { self.alloc(l) } }
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        if l.size() < LARGE || l.align() > 16384 { unsafe { System.dealloc(p, l) } } else { unsafe { munmap(p as *mut c_void, l.size()) }; }
    }
}

/// Memory of this program as the kernel counts it, without what lies in files: now, and at most with them, in bytes.
#[cfg(target_os = "linux")]
pub fn footprint() -> (u64, u64) {
    let text = std::fs::read_to_string("/proc/self/status").unwrap_or_default();
    let line = |name: &str| text.lines().find_map(|l| l.strip_prefix(name)?.trim().trim_end_matches(" kB").parse::<u64>().ok()).unwrap_or(0) << 10;
    (line("RssAnon:") + line("RssShmem:"), line("VmHWM:"))
}
/// Memory of this program as macOS counts it, graphics memory included: now and at most, in bytes.
#[cfg(target_os = "macos")]
pub fn footprint() -> (u64, u64) {
    unsafe extern "C" {
        fn proc_pid_rusage(pid: i32, flavor: i32, room: *mut u64) -> i32;
    }
    let mut room = [0u64; 64];
    unsafe { proc_pid_rusage(std::process::id() as i32, 4, room.as_mut_ptr()) };
    (room[9], room[30])
}
