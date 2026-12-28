//! What the page process needs of the system besides Blood: on Linux how it is closed in (on a Mac `page/sandbox.blood` does that), and on both the line
//! to the process of the graphics card.
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
mod linux;
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
pub use linux::*;
#[cfg(any(target_os = "macos", all(target_os = "linux", target_arch = "x86_64")))]
pub mod line;

/// The keeper gave this process a line to one for the graphics card: see `line.rs`. It is taken into memory now, as nothing can be later.
#[cfg(target_os = "macos")]
#[unsafe(no_mangle)]
pub extern "C" fn owl_box_keep_line() {
    line::keep(3);
}
#[cfg(target_os = "macos")]
#[unsafe(no_mangle)]
pub extern "C" fn owl_box_has_line() -> bool {
    line::kept()
}
