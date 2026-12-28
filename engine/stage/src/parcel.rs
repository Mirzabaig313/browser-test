//! What goes from one thread to another: copies of script values, and the picture of a canvas that is drawn in another thread.
use crate::picture::{Held, Picture};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

/// A script value without a script context. Made by `Stage::pack`, read by `Stage::unpack` of any stage in the program.
#[derive(Default)]
pub struct Parcel {
    pub(crate) text: String,
    /// Each is taken once.
    pub(crate) bytes: Vec<Option<Vec<u8>>>,
    pub(crate) pictures: Vec<Option<Held>>,
    pub(crate) mirrors: Vec<Arc<Mirror>>,
}
impl Parcel {
    /// About how much memory it takes: a host should stop a page that fills a queue nobody reads.
    pub fn size(&self) -> usize {
        self.text.len() + self.bytes.iter().flatten().map(Vec::len).sum::<usize>() + self.pictures.iter().flatten().map(Held::bytes).sum::<usize>()
    }
}

/// The picture of a canvas for another thread. The one that looks asks, and the one that draws answers after its next task: copying
/// each picture would cost 240 MB a second for a canvas of the size of a window.
#[derive(Default)]
pub struct Mirror {
    seen: Mutex<Seen>,
    ready: Condvar,
}
#[derive(Default)]
struct Seen {
    wanted: bool,
    count: u64,
    picture: Option<Picture>,
}
impl Mirror {
    /// Whether somebody asked since the last time.
    pub fn wanted(&self) -> bool {
        std::mem::take(&mut self.seen.lock().unwrap().wanted)
    }
    pub fn put(&self, p: Picture) {
        let mut l = self.seen.lock().unwrap();
        l.picture = Some(p);
        l.count += 1;
        self.ready.notify_all();
    }
    /// Waits a moment. A thread that is busy for longer shows what it showed before.
    pub fn ask(&self, most: Duration) -> Option<Picture> {
        let mut l = self.seen.lock().unwrap();
        let old = l.count;
        l.wanted = true;
        self.ready.wait_timeout_while(l, most, |l| l.count == old).ok()?.0.picture.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asks_another_thread() {
        let m = Arc::new(Mirror::default());
        assert!(m.ask(Duration::from_millis(5)).is_none());
        assert!(m.wanted());
        let n = m.clone();
        let t = std::thread::spawn(move || {
            while !n.wanted() {
                std::thread::yield_now();
            }
            n.put(Picture::new(1, 1, vec![1, 2, 3, 4], false).unwrap());
        });
        assert_eq!(m.ask(Duration::from_secs(5)).unwrap().data, [1, 2, 3, 4]);
        t.join().unwrap();
    }
}
