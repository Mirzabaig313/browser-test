//! The card in a process of its own (`program/card.rs`). The page process keeps the scripts and all that they say (`js/far.js` and `page/card.blood`);
//! what draws lies here, where no script is, and gets only numbers, texts and bytes. The line between them is `../../box/src/line.rs`.
//!
//! Nothing that comes is believed: lengths are looked at, and behind them are the same functions that check what scripts give.
//!
//! A call is: how (1: nobody waits for an answer), how many values, the number of the function in two bytes, and the values. A value is a mark and
//! what belongs to it: 0 nothing; 1 a number in 8 bytes; 2 a text, 3 bytes, both with their length in 4 bytes before them. An answer is 1 or 0 for
//! whether it worked, and one value. Function 0 gives a number to a name; all others are called by those numbers.
use std::collections::{BTreeMap, HashMap};

use owl_box::line::{END, Gone, Line, WORLDS};
use serde_json::{Value as Json, json};

use crate::gpu::{Card, Gpu, Mark, TOO_LONG};
use crate::host::{Host, Limits};
use crate::jsc::{Native, Plain, plainly};
use crate::{News, gl, natives};

type Answer<T> = Result<T, String>;
/// Longest text or list of bytes in one call.
const MOST: usize = 2 << 30;
/// So many errors are told between two turns.
const FAULTS: usize = 100;

struct Nobody;
impl Host for Nobody {
    fn now(&self) -> f64 {
        0.0
    }
    fn log(&self, _: &str, _: &str) {}
}

/// Which card WebGPU uses. Looked for once: later no file can be opened.
static ADAPTER: std::sync::Mutex<Option<wgpu::Adapter>> = std::sync::Mutex::new(None);
/// Copies of pictures, and canvases that are drawn by another thread, on their way from one thread to another. By numbers that are never used again.
static AWAY: std::sync::Mutex<(u32, BTreeMap<u32, crate::parcel::Parcel>)> = std::sync::Mutex::new((0, BTreeMap::new()));
/// So many may be on their way: what a page sends and nobody takes stays here.
const MANY: usize = 1000;

/// Loads the drivers, before anything of the page is read. Afterwards no file is needed. An API that is not there is told when a page asks for it.
pub fn load(angle: &str) -> Answer<()> {
    natives::set(Some(natives::State::new(std::rc::Rc::new(Nobody), Limits::default(), angle)))?;
    natives::with(|s| {
        if let Ok(a) = Gpu::adapter() {
            // A driver loads much of itself only with the first device.
            if let Ok(g) = Gpu::new(a.clone(), &[], wgpu::Limits::downlevel_defaults()) {
                drop(g);
                *ADAPTER.lock().unwrap() = Some(a.clone());
                s.adapter = Some(a);
            }
        }
        if let Ok(g) = gl::Gl::new(angle) {
            s.gl.open(g);
        }
        Ok(())
    })
}

/// Everything of one line anew: for the thread of another one, or when its worker is over.
fn begin(angle: &str) -> Answer<()> {
    let limits = natives::with(|s| Ok(s.limits)).unwrap_or_default();
    natives::set(None)?;
    natives::set(Some(natives::State::new(std::rc::Rc::new(Nobody), limits, angle)))?;
    natives::with(|s| {
        s.adapter = ADAPTER.lock().unwrap().clone();
        Ok(())
    })
}
/// The page has a line, and so has each worker of it that draws. Each gets a thread here, so none waits for another one's work. It ends when the page has
/// gone. `stop` is for a thread that finds out why this process has to end: what others did on the card is not known any more then.
pub fn serve(line: fn(usize) -> Option<Line>, stop: fn(&str), angle: &str) {
    let folder = angle.to_string();
    let door = move || {
        let Some(first) = line(0) else { return };
        let mut had = 1;
        while had < WORLDS {
            for world in had..first.more_than(had) {
                had = world + 1;
                let folder = folder.clone();
                // Should there be no thread for it, that worker waits until its patience is over, and has no card then.
                let _ = std::thread::Builder::new().name("world".into()).stack_size(8 << 20).spawn(move || {
                    if let Some(mut l) = line(world) && let Err(e) = begin(&folder).and_then(|_| one(&mut l, &folder)) {
                        stop(&e);
                    }
                });
            }
        }
    };
    let _ = std::thread::Builder::new().name("door".into()).stack_size(128 << 10).spawn(door);
    let end = line(0).ok_or("there is no line".to_string()).and_then(|mut l| one(&mut l, angle));
    if let Err(e) = end {
        stop(&e);
    }
}

enum Call {
    Native(&'static str, Native),
    Own(String),
}
/// Tells the page how much memory this process takes: both have one limit together. After each turn, and in between at most every 2 ms.
fn count(now: bool) {
    static LAST: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);
    let mut last = LAST.lock().unwrap();
    if now || last.is_none_or(|t| t.elapsed().as_millis() >= 2) {
        #[cfg(target_os = "linux")]
        owl_box::line::takes(owl_box::owl_box_memory());
        #[cfg(target_os = "macos")]
        owl_box::line::takes(crate::memory::footprint().0);
        *last = Some(std::time::Instant::now());
    }
}
/// Works until the page has gone. An error: why this process has to end.
fn one(l: &mut Line, angle: &str) -> Answer<()> {
    let list: HashMap<&'static str, Native> = natives::ALL.iter().copied().collect();
    let mut calls: Vec<Call> = vec![];
    let (mut before, mut faults) = (vec![], vec![]);
    let gone = |_: Gone| String::new();
    loop {
        let mut head = [0; 4];
        if l.fill(&mut head).is_err() {
            return Ok(());
        }
        let quiet = head[0] == 1;
        let which = u16::from_le_bytes([head[2], head[3]]) as usize;
        if which == END as usize {
            // Before the answer: then all of it has gone when the page goes on.
            begin(angle)?;
            (calls, before, faults) = (vec![], vec![], vec![]);
            l.write(&[1, 0]).map_err(gone)?;
            continue;
        }
        let mut a = (0..head[1]).map(|_| read(l)).collect::<Answer<Vec<_>>>()?;
        let r = match which.checked_sub(1).map(|i| calls.get(i)) {
            None => {
                let Some(Plain::Text(name)) = a.pop() else { return Err("a name was no text".into()) };
                if calls.len() == 1000 {
                    return Err("too many names".into());
                }
                calls.push(match list.get_key_value(name.as_str()) {
                    Some((name, f)) => Call::Native(name, *f),
                    None => Call::Own(name),
                });
                Ok(Plain::Nothing)
            }
            Some(None) => return Err("there is no such number".into()),
            Some(Some(Call::Native(_, f))) => plainly(*f, &mut a),
            Some(Some(Call::Own(name))) => {
                let j = if let Some(Plain::Text(t)) = a.first() { serde_json::from_str(t).unwrap_or(Json::Null) } else { Json::Null };
                own(name, &j, &mut before, &mut faults)
            }
        };
        // Before the answer: then the page knows it when it goes on.
        count(matches!(which.checked_sub(1).map(|i| calls.get(i)), Some(Some(Call::Own(_)))));
        if let Err(e) = &r && e == TOO_LONG {
            return Err(e.clone());
        }
        if quiet {
            if let (Err(e), Some(Some(Call::Native(name, _)))) = (r, which.checked_sub(1).map(|i| calls.get(i))) {
                let number = |i: usize| if let Some(Plain::Number(n)) = a.get(i) { *n } else { 0.0 };
                // Somebody waits for this one.
                let token = if *name == "map" { number(5) } else if *name == "workDone" { number(1) } else { 0.0 };
                if faults.len() < FAULTS || token > 0.0 {
                    faults.push(json!([name, number(0), e, token]));
                }
            }
            continue;
        }
        let good = r.is_ok();
        l.write(&[good as u8]).map_err(gone)?;
        write(l, &r.unwrap_or_else(Plain::Text)).map_err(gone)?;
        // These fill bytes of the script.
        if good && let Some(Some(Call::Native(name, _))) = which.checked_sub(1).map(|i| calls.get(i)) {
            let at = match *name {
                "glReadBuffer" => 3,
                "glRead" => 1,
                _ => continue,
            };
            if let Some(b @ Plain::Bytes(_)) = a.get(at) {
                write(l, b).map_err(gone)?;
            }
        }
    }
}

fn read(l: &mut Line) -> Answer<Plain> {
    let gone = |_: Gone| String::new();
    let mut m = [0];
    l.fill(&mut m).map_err(gone)?;
    Ok(match m[0] {
        0 => Plain::Nothing,
        1 => {
            let mut b = [0; 8];
            l.fill(&mut b).map_err(gone)?;
            Plain::Number(f64::from_le_bytes(b))
        }
        2 | 3 => {
            let mut n = [0; 4];
            l.fill(&mut n).map_err(gone)?;
            let n = u32::from_le_bytes(n) as usize;
            if n > MOST {
                return Err("too long for one call".into());
            }
            // Memory only for what really comes: a length alone costs nothing.
            let mut b = Vec::new();
            while b.len() < n {
                let from = b.len();
                b.resize((from + (4 << 20)).min(n), 0);
                l.fill(&mut b[from..]).map_err(gone)?;
            }
            if m[0] == 3 { Plain::Bytes(b) } else { Plain::Text(String::from_utf8_lossy(&b).into_owned()) }
        }
        _ => return Err("a call that makes no sense".into()),
    })
}
fn write(l: &mut Line, p: &Plain) -> Result<(), Gone> {
    let mut long = |mark: u8, b: &[u8]| {
        let [w, x, y, z] = (b.len() as u32).to_le_bytes();
        l.write(&[mark, w, x, y, z])?;
        l.write(b)
    };
    match p {
        Plain::Text(t) => long(2, t.as_bytes()),
        Plain::Bytes(b) => long(3, b),
        Plain::Number(n) => {
            l.write(&[1])?;
            l.write(&n.to_le_bytes())
        }
        Plain::Nothing => l.write(&[0]),
    }
}

/// What the page's half of the stage asks: one text with JSON.
fn own(what: &str, j: &Json, before: &mut Vec<(u32, Mark)>, faults: &mut Vec<Json>) -> Answer<Plain> {
    match what {
        "!limits" => natives::with(|s| {
            (s.limits.graphics, s.limits.seconds) = (j[0].as_u64().unwrap_or(0), j[1].as_f64().unwrap_or(5.0));
            gl::BUDGET.lock().unwrap().most = s.limits.graphics;
            Ok(())
        })?,
        // A parcel goes to another thread, and is taken there.
        "!post" => {
            let p = natives::take(j[0].as_u64().unwrap_or(0) as u32)?;
            let mut a = AWAY.lock().unwrap();
            if a.1.len() >= MANY {
                return Err("too many pictures are on their way".into());
            }
            a.0 += 1;
            let n = a.0;
            a.1.insert(n, p);
            return Ok(Plain::Number(n as f64));
        }
        "!take" => {
            let p = AWAY.lock().unwrap().1.remove(&(j[0].as_u64().unwrap_or(0) as u32)).ok_or("this picture was taken already")?;
            return Ok(Plain::Number(natives::give(p)? as f64));
        }
        "!before" => crate::before_half(before)?,
        "!settle" => crate::settle_half()?,
        "!rest" => crate::rest_half()?,
        // What scripts cannot reach any more: threes of a kind, a device and a number. Back comes whether something is waited for, and the news.
        "!turn" => {
            natives::with(|s| {
                for x in j.as_array().map_or(&[][..], |l| l).chunks_exact(3) {
                    let n = |i: usize| x[i].as_u64().unwrap_or(0) as u32;
                    let to = match n(0) {
                        0 => Some(&s.gone.flats),
                        1 => Some(&s.gone.pictures),
                        2 => Some(&s.gone.contexts),
                        _ => s.gpus.get(&n(1)).map(|g| &g.gone),
                    };
                    if let Some(l) = to {
                        l.lock().unwrap().push(n(2));
                    }
                }
                Ok(())
            })?;
            let news = crate::turn_half()?;
            let waits = natives::with(|s| Ok(s.gpus.values().any(Card::waits)))?;
            let news: Vec<Json> = news
                .into_iter()
                .map(|n| match n {
                    News::Done(token, ok) => json!(["done", token, ok as u8]),
                    News::Fault(i, kind, text) => json!(["fault", i, kind, text]),
                    News::Lost(i, text) => json!(["lost", i, text]),
                })
                .collect();
            return Ok(Plain::Text(json!([waits, news, std::mem::take(faults)]).to_string()));
        }
        "!shot" => {
            let mut p = crate::shot_half(j[0].as_u64().unwrap_or(0) as u32)?;
            // Its size stands behind the points.
            p.data.extend([p.width.to_le_bytes(), p.height.to_le_bytes()].concat());
            return Ok(Plain::Bytes(p.data));
        }
        _ => return Err(format!("the card has no {what}")),
    }
    Ok(Plain::Nothing)
}
