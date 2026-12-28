//! What the scripts of the stage can call. Each function reads its arguments, checks them, and hands them on. Pages never see these
//! functions, but a page can replace much that our scripts use, so nothing here trusts what comes in.
use std::cell::RefCell;
use std::collections::{BTreeMap, HashMap};
use std::rc::Rc;
use std::sync::Arc;

use serde_json::json;

use crate::flat::Flat;
use crate::gl::{self, Gl, Source};
use crate::gpu::{Card, Gpu, Job, Thing};
use crate::host::{Host, Limits};
use crate::jsc::{self, Arguments, Ctx, Gone, Object, Value};
use crate::lane::Lane;
use crate::parcel::{Mirror, Parcel};
use crate::picture::{Held, How, Part, Picture, decode};

/// Everything that belongs to one stage.
pub struct State {
    pub host: Rc<dyn Host>,
    pub limits: Limits,
    /// The folder of another ANGLE than that of macOS.
    pub angle: String,
    pub adapter: Option<wgpu::Adapter>,
    /// By number. A page may ask for more than one device. A number is never used again: a script may still have the old one.
    pub gpus: BTreeMap<u32, Card>,
    pub last_gpu: u32,
    pub gl: Lane<Gl>,
    /// Canvases for 2D, by number.
    pub flats: HashMap<u32, Flat>,
    /// Bytes of the canvases, and of pictures of them, that were made since the last collection for them.
    pub opened: u64,
    /// Bytes of pictures that went to the card since points were let go last.
    pub sent: u64,
    pub pictures: HashMap<u32, Held>,
    pub parcels: HashMap<u32, Parcel>,
    pub mirrors: HashMap<u32, Arc<Mirror>>,
    pub last: u32,
    pub gone: Lists,
    /// The driver of WebGL has had nothing to do yet.
    pub asleep: bool,
}
#[derive(Default)]
pub struct Lists {
    pub pictures: Gone,
    pub contexts: Gone,
    pub flats: Gone,
}
thread_local!(static STATE: RefCell<Option<State>> = const { RefCell::new(None) });

pub type Answer = Result<Value, String>;
pub fn set(s: Option<State>) -> Result<Option<State>, String> {
    STATE.with(|x| Ok(std::mem::replace(&mut *x.try_borrow_mut().map_err(|_| "busy")?, s)))
}
pub fn with<T>(f: impl FnOnce(&mut State) -> Result<T, String>) -> Result<T, String> {
    STATE.with(|w| f(w.try_borrow_mut().map_err(|_| "busy")?.as_mut().ok_or("the stage has ended")?))
}
pub fn host() -> Result<Rc<dyn Host>, String> {
    with(|s| Ok(s.host.clone()))
}
fn gpu<T>(n: f64, f: impl FnOnce(&mut Gpu) -> Result<T, String>) -> Result<T, String> {
    with(|s| f(s.card(n)?.lane.must()?))
}
fn card(n: f64, f: impl FnOnce(&mut Card) -> Result<(), String>) -> Result<(), String> {
    with(|s| f(s.card(n)?))
}
pub fn gl<T>(f: impl FnOnce(&mut Gl) -> Result<T, String>) -> Result<T, String> {
    with(|s| f(s.gl.must()?))
}
fn flat<T>(id: u32, f: impl FnOnce(&mut Flat) -> Result<T, String>) -> Result<T, String> {
    with(|s| f(s.flats.get_mut(&id).ok_or("no such canvas")?))
}
fn fonts_changed() -> Result<(), String> {
    with(|s| {
        s.flats.values_mut().for_each(Flat::fonts_changed);
        Ok(())
    })
}
fn parcel<T>(id: u32, f: impl FnOnce(&mut Parcel) -> Result<T, String>) -> Result<T, String> {
    with(|s| f(s.parcels.get_mut(&id).ok_or("no such parcel")?))
}
fn mirror(id: u32) -> Result<Arc<Mirror>, String> {
    with(|s| s.mirrors.get(&id).cloned().ok_or("no such canvas".into()))
}
impl State {
    pub fn new(host: Rc<dyn Host>, limits: Limits, angle: &str) -> State {
        State { host, limits, angle: angle.into(), adapter: None, gpus: Default::default(), last_gpu: 0, gl: Default::default(), flats: Default::default(), pictures: Default::default(), parcels: Default::default(), mirrors: Default::default(), last: 0, opened: 0, sent: 0, gone: Default::default(), asleep: false }
    }
    fn card(&mut self, n: f64) -> Result<&mut Card, String> {
        self.gpus.get_mut(&(n as u32)).ok_or("no such GPU device".into())
    }
    pub fn number(&mut self) -> Result<u32, String> {
        self.last = self.last.checked_add(1).ok_or("too many things")?;
        Ok(self.last)
    }
    pub fn keep(&mut self, picture: Picture, file: Vec<u8>) -> Result<u32, String> {
        self.hold(Held::new(picture, file))
    }
    fn hold(&mut self, h: Held) -> Result<u32, String> {
        let all: usize = self.pictures.values().map(Held::bytes).sum();
        if (all + h.bytes()) as u64 > self.limits.graphics {
            return Err("the page has too many pictures".into());
        }
        let id = self.number()?;
        self.pictures.insert(id, h);
        Ok(id)
    }
    /// A picture went to the card. A scene can send all it has in one task, and then everything would be there twice until the task ends.
    fn went(&mut self, id: u32) {
        self.sent += self.pictures.get(&id).map_or(0, |p| p.picture.data.len() as u64);
        if self.sent > 32_000_000 {
            self.sent = 0;
            self.pictures.values_mut().for_each(Held::forget);
        }
    }
    /// The points of a picture, with the rest of the state still free to use.
    fn points(&mut self, id: u32) -> Result<(&Picture, &mut BTreeMap<u32, Card>, Option<&mut Gl>, &mut HashMap<u32, Flat>), String> {
        let p = self.pictures.get_mut(&id).ok_or("no such picture")?.points(self.limits.points)?;
        Ok((p, &mut self.gpus, self.gl.get()?, &mut self.flats))
    }
}

/// A function for scripts. Errors and panics become exceptions of the script.
macro_rules! natives {
    ($($name:ident, $js:literal, |$c:ident, $a:ident| $body:expr;)*) => {
        $(extern "C" fn $name(c: Ctx, _f: Object, _this: Object, n: usize, a: *const Value, e: *mut Value) -> Value {
            let _inside = crate::clock::Inside::new();
            let answer = std::panic::catch_unwind(|| {
                let $c = c;
                // SAFETY: JavaScriptCore gives `n` values there.
                let $a = Arguments(c, if n == 0 { &[] } else { unsafe { std::slice::from_raw_parts(a, n) } });
                let answer: Answer = $body;
                answer
            });
            let text = match answer {
                Ok(Ok(v)) => return v,
                Ok(Err(text)) => text,
                Err(_) => "the program had a fault here".into(),
            };
            unsafe { *e = jsc::error(c, &text) };
            jsc::undefined(c)
        })*
        /// By name, for the process of the card: see far.rs.
        pub const ALL: &[(&str, jsc::Native)] = &[$(($js, $name)),*];
        pub fn install(c: Ctx) -> Object {
            let o = jsc::new_object(c);
            $(jsc::function(c, o, $js, $name);)*
            o
        }
    };
}
fn number(c: Ctx, n: impl Into<f64>) -> Answer {
    Ok(jsc::make_number(c, n.into()))
}
fn nothing(c: Ctx, _: ()) -> Answer {
    Ok(jsc::undefined(c))
}
fn text(c: Ctx, s: impl ToString) -> Answer {
    Ok(jsc::make_text(c, &s.to_string()))
}
/// Two sizes in one number.
fn pair(c: Ctx, (a, b): (u32, u32)) -> Answer {
    number(c, a as f64 * 65536.0 + b as f64)
}
fn longs(a: &Arguments, from: usize) -> [i64; 11] {
    std::array::from_fn(|i| a.number(from + i) as i64)
}
fn how(a: &Arguments, flip: usize, multiply: usize) -> How {
    How { flip: a.number(flip) != 0.0, multiply: a.number(multiply) != 0.0, p3: false }
}
fn part(a: &Arguments, from: usize) -> Part {
    Part { x: a.id(from), y: a.id(from + 1), width: a.id(from + 2), height: a.id(from + 3), depth: 1, rows: a.id(from + 3) }
}

natives! {
    log, "log", |c, a| nothing(c, host()?.log(&a.text(0), &a.text(1)));
    most, "most", |c, _a| number(c, with(|s| Ok(s.limits.contexts as u32))?);
    now, "now", |c, _a| number(c, host()?.now());

    // ---- Pictures
    // read(bytes) -> number; size(number) -> both sides
    picture_read, "pictureRead", |c, a| {
        let file = a.bytes(0)?.to_vec();
        number(c, with(|s| {
            let p = decode(&file, s.limits.points)?;
            s.keep(p, file)
        })?)
    };
    picture_size, "pictureSize", |c, a| pair(c, with(|s| Ok(s.pictures.get(&a.id(0)).ok_or("no such picture")?.size))?);
    // Its points can be read from its file again.
    picture_rest, "pictureRest", |c, a| nothing(c, with(|s| { if let Some(p) = s.pictures.get_mut(&a.id(0)) { p.forget(); } Ok(()) })?);
    picture_watch, "pictureWatch", |c, a| Ok(jsc::watched(c, a.id(0), &with(|s| Ok(s.gone.pictures.clone()))?));
    // from points: bytes, offset, length, width, height, multiplied, whether in display-p3
    picture_of, "pictureOf", |c, a| {
        let data = a.part(0, 1, 2)?.to_vec();
        number(c, with(|s| s.keep(Picture { p3: a.number(6) == 1.0, ..Picture::new(a.id(3), a.id(4), data, a.number(5) != 0.0)? }, vec![]))?)
    };
    // points of a part, not multiplied: number, x, y, width, height, flip, multiply
    picture_cut, "pictureCut", |c, a| number(c, with(|s| {
        let p = s.points(a.id(0))?.0;
        let p = p.cut(part(&a, 1), How { p3: p.p3, ..how(&a, 5, 6) })?;
        s.keep(p, vec![])
    })?);
    picture_scale, "pictureScale", |c, a| number(c, with(|s| {
        let most = s.limits.points;
        let p = crate::flat::scale(s.points(a.id(0))?.0, a.id(1), a.id(2), a.id(3), most)?;
        s.keep(p, vec![])
    })?);
    picture_points, "picturePoints", |c, a| Ok(jsc::make_buffer(c, with(|s| {
        let p = s.points(a.id(0))?.0;
        Ok(p.cut(Part::all(p), How { flip: false, multiply: a.number(1) != 0.0, p3: false })?.data)
    })?));
    // Points of ImageData from one space of colours into the other: bytes, whether into display-p3
    colors, "colors", |c, a| {
        let data = a.bytes(0)?.to_vec();
        let to = a.number(1) != 0.0;
        let p = Picture { p3: !to, ..Picture::new(data.len() as u32 / 4, 1, data, false)? };
        Ok(jsc::make_buffer(c, p.cut(Part::all(&p), How { p3: to, ..How::default() })?.data))
    };
    picture_file, "pictureFile", |c, a| Ok(jsc::make_buffer(c, with(|s| s.points(a.id(0))?.0.encode(if a.number(1) >= 0.0 { Some(a.number(1)) } else { None }))?));
    picture_free, "pictureFree", |c, a| nothing(c, with(|s| {
        s.pictures.remove(&a.id(0));
        Ok(())
    })?);

    // ---- WebGPU. The first number is the device.
    adapter, "adapter", |c, _a| text(c, with(|s| {
        if s.adapter.is_none() {
            s.adapter = Some(Gpu::adapter()?);
        }
        let a = s.adapter.as_ref().unwrap();
        // wgpu has subgroups, but naga 31 refuses `enable subgroups;`.
        let names: Vec<_> = a.features().iter().filter_map(|f| f.as_str()).filter(|n| !n.starts_with("wgpu-") && *n != "subgroups").collect();
        let mut limits = a.limits();
        // Sizes travel in words of 32 bits.
        limits.max_buffer_size = limits.max_buffer_size.min(0xffff_fffc).min(s.limits.graphics);
        limits.max_storage_buffer_binding_size = limits.max_storage_buffer_binding_size.min(0xffff_fffc);
        limits.max_uniform_buffer_binding_size = limits.max_uniform_buffer_binding_size.min(0xffff_fffc);
        let as_json = |l| serde_json::to_value(l).map_err(|e| e.to_string());
        Ok(json!({"features": names, "limits": as_json(limits)?, "defaults": as_json(wgpu::Limits::default())?, "name": a.get_info().name}))
    })?);
    device, "device", |c, a| {
        let j = a.json(0)?;
        number(c, with(|s| {
            if s.gpus.len() >= 16 {
                return Err("too many GPU devices".into());
            }
            let features: Vec<String> = serde_json::from_value(j["features"].clone()).map_err(|e| e.to_string())?;
            let limits = serde_json::from_value(j["limits"].clone()).map_err(|e| e.to_string())?;
            let real = s.adapter.clone().ok_or("no adapter")?;
            // Asked to wait, it only checks: see held.js.
            let held = a.number(1) != 0.0;
            let mut g = Gpu::new(if held { Gpu::no_adapter(&real)? } else { real }, &features, limits)?;
            g.most = s.limits.things;
            let mut card = Card::new(g);
            card.wanted = held.then_some(j);
            s.last_gpu += 1;
            s.gpus.insert(s.last_gpu - 1, card);
            Ok(s.last_gpu - 1)
        })?)
    };
    // Its frame has gone. It goes when the card has done its work, see `Stage::turn`.
    device_end, "deviceEnd", |c, a| nothing(c, with(|s| s.card(a.number(0))?.end())?);
    // Puts the real device in the place of one that only checked. It is empty: the scripts do everything again.
    device_real, "deviceReal", |c, a| nothing(c, with(|s| {
        let (real, most) = (s.adapter.clone().ok_or("no adapter")?, s.limits.things);
        let old = s.card(a.number(0))?;
        let j = old.wanted.take().ok_or("this device is a real one")?;
        // What the old one held counts no more.
        old.lane = Default::default();
        let features: Vec<String> = serde_json::from_value(j["features"].clone()).map_err(|e| e.to_string())?;
        let mut g = Gpu::new(real, &features, serde_json::from_value(j["limits"].clone()).map_err(|e| e.to_string())?)?;
        g.most = most;
        old.become_real(g);
        Ok(())
    })?);
    watch, "watch", |c, a| Ok(jsc::watched(c, a.id(1), &with(|s| Ok(s.card(a.number(0))?.gone.clone()))?));
    make, "make", |c, a| {
        let (kind, j) = (a.text(1), a.json(2)?);
        number(c, gpu(a.number(0), |g| g.make(&kind, &j))?)
    };
    make_buffer, "makeBuffer", |c, a| number(c, gpu(a.number(0), |g| g.buffer_new(a.number(1), a.id(2), a.number(3) != 0.0))?);
    // The same without waiting: the page gives a number that it has from `reserve`. `again`: see `Gpu::at`.
    reserve, "reserve", |c, a| text(c, gpu(a.number(0), |g| Ok(g.reserve(a.id(1) as usize).iter().map(u32::to_string).collect::<Vec<_>>().join(",")))?);
    unreserve, "unreserve", |c, a| nothing(c, gpu(a.number(0), |g| Ok(g.unreserve()))?);
    // device, number, again, and what `make`, `makeBuffer` and `bundle` get after the device
    make_at, "makeAt", |c, a| {
        let (kind, j) = (a.text(3), a.json(4)?);
        nothing(c, gpu(a.number(0), |g| g.at(a.id(1), a.number(2) != 0.0, |g| g.make(&kind, &j)))?)
    };
    make_buffer_at, "makeBufferAt", |c, a| nothing(c, gpu(a.number(0), |g| g.at(a.id(1), a.number(2) != 0.0, |g| g.buffer_new(a.number(3), a.id(4), a.number(5) != 0.0)))?);
    bundle_at, "bundleAt", |c, a| {
        let (j, words) = (a.json(3)?, a.words(4, 5)?);
        nothing(c, gpu(a.number(0), |g| g.at(a.id(1), a.number(2) != 0.0, |g| g.bundle_of(&j, words)))?)
    };
    encode, "encode", |c, a| {
        let words = a.words(1, 2)?;
        nothing(c, card(a.number(0), |k| k.give(words.len(), || Job::Encode(a.id(3), words.to_vec()), |g| g.encode(a.id(3), words)))?)
    };
    bundle, "bundle", |c, a| {
        let (j, words) = (a.json(1)?, a.words(2, 3)?);
        number(c, gpu(a.number(0), |g| g.bundle_of(&j, words))?)
    };
    submit, "submit", |c, a| {
        let ids: Vec<u32> = (1..a.1.len()).map(|i| a.id(i)).collect();
        nothing(c, card(a.number(0), |k| k.give(0, || Job::Submit(ids.clone()), |g| g.submit(&ids)))?)
    };
    // device, buffer, offset there, bytes, offset here, length
    write_buffer, "writeBuffer", |c, a| {
        let (at, data) = (crate::check::size(a.number(2))? as u64, a.part(3, 4, 5)?);
        nothing(c, card(a.number(0), |k| k.give(0, || Job::Write(a.id(1), at, data.to_vec()), |g| g.write_buffer(a.id(1), at, data)))?)
    };
    // Whether a view was made without an error.
    view_right, "viewRight", |c, a| {
        number(c, gpu(a.number(0), |g| Ok(matches!(g.things.get(a.id(1) as usize), Some(Thing::View(v)) if v.right) as u8))?)
    };
    // Small ones, many at once: see `Gpu::write_list`.
    writes, "writes", |c, a| {
        let words = a.words(1, 2)?;
        nothing(c, card(a.number(0), |k| k.give(words.len(), || Job::Writes(words.to_vec()), |g| g.write_list(words)))?)
    };
    write_texture, "writeTexture", |c, a| {
        let (j, data) = (a.json(1)?, a.bytes(2)?);
        nothing(c, gpu(a.number(0), |g| g.write_texture(&j, data))?)
    };
    copy_image, "copyImage", |c, a| {
        let j = a.json(2)?;
        nothing(c, with(|s| {
            let (p, gpus, ..) = s.points(a.id(1))?;
            gpus.get_mut(&(a.number(0) as u32)).ok_or("no such GPU device")?.lane.must()?.copy_image(&j, p)?;
            s.went(a.id(1));
            Ok(())
        })?)
    };
    map, "map", |c, a| {
        let (from, size) = (crate::check::size(a.number(3))? as u64, crate::check::size(a.number(4))? as u64);
        nothing(c, with(|s| {
            let g = s.card(a.number(0))?;
            g.lane.must()?.map(a.id(1), a.id(2) & 2 != 0, from, size, a.id(5))?;
            g.waiting += 1;
            Ok(())
        })?)
    };
    read_map, "readMap", |c, a| Ok(jsc::make_buffer(c, gpu(a.number(0), |g| g.read_map(a.id(1), a.number(2) as u64, a.number(3) as u64))?));
    fill_map, "fillMap", |c, a| {
        let data = a.bytes(3)?;
        nothing(c, gpu(a.number(0), |g| g.unmap(a.id(1), a.number(2) as u64, data))?)
    };
    unmap, "unmap", |c, a| nothing(c, gpu(a.number(0), |g| g.end_map(a.id(1), a.number(2) != 0.0))?);
    work_done, "workDone", |c, a| nothing(c, with(|s| {
        let g = s.card(a.number(0))?;
        g.give(0, || Job::Done(a.id(1)), |g| g.work_done(a.id(1)))?;
        g.waiting += 1;
        Ok(())
    })?);
    push_scope, "pushScope", |c, a| nothing(c, gpu(a.number(0), |g| g.push_scope(&a.text(1)))?);
    pop_scope, "popScope", |c, a| text(c, gpu(a.number(0), |g| g.pop_scope())?);
    shader_messages, "shaderMessages", |c, a| text(c, gpu(a.number(0), |g| g.shader_messages(a.id(1)))?);
    destroy, "destroy", |c, a| nothing(c, gpu(a.number(0), |g| {
        g.destroy(a.id(1));
        Ok(())
    })?);
    gpu_picture, "gpuPicture", |c, a| number(c, with(|s| {
        let p = s.gpus.get_mut(&(a.number(0) as u32)).ok_or("no such GPU device")?.lane.must()?.read(a.id(1), a.id(2) & 1 != 0, a.id(2) & 2 != 0, s.limits.seconds)?;
        s.keep(p, vec![])
    })?);

    // ---- WebGL. The first number is the context.
    gl_spec, "glSpec", |c, _a| text(c, gl::spec());
    gl_open, "glOpen", |c, a| {
        let j = a.json(0)?;
        number(c, with(|s| {
            if s.gl.get()?.is_none() {
                let mut g = Gl::new(&s.angle)?;
                g.points = s.limits.points;
                g.asleep = s.asleep;
                s.gl.open(g);
            }
            s.gl.get()?.unwrap().open(&j, a.id(1), a.id(2))
        })? as f64)
    };
    // Waits until the card has done what it was given, but not for ever.
    pace, "pace", |c, _a| nothing(c, with(|s| {
        let seconds = s.limits.seconds;
        for g in s.gpus.values_mut() {
            let m = g.mark()?;
            g.wait(m, seconds)?;
        }
        s.gl.get()?.map_or(Ok(()), |g| g.pace(seconds))
    })?);
    asleep, "asleep", |c, a| nothing(c, with(|s| {
        s.asleep = a.number(0) != 0.0;
        match s.gl.get()? {
            Some(g) if !s.asleep => g.wake(),
            _ => Ok(()),
        }
    })?);
    gl_watch, "glWatch", |c, a| Ok(jsc::watched(c, a.id(0), &with(|s| Ok(s.gone.contexts.clone()))?));
    gl_run, "glRun", |c, a| {
        let words = a.words(1, 2)?;
        nothing(c, with(|s| {
            let id = a.id(0) as usize;
            if s.gl.far(words.len()) { s.gl.send((id, words.to_vec())) } else { s.gl.must()?.run(id, words) }
        })?)
    };
    gl_size, "glSize", |c, a| nothing(c, gl(|g| g.size(a.id(0) as usize, a.id(1), a.id(2)))?);
    gl_real_size, "glRealSize", |c, a| {
        let (w, h) = gl(|g| Ok(g.drawing_size(a.id(0) as usize)))?;
        pair(c, (w as u32, h as u32))
    };
    gl_close, "glClose", |c, a| nothing(c, gl(|g| {
        g.close(a.id(0) as usize);
        Ok(())
    })?);
    gl_wipe, "glWipe", |c, a| nothing(c, gl(|g| g.wipe(a.id(0) as usize))?);
    gl_shown, "glShown", |c, a| nothing(c, gl(|g| g.shown(a.id(0) as usize))?);
    gl_ask, "glAsk", |c, a| {
        let (name, more) = (a.text(1), a.text(7));
        text(c, gl(|g| g.ask(a.id(0) as usize, &name, &a.ints(2), &more))?)
    };
    // The questions with one number as the answer, without text.
    gl_number, "glNumber", |c, a| {
        let name = a.text(1);
        number(c, gl(|g| g.ask(a.id(0) as usize, &name, &a.ints(2), ""))?.as_f64().unwrap_or(0.0))
    };
    // context, name, bytes or null, offset, length, the numbers. Length -1 without bytes: the offset is one in a buffer.
    gl_upload, "glUpload", |c, a| {
        let name = a.text(1);
        let data = if a.has_bytes(2) { Source::Bytes(a.part(2, 3, 4)?) } else if a.number(4) < 0.0 { Source::At(crate::check::size(a.number(3))?) } else { Source::None };
        nothing(c, gl(|g| g.upload(a.id(0) as usize, &name, &longs(&a, 5), data))?)
    };
    // context, name, picture, format, type, flip, multiply, the numbers
    gl_picture, "glPicture", |c, a| {
        let name = a.text(1);
        nothing(c, with(|s| {
            let (p, _, g, _) = s.points(a.id(2))?;
            g.ok_or("no WebGL")?.picture(a.id(0) as usize, &name, &longs(&a, 7), a.id(3), a.id(4), p, how(&a, 5, 6))?;
            s.went(a.id(2));
            Ok(())
        })?)
    };
    gl_read_buffer, "glReadBuffer", |c, a| {
        let room = a.part(3, 4, 5)?;
        nothing(c, gl(|g| g.read_buffer(a.id(0) as usize, a.int(1), crate::check::size(a.number(2))? as isize, room))?)
    };
    // context, bytes or null, offset, length, x, y, width, height, format, type
    gl_read, "glRead", |c, a| {
        let room = if a.has_bytes(1) { Ok(a.part(1, 2, 3)?) } else { Err(crate::check::size(a.number(2))?) };
        nothing(c, gl(|g| g.read(a.id(0) as usize, &a.ints(4), room))?)
    };
    gl_snap, "glSnap", |c, a| number(c, with(|s| {
        let p = s.gl.must()?.canvas(a.id(0) as usize)?;
        s.keep(p, vec![])
    })?);

    // ---- 2D. The first number is the canvas.
    flat_open, "flatOpen", |c, a| number(c, with(|s| {
        s.last = s.last.checked_add(1).ok_or("too many canvases")?;
        let f = Flat::new(a.id(0), a.id(1), a.id(2) & 1 != 0, a.id(2) & 2 != 0, s.limits.points)?;
        s.flats.insert(s.last, f);
        Ok(s.last)
    })?);
    // Before a canvas of this size is opened: whether enough were made since the last time that a collection is worth it, see flat.js.
    flat_room, "flatRoom", |c, a| number(c, with(|s| {
        s.opened += a.id(0) as u64 * a.id(1) as u64 * 4;
        Ok((s.opened > 100_000_000 && { s.opened = 0; true }) as u32)
    })?);
    // Lets go of what a collection has found.
    flat_rest, "flatRest", |c, _a| nothing(c, with(|s| {
        let all = |l: &Gone| std::mem::take(&mut *l.lock().unwrap());
        all(&s.gone.flats).iter().for_each(|id| { s.flats.remove(id); });
        all(&s.gone.pictures).iter().for_each(|id| { s.pictures.remove(id); });
        Ok(())
    })?);
    flat_free, "flatFree", |c, a| nothing(c, with(|s| { s.flats.remove(&a.id(0)); Ok(()) })?);
    flat_watch, "flatWatch", |c, a| Ok(jsc::watched(c, a.id(0), &with(|s| Ok(s.gone.flats.clone()))?));
    flat_size, "flatSize", |c, a| nothing(c, with(|s| {
        let most = s.limits.points;
        s.flats.get_mut(&a.id(0)).ok_or("no such canvas")?.resize(a.id(1), a.id(2), most)
    })?);
    // canvas, words, count, texts as JSON
    flat_run, "flatRun", |c, a| {
        let (words, texts) = (a.words(1, 2)?, a.text(3));
        let texts: Vec<String> = if texts.is_empty() { vec![] } else { serde_json::from_str(&texts).map_err(|e| e.to_string())? };
        nothing(c, with(|s| {
            let State { flats, pictures, limits, .. } = s;
            flats.get_mut(&a.id(0)).ok_or("no such canvas")?.run(words, &texts, pictures, limits.points)
        })?)
    };
    flat_ask, "flatAsk", |c, a| {
        let (name, j) = (a.text(1), a.json(2)?);
        text(c, flat(a.id(0), |f| f.ask(&name, &j))?)
    };
    flat_get, "flatGet", |c, a| {
        Ok(jsc::make_buffer(c, flat(a.id(0), |f| f.get(a.int(1), a.int(2), a.id(3), a.id(4)))?))
    };
    // canvas, bytes, width, height of the data; x, y there; the part of it that is wanted
    flat_put, "flatPut", |c, a| {
        let data = a.bytes(1)?;
        nothing(c, flat(a.id(0), |f| f.put(data, a.id(2), a.id(3), a.int(4), a.int(5), a.ints(6)))?)
    };
    flat_snap, "flatSnap", |c, a| number(c, with(|s| {
        let p = s.flats.get_mut(&a.id(0)).ok_or("no such canvas")?.picture()?;
        s.opened += p.width as u64 * p.height as u64 * 4;
        s.keep(p, vec![])
    })?);
    // ---- Copies for other threads: see clone.js
    parcel_open, "parcelOpen", |c, _a| number(c, with(|s| {
        let id = s.number()?;
        s.parcels.insert(id, Parcel::default());
        Ok(id)
    })?);
    parcel_text, "parcelText", |c, a| {
        let t = a.text(1);
        nothing(c, parcel(a.id(0), |p| { p.text = t; Ok(()) })?)
    };
    parcel_bytes, "parcelBytes", |c, a| {
        let b = a.bytes(1)?.to_vec();
        nothing(c, parcel(a.id(0), |p| { p.bytes.push(Some(b)); Ok(()) })?)
    };
    parcel_picture, "parcelPicture", |c, a| nothing(c, with(|s| {
        let h = s.pictures.get(&a.id(1)).ok_or("no such picture")?.copy();
        s.parcels.get_mut(&a.id(0)).ok_or("no such parcel")?.pictures.push(Some(h));
        Ok(())
    })?);
    parcel_mirror, "parcelMirror", |c, a| {
        let m = mirror(a.id(1))?;
        nothing(c, parcel(a.id(0), |p| { p.mirrors.push(m); Ok(()) })?)
    };
    parcel_read_text, "parcelReadText", |c, a| text(c, parcel(a.id(0), |p| Ok(std::mem::take(&mut p.text)))?);
    parcel_take_bytes, "parcelTakeBytes", |c, a| Ok(jsc::make_buffer(c, parcel(a.id(0), |p| p.bytes.get_mut(a.id(1) as usize).and_then(Option::take).ok_or("taken already".into()))?));
    parcel_take_picture, "parcelTakePicture", |c, a| number(c, with(|s| {
        let h = s.parcels.get_mut(&a.id(0)).ok_or("no such parcel")?.pictures.get_mut(a.id(1) as usize).and_then(Option::take).ok_or("taken already")?;
        s.hold(h)
    })?);
    parcel_take_mirror, "parcelTakeMirror", |c, a| number(c, with(|s| {
        let m = s.parcels.get(&a.id(0)).and_then(|p| p.mirrors.get(a.id(1) as usize)).cloned().ok_or("no such canvas")?;
        let id = s.number()?;
        s.mirrors.insert(id, m);
        Ok(id)
    })?);
    parcel_free, "parcelFree", |c, a| nothing(c, with(|s| { s.parcels.remove(&a.id(0)); Ok(()) })?);
    mirror_open, "mirrorOpen", |c, _a| number(c, with(|s| {
        let id = s.number()?;
        s.mirrors.insert(id, Arc::default());
        Ok(id)
    })?);
    mirror_wanted, "mirrorWanted", |c, a| number(c, mirror(a.id(0))?.wanted() as u32);
    mirror_put, "mirrorPut", |c, a| {
        let m = mirror(a.id(0))?;
        nothing(c, with(|s| { m.put(s.pictures.remove(&a.id(1)).ok_or("no such picture")?.picture); Ok(()) })?)
    };
    mirror_ask, "mirrorAsk", |c, a| match mirror(a.id(0))?.ask(std::time::Duration::from_millis(300)) {
        Some(p) => number(c, with(|s| s.keep(p, vec![]))?),
        None => number(c, 0),
    };

    // name of ours, file, family, settings as JSON
    font_add, "fontAdd", |c, a| {
        crate::letters::add(&a.text(0), &a.text(2), &a.text(3), a.bytes(1)?)?;
        nothing(c, fonts_changed()?)
    };
    font_remove, "fontRemove", |c, a| {
        crate::letters::remove(&a.text(0));
        nothing(c, fonts_changed()?)
    };
    font_check, "fontCheck", |c, a| text(c, crate::letters::check(&a.text(0), a.number(1)));
}

pub fn take(id: u32) -> Result<Parcel, String> {
    with(|s| s.parcels.remove(&id).ok_or("no such parcel".into()))
}
pub fn give(p: Parcel) -> Result<u32, String> {
    with(|s| {
        let id = s.number()?;
        s.parcels.insert(id, p);
        Ok(id)
    })
}

/// Whether something of WebGPU is to be freed: then the writes that scripts still hold must be sent first.
pub fn ending() -> bool {
    with(|s| Ok(s.gpus.values().any(|g| g.gone.lock().is_ok_and(|l| !l.is_empty())))).unwrap_or(false)
}
/// Frees what no script can reach any more. Called between two tasks, never while a script may still name it.
pub fn sweep() -> Result<(), String> {
    with(|s| {
        let all = |l: &Gone| std::mem::take(&mut *l.lock().unwrap());
        for id in all(&s.gone.pictures) {
            s.pictures.remove(&id);
        }
        for id in all(&s.gone.flats) {
            s.flats.remove(&id);
        }
        for id in all(&s.gone.contexts) {
            if let Some(g) = s.gl.get()? {
                g.close(id as usize);
            }
        }
        for g in s.gpus.values_mut() {
            // The real device must give the same numbers later, so until then nothing gives one back.
            if g.wanted.is_some() {
                continue;
            }
            let ids = all(&g.gone);
            if !ids.is_empty() {
                g.give(0, || Job::Release(ids.clone()), |g| ids.iter().for_each(|i| g.release(*i)))?;
            }
        }
        s.pictures.values_mut().for_each(Held::forget);
        Ok(())
    })
}
/// Buffers, textures and so on that the page has, for measuring.
pub fn count() -> usize {
    with(|s| s.gpus.values_mut().map(|g| Ok(g.lane.must()?.things.iter().filter(|t| !matches!(t, Thing::Free)).count())).sum()).unwrap_or(0)
}
