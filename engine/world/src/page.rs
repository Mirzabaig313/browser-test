//! The page process: one page, its scripts, and nothing else. What scripts can call is here; the document and all that belongs to it is
//! JavaScript, in `js/`. JavaScriptCore needs about 40 ns for a step from one property to the next, and four times that to ask Rust.
use std::cell::RefCell;
use std::collections::HashMap;
use std::ffi::c_void;
use std::io::Write;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::time::Instant;

use encoding_rs::{Encoding, UTF_8, WINDOWS_1252};
use serde_json::Value as Json;
use url::{Url, quirks};

use crate::jsc::{self, Context, Ctx, Object, Text, Value};
use crate::scan::{self, ImportMap};
use crate::{frame, sandbox, tree, usage};

/// The world in JavaScript, in the order in which one part needs the other.
const WORLD: &[(&str, &str)] = &[
    ("base", include_str!("../js/base.js")),
    ("events", include_str!("../js/events.js")),
    ("nodes", include_str!("../js/nodes.js")),
    ("select", include_str!("../js/select.js")),
    ("ranges", include_str!("../js/ranges.js")),
    ("build", include_str!("../js/build.js")),
    ("style", include_str!("../js/style.js")),
    ("html", include_str!("../js/html.js")),
    // Workers (`crew.js`, `worker.js`) are only in the page process in Blood, `../page`.
    ("pack", include_str!("../js/pack.js")),
    ("data", include_str!("../js/data.js")),
    ("net", include_str!("../js/net.js")),
    ("loop", include_str!("../js/loop.js")),
    ("time", include_str!("../js/time.js")),
    ("window", include_str!("../js/window.js")),
    ("scripts", include_str!("../js/scripts.js")),
    ("agent", include_str!("../js/agent.js")),
];

/// A module that somebody asked for: still on its way, or here and not yet taken.
type Module = Option<Result<String, String>>;

struct State {
    begun: Instant,
    map: ImportMap,
    modules: HashMap<String, Module>,
    decoders: HashMap<u32, encoding_rs::Decoder>,
    last: u32,
    context: Option<Rc<Context>>,
    /// The functions of the world that are called from here.
    owl: Object,
    /// The page as it was sent, until it is read.
    html: String,
    /// Messages that came while a script waited for another one.
    early: Vec<(String, Vec<u8>)>,
}
thread_local!(static STATE: RefCell<State> = RefCell::new(State {
    begun: Instant::now(), map: ImportMap::default(), modules: HashMap::new(), decoders: HashMap::new(), last: 0, context: None, owl: std::ptr::null_mut(), html: String::new(), early: vec![],
}));
fn with<T>(f: impl FnOnce(&mut State) -> T) -> T {
    STATE.with(|s| f(&mut s.borrow_mut()))
}

/// When the script that runs now began, in ms, or 0. Read by the callback of the time limit.
static BEGUN: AtomicU64 = AtomicU64::new(0);
static LONGEST: AtomicU64 = AtomicU64::new(5000);
static MEMORY: AtomicU64 = AtomicU64::new(500);
static STOPPED: AtomicBool = AtomicBool::new(false);

type Answer = Result<Value, String>;

/// A function for scripts. Errors and panics become exceptions of the script.
macro_rules! native {
    ($name:ident, |$c:ident, $a:ident| $body:expr) => {
        extern "C" fn $name(c: Ctx, _f: Object, _this: Object, n: usize, a: *const Value, e: *mut Value) -> Value {
            let answer = std::panic::catch_unwind(|| {
                let $c = c;
                let $a = Arguments(c, if n == 0 { &[] } else { unsafe { std::slice::from_raw_parts(a, n) } });
                #[allow(unreachable_code)]
                Answer::from($body)
            });
            let text = match answer {
                Ok(Ok(v)) => return v,
                Ok(Err(text)) => text,
                Err(_) => "the program had a fault here".into(),
            };
            unsafe { *e = jsc::error(c, &text) };
            jsc::undefined(c)
        }
    };
}
struct Arguments<'a>(Ctx, &'a [Value]);
impl Arguments<'_> {
    fn number(&self, i: usize) -> f64 {
        self.1.get(i).map_or(0.0, |v| jsc::number(self.0, *v))
    }
    fn text(&self, i: usize) -> String {
        self.1.get(i).map_or(String::new(), |v| jsc::text(self.0, *v))
    }
    fn flag(&self, i: usize) -> bool {
        self.1.get(i).is_some_and(|v| jsc::is_true(self.0, *v))
    }
    fn has(&self, i: usize) -> bool {
        self.1.get(i).is_some_and(|v| jsc::is_something(self.0, *v))
    }
    fn bytes(&self, i: usize) -> Result<&mut [u8], String> {
        self.1.get(i).filter(|v| jsc::is_object(self.0, **v)).and_then(|v| jsc::bytes(self.0, *v)).ok_or("bytes are needed here".into())
    }
}
fn nothing(c: Ctx) -> Answer {
    Ok(jsc::undefined(c))
}

native!(now, |c, _a| Ok(jsc::make_number(c, with(|s| s.begun.elapsed().as_secs_f64() * 1000.0))));
native!(memory, |c, _a| Ok(jsc::make_number(c, usage(std::process::id() as i32).0)));
native!(collect, |c, _a| {
    jsc::collect(c);
    nothing(c)
});

// parse(text or null for the page itself, inside of what, quirks, with scripts)
native!(parse, |c, a| {
    let html = if a.has(0) { a.text(0) } else { with(|s| std::mem::take(&mut s.html)) };
    let p = if a.has(1) { tree::fragment(&html, &a.text(1), a.flag(3), a.flag(2))? } else { tree::document(&html, a.flag(3))? };
    drop(html);
    let bytes: Vec<u8> = p.ops.iter().flat_map(|n| n.to_le_bytes()).collect();
    Ok(jsc::make_array(c, &[jsc::make_text(c, &serde_json::to_string(&p.names).unwrap()), jsc::make_text(c, &p.plain), jsc::make_wide(c, &p.wide), jsc::make_buffer(c, bytes), jsc::make_bool(c, p.quirks)]))
});

// The page itself as text, for what is no HTML.
native!(page_text, |c, _a| Ok(jsc::make_text(c, &with(|s| std::mem::take(&mut s.html)))));

/// Where the rules of a style sheet lie, for `readRules` in `style.js`.
fn rules_in(s: &[u16]) -> Vec<i32> {
    let (mut out, mut i) = (vec![], 0);
    while i < s.len() {
        let (from, mut deep, mut quote, mut open) = (i, 0, 0u16, -1i32);
        while i < s.len() {
            let c = s[i];
            if c == b'\\' as u16 {
                i += 1;
            } else if quote != 0 {
                if c == quote { quote = 0 }
            } else if c == b'"' as u16 || c == b'\'' as u16 {
                quote = c;
            } else if c == b'{' as u16 {
                if deep == 0 { open = i as i32 }
                deep += 1;
            } else if c == b'}' as u16 {
                deep -= 1;
                if deep <= 0 {
                    i += 1;
                    break;
                }
            } else if c == b';' as u16 && deep == 0 {
                i += 1;
                break;
            }
            i += 1;
        }
        let end = i.min(s.len());
        i = end;
        out.extend([from as i32, open, if deep <= 0 { end as i32 - 1 } else { end as i32 }, end as i32]);
    }
    out
}
native!(rules, |c, a| {
    let s = a.1.first().and_then(|v| Text::of(c, *v)).ok_or("a text is needed here")?;
    Ok(jsc::make_buffer(c, rules_in(s.letters()).iter().flat_map(|n| n.to_le_bytes()).collect()))
});

fn parts(c: Ctx, u: &Url) -> Value {
    // Kept on the stack: what lies in a `Vec` is not seen by the garbage collector.
    let all = [quirks::href(u), quirks::protocol(u), quirks::username(u), quirks::password(u), quirks::host(u), quirks::hostname(u), quirks::port(u), quirks::pathname(u), quirks::search(u), quirks::hash(u), &quirks::origin(u)];
    jsc::make_array(c, &all.map(|s| jsc::make_text(c, s)))
}
fn join(a: &str, base: &str) -> Option<String> {
    if base.is_empty() { Url::parse(a) } else { Url::parse(base).and_then(|b| b.join(a)) }.ok().map(Into::into)
}
native!(url, |c, a| {
    let text = a.text(0);
    let u = if a.has(1) { Url::parse(&a.text(1)).and_then(|b| b.join(&text)) } else { Url::parse(&text) };
    Ok(u.map_or(jsc::nothing(c), |u| parts(c, &u)))
});
native!(join_url, |c, a| {
    let text = a.text(0);
    let u = if a.has(1) { join(&text, &a.text(1)) } else { join(&text, "") };
    Ok(u.map_or(jsc::nothing(c), |u| jsc::make_text(c, &u)))
});
native!(url_set, |c, a| {
    let mut u = Url::parse(&a.text(0)).map_err(|e| e.to_string())?;
    let v = a.text(2);
    // A value that does not fit changes nothing, as the standard wants.
    let _ = match a.text(1).as_str() {
        "protocol" => quirks::set_protocol(&mut u, &v),
        "username" => quirks::set_username(&mut u, &v),
        "password" => quirks::set_password(&mut u, &v),
        "host" => quirks::set_host(&mut u, &v),
        "hostname" => quirks::set_hostname(&mut u, &v),
        "port" => quirks::set_port(&mut u, &v),
        "pathname" => { quirks::set_pathname(&mut u, &v); Ok(()) }
        "search" => { quirks::set_search(&mut u, &v); Ok(()) }
        "hash" => { quirks::set_hash(&mut u, &v); Ok(()) }
        _ => Err(()),
    };
    Ok(parts(c, &u))
});

native!(encode, |c, a| Ok(jsc::make_buffer(c, a.text(0).into_bytes())));
native!(encoding, |c, a| Ok(jsc::make_text(c, &Encoding::for_label(a.text(0).as_bytes()).map_or(String::new(), |e| e.name().to_ascii_lowercase()))));
// Text in the encoding of a page, for forms and addresses: what does not fit becomes a number, as in browsers.
native!(encode_as, |c, a| {
    let e = Encoding::for_label(a.text(1).as_bytes()).unwrap_or(UTF_8);
    Ok(jsc::make_buffer(c, e.encode(&a.text(0)).0.into_owned()))
});
// decode(bytes, label, fatal, keep the sign at the beginning, number of a decoder that goes on or 0, more follows): a text, or with
// more to follow the number of the decoder and a text.
native!(decode, |c, a| {
    let (fatal, keep, id, more) = (a.flag(2), a.flag(3), a.number(4) as u32, a.flag(5));
    let e = Encoding::for_label(a.text(1).as_bytes()).ok_or("this encoding is not known")?;
    let bytes = if a.has(0) { &*a.bytes(0)? } else { &[] };
    let mut d = with(|s| s.decoders.remove(&id)).unwrap_or_else(|| if keep { e.new_decoder_without_bom_handling() } else { e.new_decoder_with_bom_removal() });
    let mut out = String::new();
    if fatal {
        let room = d.max_utf8_buffer_length_without_replacement(bytes.len()).ok_or("too long")?;
        out.reserve(room);
        if let (encoding_rs::DecoderResult::Malformed(..), _) = d.decode_to_string_without_replacement(bytes, &mut out, !more) {
            return Err("these bytes are not valid in this encoding".into());
        }
    } else {
        out.reserve(d.max_utf8_buffer_length(bytes.len()).ok_or("too long")?);
        let _ = d.decode_to_string(bytes, &mut out, !more);
    }
    let text = jsc::make_text(c, &out);
    if !more {
        return Ok(text);
    }
    let id = with(|s| {
        s.last += 1;
        if s.decoders.len() < 1000 { s.decoders.insert(s.last, d); }
        s.last
    });
    Ok(jsc::make_array(c, &[jsc::make_number(c, id.into()), text]))
});

unsafe extern "C" {
    fn arc4random_buf(p: *mut c_void, n: usize);
    fn CC_SHA1(p: *const c_void, n: u32, out: *mut u8) -> *mut u8;
    fn CC_SHA256(p: *const c_void, n: u32, out: *mut u8) -> *mut u8;
    fn CC_SHA384(p: *const c_void, n: u32, out: *mut u8) -> *mut u8;
    fn CC_SHA512(p: *const c_void, n: u32, out: *mut u8) -> *mut u8;
    fn poll(p: *mut [i32; 2], n: u32, ms: i32) -> i32;
}
native!(random, |c, a| {
    let mut v = vec![0u8; (a.number(0) as usize).min(65_536)];
    unsafe { arc4random_buf(v.as_mut_ptr() as *mut c_void, v.len()) };
    Ok(jsc::make_buffer(c, v))
});
native!(digest, |c, a| {
    type Hash = unsafe extern "C" fn(*const c_void, u32, *mut u8) -> *mut u8;
    let (f, n): (Hash, usize) = match a.text(0).as_str() {
        "SHA-1" => (CC_SHA1, 20),
        "SHA-256" => (CC_SHA256, 32),
        "SHA-384" => (CC_SHA384, 48),
        "SHA-512" => (CC_SHA512, 64),
        _ => return Err("this hash is not known".into()),
    };
    let b = a.bytes(1)?;
    let mut out = vec![0u8; n];
    unsafe { f(b.as_ptr() as *const c_void, u32::try_from(b.len()).map_err(|_| "too long")?, out.as_mut_ptr()) };
    Ok(jsc::make_buffer(c, out))
});

fn speak(head: &str, body: &[u8]) -> Result<(), String> {
    // The other side is gone: then nobody needs this page.
    frame::send_text(&mut Pipe(1), head, body).map_err(|_| std::process::exit(0))
}
native!(send, |c, a| {
    speak(&a.text(0), if a.has(1) { a.bytes(1)? } else { &[] })?;
    nothing(c)
});
// Asks and waits, for `document.cookie` and requests that a script waits for. What else comes meanwhile is kept for later.
native!(ask, |c, a| {
    let id = a.number(1) as u64;
    speak(&a.text(0), if a.has(2) { a.bytes(2)? } else { &[] })?;
    let waits = Instant::now();
    loop {
        let Ok(Some((head, body))) = frame::receive(&mut Pipe(0)) else { std::process::exit(0) };
        if serde_json::from_str::<Json>(&head).is_ok_and(|j| j["do"] == "got" && j["id"] == id) {
            // The time that the network took is not the time of the script.
            BEGUN.fetch_add(waits.elapsed().as_millis() as u64, Relaxed);
            return Ok(jsc::make_array(c, &[jsc::make_text(c, &head), jsc::make_buffer(c, body)]));
        }
        with(|s| s.early.push((head, body)));
    }
});

/// A script as JavaScriptCore gets it: with our `import(`, and in one byte for each letter if that is possible.
fn prepared(source: &str, base: &str) -> Text {
    let new = with(|s| scan::rewrite(source, false, base, &s.map, &join)).ok().and_then(|r| r.0);
    let source = new.as_deref().unwrap_or(source);
    scan::narrow(source).map_or_else(|| Text::new(source), |b| Text::narrow(&b))
}
// source(bytes, label of the encoding, base): the text of a file, ready to run. The text that comes back is the one that JavaScriptCore
// then keeps, so it is there once.
native!(source, |c, a| {
    let e = Encoding::for_label(a.text(1).as_bytes()).unwrap_or(UTF_8);
    let t = prepared(&e.decode_with_bom_removal(a.bytes(0)?).0, &a.text(2));
    Ok(jsc::make_string(c, &t))
});
/// run(text, address, line, base, ready): runs a script of the page. What it throws comes back as it is, with its place.
extern "C" fn run(c: Ctx, _f: Object, _this: Object, n: usize, a: *const Value, e: *mut Value) -> Value {
    let a = Arguments(c, if n == 0 { &[] } else { unsafe { std::slice::from_raw_parts(a, n) } });
    let ready = if a.flag(4) { Text::of(c, a.1[0]) } else { None };
    let code = ready.unwrap_or_else(|| prepared(&a.text(0), &a.text(3)));
    match jsc::run_raw(c, &code, &a.text(1), a.number(2) as i32) {
        Ok(v) => v,
        Err(x) => {
            unsafe { *e = x };
            jsc::undefined(c)
        }
    }
}

// ---- Modules

fn owl(name: &str, a: &[Value]) -> Result<Value, String> {
    let (o, x) = with(|s| (s.owl, s.context.clone()));
    let c = x.ok_or("no context")?.c;
    // When a script was ended for its time, JavaScriptCore can tell so only at the next thing it is asked, which then gives nothing.
    let f = (0..3).map(|_| jsc::get(c, o, name)).find(|f| jsc::is_object(c, *f));
    jsc::call(c, f.ok_or_else(|| format!("{name} cannot be called now"))? as Object, a)
}
/// Has a module fetched, once.
fn want(c: Ctx, name: &str) {
    if with(|s| if s.modules.contains_key(name) { false } else { s.modules.insert(name.into(), None); true }) {
        let _ = owl("want", &[jsc::make_text(c, name)]);
    }
}
/// Called by JavaScriptCore when it needs a module.
fn load(name: &str) -> Option<Result<String, String>> {
    let here = with(|s| s.modules.get_mut(name).and_then(Option::take));
    if here.is_none() && let Some(x) = with(|s| s.context.clone()) {
        want(x.c, name);
    }
    here
}
native!(import_map, |c, a| {
    let (text, base) = (a.text(0), a.text(1));
    with(|s| s.map.add(&text, &base, &join))?;
    nothing(c)
});
native!(resolve, |c, a| {
    let (name, base) = (a.text(0), a.text(1));
    Ok(jsc::make_text(c, &with(|s| s.map.resolve(&name, &base, &join))?))
});
// module(source, address, base): runs a module that is written in the page and gives its promise.
native!(module, |c, a| {
    let (source, base) = (a.text(0), a.text(2));
    let (code, needs) = with(|s| scan::rewrite(&source, true, &base, &s.map, &join))?;
    let code = code.unwrap_or(source);
    for n in &needs {
        want(c, n);
    }
    // JavaScriptCore asks the loader for this one, too, so it is there already.
    let url = a.text(1);
    let x = with(|s| {
        s.modules.insert(url.clone(), Some(Ok(code.clone())));
        s.context.clone()
    });
    x.ok_or("no context")?.module(&code, &url)
});
// deliver(address, text or bytes or null, base or the error, label of the encoding of the bytes)
native!(deliver, |c, a| {
    let name = a.text(0);
    let base = a.text(2);
    let source = if a.has(3) { Encoding::for_label(a.text(3).as_bytes()).unwrap_or(UTF_8).decode_with_bom_removal(a.bytes(1)?).0.into_owned() } else { a.text(1) };
    let answer = if a.has(1) { with(|s| scan::rewrite(&source, true, &base, &s.map, &join)) } else { Err(base) };
    let answer = answer.map(|(code, needs)| {
        let code = code.unwrap_or(source);
        // Fetched now, before JavaScriptCore has read the module: so all of one level come at the same time.
        for n in &needs {
            want(c, n);
        }
        code
    });
    let x = with(|s| s.context.clone()).ok_or("no context")?;
    if !x.deliver(&name, &answer) {
        with(|s| s.modules.insert(name, Some(answer)));
    }
    nothing(c)
});

// ---- The page

/// A pipe that was open from the beginning, without a buffer: what is read is always one whole message.
struct Pipe(i32);
impl std::io::Read for Pipe {
    fn read(&mut self, b: &mut [u8]) -> std::io::Result<usize> {
        unsafe extern "C" {
            fn read(f: i32, p: *mut c_void, n: usize) -> isize;
        }
        usize::try_from(unsafe { read(self.0, b.as_mut_ptr().cast(), b.len()) }).map_err(|_| std::io::Error::last_os_error())
    }
}
impl Write for Pipe {
    fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
        unsafe extern "C" {
            fn write(f: i32, p: *const c_void, n: usize) -> isize;
        }
        usize::try_from(unsafe { write(self.0, b.as_ptr().cast(), b.len()) }).map_err(|_| std::io::Error::last_os_error())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

/// The encoding of a page: a sign at its beginning, what the server says, what the page says.
fn encoding_of(body: &[u8], kind: &str) -> &'static Encoding {
    if let Some((e, _)) = Encoding::for_bom(body) {
        return e;
    }
    let named = |t: &str| {
        let low = t.to_ascii_lowercase();
        let rest = low[low.find("charset")? + 7..].trim_start().strip_prefix('=')?.trim_start().trim_start_matches(['"', '\'']);
        Encoding::for_label(rest[..rest.find(|c: char| c == ';' || c == '"' || c == '\'' || c == '>' || c.is_whitespace() || c == '/').unwrap_or(rest.len())].as_bytes())
    };
    if let Some(e) = named(kind) {
        return e;
    }
    let head = String::from_utf8_lossy(&body[..body.len().min(4096)]);
    for m in head.to_ascii_lowercase().split("<meta").skip(1) {
        if let Some(e) = named(&m[..m.find('>').unwrap_or(m.len())]) {
            // A page that can be read this far is not in UTF-16.
            return if e == encoding_rs::UTF_16LE || e == encoding_rs::UTF_16BE { UTF_8 } else { e };
        }
    }
    if std::str::from_utf8(body).is_ok() { UTF_8 } else { WINDOWS_1252 }
}

/// Called by JavaScriptCore every 50 ms while a script runs. `true` ends it.
extern "C" fn too_much(c: Ctx, _: *mut c_void) -> bool {
    let begun = BEGUN.load(Relaxed);
    let time = with_time();
    // For tests: where the scripts spend their time.
    #[cfg(feature = "for-tests")]
    if std::env::var_os("OWL_WORLD_SAMPLE").is_some() {
        eprintln!("[sample] {}", jsc::place(c).replace('\n', " < "));
    }
    let long = begun > 0 && time > begun && time - begun > LONGEST.load(Relaxed);
    if usage(std::process::id() as i32).0 as u64 > MEMORY.load(Relaxed) {
        leave("the page took more memory than it may");
    }
    if long {
        STOPPED.store(true, Relaxed);
        let log = serde_json::json!({"do": "log", "level": "uncaught", "text": format!("a script ran too long and was ended here:\n{}", jsc::place(c))});
        let _ = frame::send(&mut Pipe(1), &log, &[]);
        return true;
    }
    jsc::limit(c, every(), too_much);
    false
}
/// How often a script that runs is looked at, in seconds. For tests: OWL_WORLD_SAMPLE in ms.
fn every() -> f64 {
    #[cfg(feature = "for-tests")]
    if let Some(ms) = std::env::var("OWL_WORLD_SAMPLE").ok().and_then(|s| s.parse::<f64>().ok()) {
        return ms / 1000.0;
    }
    0.05
}
fn with_time() -> u64 {
    static START: std::sync::OnceLock<Instant> = std::sync::OnceLock::new();
    START.get_or_init(Instant::now).elapsed().as_millis() as u64 + 1
}
fn leave(why: &str) -> ! {
    let _ = frame::send(&mut Pipe(1), &serde_json::json!({"do": "answer", "error": why, "last": true}), &[]);
    eprintln!("owl-world: {why}");
    std::process::exit(3)
}

/// One call into JavaScript, with its limits. When it ends, JavaScriptCore runs what promises have to do.
fn enter(c: Ctx, name: &str, a: &[Value]) -> f64 {
    // What Foundation makes on the way, such as the texts of modules, is let go at the end.
    objc2::rc::autoreleasepool(|_| enter_in(c, name, a))
}
fn enter_in(c: Ctx, name: &str, a: &[Value]) -> f64 {
    BEGUN.store(with_time(), Relaxed);
    STOPPED.store(false, Relaxed);
    jsc::limit(c, every(), too_much);
    let r = owl(name, a);
    BEGUN.store(0, Relaxed);
    if STOPPED.load(Relaxed) {
        let _ = owl("stopped", &[]);
    } else if let Err(e) = &r {
        // The world catches what pages throw, so this is a fault of ours.
        eprintln!("owl-world: {e}");
    }
    r.map_or(0.0, |v| jsc::number(c, v))
}

/// The parts of the world. For tests they can come from a folder, so that a change needs no new program.
fn world() -> String {
    let mut code = String::from("(function(native,owl,host){'use strict';");
    for (name, part) in WORLD {
        #[cfg(feature = "for-tests")]
        let other = std::env::var("OWL_WORLD_JS").ok().map(|d| std::fs::read_to_string(format!("{d}/{name}.js")).expect("a part of the world"));
        #[cfg(not(feature = "for-tests"))]
        let (other, _) = (None::<String>, name);
        code.push_str(other.as_deref().unwrap_or(part));
        code.push('\n');
    }
    code + "\n})"
}

pub fn serve() -> ! {
    // Before the process is closed in, after which it can read no file.
    let code = world();
    if let Err(e) = sandbox::close() {
        leave(&format!("the page process is not closed in, so it does not start: {e}"));
    }
    // The world is made before the page is here: whoever starts this process early does not have to wait for it.
    let x = Rc::new(Context::new(load));
    let c = x.c;
    let n = jsc::new_object(c);
    let all: [(&str, jsc::Native); 24] = [
        ("now", now), ("memory", memory), ("collect", collect), ("parse", parse), ("pageText", page_text), ("url", url), ("join", join_url), ("rules", rules), ("urlSet", url_set), ("encode", encode), ("encodeAs", encode_as), ("encoding", encoding),
        ("decode", decode), ("random", random), ("digest", digest), ("send", send), ("ask", ask), ("source", source), ("run", run), ("importMap", import_map), ("resolve", resolve), ("module", module), ("deliver", deliver), ("evaluate", run),
    ];
    for (name, f) in all {
        jsc::function(c, n, name, f);
    }
    let o = jsc::new_object(c);
    jsc::keep(c, o as Value);
    jsc::set(c, jsc::global(c), "__owl", o as Value);
    with(|s| (s.context, s.owl) = (Some(x.clone()), o));
    let made = jsc::run(c, &code, "owl-world.js").and_then(|f| jsc::call(c, f as Object, &[n as Value, o as Value]));
    drop(code);
    if let Err(e) = made {
        leave(&format!("the world does not start: {e}"));
    }
    let _ = jsc::run(c, "delete globalThis.__owl", "");
    jsc::on_rejection(c, jsc::get(c, o, "rejected"));

    let Ok(Some((head, body))) = frame::receive(&mut Pipe(0)) else { std::process::exit(0) };
    with(|s| s.begun = Instant::now());
    {
        let j: Json = serde_json::from_str(&head).unwrap_or(Json::Null);
        LONGEST.store((j["script_seconds"].as_f64().unwrap_or(5.0) * 1000.0) as u64, Relaxed);
        MEMORY.store(j["memory_mb"].as_u64().unwrap_or(500), Relaxed);
        let kind = j["head"].as_array().into_iter().flatten().find(|h| h[0] == "content-type").and_then(|h| h[1].as_str()).unwrap_or("").to_string();
        let e = encoding_of(&body, &kind);
        let html = e.decode_with_bom_removal(&body).0.into_owned();
        drop(body);
        let start: String = html.chars().take(200).collect();
        with(|s| s.html = html);
        enter(c, "open", &[jsc::make_text(c, &head), jsc::make_text(c, &start), jsc::make_text(c, &e.name().to_string()), jsc::make_text(c, &kind)]);
    }
    drop(head);

    let mut steps = 0u64;
    loop {
        let wait = enter(c, "step", &[]);
        steps += 1;
        if steps % 64 == 0 && usage(std::process::id() as i32).0 as u64 > MEMORY.load(Relaxed) {
            leave("the page took more memory than it may");
        }
        let mut news = with(|s| std::mem::take(&mut s.early));
        let mut p = [0i32, 1];
        // `poll` answers at once with 0. Below 0 there is nothing to wait for but the other side.
        let ms = if !news.is_empty() || wait == 0.0 { 0 } else if wait < 0.0 { -1 } else { wait.ceil().min(1e6) as i32 };
        if unsafe { poll(&mut p, 1, ms) } > 0 {
            match frame::receive(&mut Pipe(0)) {
                Ok(Some(m)) => news.push(m),
                _ => std::process::exit(0),
            }
        }
        for (head, body) in news {
            enter(c, "hear", &[jsc::make_text(c, &head), jsc::make_buffer(c, body)]);
        }
    }
}

#[cfg(test)]
#[test]
fn rules_of_a_sheet() {
    let r = |s: &str| {
        let w: Vec<u16> = s.encode_utf16().collect();
        rules_in(&w).chunks(4).map(|c| (String::from_utf16_lossy(&w[c[0] as usize..c[3] as usize]), if c[1] < 0 { "-".into() } else { String::from_utf16_lossy(&w[c[1] as usize + 1..c[2] as usize]) })).collect::<Vec<_>>()
    };
    let x = |a: &str, b: &str| (a.to_string(), b.to_string());
    assert_eq!(r("@import 'a;';a{b:c}@media x{d{e:'}'}f{g:h}}i{j:k"), [x("@import 'a;';", "-"), x("a{b:c}", "b:c"), x("@media x{d{e:'}'}f{g:h}}", "d{e:'}'}f{g:h}"), x("i{j:k", "j:k")]);
    assert_eq!(r(r"a\{{b:c}} d{}"), [x(r"a\{{b:c}", "b:c"), x("}", "-"), x(" d{}", "")]);
}
