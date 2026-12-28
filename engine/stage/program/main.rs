//! Runs one page with the stage and nothing else: a small world of its own for tests and for measuring. The real document is elsewhere.
mod files;
mod jsc;
#[cfg(target_os = "macos")]
mod sandbox;
#[cfg(not(target_os = "macos"))]
mod sandbox {
    pub fn close(_: &[String], _: Option<&str>, _: &str) -> Result<(), String> {
        Err("there is no --sandbox here yet".into())
    }
    pub fn check() -> String {
        String::new()
    }
}

use std::cell::RefCell;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::time::{Duration, Instant};

use jsc::{Ctx, Object, Value};
use owl_stage::{Host, Limits, Picture, Stage, footprint};

#[global_allocator]
static MEMORY: owl_stage::Memory = owl_stage::Memory;

struct Options {
    width: u32,
    height: u32,
    root: String,
    before: Vec<String>,
    shot: Option<String>,
    seconds: f64,
    script_seconds: f64,
    memory_mb: u64,
    hold: f64,
    free: bool,
    sandbox: bool,
    shaders: Option<String>,
    compare: Vec<String>,
    js: Option<String>,
    wait: bool,
    angle: String,
    page: Option<String>,
    limits: Limits,
}

const HELP: &str = "owl-stage [options] PAGE.html
--root DIR       pages may read files in here only (default: the folder of the page)
--size 1280x800  size of the page
--before FILE    a script that runs before those of the page
--shot FILE.png  saves the largest canvas at the end
--seconds N      ends the page after this long (60)
--script N       ends a script that runs longer without a pause, in seconds (10)
--gpu N          ends the page when the graphics card needs longer for a piece of work, in seconds (5)
--memory MB      ends a script when the program takes more (2000)
--graphics MB    how much buffers, textures and canvases may take together (2048)
--hold N         stays for N seconds at the end, to be measured
--sandbox        closes the program in: no network, no writing, only the files of the page
--shaders NAME    with --sandbox: keeps compiled shaders under this name for the next time
--free           as many pictures as possible instead of 60 a second
--angle DIR      the folder of libEGL.dylib and libGLESv2.dylib, for WebGL
--wait           work for the card waits until somebody looks at it, see js/held.js
--js DIR         the scripts of the stage from this folder, for work on them
--compare A.png B.png [D.png]   how far two pictures differ";

fn options() -> Result<Options, String> {
    let mut o = Options {
        width: 1280, height: 800, root: String::new(), before: vec![], shot: None, seconds: 60.0, script_seconds: 10.0, memory_mb: 2000, hold: 0.0, free: false, sandbox: false, shaders: None, compare: vec![], js: None, wait: false,
        angle: String::new(), page: None, limits: Limits::default(),
    };
    let mut a = std::env::args().skip(1);
    while let Some(x) = a.next() {
        let mut next = || a.next().ok_or(format!("{x} needs a value"));
        fn number<T: std::str::FromStr>(s: String) -> Result<T, String> {
            s.parse().map_err(|_| format!("{s} is not a number"))
        }
        match x.as_str() {
            "--root" => o.root = next()?,
            "--size" => {
                let s = next()?;
                let (w, h) = s.split_once('x').ok_or("--size 1280x800")?;
                (o.width, o.height) = (number(w.into())?, number(h.into())?);
            }
            "--before" => o.before.push(next()?),
            "--shot" => o.shot = Some(next()?),
            "--seconds" => o.seconds = number(next()?)?,
            "--script" => o.script_seconds = number(next()?)?,
            "--gpu" => o.limits.seconds = number(next()?)?,
            "--memory" => o.memory_mb = number(next()?)?,
            "--graphics" => o.limits.graphics = number::<u64>(next()?)? << 20,
            "--hold" => o.hold = number(next()?)?,
            "--sandbox" => o.sandbox = true,
            "--shaders" => o.shaders = Some(next()?),
            "--free" => o.free = true,
            "--compare" => o.compare = a.by_ref().take(3).collect(),
            "--angle" => o.angle = next()?,
            "--wait" => o.wait = true,
            "--js" => o.js = Some(next()?),
            "--help" => return Err(HELP.into()),
            _ if x.starts_with("--") => return Err(format!("unknown option {x}")),
            _ => o.page = Some(x),
        }
    }
    Ok(o)
}

fn mb(b: u64) -> f64 {
    (b as f64 / 104857.6).round() / 10.0
}

fn main() {
    let begun = Instant::now();
    let o = options().unwrap_or_else(|e| {
        eprintln!("{e}");
        std::process::exit(2)
    });
    if !o.compare.is_empty() {
        println!("{}", compare(&o.compare).unwrap_or_else(|e| e));
        return;
    }
    // Without this the time limit cannot end tight loops of compiled code. Read by JavaScriptCore when it starts.
    // SAFETY: no other thread is running yet.
    unsafe { std::env::set_var("JSC_usePollingTraps", "1") };
    if let Err(e) = page(o, begun) {
        eprintln!("[stage] {e}");
        std::process::exit(1);
    }
    // Leaves without tearing everything down: the system does that faster.
    std::process::exit(0);
}

/// Two pictures point by point. The third file gets the differences, 16 times as bright.
fn compare(files: &[String]) -> Result<String, String> {
    let open = |i: usize| image::open(files.get(i).ok_or("two pictures")?).map(|p| p.into_rgb8()).map_err(|e| e.to_string());
    let (a, b) = (open(0)?, open(1)?);
    if a.dimensions() != b.dimensions() {
        return Err(format!("the sizes differ: {:?} {:?}", a.dimensions(), b.dimensions()));
    }
    let (mut same, mut little, mut some, mut much, mut most, mut sum) = (0u64, 0u64, 0u64, 0u64, 0u8, 0u64);
    let mut d = image::GrayImage::new(a.width(), a.height());
    for ((x, y), t) in a.pixels().zip(b.pixels()).zip(d.pixels_mut()) {
        let m = (0..3).map(|i| x[i].abs_diff(y[i])).inspect(|v| sum += *v as u64).max().unwrap();
        *match m { 0 => &mut same, 1..=2 => &mut little, 3..=16 => &mut some, _ => &mut much } += 1;
        most = most.max(m);
        t[0] = m.saturating_mul(16);
    }
    if let Some(p) = files.get(2) {
        d.save(p).map_err(|e| e.to_string())?;
    }
    let n = (a.width() * a.height()) as f64;
    let share = |x: u64| 100.0 * x as f64 / n;
    Ok(format!("same {:.2} %, 1-2 steps {:.2} %, 3-16 steps {:.3} %, more {:.3} %; most {most}, mean {:.4} of 255", share(same), share(little), share(some), share(much), sum as f64 / n / 3.0))
}

// ---- What the small world needs from this program

thread_local!(static FILES: RefCell<Option<files::Files>> = const { RefCell::new(None) });
static BEGUN: std::sync::OnceLock<Instant> = std::sync::OnceLock::new();
static MEMORY_LIMIT: AtomicU64 = AtomicU64::new(0);
static SCRIPT_LIMIT_MS: AtomicU64 = AtomicU64::new(0);
thread_local! {
    static SCRIPT_BEGUN: std::cell::Cell<Option<Instant>> = const { std::cell::Cell::new(None) };
    static STOPPED: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

fn files<T>(f: impl FnOnce(&mut files::Files) -> Result<T, String>) -> Result<T, String> {
    FILES.with(|w| f(w.borrow_mut().as_mut().ok_or("no files")?))
}
fn load_module(url: &str) -> Result<String, String> {
    files(|f| f.module(url))
}
fn now() -> f64 {
    BEGUN.get().map_or(0.0, |b| b.elapsed().as_secs_f64() * 1000.0)
}
unsafe extern "C" {
    fn _exit(code: i32) -> !;
}
fn say(level: &str, text: &str) {
    eprintln!("[{level}] {}", text.chars().take(4000).collect::<String>());
}
struct Small;
impl Host for Small {
    fn now(&self) -> f64 {
        now()
    }
    fn log(&self, level: &str, text: &str) {
        say(level, text)
    }
}

type Answer = Result<Value, String>;
macro_rules! natives {
    ($($name:ident, $js:literal, |$c:ident, $a:ident| $body:expr;)*) => {
        $(extern "C" fn $name($c: Ctx, _f: Object, _this: Object, n: usize, a: *const Value, e: *mut Value) -> Value {
            let list = if n == 0 { &[] } else { unsafe { std::slice::from_raw_parts(a, n) } };
            let $a = |i: usize| list.get(i).copied().unwrap_or(jsc::undefined($c));
            let answer: Answer = (|| $body)();
            answer.unwrap_or_else(|text| {
                unsafe { *e = jsc::error($c, &text) };
                jsc::undefined($c)
            })
        })*
        fn natives(c: Ctx) -> Object {
            let o = jsc::new_object(c);
            $(jsc::function(c, o, $js, $name);)*
            o
        }
    };
}
natives! {
    log, "log", |c, a| {
        say(&jsc::text(c, a(0)), &jsc::text(c, a(1)));
        Ok(jsc::undefined(c))
    };
    clock, "now", |c, _a| Ok(jsc::make_number(c, now()));
    memory, "memory", |c, _a| Ok(jsc::make_number(c, footprint().0 as f64));
    collect, "collect", |c, _a| {
        jsc::collect(c);
        Ok(jsc::undefined(c))
    };
    read_file, "readFile", |c, a| Ok(std::fs::read(files(|f| f.path(&jsc::text(c, a(0))))?).map_or(jsc::nothing(c), |b| jsc::make_buffer(c, b)));
    read_text, "readText", |c, a| Ok(jsc::make_text(c, &String::from_utf8_lossy(jsc::bytes(c, a(0)).ok_or("bytes are needed")?)));
    to_bytes, "toBytes", |c, a| Ok(jsc::make_buffer(c, jsc::text(c, a(0)).into_bytes()));
    run_script, "runScript", |c, a| jsc::run(c, &jsc::text(c, a(0)), &jsc::text(c, a(1)));
    import_map, "importMap", |c, a| {
        let j: serde_json::Value = serde_json::from_str(&jsc::text(c, a(0))).map_err(|e| e.to_string())?;
        files(|f| {
            f.map = j.as_object().into_iter().flatten().filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_string()))).collect();
            f.map.sort_by_key(|(k, _)| std::cmp::Reverse(k.len()));
            Ok(jsc::undefined(c))
        })
    };
    inline_module, "inlineModule", |c, a| files(|f| {
        f.inline.insert(jsc::text(c, a(0)), jsc::text(c, a(1)));
        Ok(jsc::undefined(c))
    });
}

// Below the macro above, which it uses.
mod worker;

/// JavaScriptCore asks this every 20 ms while a script runs.
extern "C" fn watch_script(c: Ctx, _: *mut std::ffi::c_void) -> bool {
    if worker::ended() {
        STOPPED.set(true);
        return true;
    }
    let long = SCRIPT_BEGUN.get().is_some_and(|t| t.elapsed().as_millis() as u64 > SCRIPT_LIMIT_MS.load(Relaxed));
    if long || footprint().0 > MEMORY_LIMIT.load(Relaxed) {
        eprintln!("[stage] the script was ended: {}", if long { "it ran too long" } else { "too much memory" });
        STOPPED.set(true);
        return true;
    }
    jsc::limit(c, 0.02, watch_script);
    false
}
/// Everything that runs scripts goes through here. Their promises run before this returns.
fn guarded<T>(f: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
    SCRIPT_BEGUN.set(Some(Instant::now()));
    let r = f();
    SCRIPT_BEGUN.set(None);
    if r.as_ref().is_err_and(|e| e == Stage::TOO_LONG) {
        eprintln!("[stage] {}", Stage::TOO_LONG);
        unsafe { _exit(3) };
    }
    if STOPPED.get() { Err("the script was ended".into()) } else { r }
}
fn enter(c: Ctx, f: Value, a: &[Value]) -> Answer {
    guarded(|| jsc::call(c, f as Object, a))
}

fn save(file: &mut std::fs::File, p: &Picture) -> Result<(), String> {
    image::codecs::png::PngEncoder::new(file).write_image(&p.data, p.width, p.height, image::ExtendedColorType::Rgba8).map_err(|e| e.to_string())
}
use image::ImageEncoder;

/// The small world of a page, or of a worker with this name.
fn open_world(c: Ctx, (width, height): (u32, u32), url: &str, worker: Option<&str>) -> Result<Object, String> {
    let setup = jsc::run(c, &format!("(function (native, workers, width, height, url, worker) {{{}\nreturn world; }})", include_str!("world.js")), "stage:world")?;
    let name = worker.map_or(jsc::nothing(c), |w| jsc::make_text(c, w));
    Ok(enter(c, setup, &[natives(c), worker::install(c), jsc::make_number(c, width as f64), jsc::make_number(c, height as f64), jsc::make_text(c, url), name])? as Object)
}

fn page(o: Options, begun: Instant) -> Result<(), String> {
    let _ = BEGUN.set(begun);
    let page = o.page.clone().ok_or("which page? --help tells more")?;
    let page = std::fs::canonicalize(&page).map_err(|e| format!("{page}: {e}"))?;
    let root = if o.root.is_empty() { page.parent().unwrap().to_path_buf() } else { std::fs::canonicalize(&o.root).map_err(|e| e.to_string())? };
    // Opened now: in the sandbox no file can be made.
    let mut shot = o.shot.as_ref().map(|p| std::fs::File::create(p).map_err(|e| format!("{p}: {e}"))).transpose()?;
    if o.sandbox {
        let mut read = vec![root.display().to_string()];
        read.extend(o.before.iter().chain(&o.js).chain(Some(&o.angle).filter(|a| !a.is_empty())).cloned());
        sandbox::close(&read, o.shaders.as_deref(), "owl-stage")?;
        eprintln!("[sandbox] after:  {}", sandbox::check());
    }
    FILES.set(Some(files::Files { root, inline: Default::default(), map: vec![] }));
    MEMORY_LIMIT.store(o.memory_mb << 20, Relaxed);
    SCRIPT_LIMIT_MS.store((o.script_seconds * 1000.0) as u64, Relaxed);
    let context = jsc::Context::new(load_module);
    let c = context.c;
    jsc::limit(c, 0.02, watch_script);

    worker::WITH.set((o.limits, o.js.clone()));
    let world = open_world(c, (o.width, o.height), &format!("file://{}", page.display()), None)?;
    let function = |name: &str| jsc::get(c, world, name);
    // SAFETY: the context lives as long as this function.
    let small = function("page");
    if o.wait {
        jsc::set(c, small as Object, "hold", jsc::run(c, "true", "")?);
    }
    let mut stage = unsafe { Stage::with_parts(c, Box::new(Small), small, o.limits, &o.angle, o.js.as_deref())? };
    enter(c, function("begin"), &[stage.object()])?;
    let (task, frame) = (function("task"), function("frame"));
    jsc::on_rejection(c, function("rejected"));
    for f in &o.before {
        jsc::run(c, &std::fs::read_to_string(f).map_err(|e| format!("{f}: {e}"))?, f)?;
    }
    let html = String::from_utf8_lossy(&std::fs::read(&page).map_err(|e| e.to_string())?).to_string();
    let modules = enter(c, function("open"), &[jsc::make_text(c, &html)])?;
    for i in 0..jsc::number(c, jsc::get(c, modules as Object, "length")) as u32 {
        let name = jsc::text(c, jsc::get(c, modules as Object, &i.to_string()));
        let source = load_module(&name)?;
        let promise = guarded(|| context.module(&source, &name))?;
        enter(c, function("watchModule"), &[promise])?;
    }
    enter(c, function("loaded"), &[])?;

    let end = begun + Duration::from_secs_f64(o.seconds);
    let (mut frames, mut next_frame, mut pumped, mut quiet) = (0u64, Instant::now(), Instant::now(), Instant::now());
    let why = loop {
        guarded(|| stage.turn())?;
        if jsc::text(c, jsc::get(c, jsc::global(c), "done")) != "undefined" {
            break "done";
        }
        if Instant::now() > end {
            break "time was up";
        }
        if pumped.elapsed() > Duration::from_millis(50) {
            pump(0.0);
            pumped = Instant::now();
        }
        let answer = jsc::number(c, enter(c, task, &[])?);
        if answer == -1.0 {
            quiet = Instant::now();
            continue;
        }
        if answer == -2.0 && !stage.waits() && quiet.elapsed() > Duration::from_millis(300) {
            break "nothing left to do";
        }
        if jsc::number(c, jsc::get(c, world, "frames")) > 0.0 && (o.free || Instant::now() >= next_frame) {
            next_frame = (next_frame + Duration::from_micros(16667)).max(Instant::now() - Duration::from_millis(17));
            guarded(|| {
                stage.before_picture()?;
                jsc::call(c, frame as Object, &[])?;
                stage.after_picture()
            })?;
            frames += 1;
            quiet = Instant::now();
            continue;
        }
        std::thread::sleep(stage.nap());
    };
    let result = jsc::get(c, jsc::global(c), "done");
    let result = enter(c, jsc::run(c, "(x) => JSON.stringify(x, (k, v) => k === 'picture' ? undefined : v) ?? 'null'", "stage:end")?, &[result])?;
    println!("{}", jsc::text(c, result));
    let ((now, most), (things, points, again)) = (footprint(), stage.numbers());
    eprintln!("[stage] {why}; frames {frames}, things {things}, {} MB, at most {} MB", mb(now), mb(most));
    eprintln!("[stage] buffers, textures and canvases: {} MB; points of pictures: {} MB; passes run again: {again}", mb(Stage::graphics()), mb(points as u64));
    if o.hold > 0.0 {
        // Lets the late cleaning happen, so that memory can be measured from outside.
        if std::env::var_os("OWL_STAGE_REST").is_some() {
            stage.rest()?;
        }
        let end = Instant::now() + Duration::from_secs_f64(o.hold);
        while Instant::now() < end {
            pump(0.05);
        }
        eprintln!("[stage] after {} s: {} MB", o.hold, mb(footprint().0));
    }
    if let Some(file) = &mut shot {
        let canvas = enter(c, function("canvas"), &[])?;
        save(file, &stage.picture(canvas)?.ok_or("there is no picture")?)?;
    }
    Ok(())
}

#[cfg(not(target_os = "macos"))]
fn pump(seconds: f64) {
    std::thread::sleep(Duration::from_secs_f64(seconds));
}
/// Late cleaning of JavaScriptCore happens in the run loop.
#[cfg(target_os = "macos")]
fn pump(seconds: f64) {
    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        static kCFRunLoopDefaultMode: *const std::ffi::c_void;
        fn CFRunLoopRunInMode(mode: *const std::ffi::c_void, seconds: f64, once: bool) -> i32;
    }
    unsafe { CFRunLoopRunInMode(kCFRunLoopDefaultMode, seconds, false) };
}
