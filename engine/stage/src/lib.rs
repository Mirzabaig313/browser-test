//! Canvas for web pages without a browser: WebGL, WebGPU and 2D for a script context of JavaScriptCore.
//! `host.rs` tells how to use it.
mod border;
mod check;
#[cfg(target_os = "linux")]
pub mod far;
#[cfg(target_os = "macos")]
mod flat;
mod gl;
mod gpu;
pub mod host;
mod jsc;
mod lane;
mod lean;
#[cfg(target_os = "macos")]
mod letters;
mod memory;
mod natives;
mod parcel;
mod picture;
#[cfg(target_os = "macos")]
mod quartz;
mod shade;
#[cfg(not(target_os = "macos"))]
mod without;

use std::rc::Rc;
use std::time::Duration;

pub use host::{Host, Limits, Shot};
pub use jsc::{Ctx, Value};
pub use memory::{Memory, footprint};
pub use parcel::Parcel;
pub use picture::Picture;

use jsc::{Held, Object};
#[cfg(not(target_os = "macos"))]
use without::{flat, letters};

type Answer<T> = Result<T, String>;

/// The scripts of the stage, in the order in which one part needs the other.
const SCRIPTS: &[(&str, &str)] = &[
    ("base.js", include_str!("../js/base.js")),
    ("pictures.js", include_str!("../js/pictures.js")),
    ("canvas.js", include_str!("../js/canvas.js")),
    ("colors.js", include_str!("../js/colors.js")),
    ("flat.js", include_str!("../js/flat.js")),
    ("known.js", include_str!("../js/known.js")),
    ("closed.js", include_str!("../js/closed.js")),
    ("held.js", include_str!("../js/held.js")),
    ("old.js", include_str!("../js/old.js")),
    ("webgpu.js", include_str!("../js/webgpu.js")),
    ("webgl_names.js", include_str!("../js/webgl_names.js")),
    ("webgl.js", include_str!("../js/webgl.js")),
    ("clone.js", include_str!("../js/clone.js")),
    ("frames.js", include_str!("../js/frames.js")),
    ("end.js", include_str!("../js/end.js")),
];

/// Takes a list and lets go of its lock at once: the scripts that are called next may add to it.
fn all<T>(l: &std::sync::Mutex<Vec<T>>) -> Vec<T> {
    std::mem::take(&mut *l.lock().unwrap())
}

/// The drawing part of one script context. See `host.rs`.
pub struct Stage {
    c: Ctx,
    object: Held,
    seconds: f64,
    /// What the graphics card had to do for the picture before the last one.
    before: Vec<(u32, gpu::Mark)>,
}

impl Stage {
    /// `c` is a `JSGlobalContextRef`, `page` the script object that `host.rs` describes, or `null`.
    ///
    /// # Safety
    /// `c` and `page` must be alive, belong together, and be used on this thread only. `c` must outlive the stage.
    pub unsafe fn new(c: Ctx, host: Box<dyn Host>, page: Value, limits: Limits) -> Answer<Stage> {
        unsafe { Stage::with_parts(c, host, page, limits, "", None) }
    }
    /// The same with another ANGLE than that of macOS (a folder with libEGL.dylib), and with the scripts read from a folder, for work on them.
    ///
    /// # Safety
    /// As for `new`.
    pub unsafe fn with_parts(c: Ctx, host: Box<dyn Host>, page: Value, limits: Limits, angle: &str, scripts: Option<&str>) -> Answer<Stage> {
        {
            let mut b = gl::BUDGET.lock().unwrap();
            b.most = limits.graphics;
        }
        let state = natives::State::new(Rc::from(host), limits, angle);
        if natives::set(Some(state))?.is_some() {
            return Err("this thread has a stage already".into());
        }
        let made = Self::start(c, page, scripts);
        if made.is_err() {
            let _ = natives::set(None);
        }
        Ok(Stage { c, object: made?, seconds: limits.seconds, before: vec![] })
    }
    fn start(c: Ctx, page: Value, scripts: Option<&str>) -> Answer<Held> {
        let mut code = String::from("(function(native,page){'use strict';");
        for (name, text) in SCRIPTS {
            match scripts {
                Some(dir) => code += &std::fs::read_to_string(format!("{dir}/{name}")).map_err(|e| format!("{name}: {e}"))?,
                None => code += text,
            }
            code.push('\n');
        }
        code += "return stage;})";
        let f = jsc::run(c, &code, "owl-stage.js")?;
        let o = jsc::call(c, f as Object, &[natives::install(c) as Value, page])?;
        Ok(Held::new(c, o))
    }

    /// The same for a frame of the page with a script context of its own, `c`: classes of its own, but the devices, the numbers and the limits
    /// of the page. `page` is as for `new`, with one more: `main`, the object of the page's stage. The answer is the object for the frame,
    /// for the caller to keep; its `end()` lets go of everything of the frame.
    ///
    /// # Safety
    /// As for `new`; both contexts must belong to one `JSContextGroupRef`.
    pub unsafe fn more(&self, c: Ctx, page: Value) -> Answer<Value> {
        Self::start(c, page, None).map(|o| o.v)
    }

    /// What the scripts of the document use: `host.rs` lists it.
    pub fn object(&self) -> Value {
        self.object.v
    }
    fn call(&self, name: &str, a: &[Value]) -> Answer<Value> {
        jsc::call(self.c, jsc::get(self.c, self.object.v as Object, name) as Object, a)
    }

    /// Before the functions of `requestAnimationFrame` are called. Waits until the graphics card is no more than one picture behind.
    /// An error means that it worked longer than `Limits::seconds` on one piece of work: then the page should be ended.
    pub fn before_picture(&mut self) -> Answer<()> {
        before_half(&mut self.before)?;
        self.call("beforePicture", &[]).map(|_| ())
    }
    /// After them: everything goes to the graphics card.
    pub fn after_picture(&mut self) -> Answer<()> {
        self.call("afterPicture", &[])?;
        self.settle()
    }
    /// Nothing waits longer than a task (see lean.rs).
    fn settle(&self) -> Answer<()> {
        settle_half()
    }
    /// The error of `turn` and `before_picture` after which the program must be ended at once, with `_exit`: to tidy up would wait for the card.
    pub const TOO_LONG: &str = gpu::TOO_LONG;
    /// Between two tasks: tells scripts what the graphics card has answered, and frees what nobody uses.
    pub fn turn(&mut self) -> Answer<()> {
        self.settle()?;
        if natives::ending() {
            self.call("flush", &[])?;
        }
        for n in turn_half()? {
            let number = |n: u32| jsc::make_number(self.c, n as f64);
            match n {
                News::Done(token, ok) => self.call("done", &[number(token), number(ok as u32)])?,
                News::Fault(i, kind, text) => self.call("fault", &[number(i), jsc::make_text(self.c, &kind), jsc::make_text(self.c, &text)])?,
                News::Lost(i, text) => self.call("lost", &[number(i), jsc::make_text(self.c, &text)])?,
            };
        }
        self.call("turn", &[]).map(|_| ())
    }
    /// The page stands still, or nobody sees it: gives back what can be made again. For the host to call when nothing happened for a
    /// second or two; it takes some milliseconds (scripts clean up too).
    pub fn rest(&mut self) -> Answer<()> {
        unsafe extern "C" {
            fn JSGarbageCollect(c: Ctx);
        }
        // SAFETY: the context is ours to use as long as the stage lives; the second takes no pointer of ours.
        unsafe { JSGarbageCollect(self.c) };
        self.call("flush", &[])?;
        self.turn()?;
        rest_half()
    }
    /// Whether scripts wait for the graphics card: then `turn` should be called again soon.
    pub fn waits(&self) -> bool {
        natives::with(|s| Ok(s.gpus.values().any(gpu::Card::waits))).unwrap_or(false)
    }
    /// How long a host may sleep between two calls of `turn`.
    pub fn nap(&self) -> Duration {
        Duration::from_micros(if self.waits() { 50 } else { 500 })
    }

    /// What a canvas element shows now. `None`: nothing was drawn into it, or the element is no canvas.
    pub fn picture(&mut self, element: Value) -> Answer<Option<Shot>> {
        let id = jsc::number(self.c, self.call("shot", &[element])?);
        if id == 0.0 {
            return Ok(None);
        }
        shot_half(id as u32).map(Some)
    }
    /// Bytes of all canvases, buffers and textures of all pages in this program, as reckoned from their sizes.
    pub fn graphics() -> u64 {
        gl::BUDGET.lock().unwrap().used
    }
    /// For measuring: how many things of WebGPU there are, and how much the points of pictures take.
    pub fn numbers(&self) -> (usize, usize, u64) {
        let (points, again) = natives::with(|s| Ok((s.pictures.values().map(picture::Held::bytes).sum(), s.gpus.values_mut().filter_map(|g| Some(g.lane.get().ok()??.store.again)).sum()))).unwrap_or((0, 0));
        (natives::count(), points, again)
    }
}
/// The parcel that `stage.clone` made on this thread, for the stage of another one.
pub fn take_parcel(number: u32) -> Answer<Parcel> {
    natives::take(number)
}
/// Gives a parcel to the stage of this thread. The answer is for `stage.unclone`.
pub fn give_parcel(p: Parcel) -> Answer<u32> {
    natives::give(p)
}
/// What the card has to say to scripts.
#[derive(serde::Serialize, serde::Deserialize)]
enum News {
    Done(u32, bool),
    Fault(u32, String, String),
    Lost(u32, String),
}
// The halves of what `Stage` does that need no scripts: they run where the card is.
fn before_half(before: &mut Vec<(u32, gpu::Mark)>) -> Answer<()> {
    let now: Vec<_> = natives::with(|s| s.gpus.iter_mut().map(|(n, g)| Ok((*n, g.mark()?))).collect())?;
    let seconds = natives::with(|s| Ok(s.limits.seconds))?;
    for (n, m) in std::mem::replace(before, now) {
        natives::with(|s| s.gpus.get(&n).map_or(Ok(()), |g| g.wait(m, seconds)))?;
    }
    natives::with(|s| s.gl.get()?.map_or(Ok(()), |g| g.pace(seconds)))
}
fn settle_half() -> Answer<()> {
    natives::with(|s| s.gpus.values_mut().try_for_each(|g| g.end_task()))
}
fn turn_half() -> Answer<Vec<News>> {
    settle_half()?;
    natives::sweep()?;
    let mut all_news = vec![];
    natives::with(|s| {
        for i in s.gpus.keys().copied().collect::<Vec<_>>() {
            let Some(g) = s.gpus.get_mut(&i) else { continue };
            g.device.poll(wgpu::PollType::Poll).map_err(|e| e.to_string())?;
            g.watch(s.limits.seconds)?;
            if g.over() {
                s.gpus.remove(&i);
                continue;
            }
            for (token, ok) in all(&g.news.done) {
                g.waiting = g.waiting.saturating_sub(1);
                all_news.push(News::Done(token, ok));
            }
            all_news.extend(all(&g.news.errors).into_iter().map(|(kind, text)| News::Fault(i, kind.into(), text)));
            all_news.extend(g.news.lost.lock().unwrap().take().map(|text| News::Lost(i, text)));
        }
        // While the context is with the other thread, `before_picture` looks.
        s.gl.near().map_or(Ok(()), |g| g.watch(s.limits.seconds))
    })?;
    Ok(all_news)
}
fn shot_half(id: u32) -> Answer<Picture> {
    natives::with(|s| {
        let mut p = s.pictures.remove(&id).ok_or("no such picture")?.picture;
        if p.multiplied {
            p = p.cut(picture::Part::all(&p), Default::default())?;
        }
        Ok(p)
    })
}
fn rest_half() -> Answer<()> {
    unsafe extern "C" {
        #[cfg(target_os = "macos")]
        fn malloc_zone_pressure_relief(zone: *mut std::ffi::c_void, goal: usize) -> usize;
        #[cfg(target_os = "linux")]
        fn malloc_trim(keep: usize) -> i32;
    }
    natives::with(|s| {
        for g in s.gpus.values_mut() {
            g.lane.must()?.rest();
        }
        s.gl.get()?.map_or(Ok(()), |g| g.rest())
    })?;
    #[cfg(target_os = "macos")]
    unsafe { malloc_zone_pressure_relief(std::ptr::null_mut(), 0) };
    #[cfg(target_os = "linux")]
    unsafe { malloc_trim(0) };
    Ok(())
}
impl Drop for Stage {
    fn drop(&mut self) {
        // Everything of the graphics card goes with it.
        drop(natives::set(None));
        letters::clear();
    }
}
