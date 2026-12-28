//! Workers for the test program: each has a thread, a script context and a stage of its own.
use super::*;
use owl_stage::{Parcel, give_parcel, take_parcel};
use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Condvar};

/// More than this waiting for somebody who does not read is a fault of the page.
const FULL: usize = 1 << 30;

#[derive(Default)]
struct Queue {
    list: Mutex<VecDeque<Note>>,
    ready: Condvar,
}
enum Note {
    Message(Parcel),
    Error(String),
}
impl Queue {
    fn put(&self, n: Note) -> Result<(), String> {
        let size = |n: &Note| if let Note::Message(p) = n { p.size() } else { 0 };
        let mut l = self.list.lock().unwrap();
        if l.iter().map(size).sum::<usize>() + size(&n) > FULL {
            return Err("too many messages wait".into());
        }
        l.push_back(n);
        self.ready.notify_all();
        Ok(())
    }
    fn next(&self) -> Option<Note> {
        self.list.lock().unwrap().pop_front()
    }
}
/// Both directions, and whether the worker should end.
#[derive(Default)]
struct Line {
    down: Queue,
    up: Queue,
    end: AtomicBool,
}
/// What a worker needs from the page that started it.
struct Start {
    root: std::path::PathBuf,
    url: String,
    source: String,
    module: bool,
    name: String,
    limits: Limits,
    js: Option<String>,
}
thread_local! {
    /// The workers of this thread.
    static MINE: RefCell<HashMap<u32, Arc<Line>>> = RefCell::default();
    /// In a worker: the line to who started it.
    static UP: RefCell<Option<Arc<Line>>> = const { RefCell::new(None) };
    pub static WITH: RefCell<(Limits, Option<String>)> = RefCell::new((Limits::default(), None));
}
/// Whether the script on this thread should stop because somebody called `terminate`.
pub fn ended() -> bool {
    UP.with_borrow(|l| l.as_ref().is_some_and(|l| l.end.load(Relaxed)))
}
fn mine(id: u32) -> Result<Arc<Line>, String> {
    MINE.with_borrow(|m| m.get(&id).cloned().ok_or("no such worker".into()))
}

natives! {
    // address, source, module, name -> number
    start, "start", |c, a| {
        let (limits, js) = WITH.with_borrow(Clone::clone);
        let s = Start { root: files(|f| Ok(f.root.clone()))?, url: jsc::text(c, a(0)), source: jsc::text(c, a(1)), module: jsc::number(c, a(2)) != 0.0, name: jsc::text(c, a(3)), limits, js };
        let line = Arc::new(Line::default());
        let id = MINE.with_borrow_mut(|m| {
            if m.len() >= 64 {
                return Err("too many workers".to_string());
            }
            let id = m.keys().max().map_or(1, |n| n + 1);
            m.insert(id, line.clone());
            Ok(id)
        })?;
        // The stack is as large as that of the first thread: JavaScriptCore looks at it.
        std::thread::Builder::new().name("worker".into()).stack_size(8 << 20).spawn(move || {
            if let Err(e) = run(s, line.clone()) {
                if !line.end.load(Relaxed) {
                    let _ = line.up.put(Note::Error(e));
                }
            }
        }).map_err(|e| e.to_string())?;
        Ok(jsc::make_number(c, id as f64))
    };
    send, "send", |c, a| {
        let (id, p) = (jsc::number(c, a(0)) as u32, take_parcel(jsc::number(c, a(1)) as u32)?);
        if id == 0 { UP.with_borrow(|l| l.as_ref().ok_or("this is no worker".to_string())?.up.put(Note::Message(p)))? } else { mine(id)?.down.put(Note::Message(p))? }
        Ok(jsc::undefined(c))
    };
    // worker, or 0 for who started this one -> the number of a parcel, a text with an error, or nothing
    next, "next", |c, a| {
        let id = jsc::number(c, a(0)) as u32;
        let n = if id == 0 { UP.with_borrow(|l| l.as_ref().and_then(|l| l.down.next())) } else { mine(id)?.up.next() };
        Ok(match n {
            Some(Note::Message(p)) => jsc::make_number(c, give_parcel(p)? as f64),
            Some(Note::Error(e)) => jsc::make_text(c, &e),
            None => jsc::undefined(c),
        })
    };
    end, "end", |c, a| {
        let id = jsc::number(c, a(0)) as u32;
        let l = if id == 0 { UP.with_borrow(|l| l.clone()) } else { MINE.with_borrow_mut(|m| m.remove(&id)) };
        if let Some(l) = l {
            l.end.store(true, Relaxed);
            l.down.ready.notify_all();
        }
        Ok(jsc::undefined(c))
    };
}
/// For scripts of the small world.
pub fn install(c: Ctx) -> Object {
    natives(c)
}

/// The life of a worker.
fn run(s: Start, line: Arc<Line>) -> Result<(), String> {
    UP.set(Some(line.clone()));
    WITH.set((s.limits, s.js.clone()));
    FILES.set(Some(files::Files { root: s.root, inline: Default::default(), map: vec![] }));
    let context = jsc::Context::new(load_module);
    let c = context.c;
    jsc::limit(c, 0.02, watch_script);
    let world = open_world(c, (0, 0), &s.url, Some(&s.name))?;
    let function = |name: &str| jsc::get(c, world, name);
    // SAFETY: the context lives as long as this function.
    let mut stage = unsafe { Stage::with_parts(c, Box::new(Small), function("page"), s.limits, "", s.js.as_deref())? };
    enter(c, function("begin"), &[stage.object()])?;
    let (task, frame) = (function("task"), function("frame"));
    jsc::on_rejection(c, function("rejected"));
    if s.module {
        let promise = guarded(|| context.module(&s.source, &s.url))?;
        enter(c, function("watchModule"), &[promise])?;
    } else {
        guarded(|| jsc::run(c, &s.source, &s.url))?;
    }
    let mut next_frame = Instant::now();
    while !line.end.load(Relaxed) {
        guarded(|| stage.turn())?;
        let wait = jsc::number(c, enter(c, task, &[])?);
        if wait == -1.0 {
            continue;
        }
        let frames = jsc::number(c, jsc::get(c, world, "frames")) > 0.0;
        if frames && Instant::now() >= next_frame {
            next_frame = (next_frame + Duration::from_micros(16667)).max(Instant::now() - Duration::from_millis(17));
            guarded(|| {
                stage.before_picture()?;
                jsc::call(c, frame as Object, &[])?;
                stage.after_picture()
            })?;
            continue;
        }
        // WebAssembly is compiled in another thread, and says so through the run loop.
        pump(0.0);
        // Sleeps until a message comes, or something else is due. Not for long: another thread may ask for the picture of a canvas.
        let nap = if frames || stage.waits() { stage.nap() } else { Duration::from_secs_f64(if wait > 0.0 { wait / 1000.0 } else { 0.02 }.min(0.02)) };
        let l = line.down.list.lock().unwrap();
        if l.is_empty() {
            let _ = line.down.ready.wait_timeout(l, nap);
        }
    }
    Ok(())
}
