//! How long scripts are inside calls of this library: making shaders and pipelines, waiting for the card, painting. That is not the time of the script, so the
//! page takes it off, up to a limit: see `owl_line_waited` in `box/src/line.rs`.
use std::cell::Cell;
use std::time::{Duration, Instant};

thread_local! {
    static SPENT: Cell<Duration> = const { Cell::new(Duration::ZERO) };
    static INSIDE: Cell<bool> = const { Cell::new(false) };
}

/// Counts from here until it is dropped. A call inside another one is counted once.
pub struct Inside(Option<Instant>);
impl Inside {
    pub fn new() -> Inside {
        Inside((!INSIDE.replace(true)).then(Instant::now))
    }
}
impl Drop for Inside {
    fn drop(&mut self) {
        if let Some(t) = self.0 {
            INSIDE.set(false);
            SPENT.set(SPENT.get() + t.elapsed());
        }
    }
}

/// For this thread: microseconds since it was asked last.
#[unsafe(no_mangle)]
pub extern "C" fn owl_stage_spent() -> u64 {
    SPENT.replace(Duration::ZERO).as_micros() as u64
}
