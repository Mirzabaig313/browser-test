//! The drivers in a thread of their own, for pages that draw many things. With 5,000 meshes ANGLE takes 43 % of the time and wgpu 35 %,
//! which the script can use. `Gl` or `Gpu` itself goes there and comes back, so one thread at a time has it. A page with short lists
//! never starts the thread.
use std::sync::mpsc::{Receiver, Sender, SyncSender, channel, sync_channel};

/// A list of this many words is worth the way: there will be more.
const LONG: usize = 1 << 13;
/// For the tests: everything goes to the thread.
fn long() -> usize {
    static L: std::sync::OnceLock<usize> = std::sync::OnceLock::new();
    *L.get_or_init(|| if std::env::var_os("OWL_STAGE_FAR").is_some() { 0 } else { LONG })
}
/// Jobs that may wait. Then the script waits too.
const AHEAD: usize = 12;

pub trait Driver: 'static {
    const NAME: &'static str;
    type Job: Send;
    fn work(&mut self, job: Self::Job) -> Result<(), String>;
    /// Whether it may go to another thread now.
    fn free(&self) -> bool {
        true
    }
    /// Before it does.
    fn leave(&mut self) {}
}

struct Moved<T>(Box<T>);
// SAFETY: `Driver::leave` ends what belongs to one thread: the current context of ANGLE. Error scopes of wgpu also belong to one thread, so with
// them `Driver::free` says no. The `Rc`s inside lead to nothing outside.
unsafe impl<T> Send for Moved<T> {}

enum Note<T: Driver> {
    Take(Moved<T>),
    Do(T::Job),
    Back,
}
struct Thread<T: Driver> {
    jobs: SyncSender<Note<T>>,
    back: Receiver<(Moved<T>, Result<(), String>)>,
}
pub struct Lane<T: Driver> {
    here: Option<Box<T>>,
    thread: Option<Thread<T>>,
    away: bool,
}
impl<T: Driver> Default for Lane<T> {
    fn default() -> Self {
        Lane { here: None, thread: None, away: false }
    }
}
fn fault<T: Driver>() -> String {
    format!("{} had a fault", T::NAME)
}
impl<T: Driver> Lane<T> {
    pub fn open(&mut self, x: T) {
        self.here = Some(Box::new(x));
    }
    /// What there is, after all jobs that were sent before. Their first error comes out here.
    pub fn get(&mut self) -> Result<Option<&mut T>, String> {
        if self.away {
            self.away = false;
            let t = self.thread.as_ref().ok_or_else(fault::<T>)?;
            // Both fail only when the thread had a fault. Then the driver is gone, and every later call says so.
            let _ = t.jobs.send(Note::Back);
            let (x, r) = t.back.recv().map_err(|_| fault::<T>())?;
            self.here = Some(x.0);
            r?;
        }
        Ok(self.here.as_deref_mut())
    }
    pub fn must(&mut self) -> Result<&mut T, String> {
        self.get()?.ok_or_else(|| format!("no {}", T::NAME))
    }
    /// If it is in this thread. Else use `send`: `get` would wait.
    pub fn near(&mut self) -> Option<&mut T> {
        if self.away { None } else { self.here.as_deref_mut() }
    }
    /// Whether a job of so many words should be sent and not done here.
    pub fn far(&self, words: usize) -> bool {
        self.away || words >= long() && self.here.as_ref().is_some_and(|x| x.free())
    }
    pub fn send(&mut self, job: T::Job) -> Result<(), String> {
        if !self.away {
            let mut x = self.here.take().ok_or_else(|| format!("no {}", T::NAME))?;
            if self.thread.is_none() {
                match start() {
                    Ok(t) => self.thread = Some(t),
                    Err(e) => {
                        self.here = Some(x);
                        return Err(e);
                    }
                }
            }
            x.leave();
            self.thread.as_ref().unwrap().jobs.send(Note::Take(Moved(x))).map_err(|_| fault::<T>())?;
            self.away = true;
        }
        self.thread.as_ref().unwrap().jobs.send(Note::Do(job)).map_err(|_| fault::<T>())
    }
}
impl<T: Driver> Drop for Lane<T> {
    fn drop(&mut self) {
        let _ = self.get();
    }
}

fn start<T: Driver>() -> Result<Thread<T>, String> {
    let (jobs, list) = sync_channel(AHEAD);
    let (done, back) = channel();
    std::thread::Builder::new().name(T::NAME.into()).spawn(move || work(list, done)).map_err(|e| e.to_string())?;
    Ok(Thread { jobs, back })
}
/// What Metal makes on the way is let go at the end.
fn pool<T>(f: impl FnOnce() -> T) -> T {
    #[cfg(target_os = "macos")]
    return objc2::rc::autoreleasepool(|_| f());
    #[cfg(not(target_os = "macos"))]
    f()
}
fn work<T: Driver>(list: Receiver<Note<T>>, done: Sender<(Moved<T>, Result<(), String>)>) {
    let (mut here, mut result): (Option<Box<T>>, _) = (None, Ok(()));
    while let Ok(note) = list.recv() {
        let on = pool(|| match (note, &mut here) {
            (Note::Take(x), _) => {
                here = Some(x.0);
                true
            }
            (Note::Do(job), Some(x)) => {
                if result.is_ok() {
                    result = x.work(job);
                }
                true
            }
            (Note::Back, Some(_)) => {
                let mut x = here.take().unwrap();
                x.leave();
                done.send((Moved(x), std::mem::replace(&mut result, Ok(())))).is_ok()
            }
            _ => false,
        });
        if !on {
            break;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::rc::Rc;

    struct Sum(Rc<std::cell::Cell<u64>>, bool);
    impl Driver for Sum {
        const NAME: &'static str = "a sum";
        type Job = u64;
        fn work(&mut self, n: u64) -> Result<(), String> {
            assert!(n != 1000, "on purpose");
            self.0.set(self.0.get() * 3 + n);
            if n == 999 { Err("a wrong number".into()) } else { Ok(()) }
        }
        fn free(&self) -> bool {
            self.1
        }
    }
    #[test]
    fn order_and_errors() {
        let mut l = Lane::default();
        assert!(l.send(1).is_err());
        l.open(Sum(Rc::default(), true));
        assert!(!l.far(1) && l.far(LONG));
        for i in 0..100 {
            l.send(i).unwrap();
            assert!(l.near().is_none() && l.far(0));
            if i % 30 == 0 {
                l.must().unwrap().0.set(i);
            }
        }
        let want = (91..100).fold(90u64, |s, i| s * 3 + i);
        assert_eq!(l.must().unwrap().0.get(), want);
        l.send(999).unwrap();
        assert_eq!(l.get().err().unwrap(), "a wrong number");
        assert!(l.must().is_ok());
        l.must().unwrap().1 = false;
        assert!(!l.far(LONG));
    }
    #[test]
    fn a_fault_in_the_thread() {
        let mut l = Lane::default();
        l.open(Sum(Rc::default(), true));
        l.send(1000).unwrap();
        assert!(l.get().is_err() && l.must().is_err());
    }
}
