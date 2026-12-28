//! WebGPU for the scripts: things with numbers, descriptions as JSON, and commands as one list of 32-bit words.
use std::collections::HashMap;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::{Arc, Mutex};

use serde_json::{Value as Json, json};
use wgpu::*;

use crate::check::Words;
use crate::gl::BUDGET;
use crate::jsc::Gone;
use crate::lane::{Driver, Lane};
use crate::lean::{Lean, Pass, Reach, Seen, Set, Store, Work};
use crate::picture::{How, Part, Picture};
use crate::shade::{self, More};

pub enum Thing {
    Free,
    /// The page was told that there is no memory for it.
    Missing,
    Buffer(Buffer),
    Texture(Texture),
    /// One that may do without memory: see lean.rs.
    Lean(Box<Lean>),
    View(View),
    Sampler(Sampler),
    /// And whether it could write to a buffer or a texture.
    Shader(ShaderModule, bool),
    GroupLayout(BindGroupLayout),
    Group(BindGroup, Box<Reach>),
    PipelineLayout(PipelineLayout),
    Render(RenderPipeline, bool),
    Compute(ComputePipeline, bool),
    Bundle(RenderBundle, Box<Reach>),
    Queries(QuerySet),
    Commands(Option<Work>),
}
pub struct View {
    view: TextureView,
    pub texture: u32,
    pub format: TextureFormat,
    aspect: TextureAspect,
    pub level: u32,
    /// Made without an error. Only then may the script use it again for the same description.
    pub right: bool,
}
/// About what Metal takes for a command buffer, measured with many empty passes.
const PART: u64 = 128 << 10;
/// wgpu gives up the device at 4,096 (Metal would wait without an end). This is a little less, and only the list is lost.
const PARTS: u64 = 4000;
const TOO_MANY_PASSES: &str = "too many passes in commands that were not submitted yet";
const NO_ROOM_FOR_PASSES: &str = "no memory left for the passes of these commands";
impl crate::lean::Seen {
    fn more_parts(&mut self, open: u64) -> Result<(), String> {
        self.parts += 2;
        // Asked before wgpu makes them: afterwards the memory is taken already.
        if open + self.parts > PARTS {
            return Err(TOO_MANY_PASSES.into());
        }
        if !BUDGET.lock().unwrap().has(self.parts * PART) {
            return Err(NO_ROOM_FOR_PASSES.into());
        }
        Ok(())
    }
}
/// Why commands could not be turned into a command buffer.
pub enum Stop {
    Fault(String),
    /// A texture has no memory, but is needed with its contents.
    Need(u32),
}
impl From<String> for Stop {
    fn from(s: String) -> Stop {
        Stop::Fault(s)
    }
}
/// What the graphics card has to tell. wgpu may say it on another thread.
#[derive(Default)]
pub struct News {
    /// Work that ended: the number the script waits with, and whether it went well.
    pub done: Mutex<Vec<(u32, bool)>>,
    /// Errors nobody asked for: kind and text.
    pub errors: Mutex<Vec<(&'static str, String)>>,
    pub lost: Mutex<Option<String>>,
    /// Something went to the graphics card.
    pub sent: AtomicBool,
}
struct Scope {
    guard: ErrorScopeGuard,
    memory: bool,
    /// An error that we found and not wgpu.
    own: Option<(&'static str, String)>,
}
const MEMORY: &str = "GPUOutOfMemoryError";
/// See `Gpu::read`.
const MARK: [u8; 4] = [79, 87, 76, 1];

pub struct Gpu {
    pub device: Device,
    pub queue: Queue,
    pub news: Arc<News>,
    pub things: Vec<Thing>,
    /// What each of them takes, in bytes.
    sizes: Vec<u64>,
    /// How many there may be.
    pub most: usize,
    free: Vec<u32>,
    scopes: Vec<Scope>,
    pub last: Option<SubmissionIndex>,
    /// Command buffers of Metal in lists that the page has not sent yet.
    pub open: u64,
    /// Writes to buffers that wait for the next submit. wgpu makes one Metal buffer for every `Queue::write_buffer`: with 10,000
    /// writes for a picture that took most of the time. Here they share a few buffers that are used again.
    pub belt: util::StagingBelt,
    pub writes: Option<CommandEncoder>,
    /// Bytes in `writes`; the most of them in the last submissions; how many submissions; the most since the belt was made.
    pub wrote: [u64; 4],
    /// The buffers that `writes` changes.
    pub written: Vec<u32>,
    /// How many others need each thing, and whether the page has let go of it: then it goes with the last of them.
    pub refs: Vec<(u32, bool)>,
    /// Commands that the page finished and did not submit yet: the number the script gave them, and ours.
    made: HashMap<u32, u32>,
    pub store: Store,
    /// Buffers that are mapped, and all that was destroyed: a submission with them is refused.
    mapped: Set,
    /// Of those, the ones that wgpu does not know as mapped, because the page mapped 0 bytes.
    hollow: Set,
    /// Numbers that the page may give to things, and the one for the thing that is made now.
    reserved: Set,
    wish: Option<u32>,
    dead: Set,
    /// Every texture gets memory at once: to compare.
    pub plain_only: bool,
    pub draws: u64,
}

type Answer<T> = Result<T, String>;

macro_rules! getter {
    ($name:ident, $kind:ident, $t:ty) => {
        fn $name(&self, id: u32) -> Answer<&$t> {
            match self.things.get(id as usize) {
                Some(Thing::$kind(x)) => Ok(x),
                _ => Err(missing(stringify!($kind))),
            }
        }
    };
}

fn missing(what: &str) -> String {
    format!("this {what} {FOREIGN}")
}
const FOREIGN: &str = "is not there, or belongs to another device";
fn belt(d: &Device) -> util::StagingBelt {
    util::StagingBelt::new(d.clone(), 1 << 20)
}
pub fn wait<F: Future>(f: F) -> F::Output {
    // Everything wgpu answers here is ready at once or after a poll.
    let mut f = std::pin::pin!(f);
    let mut c = std::task::Context::from_waker(std::task::Waker::noop());
    loop {
        if let std::task::Poll::Ready(x) = f.as_mut().poll(&mut c) {
            return x;
        }
        std::thread::sleep(std::time::Duration::from_micros(200));
    }
}

fn int(j: &Json, name: &str, or: u32) -> u32 {
    j[name].as_f64().map_or(or, |x| x as u32)
}
/// A size or an offset of 64 bits. Larger ones than a script can count to are refused: wgpu 31 adds to some of them without looking for an overflow.
fn long(j: &Json) -> Answer<u64> {
    j.as_f64().map_or(Ok(0), |x| crate::check::size(x).map(|x| x as u64))
}
fn id(j: &Json) -> u32 {
    j.as_f64().unwrap_or(0.0) as u32
}
/// A word of the standard, such as "bgra8unorm" or "one-minus-src-alpha": wgpu uses the same ones.
fn word<T: serde::de::DeserializeOwned>(j: &Json) -> Answer<Option<T>> {
    if j.is_null() { Ok(None) } else { serde_json::from_value(j.clone()).map(Some).map_err(|e| format!("{j}: {e}")) }
}
fn must<T: serde::de::DeserializeOwned>(j: &Json, name: &str) -> Answer<T> {
    word(&j[name])?.ok_or_else(|| format!("{name} is missing"))
}
/// A size: a list or an object.
fn extent(j: &Json) -> Extent3d {
    match j.as_array() {
        Some(a) => {
            let n = |i: usize| a.get(i).and_then(Json::as_f64).unwrap_or(1.0) as u32;
            Extent3d { width: n(0), height: n(1), depth_or_array_layers: n(2) }
        }
        None => Extent3d { width: int(j, "width", 1), height: int(j, "height", 1), depth_or_array_layers: int(j, "depthOrArrayLayers", 1) },
    }
}
fn origin(j: &Json) -> Origin3d {
    match j.as_array() {
        Some(a) => {
            let n = |i: usize| a.get(i).and_then(Json::as_f64).unwrap_or(0.0) as u32;
            Origin3d { x: n(0), y: n(1), z: n(2) }
        }
        None => Origin3d { x: int(j, "x", 0), y: int(j, "y", 0), z: int(j, "z", 0) },
    }
}
/// The bits of the standard. wgpu keeps its own additions apart.
pub fn buffer_usage(bits: u32) -> BufferUsages {
    BufferUsages::from(wgpu::wgt::BufferUsagesWebGPU::from_bits_truncate(bits))
}
/// Both are needed to cut a depth as the standard has it.
const CUTS: Features = Features::DEPTH_CLIP_CONTROL.union(Features::CLIP_DISTANCES);
fn shader_stages(bits: u32) -> ShaderStages {
    ShaderStages::from(wgpu::wgt::ShaderStagesWebGPU::from_bits_truncate(bits))
}
fn aspect(j: &Json) -> TextureAspect {
    match j["aspect"].as_str() {
        Some("depth-only") => TextureAspect::DepthOnly,
        Some("stencil-only") => TextureAspect::StencilOnly,
        _ => TextureAspect::All,
    }
}
fn stencil_face(j: &Json) -> Answer<StencilFaceState> {
    Ok(StencilFaceState {
        compare: word(&j["compare"])?.unwrap_or(CompareFunction::Always),
        fail_op: word(&j["failOp"])?.unwrap_or_default(),
        depth_fail_op: word(&j["depthFailOp"])?.unwrap_or_default(),
        pass_op: word(&j["passOp"])?.unwrap_or_default(),
    })
}

fn no_end(n: u64) -> Option<u64> {
    if n == 0xffff_ffff { None } else { Some(n) }
}

/// The part of a buffer from `offset`, up to `size` bytes. 0xffffffff: to its end. Out of range is an error, not a panic.
fn part(b: &Buffer, offset: u64, size: u64) -> Answer<BufferSlice<'_>> {
    let end = if size == 0xffff_ffff { b.size() } else { offset.saturating_add(size) };
    if offset >= end || end > b.size() {
        return Err(format!("range {offset}..{end} in a buffer of {} bytes", b.size()));
    }
    Ok(b.slice(offset..end))
}

/// Whether this is an allowed part of 0 bytes.
fn nothing(b: &Buffer, offset: u64, size: u64) -> bool {
    offset <= b.size() && (size == 0 || size == 0xffff_ffff && offset == b.size())
}

// A render pass and a render bundle know the same commands.
macro_rules! draw {
    ($s:expr, $p:expr, $w:expr, $op:expr, $draws:expr, $seen:expr) => {
        match $op {
            10 => $p.set_pipeline($s.render($w.next(), $seen)?),
            11 => {
                let (i, g, n) = ($w.next(), $w.next(), $w.next() as usize);
                let offsets: Vec<u32> = (0..n.min(64)).map(|_| $w.next()).collect();
                $p.set_bind_group(i, if g == 0 { None } else { Some($s.group(g, $seen)?) }, &offsets);
            }
            12 => {
                let (slot, b, o, n) = ($w.next(), $w.next(), $w.next() as u64, $w.next() as u64);
                // wgpu has no slice of 0 bytes. One that is allowed changes nothing.
                if b != 0 && !nothing($s.buffer(b)?, o, n) {
                    $p.set_vertex_buffer(slot, part($s.read_from(b, $seen)?, o, n)?);
                }
            }
            13 => {
                let (b, f, o, n) = ($w.next(), $w.next(), $w.next() as u64, $w.next() as u64);
                if !nothing($s.buffer(b)?, o, n) {
                    $p.set_index_buffer(part($s.read_from(b, $seen)?, o, n)?, if f == 0 { IndexFormat::Uint16 } else { IndexFormat::Uint32 });
                }
            }
            14 => {
                let (n, m, a, b) = ($w.next(), $w.next(), $w.next(), $w.next());
                $draws += 1;
                $p.draw(a..a.saturating_add(n), b..b.saturating_add(m));
            }
            15 => {
                let (n, m, a, base, b) = ($w.next(), $w.next(), $w.next(), $w.next() as i32, $w.next());
                $draws += 1;
                $p.draw_indexed(a..a.saturating_add(n), base, b..b.saturating_add(m));
            }
            16 => {
                let (b, o) = ($w.next(), $w.next() as u64);
                $draws += 1;
                $p.draw_indirect($s.read_from(b, $seen)?, o);
            }
            17 => {
                let (b, o) = ($w.next(), $w.next() as u64);
                $draws += 1;
                $p.draw_indexed_indirect($s.read_from(b, $seen)?, o);
            }
            x => return Err(format!("unknown command {x}").into()),
        }
    };
}

impl Gpu {
    getter!(buffer, Buffer, Buffer);
    getter!(sampler, Sampler, Sampler);
    getter!(group_layout, GroupLayout, BindGroupLayout);
    getter!(layout, PipelineLayout, PipelineLayout);
    getter!(queries, Queries, QuerySet);
    getter!(view, View, View);
    fn texture(&self, id: u32) -> Answer<&Texture> {
        match self.things.get(id as usize) {
            Some(Thing::Texture(t)) => Ok(t),
            Some(Thing::Lean(l)) => l.real.as_ref().ok_or("this texture has no memory yet".into()),
            _ => Err(missing("Texture")),
        }
    }
    fn shader(&self, id: u32) -> Answer<(&ShaderModule, bool)> {
        match self.things.get(id as usize) {
            Some(Thing::Shader(s, writes)) => Ok((s, *writes)),
            _ => Err(missing("ShaderModule")),
        }
    }
    fn render<'a>(&'a self, id: u32, seen: &mut Seen) -> Answer<&'a RenderPipeline> {
        let Some(Thing::Render(p, writes)) = self.things.get(id as usize) else { return Err(missing("RenderPipeline")) };
        seen.id(id);
        seen.shader_writes |= writes;
        Ok(p)
    }
    fn compute<'a>(&'a self, id: u32, seen: &mut Seen) -> Answer<&'a ComputePipeline> {
        let Some(Thing::Compute(p, writes)) = self.things.get(id as usize) else { return Err(missing("ComputePipeline")) };
        seen.id(id);
        seen.shader_writes |= writes;
        Ok(p)
    }
    fn group<'a>(&'a self, id: u32, seen: &mut Seen) -> Answer<&'a BindGroup> {
        let Some(Thing::Group(g, r)) = self.things.get(id as usize) else { return Err(missing("BindGroup")) };
        seen.reach(id, r);
        Ok(g)
    }
    fn bundle<'a>(&'a self, id: u32, seen: &mut Seen) -> Answer<&'a RenderBundle> {
        let Some(Thing::Bundle(b, r)) = self.things.get(id as usize) else { return Err(missing("RenderBundle")) };
        seen.reach(id, r);
        Ok(b)
    }
    /// A buffer that a pass reads.
    fn read_from<'a>(&'a self, id: u32, seen: &mut Seen) -> Answer<&'a Buffer> {
        seen.id(id);
        self.buffer(id)
    }
    pub fn unfit(&self, id: u32) -> bool {
        self.mapped.contains(&id) || self.dead.contains(&id)
    }
    pub fn no_scopes(&self) -> bool {
        self.scopes.is_empty()
    }

    /// The graphics card, before a script asks for it.
    pub fn adapter() -> Answer<Adapter> {
        let mut d = InstanceDescriptor::new_without_display_handle();
        d.backends = if cfg!(target_os = "macos") { Backends::METAL } else { Backends::VULKAN };
        let instance = Instance::new(d);
        wait(instance.request_adapter(&RequestAdapterOptions::default())).map_err(|e| e.to_string())
    }

    /// One that knows what this one can do, but has no card behind it: everything is checked and nothing done.
    pub fn no_adapter(like: &Adapter) -> Answer<Adapter> {
        let mut d = InstanceDescriptor::new_without_display_handle();
        d.backends = Backends::NOOP;
        d.backend_options.noop = NoopBackendOptions { enable: true, features: Some(like.features()), limits: Some(like.limits()), ..Default::default() };
        wait(Instance::new(d).request_adapter(&RequestAdapterOptions::default())).map_err(|e| e.to_string())
    }

    pub fn new(adapter: Adapter, features: &[String], limits: Limits) -> Answer<Gpu> {
        let mut wanted = Features::empty();
        for f in features {
            wanted |= f.parse::<Features>().map_err(|_| format!("unknown feature {f}"))?;
        }
        // For `shade`. A page that did not ask for them is refused by the script.
        wanted |= adapter.features() & CUTS;
        let (device, queue) = wait(adapter.request_device(&DeviceDescriptor {
            label: None,
            required_features: wanted,
            required_limits: limits,
            memory_hints: MemoryHints::MemoryUsage,
            ..Default::default()
        })).map_err(|e| e.to_string())?;
        let news = Arc::new(News::default());
        let n = news.clone();
        device.on_uncaptured_error(Arc::new(move |e: Error| n.error(name_error(&e))));
        let n = news.clone();
        device.set_device_lost_callback(move |reason, text| *n.lost.lock().unwrap() = Some(format!("{reason:?}: {text}")));
        let belt = belt(&device);
        Ok(Gpu { belt, writes: None, wrote: [0; 4], written: vec![], refs: vec![(0, false)], made: HashMap::new(), store: Store::default(), mapped: Set::default(), hollow: Set::default(), reserved: Set::default(), wish: None, dead: Set::default(), plain_only: std::env::var_os("OWL_STAGE_PLAIN").is_some(), device, queue, news, things: vec![Thing::Free], sizes: vec![0], most: usize::MAX, free: vec![], scopes: vec![], last: None, open: 0, draws: 0 })
    }

    /// An error that wgpu does not know of: to the page's error scope, or to everybody.
    pub fn fault(&mut self, kind: &'static str, text: String) {
        match self.scopes.iter_mut().rev().find(|s| s.memory == (kind == MEMORY)) {
            Some(s) => _ = s.own.get_or_insert((kind, text)),
            None => self.news.error((kind, text)),
        }
    }
    pub fn add(&mut self, t: Thing) -> u32 {
        let bytes = bytes_of(&t);
        let i = self.wish.take().unwrap_or_else(|| self.number());
        self.hold(needs(&t));
        (self.things[i as usize], self.sizes[i as usize]) = (t, bytes);
        i
    }
    fn number(&mut self) -> u32 {
        self.free.pop().unwrap_or_else(|| {
            self.things.push(Thing::Free);
            self.sizes.push(0);
            self.refs.push((0, false));
            self.things.len() as u32 - 1
        })
    }
    /// Numbers for things that the page makes later without waiting: see far.js.
    pub fn reserve(&mut self, n: usize) -> Vec<u32> {
        let l: Vec<u32> = (0..n.min(1000)).map(|_| self.number()).collect();
        self.reserved.extend(&l);
        l
    }
    /// What `make` does gets this number, also when it is an error. `again`: the page did it on a device that only checked, and nothing here has the
    /// number yet.
    pub fn at<T>(&mut self, id: u32, again: bool, make: impl FnOnce(&mut Gpu) -> Answer<T>) -> Answer<()> {
        if again && id as usize >= self.things.len() && (id as usize) < self.most.saturating_mul(2) {
            let from = self.things.len() as u32;
            self.things.resize_with(id as usize + 1, || Thing::Free);
            self.sizes.resize(id as usize + 1, 0);
            self.refs.resize(id as usize + 1, (0, false));
            self.reserved.extend(from..=id);
        }
        // Command buffers take numbers that the page never sees, and here they may have taken this one.
        if again && matches!(self.things.get(id as usize), Some(Thing::Commands(_))) {
            let to = self.number();
            self.things.swap(id as usize, to as usize);
            self.sizes.swap(id as usize, to as usize);
            self.made.values_mut().filter(|i| **i == id).for_each(|i| *i = to);
            self.reserved.insert(id);
        } else if again && let Some(i) = self.free.iter().position(|i| *i == id) {
            self.free.swap_remove(i);
            self.reserved.insert(id);
        }
        if !self.reserved.remove(&id) {
            return Err("this number is not reserved".into());
        }
        self.wish = Some(id);
        let r = make(self);
        if self.wish.is_some() {
            self.add(Thing::Missing);
        }
        // Nobody waits, so nothing can be thrown: it is an error of the scope that the page has open.
        if let Err(e) = r {
            self.fault("GPUValidationError", e);
        }
        Ok(())
    }
    /// Numbers that were reserved and not used.
    pub fn unreserve(&mut self) {
        self.free.extend(self.reserved.drain());
    }
    pub fn hold(&mut self, ids: &[u32]) {
        ids.iter().for_each(|i| self.refs[*i as usize].0 += 1);
    }
    pub fn unref(&mut self, id: u32) {
        let r = &mut self.refs[id as usize];
        r.0 -= 1;
        if *r == (0, true) {
            self.release(id);
        }
    }
    fn give_back(&mut self, id: u32) {
        BUDGET.lock().unwrap().change(std::mem::take(&mut self.sizes[id as usize]), 0);
    }
    /// The page has let go of it.
    pub fn release(&mut self, id: u32) {
        if id == 0 || matches!(self.things.get(id as usize), None | Some(Thing::Free)) {
            return;
        }
        if self.refs[id as usize].0 > 0 {
            self.refs[id as usize].1 = true;
            return;
        }
        self.refs[id as usize].1 = false;
        let t = std::mem::replace(&mut self.things[id as usize], Thing::Free);
        self.give_back(id);
        self.mapped.remove(&id);
        self.hollow.remove(&id);
        self.dead.remove(&id);
        self.free.push(id);
        needs(&t).iter().for_each(|i| self.unref(*i));
        if let Thing::Commands(Some(w)) = t {
            self.open -= w.parts;
            self.let_go(w.kept);
        }
    }
    /// Whether the page may have this many bytes more. If not, it gets an error and something that is not there.
    fn may(&mut self, bytes: u64) -> bool {
        let ok = self.things.len() - self.free.len() < self.most && BUDGET.lock().unwrap().change(0, bytes);
        if !ok {
            self.fault(MEMORY, format!("no memory left for {bytes} bytes more"));
        }
        ok
    }

    pub fn buffer_new(&mut self, size: f64, usage: u32, mapped: bool) -> Answer<u32> {
        let size = crate::check::size(size)? as u64;
        let most = self.device.limits().max_buffer_size;
        // More than the page asked for is its mistake, not a lack of memory.
        if size > most {
            self.fault("GPUValidationError", format!("a buffer of {size} bytes, and maxBufferSize is {most}"));
            return Ok(self.add(Thing::Missing));
        }
        if !self.may(size) {
            return Ok(self.add(Thing::Missing));
        }
        let d = BufferDescriptor { label: None, size, usage: buffer_usage(usage), mapped_at_creation: mapped };
        // wgpu refuses a wrong size with a panic when the buffer is to be mapped at once.
        if mapped && size % 4 != 0 {
            BUDGET.lock().unwrap().change(size, 0);
            return Err("the size of a mapped buffer must be a multiple of 4".into());
        }
        let b = self.device.create_buffer(&d);
        let id = self.add(Thing::Buffer(b));
        if mapped {
            self.mapped.insert(id);
        }
        Ok(id)
    }

    /// Something new. When it needs a thing that is not there or belongs to another device, that is an error of the page's error scope,
    /// and the page gets something that is not there either.
    pub fn make(&mut self, kind: &str, j: &Json) -> Answer<u32> {
        let t = match self.new_thing(kind, j) {
            Err(e) if e.ends_with(FOREIGN) => {
                self.fault("GPUValidationError", e);
                Thing::Missing
            }
            t => t?,
        };
        Ok(self.add(t))
    }
    fn new_thing(&mut self, kind: &str, j: &Json) -> Answer<Thing> {
        Ok(match kind {
            // The script saw a mistake that wgpu cannot see.
            "fault" => {
                self.fault("GPUValidationError", j["text"].as_str().unwrap_or("").into());
                Thing::Missing
            }
            "texture" => {
                let formats: Vec<TextureFormat> = word(&j["viewFormats"])?.unwrap_or_default();
                let d = TextureDescriptor {
                    label: None,
                    size: extent(&j["size"]),
                    mip_level_count: int(j, "mipLevelCount", 1),
                    sample_count: int(j, "sampleCount", 1),
                    dimension: word(&j["dimension"])?.unwrap_or(TextureDimension::D2),
                    format: must(j, "format")?,
                    usage: TextureUsages::from_bits_truncate(int(j, "usage", 0)),
                    view_formats: &formats,
                    texture_binding_view_dimension: None,
                };
                if self.may(texture_bytes(d.size, d.format, d.mip_level_count, d.sample_count, d.dimension)) {
                    self.lean_texture(&d).unwrap_or_else(|| Thing::Texture(self.device.create_texture(&d)))
                } else { Thing::Missing }
            }
            "view" => {
                let n = id(&j["texture"]);
                let (t, lean) = match self.things.get(n as usize) { Some(Thing::Lean(l)) => (&l.thin, true), _ => (self.texture(n)?, false) };
                let format: Option<TextureFormat> = word(&j["format"])?;
                let level = int(j, "baseMipLevel", 0);
                let (dimension, usual) = (word(&j["dimension"])?, t.format());
                let scope = self.device.push_error_scope(ErrorFilter::Validation);
                let view = t.create_view(&TextureViewDescriptor {
                    format,
                    dimension,
                    usage: j["usage"].as_f64().filter(|x| *x != 0.0 && !lean).map(|x| TextureUsages::from_bits_truncate(x as u32)),
                    aspect: aspect(j),
                    base_mip_level: level,
                    mip_level_count: j["mipLevelCount"].as_f64().map(|x| x as u32),
                    base_array_layer: int(j, "baseArrayLayer", 0),
                    array_layer_count: j["arrayLayerCount"].as_f64().map(|x| x as u32),
                    ..Default::default()
                });
                let mistake = wait(scope.pop());
                let (format, right) = (format.unwrap_or(usual), mistake.is_none());
                if let Some(e) = mistake {
                    let (kind, text) = name_error(&e);
                    self.fault(kind, text);
                }
                Thing::View(View { view, texture: n, format, aspect: aspect(j), level: level.min(31), right })
            }
            "sampler" => Thing::Sampler(self.device.create_sampler(&SamplerDescriptor {
                address_mode_u: word(&j["addressModeU"])?.unwrap_or_default(),
                address_mode_v: word(&j["addressModeV"])?.unwrap_or_default(),
                address_mode_w: word(&j["addressModeW"])?.unwrap_or_default(),
                mag_filter: word(&j["magFilter"])?.unwrap_or_default(),
                min_filter: word(&j["minFilter"])?.unwrap_or_default(),
                mipmap_filter: word(&j["mipmapFilter"])?.unwrap_or_default(),
                lod_min_clamp: j["lodMinClamp"].as_f64().unwrap_or(0.0) as f32,
                lod_max_clamp: j["lodMaxClamp"].as_f64().unwrap_or(32.0) as f32,
                compare: word(&j["compare"])?,
                anisotropy_clamp: int(j, "maxAnisotropy", 1) as u16,
                ..Default::default()
            })),
            "shader" => {
                let code = j["code"].as_str().unwrap_or("");
                // What a shader can write has this in its text: `read_write` or `write`. That it is there may also mean nothing.
                let source = shade::direct(code).map_or(ShaderSource::Wgsl(code.into()), |m| ShaderSource::Naga(std::borrow::Cow::Owned(m)));
                Thing::Shader(self.device.create_shader_module(ShaderModuleDescriptor { label: None, source }), code.contains("write"))
            }
            "groupLayout" => {
                let mut entries = vec![];
                for e in j["entries"].as_array().into_iter().flatten() {
                    let ty = if e["buffer"].is_object() {
                        let b = &e["buffer"];
                        BindingType::Buffer {
                            ty: match b["type"].as_str() {
                                Some("storage") => BufferBindingType::Storage { read_only: false },
                                Some("read-only-storage") => BufferBindingType::Storage { read_only: true },
                                _ => BufferBindingType::Uniform,
                            },
                            has_dynamic_offset: b["hasDynamicOffset"].as_bool().unwrap_or(false),
                            min_binding_size: std::num::NonZero::new(long(&b["minBindingSize"])?),
                        }
                    } else if e["sampler"].is_object() {
                        BindingType::Sampler(word(&e["sampler"]["type"])?.unwrap_or(SamplerBindingType::Filtering))
                    } else if e["storageTexture"].is_object() {
                        let s = &e["storageTexture"];
                        BindingType::StorageTexture {
                            access: word(&s["access"])?.unwrap_or(StorageTextureAccess::WriteOnly),
                            format: must(s, "format")?,
                            view_dimension: word(&s["viewDimension"])?.unwrap_or_default(),
                        }
                    } else if e["texture"].is_object() {
                        let t = &e["texture"];
                        BindingType::Texture {
                            sample_type: match t["sampleType"].as_str() {
                                Some("unfilterable-float") => TextureSampleType::Float { filterable: false },
                                Some("depth") => TextureSampleType::Depth,
                                Some("sint") => TextureSampleType::Sint,
                                Some("uint") => TextureSampleType::Uint,
                                _ => TextureSampleType::Float { filterable: true },
                            },
                            view_dimension: word(&t["viewDimension"])?.unwrap_or_default(),
                            multisampled: t["multisampled"].as_bool().unwrap_or(false),
                        }
                    } else {
                        return Err("this kind of binding is not supported".into());
                    };
                    entries.push(BindGroupLayoutEntry {
                        binding: int(e, "binding", 0),
                        visibility: shader_stages(int(e, "visibility", 0)),
                        ty,
                        count: None,
                    });
                }
                Thing::GroupLayout(self.device.create_bind_group_layout(&BindGroupLayoutDescriptor { label: None, entries: &entries }))
            }
            "pipelineLayout" => {
                let mut list = vec![];
                for l in j["layouts"].as_array().into_iter().flatten() {
                    list.push(if id(l) == 0 { None } else { Some(self.group_layout(id(l))?) });
                }
                Thing::PipelineLayout(self.device.create_pipeline_layout(&PipelineLayoutDescriptor { label: None, bind_group_layouts: &list, immediate_size: 0 }))
            }
            "group" => {
                let (mut reach, mut views) = (Reach::default(), vec![]);
                for e in j["entries"].as_array().into_iter().flatten() {
                    let n = id(&e["id"]);
                    match e["kind"].as_str() {
                        Some("buffer") => {
                            if e["size"] == 0 {
                                self.fault("GPUValidationError", "a binding of 0 bytes".into());
                                return Ok(Thing::Missing);
                            }
                            if self.buffer(n)?.usage().contains(BufferUsages::STORAGE) {
                                reach.storage.push(n);
                            }
                        }
                        Some("sampler") => _ = self.sampler(n)?,
                        _ => {
                            let t = self.view(n)?.texture;
                            self.expose(t);
                            reach.ids.push(t);
                            if matches!(self.things.get(t as usize), Some(Thing::Texture(t)) if t.usage().contains(TextureUsages::STORAGE_BINDING)) {
                                reach.storage.push(t);
                            }
                            views.push(self.real_view(n)?);
                        }
                    }
                    reach.ids.push(n);
                }
                let mut views = views.iter();
                let mut entries = vec![];
                for e in j["entries"].as_array().into_iter().flatten() {
                    let n = id(&e["id"]);
                    let resource = match e["kind"].as_str() {
                        Some("buffer") => BindingResource::Buffer(BufferBinding {
                            buffer: self.buffer(n)?,
                            offset: long(&e["offset"])?,
                            size: std::num::NonZero::new(long(&e["size"])?),
                        }),
                        Some("sampler") => BindingResource::Sampler(self.sampler(n)?),
                        _ => BindingResource::TextureView(views.next().ok_or("no view")?),
                    };
                    entries.push(BindGroupEntry { binding: int(e, "binding", 0), resource });
                }
                Thing::Group(self.device.create_bind_group(&BindGroupDescriptor { label: None, layout: self.group_layout(id(&j["layout"]))?, entries: &entries }), Box::new(reach))
            }
            "render" => self.render_pipeline(j)?,
            "compute" => {
                let c = &j["compute"];
                let constants = constants(c);
                let (module, writes) = self.shader(id(&c["module"]))?;
                Thing::Compute(self.device.create_compute_pipeline(&ComputePipelineDescriptor {
                    label: None,
                    layout: if id(&j["layout"]) == 0 { None } else { Some(self.layout(id(&j["layout"]))?) },
                    module,
                    entry_point: c["entryPoint"].as_str(),
                    compilation_options: PipelineCompilationOptions { constants: &constants, ..Default::default() },
                    cache: None,
                }), writes)
            }
            "layoutOf" => {
                let (n, i) = (id(&j["pipeline"]), int(j, "index", 0));
                Thing::GroupLayout(match self.things.get(n as usize) {
                    Some(Thing::Render(p, _)) => p.get_bind_group_layout(i),
                    Some(Thing::Compute(p, _)) => p.get_bind_group_layout(i),
                    _ => return Err(missing("pipeline")),
                })
            }
            "queries" if !self.may(query_bytes(int(j, "count", 1))) => Thing::Missing,
            "queries" => Thing::Queries(self.device.create_query_set(&QuerySetDescriptor {
                label: None,
                ty: if j["type"] == "timestamp" { QueryType::Timestamp } else { QueryType::Occlusion },
                count: int(j, "count", 1),
            })),
            _ => return Err(format!("cannot make {kind}")),
        })
    }

    fn render_pipeline(&self, j: &Json) -> Answer<Thing> {
        let v = &j["vertex"];
        let mut attributes: Vec<Option<(u64, VertexStepMode, Vec<VertexAttribute>)>> = vec![];
        for b in v["buffers"].as_array().into_iter().flatten() {
            if b.is_null() {
                attributes.push(None);
                continue;
            }
            let mut list = vec![];
            for a in b["attributes"].as_array().into_iter().flatten() {
                list.push(VertexAttribute { format: must(a, "format")?, offset: long(&a["offset"])?, shader_location: int(a, "shaderLocation", 0) });
            }
            let step = if b["stepMode"] == "instance" { VertexStepMode::Instance } else { VertexStepMode::Vertex };
            attributes.push(Some((long(&b["arrayStride"])?, step, list)));
        }
        let buffers: Vec<Option<VertexBufferLayout>> = attributes.iter()
            .map(|b| b.as_ref().map(|(stride, step, list)| VertexBufferLayout { array_stride: *stride, step_mode: *step, attributes: list })).collect();
        let p = &j["primitive"];
        let d = &j["depthStencil"];
        let f = &j["fragment"];
        let mut targets: Vec<Option<ColorTargetState>> = vec![];
        for t in f["targets"].as_array().into_iter().flatten() {
            targets.push(if t.is_null() { None } else {
                let blend = &t["blend"];
                let component = |b: &Json| -> Answer<BlendComponent> {
                    Ok(BlendComponent {
                        src_factor: word(&b["srcFactor"])?.unwrap_or(BlendFactor::One),
                        dst_factor: word(&b["dstFactor"])?.unwrap_or(BlendFactor::Zero),
                        operation: word(&b["operation"])?.unwrap_or_default(),
                    })
                };
                Some(ColorTargetState {
                    format: must(t, "format")?,
                    blend: if blend.is_object() { Some(BlendState { color: component(&blend["color"])?, alpha: component(&blend["alpha"])? }) } else { None },
                    write_mask: ColorWrites::from_bits_truncate(int(t, "writeMask", 15)),
                })
            });
        }
        let (vc, fc) = (constants(v), constants(f));
        let ((module, w1), fragment) = (self.shader(id(&v["module"]))?, if f.is_object() { Some(self.shader(id(&f["module"]))?) } else { None });
        let writes = w1 || fragment.is_some_and(|f| f.1);
        // The script sends the text only of shaders that need something more.
        let most = self.device.limits().max_inter_stage_shader_variables as usize;
        let more = |s: &Json, what| Some(shade::with(s["code"].as_str()?, s["entryPoint"].as_str(), what, most)?).map(|m| self.device.create_shader_module(ShaderModuleDescriptor { label: None, source: ShaderSource::Naga(std::borrow::Cow::Owned(m)) }));
        let mask = j["multisample"]["mask"].as_f64().map_or(!0, |x| x as u32);
        let planes = if self.device.features().contains(CUTS) { more(v, More::Planes) } else { None };
        let masked = more(f, More::Mask(mask));
        Ok(Thing::Render(self.device.create_render_pipeline(&RenderPipelineDescriptor {
            label: None,
            layout: if id(&j["layout"]) == 0 { None } else { Some(self.layout(id(&j["layout"]))?) },
            vertex: VertexState {
                module: planes.as_ref().unwrap_or(module),
                entry_point: v["entryPoint"].as_str(),
                compilation_options: PipelineCompilationOptions { constants: &vc, ..Default::default() },
                buffers: &buffers,
            },
            primitive: PrimitiveState {
                topology: word(&p["topology"])?.unwrap_or_default(),
                strip_index_format: word(&p["stripIndexFormat"])?,
                front_face: if p["frontFace"] == "cw" { FrontFace::Cw } else { FrontFace::Ccw },
                cull_mode: match p["cullMode"].as_str() { Some("front") => Some(Face::Front), Some("back") => Some(Face::Back), _ => None },
                unclipped_depth: planes.is_some() || p["unclippedDepth"].as_bool().unwrap_or(false),
                ..Default::default()
            },
            depth_stencil: if d.is_object() {
                Some(DepthStencilState {
                    format: must(d, "format")?,
                    depth_write_enabled: d["depthWriteEnabled"].as_bool(),
                    depth_compare: word(&d["depthCompare"])?,
                    stencil: StencilState {
                        front: stencil_face(&d["stencilFront"])?,
                        back: stencil_face(&d["stencilBack"])?,
                        read_mask: int(d, "stencilReadMask", !0),
                        write_mask: int(d, "stencilWriteMask", !0),
                    },
                    bias: DepthBiasState {
                        constant: d["depthBias"].as_f64().unwrap_or(0.0) as i32,
                        slope_scale: d["depthBiasSlopeScale"].as_f64().unwrap_or(0.0) as f32,
                        clamp: d["depthBiasClamp"].as_f64().unwrap_or(0.0) as f32,
                    },
                })
            } else { None },
            multisample: MultisampleState {
                count: int(&j["multisample"], "count", 1),
                mask: j["multisample"]["mask"].as_f64().map_or(!0, |x| x as u64),
                alpha_to_coverage_enabled: j["multisample"]["alphaToCoverageEnabled"].as_bool().unwrap_or(false),
            },
            fragment: if f.is_object() {
                Some(FragmentState {
                    module: masked.as_ref().unwrap_or(fragment.unwrap().0),
                    entry_point: f["entryPoint"].as_str(),
                    compilation_options: PipelineCompilationOptions { constants: &fc, ..Default::default() },
                    targets: &targets,
                })
            } else { None },
            multiview_mask: None,
            cache: None,
        }), writes))
    }

    pub fn bundle_of(&mut self, j: &Json, words: &[u32]) -> Answer<u32> {
        let t = match self.new_bundle(j, words) {
            // The words of the description are looked at by `word`, which quotes them. All else is a mistake in the commands.
            Err(e) if !e.starts_with('"') => {
                self.fault("GPUValidationError", e);
                Thing::Missing
            }
            t => t?,
        };
        Ok(self.add(t))
    }
    fn new_bundle(&mut self, j: &Json, words: &[u32]) -> Answer<Thing> {
        let formats: Vec<Option<TextureFormat>> = word(&j["colorFormats"])?.unwrap_or_default();
        let depth: Option<TextureFormat> = word(&j["depthStencilFormat"])?;
        let mut p = self.device.create_render_bundle_encoder(&RenderBundleEncoderDescriptor {
            label: None,
            color_formats: &formats,
            depth_stencil: depth.map(|format| RenderBundleDepthStencil {
                format,
                depth_read_only: j["depthReadOnly"].as_bool().unwrap_or(false),
                stencil_read_only: j["stencilReadOnly"].as_bool().unwrap_or(false),
            }),
            sample_count: int(j, "sampleCount", 1),
            multiview: None,
        });
        let (mut w, mut draws, mut seen) = (Words::new(words), 0, Seen::default());
        while w.more() {
            let op = w.next();
            draw!(self, p, w, op, draws, &mut seen);
        }
        let b = p.finish(&RenderBundleDescriptor { label: None });
        self.draws += draws;
        Ok(Thing::Bundle(b, Box::new(Reach { ids: seen.now.into_iter().collect(), storage: seen.storage, writes: seen.shader_writes })))
    }

    /// Turns the words of a command encoder into a command buffer. What is wrong in them is an error of the page's error scope.
    pub fn encode(&mut self, key: u32, words: &[u32]) {
        let work = match self.record(words) {
            Ok(w) if self.may(w.parts * PART) => {
                self.open += w.parts;
                Some(w)
            }
            Ok(w) => {
                self.let_go(w.kept);
                None
            }
            Err(e) => {
                self.fault(if e == TOO_MANY_PASSES || e == NO_ROOM_FOR_PASSES { MEMORY } else { "GPUValidationError" }, e);
                None
            }
        };
        let id = self.add(Thing::Commands(work));
        self.made.insert(key, id);
    }
    /// The commands with this number of the script. They can be sent once.
    pub fn finished(&mut self, key: u32) -> u32 {
        self.made.remove(&key).unwrap_or_else(|| {
            self.fault("GPUValidationError", "these commands were submitted before, or belong to another device".into());
            0
        })
    }
    /// A view of a texture in its real memory.
    fn real_view(&self, id: u32) -> Answer<TextureView> {
        let v = self.view(id)?;
        match self.things.get(v.texture as usize) {
            Some(Thing::Lean(_)) => Ok(self.texture(v.texture)?.create_view(&TextureViewDescriptor { format: Some(v.format), aspect: v.aspect, ..Default::default() })),
            _ => Ok(v.view.clone()),
        }
    }
    /// What an attachment of a pass is drawn into. `load`: its old contents are needed. Gives the view, and whether it has memory.
    fn attachment(&self, id: u32, load: bool, store: bool, again: Again, pass: &mut Pass, seen: &mut Seen) -> Result<(TextureView, bool), Stop> {
        let v = self.view(id)?;
        if let Some(list) = again {
            return Ok((match list.iter().find(|x| x.0 == v.texture) {
                Some((_, t)) => t.create_view(&TextureViewDescriptor { format: Some(v.format), ..Default::default() }),
                None => self.stand_in(id).ok_or("no such view".to_string())?,
            }, true));
        }
        seen.id(id);
        seen.id(v.texture);
        seen.write(v.texture);
        let Some(Thing::Lean(l)) = self.things.get(v.texture as usize) else { return Ok((v.view.clone(), true)) };
        if l.exposed {
            // An ordinary one from now on.
            return Ok((self.real_view(id)?, true));
        }
        if l.may() {
            if load {
                return Err(Stop::Need(v.texture));
            }
            pass.cleared.push(v.texture);
            if store {
                pass.stored.push(v.texture);
            }
            return Ok((v.view.clone(), false));
        }
        if l.real.is_none() {
            return Err(Stop::Need(v.texture));
        }
        pass.real.push((v.texture, l.age, !load));
        Ok((self.real_view(id)?, true))
    }
    /// Goes through the commands and gives them to wgpu. `again`: one render pass runs a second time, into these textures.
    pub fn walk(&self, words: &[u32], again: Again, seen: &mut Seen) -> Result<CommandBuffer, Stop> {
        let mut e = self.device.create_command_encoder(&Default::default());
        let mut w = Words::new(words);
        while w.more() {
            let from = w.at();
            match w.next() {
                1 => {
                    seen.more_parts(self.open)?;
                    let n = w.next().min(16);
                    seen.end_pass();
                    let mut pass = Pass { from, ..Default::default() };
                    // Whether all that the pass draws into is cleared first. Only then it can run again.
                    let mut fresh = true;
                    let mut colors = vec![];
                    for _ in 0..n {
                        let view = w.next();
                        let (resolve, slice, load, store) = (w.next(), w.next(), w.next() == 1, w.next() == 1);
                        let c = Color { r: w.float() as f64, g: w.float() as f64, b: w.float() as f64, a: w.float() as f64 };
                        if view == 0 {
                            colors.push(None);
                            continue;
                        }
                        fresh &= !load;
                        let (v, solid) = self.attachment(view, load, store, again, &mut pass, seen)?;
                        let resolve = if resolve == 0 || again.is_some() { None } else {
                            let r = self.view(resolve)?;
                            seen.id(resolve);
                            seen.id(r.texture);
                            seen.write(r.texture);
                            // It has one sample and colours, so it is none that may do without memory.
                            Some(r.view.clone())
                        };
                        colors.push(Some((v, resolve, slice.checked_sub(1).filter(|_| again.is_none()), Operations { load: if load { LoadOp::Load } else { LoadOp::Clear(c) }, store: if store && solid { StoreOp::Store } else { StoreOp::Discard } })));
                    }
                    let colors: Vec<_> = colors.iter().map(|c| c.as_ref().map(|(view, resolve, depth_slice, ops)| RenderPassColorAttachment { view, depth_slice: *depth_slice, resolve_target: resolve.as_ref(), ops: *ops })).collect();
                    let (view, dl, ds, dc, sl, ss, sc) = (w.next(), w.next(), w.next(), w.float(), w.next(), w.next(), w.next());
                    // 0: only read, 1: loaded, 2: cleared
                    let depth_view = if view == 0 { None } else {
                        let f = self.view(view)?.format;
                        let load = f.has_depth_aspect() && dl != 2 || f.has_stencil_aspect() && sl != 2;
                        fresh &= !load;
                        Some(self.attachment(view, load, f.has_depth_aspect() && ds == 1 || f.has_stencil_aspect() && ss == 1, again, &mut pass, seen)?)
                    };
                    let depth = depth_view.as_ref().map(|(view, solid)| {
                        let store = |x| if x == 1 && *solid { StoreOp::Store } else { StoreOp::Discard };
                        RenderPassDepthStencilAttachment {
                            view,
                            depth_ops: match dl { 0 => None, 1 => Some(Operations { load: LoadOp::Load, store: store(ds) }), _ => Some(Operations { load: LoadOp::Clear(dc), store: store(ds) }) },
                            stencil_ops: match sl { 0 => None, 1 => Some(Operations { load: LoadOp::Load, store: store(ss) }), _ => Some(Operations { load: LoadOp::Clear(sc), store: store(ss) }) },
                        }
                    });
                    if let (false, Some(t)) = (fresh, pass.stored.first()) {
                        return Err(Stop::Need(*t));
                    }
                    let (occlusion, times, begin, end) = (w.next(), w.next(), w.next(), w.next());
                    let mut p = e.begin_render_pass(&RenderPassDescriptor {
                        label: None,
                        color_attachments: &colors,
                        depth_stencil_attachment: depth,
                        timestamp_writes: if times == 0 || again.is_some() { None } else {
                            Some(RenderPassTimestampWrites { query_set: self.queries(times)?, beginning_of_pass_write_index: begin.checked_sub(1), end_of_pass_write_index: end.checked_sub(1) })
                        },
                        occlusion_query_set: if occlusion == 0 || again.is_some() { None } else { Some(self.queries(occlusion)?) },
                        multiview_mask: None,
                    });
                    while w.more() {
                        match w.next() {
                            25 => break,
                            18 => p.set_viewport(w.float(), w.float(), w.float(), w.float(), w.float(), w.float()),
                            19 => p.set_scissor_rect(w.next(), w.next(), w.next(), w.next()),
                            20 => p.set_blend_constant(Color { r: w.float() as f64, g: w.float() as f64, b: w.float() as f64, a: w.float() as f64 }),
                            21 => p.set_stencil_reference(w.next()),
                            22 => {
                                let n = w.next();
                                for _ in 0..n {
                                    p.execute_bundles([self.bundle(w.next(), seen)?]);
                                }
                            }
                            23 => {
                                let i = w.next();
                                if again.is_none() {
                                    p.begin_occlusion_query(i);
                                }
                            }
                            24 => {
                                if again.is_none() {
                                    p.end_occlusion_query();
                                }
                            }
                            op => draw!(self, p, w, op, seen.draws, seen),
                        }
                    }
                    drop(p);
                    let (writes, reads) = seen.end_pass();
                    if let (true, Some(t)) = (writes, pass.stored.first()) {
                        return Err(Stop::Need(*t));
                    }
                    if !pass.cleared.is_empty() || !pass.real.is_empty() {
                        // What it draws into is not read by it.
                        (pass.to, pass.reads) = (w.at(), reads);
                        pass.cleared.iter().chain(pass.real.iter().map(|r| &r.0)).for_each(|t| _ = pass.reads.remove(t));
                        seen.passes.push(pass);
                    }
                }
                2 => {
                    seen.more_parts(self.open)?;
                    seen.end_pass();
                    let (times, begin, end) = (w.next(), w.next(), w.next());
                    let mut p = e.begin_compute_pass(&ComputePassDescriptor {
                        label: None,
                        timestamp_writes: if times == 0 { None } else {
                            Some(ComputePassTimestampWrites { query_set: self.queries(times)?, beginning_of_pass_write_index: begin.checked_sub(1), end_of_pass_write_index: end.checked_sub(1) })
                        },
                    });
                    while w.more() {
                        match w.next() {
                            25 => break,
                            10 => p.set_pipeline(self.compute(w.next(), seen)?),
                            11 => {
                                let (i, g, n) = (w.next(), w.next(), w.next() as usize);
                                let offsets: Vec<u32> = (0..n.min(64)).map(|_| w.next()).collect();
                                p.set_bind_group(i, if g == 0 { None } else { Some(self.group(g, seen)?) }, &offsets);
                            }
                            30 => p.dispatch_workgroups(w.next(), w.next(), w.next()),
                            31 => {
                                let (b, o) = (w.next(), w.next() as u64);
                                p.dispatch_workgroups_indirect(self.read_from(b, seen)?, o);
                            }
                            x => return Err(format!("unknown command {x} in a compute pass").into()),
                        }
                    }
                    drop(p);
                    seen.end_pass();
                }
                40 => {
                    let (a, ao, b, bo, n) = (w.next(), w.next() as u64, w.next(), w.next() as u64, w.next() as u64);
                    seen.id(a);
                    seen.write(b);
                    e.copy_buffer_to_buffer(self.buffer(a)?, ao, self.read_from(b, seen)?, bo, no_end(n));
                }
                op @ (41 | 42) => {
                    let b = w.next();
                    let layout = TexelCopyBufferLayout { offset: w.next() as u64, bytes_per_row: Some(w.next()).filter(|x| *x != !0), rows_per_image: Some(w.next()).filter(|x| *x != !0) };
                    let buffer = TexelCopyBufferInfo { buffer: self.read_from(b, seen)?, layout };
                    let (t, texture) = self.texture_place(&mut w, seen)?;
                    seen.write(if op == 41 { t } else { b });
                    let size = Extent3d { width: w.next(), height: w.next(), depth_or_array_layers: w.next() };
                    if op == 41 { e.copy_buffer_to_texture(buffer, texture, size) } else { e.copy_texture_to_buffer(texture, buffer, size) }
                }
                43 => {
                    let ((_, a), (t, b)) = (self.texture_place(&mut w, seen)?, self.texture_place(&mut w, seen)?);
                    seen.write(t);
                    e.copy_texture_to_texture(a, b, Extent3d { width: w.next(), height: w.next(), depth_or_array_layers: w.next() });
                }
                44 => {
                    let (b, o, n) = (w.next(), w.next() as u64, w.next() as u64);
                    seen.write(b);
                    e.clear_buffer(self.read_from(b, seen)?, o, no_end(n));
                }
                45 => {
                    let (q, first, count, b, o) = (w.next(), w.next(), w.next(), w.next(), w.next() as u64);
                    seen.id(q);
                    seen.write(b);
                    e.resolve_query_set(self.queries(q)?, first..first.saturating_add(count), self.read_from(b, seen)?, o);
                }
                x => return Err(format!("unknown command {x}").into()),
            }
        }
        if w.short {
            return Err("the list of commands is too short".to_string().into());
        }
        seen.end_pass();
        Ok(e.finish())
    }
    fn texture_place(&self, w: &mut Words, seen: &mut Seen) -> Result<(u32, TexelCopyTextureInfo<'_>), Stop> {
        let id = w.next();
        seen.id(id);
        if let Some(Thing::Lean(l)) = self.things.get(id as usize) && !l.exposed {
            // Also if it has memory, but a pass before this could do without it.
            if l.real.is_none() || l.may() {
                return Err(Stop::Need(id));
            }
            seen.passes.push(Pass { real: vec![(id, l.age, false)], ..Default::default() });
        }
        Ok((id, TexelCopyTextureInfo {
            texture: self.texture(id)?,
            mip_level: w.next(),
            origin: Origin3d { x: w.next(), y: w.next(), z: w.next() },
            aspect: match w.next() { 1 => TextureAspect::DepthOnly, 2 => TextureAspect::StencilOnly, _ => TextureAspect::All },
        }))
    }

    /// Small writes in one list: buffer, offset, how many words, the words.
    pub fn write_list(&mut self, words: &[u32]) {
        let mut w = Words::new(words);
        while w.more() {
            let (id, offset, n) = (w.next(), w.next(), w.int());
            let Ok(data) = w.list(n, 1) else { return self.fault("GPUValidationError", "the list of writes is too short".into()) };
            // SAFETY: words are bytes.
            let bytes = unsafe { std::slice::from_raw_parts(data.as_ptr().cast::<u8>(), data.len() * 4) };
            self.write_buffer(id, offset as u64, bytes);
        }
    }
    pub fn write_buffer(&mut self, id: u32, offset: u64, data: &[u8]) {
        let Some(Thing::Buffer(b)) = self.things.get(id as usize) else { return self.fault("GPUValidationError", missing("Buffer")) };
        let n = data.len() as u64;
        // Wrong ones go the usual way: wgpu names the fault.
        if n == 0 || offset % 4 != 0 || n % 4 != 0 || offset.saturating_add(n) > b.size() || !b.usage().contains(BufferUsages::COPY_DST) || self.unfit(id) {
            self.queue.write_buffer(b, offset, data);
            return;
        }
        let e = self.writes.get_or_insert_with(|| self.device.create_command_encoder(&Default::default()));
        if n > 1 << 18 {
            // Large ones get a buffer for themselves: the shared ones stay small. It waits like the others, see lean.rs.
            let own = self.device.create_buffer(&BufferDescriptor { label: None, size: n, usage: BufferUsages::COPY_SRC, mapped_at_creation: true });
            match own.slice(..).get_mapped_range_mut() {
                Ok(mut m) => m.copy_from_slice(data),
                // There was no memory for it: wgpu has told the page.
                Err(_) => return,
            }
            own.unmap();
            e.copy_buffer_to_buffer(&own, 0, b, offset, n);
        } else {
            self.wrote[0] += n;
            self.belt.write_buffer(e, b, offset, std::num::NonZero::new(n).unwrap()).copy_from_slice(data);
        }
        self.written.push(id);
    }
    /// Fills a buffer that is mapped, then ends the mapping.
    pub fn unmap(&self, id: u32, offset: u64, data: &[u8]) -> Answer<()> {
        let b = self.buffer(id)?;
        if !data.is_empty() {
            part(b, offset, data.len() as u64)?.get_mapped_range_mut().map_err(|e| e.to_string())?.copy_from_slice(data);
        }
        Ok(())
    }
    /// `failed`: it did not come to a mapping.
    pub fn end_map(&mut self, id: u32, failed: bool) -> Answer<()> {
        if self.mapped.remove(&id) && !self.hollow.remove(&id) && !failed && !self.dead.contains(&id) {
            self.buffer(id)?.unmap();
        }
        Ok(())
    }
    pub fn read_map(&self, id: u32, offset: u64, size: u64) -> Answer<Vec<u8>> {
        let b = self.buffer(id)?;
        if b.usage().contains(BufferUsages::MAP_WRITE) {
            // The page may see what it wrote before. wgpu does not read from such a mapping, as this can be slow on other computers.
            let mut m = part(b, offset, size)?.get_mapped_range_mut().map_err(|e| e.to_string())?;
            let n = m.len();
            // SAFETY: `m` is a mapping of `n` bytes in shared memory that Metal filled with zeros when it made the buffer, and nobody else has it now.
            return Ok(unsafe { std::slice::from_raw_parts(m.slice(..).as_raw_element_ptr().as_ptr(), n) }.to_vec());
        }
        Ok(part(b, offset, size)?.get_mapped_range().map_err(|e| e.to_string())?.to_vec())
    }
    pub fn map(&mut self, id: u32, write: bool, offset: u64, size: u64, token: u32) -> Answer<()> {
        self.force();
        let wrong = match self.buffer(id) {
            Err(e) => Some(e),
            Ok(_) if self.unfit(id) => Some("the buffer is mapped or destroyed".into()),
            Ok(b) if offset % 8 != 0 || size % 4 != 0 || offset.saturating_add(size) > b.size() => Some(format!("{size} bytes from {offset} on cannot be mapped in a buffer of {}", b.size())),
            Ok(b) if !b.usage().contains(if write { BufferUsages::MAP_WRITE } else { BufferUsages::MAP_READ }) => Some("the buffer was not made for this mapping".into()),
            _ => None,
        };
        if let Some(e) = wrong {
            self.fault("GPUValidationError", e);
            self.news.done.lock().unwrap().push((token, false));
            return Ok(());
        }
        let (b, n) = (self.buffer(id)?, self.news.clone());
        // wgpu has no slice of 0 bytes. The page may still map none, and gets none.
        let (offset, size) = if size == 0 { (0, b.size()) } else { (offset, size) };
        if size == 0 {
            n.done.lock().unwrap().push((token, true));
            self.hollow.insert(id);
        } else {
            part(b, offset, size)?.map_async(if write { MapMode::Write } else { MapMode::Read }, move |r| n.done.lock().unwrap().push((token, r.is_ok())));
        }
        self.mapped.insert(id);
        Ok(())
    }
    /// After a submission. The belt never gets smaller by itself: what a page loads at the beginning would stay for ever.
    pub fn recall(&mut self) {
        self.belt.recall();
        let [now, recent, n, most] = &mut self.wrote;
        (*recent, *most) = ((*recent).max(*now), (*most).max(*now));
        *now = 0;
        *n += 1;
        if *n == 100 {
            if *recent * 4 + (4 << 20) < *most {
                self.belt = belt(&self.device);
                *most = *recent;
            }
            (*recent, *n) = (0, 0);
        }
    }
    /// Gives back what was kept to be used again.
    pub fn rest(&mut self) {
        self.force();
        (self.belt, self.wrote) = (belt(&self.device), [0; 4]);
        self.store.trim();
        _ = self.device.poll(PollType::Poll);
    }
    pub fn work_done(&mut self, token: u32) {
        self.force();
        let n = self.news.clone();
        self.queue.on_submitted_work_done(move || n.done.lock().unwrap().push((token, true)));
    }

    pub fn write_texture(&mut self, j: &Json, data: &[u8]) -> Answer<()> {
        let d = &j["destination"];
        self.change(id(&d["texture"]));
        let l = &j["layout"];
        self.queue.write_texture(
            TexelCopyTextureInfo { texture: self.texture(id(&d["texture"]))?, mip_level: int(d, "mipLevel", 0), origin: origin(&d["origin"]), aspect: aspect(d) },
            data,
            TexelCopyBufferLayout {
                offset: long(&l["offset"])?,
                bytes_per_row: l["bytesPerRow"].as_f64().map(|x| x as u32),
                rows_per_image: l["rowsPerImage"].as_f64().map(|x| x as u32),
            },
            extent(&j["size"]),
        );
        Ok(())
    }
    /// Before a texture is written from here.
    fn change(&mut self, id: u32) {
        self.touch(id);
        self.settle(id);
    }
    pub fn copy_image(&mut self, j: &Json, p: &Picture) -> Answer<()> {
        let (s, d) = (&j["source"], &j["destination"]);
        self.change(id(&d["texture"]));
        let t = self.texture(id(&d["texture"]))?;
        use TextureFormat as F;
        // The format and type of WebGL that has the same points.
        let (format, kind, each) = match t.format() {
            F::Rgba8Unorm | F::Rgba8UnormSrgb | F::Bgra8Unorm | F::Bgra8UnormSrgb => (0x1908, 0x1401, 4),
            F::R8Unorm => (0x1903, 0x1401, 1),
            F::Rg8Unorm => (0x8227, 0x1401, 2),
            F::R16Float => (0x1903, 0x140B, 2),
            F::Rg16Float => (0x8227, 0x140B, 4),
            F::Rgba16Float => (0x1908, 0x140B, 8),
            F::R32Float => (0x1903, 0x1406, 4),
            F::Rg32Float => (0x8227, 0x1406, 8),
            F::Rgba32Float => (0x1908, 0x1406, 16),
            F::Rgb10a2Unorm => (0x1908, 0x8368, 4),
            f => return Err(format!("a picture into a texture of {f:?} is not possible")),
        };
        let (size, from) = (extent(&j["size"]), origin(&s["origin"]));
        if size.depth_or_array_layers > 1 {
            return Err("a picture has only one layer".into());
        }
        let how = How { flip: s["flipY"].as_bool().unwrap_or(false), multiply: d["premultipliedAlpha"].as_bool().unwrap_or(false), p3: d["colorSpace"] == "display-p3" };
        // The part is counted in the picture before it is turned.
        let y = if how.flip { (p.height as u64).checked_sub(from.y as u64 + size.height as u64).ok_or("the picture is smaller than that")? as u32 } else { from.y };
        let part = Part { x: from.x, y, width: size.width, height: size.height, depth: 1, rows: size.height };
        let mut data = p.convert(part, how, format, kind)?;
        if matches!(t.format(), F::Bgra8Unorm | F::Bgra8UnormSrgb) {
            data.chunks_exact_mut(4).for_each(|x| x.swap(0, 2));
        }
        self.queue.write_texture(
            TexelCopyTextureInfo { texture: t, mip_level: int(d, "mipLevel", 0), origin: origin(&d["origin"]), aspect: TextureAspect::All },
            &data,
            TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(size.width.saturating_mul(each)), rows_per_image: None },
            size,
        );
        Ok(())
    }

    pub fn push_scope(&mut self, filter: &str) -> Answer<()> {
        self.force();
        if self.scopes.len() > 1000 {
            return Err("too many error scopes".into());
        }
        let guard = self.device.push_error_scope(match filter { "out-of-memory" => ErrorFilter::OutOfMemory, "internal" => ErrorFilter::Internal, _ => ErrorFilter::Validation });
        self.scopes.push(Scope { guard, memory: filter == "out-of-memory", own: None });
        Ok(())
    }
    pub fn pop_scope(&mut self) -> Answer<Json> {
        let s = self.scopes.pop().ok_or("no error scope")?;
        let e = wait(s.guard.pop()).map(|e| name_error(&e)).or(s.own);
        Ok(e.map_or(Json::Null, |(kind, text)| json!({"kind": kind, "message": text})))
    }
    pub fn shader_messages(&self, id: u32) -> Answer<Json> {
        let i = wait(self.shader(id)?.0.get_compilation_info());
        Ok(i.messages.iter().map(|m| {
            let l = m.location.unwrap_or(SourceLocation { line_number: 0, line_position: 0, offset: 0, length: 0 });
            json!({"message": m.message, "type": match m.message_type { CompilationMessageType::Error => "error", CompilationMessageType::Warning => "warning", _ => "info" },
                   "lineNum": l.line_number, "linePos": l.line_position, "offset": l.offset, "length": l.length})
        }).collect())
    }
    pub fn destroy(&mut self, id: u32) {
        // First all that needs it: a command that names something that is gone would spoil the whole submit.
        self.touch(id);
        self.forget(id);
        self.dead.insert(id);
        match self.things.get(id as usize) {
            Some(Thing::Buffer(b)) => b.destroy(),
            Some(Thing::Texture(t)) => t.destroy(),
            Some(Thing::Lean(l)) => {
                l.thin.destroy();
                l.real.iter().for_each(|t| t.destroy());
            }
            _ => return,
        }
        self.give_back(id);
    }

    /// A texture as a picture, for screenshots and `drawImage`. `alpha`: whether the canvas has any.
    /// `p3`: its colours are those of display-p3.
    pub fn read(&mut self, id: u32, alpha: bool, p3: bool, seconds: f64) -> Answer<Picture> {
        self.force();
        self.settle(id);
        let t = self.texture(id)?;
        let wide = t.format() == TextureFormat::Rgba16Float;
        if !wide && !matches!(t.format(), TextureFormat::Bgra8Unorm | TextureFormat::Bgra8UnormSrgb | TextureFormat::Rgba8Unorm | TextureFormat::Rgba8UnormSrgb) {
            return Err(format!("a canvas of {:?} cannot be read", t.format()));
        }
        let (w, h, each) = (t.width(), t.height(), if wide { 8 } else { 4 });
        let row = (w * each).next_multiple_of(256);
        let end = row as u64 * h as u64;
        let b = self.device.create_buffer(&BufferDescriptor { label: None, size: end + 4, usage: BufferUsages::COPY_DST | BufferUsages::MAP_READ, mapped_at_creation: false });
        // A card that refuses its work leaves all empty, and wgpu does not ask Metal about it: a black picture that looks like a real one.
        // So the card copies a mark too, behind the points. When it did not come, the card did nothing.
        let mark = self.device.create_buffer(&BufferDescriptor { label: None, size: 4, usage: BufferUsages::COPY_SRC | BufferUsages::MAP_WRITE, mapped_at_creation: true });
        mark.slice(..).get_mapped_range_mut().map_err(|e| e.to_string())?.copy_from_slice(&MARK);
        mark.unmap();
        let mut e = self.device.create_command_encoder(&Default::default());
        e.copy_texture_to_buffer(t.as_image_copy(), TexelCopyBufferInfo { buffer: &b, layout: TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(row), rows_per_image: None } }, t.size());
        e.copy_buffer_to_buffer(&mark, 0, &b, end, 4);
        let i = self.queue.submit([e.finish()]);
        b.slice(..).map_async(MapMode::Read, |_| ());
        self.wait(i.ok_or("nothing was sent")?, seconds)?;
        let bytes = b.slice(..).get_mapped_range().map_err(|e| e.to_string())?;
        if bytes[end as usize..] != MARK {
            let why = "the graphics card did not do its work, so there is no picture";
            self.news.lost.lock().unwrap().get_or_insert_with(|| why.into());
            return Err(why.into());
        }
        let mut data = Vec::with_capacity((w * h * 4) as usize);
        for r in bytes.chunks_exact(row as usize) {
            let r = &r[..(w * each) as usize];
            if wide {
                data.extend(r.chunks_exact(2).map(|x| (from_half(u16::from_ne_bytes([x[0], x[1]])).clamp(0.0, 1.0) * 255.0 + 0.5) as u8));
            } else {
                data.extend_from_slice(r);
            }
        }
        if matches!(t.format(), TextureFormat::Bgra8Unorm | TextureFormat::Bgra8UnormSrgb) {
            data.chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
        }
        if !alpha {
            data.chunks_exact_mut(4).for_each(|p| p[3] = 255);
        }
        Ok(Picture { width: w, height: h, data, multiplied: true, p3 })
    }
    fn wait(&self, i: SubmissionIndex, seconds: f64) -> Answer<()> {
        wait_for(&self.device, i, seconds)
    }
}
/// What may be done later, in this order, in another thread.
pub enum Job {
    Writes(Vec<u32>),
    Write(u32, u64, Vec<u8>),
    Encode(u32, Vec<u32>),
    Submit(Vec<u32>),
    Done(u32),
    EndTask,
    Release(Vec<u32>),
    Mark(Sender<Option<SubmissionIndex>>),
}
impl Driver for Gpu {
    const NAME: &'static str = "WebGPU";
    type Job = Job;
    fn work(&mut self, job: Job) -> Answer<()> {
        match job {
            Job::Writes(w) => self.write_list(&w),
            Job::Write(id, offset, data) => self.write_buffer(id, offset, &data),
            Job::Encode(key, w) => self.encode(key, &w),
            Job::Submit(keys) => self.submit(&keys),
            Job::Done(token) => self.work_done(token),
            Job::EndTask => self.end_task(),
            Job::Release(ids) => ids.into_iter().for_each(|i| self.release(i)),
            Job::Mark(to) => _ = to.send(self.last.clone()),
        }
        Ok(())
    }
    fn free(&self) -> bool {
        self.no_scopes()
    }
}
/// A device, and what can be asked while it is in the other thread.
pub struct Card {
    pub lane: Lane<Gpu>,
    pub device: Device,
    pub news: Arc<News>,
    /// Something was sent since the end of the last task.
    busy: bool,
    queue: Queue,
    /// Since when the card works on what `watch` asked about, and whether it is ready.
    since: Option<std::time::Instant>,
    ready: Arc<AtomicBool>,
    /// Only checks: what the page asked for, until the real one is needed.
    pub wanted: Option<Json>,
    /// Its things that no script can reach any more.
    pub gone: Gone,
    /// Answers that scripts wait for.
    pub waiting: u32,
    /// Nobody uses it any more.
    ended: bool,
}
pub const TOO_LONG: &str = "the graphics card worked too long";
/// The end of all work up to now, and of which device. The one without a card gives its place to the real one (`deviceReal`), which knows nothing of that work.
pub struct Mark(Device, End);
enum End {
    Here(Option<SubmissionIndex>),
    Later(Receiver<Option<SubmissionIndex>>),
}
impl Card {
    pub fn new(g: Gpu) -> Card {
        let (device, queue, news, mut lane) = (g.device.clone(), g.queue.clone(), g.news.clone(), Lane::default());
        lane.open(g);
        Card { lane, device, news, busy: false, queue, since: None, ready: Default::default(), wanted: None, gone: Default::default(), waiting: 0, ended: false }
    }
    /// Called after every `poll`: an error when the card has worked longer than that without a pause. The page need not wait for it.
    pub fn watch(&mut self, seconds: f64) -> Answer<()> {
        if self.ready.swap(false, Relaxed) {
            self.since = None;
        }
        match self.since {
            Some(t) if t.elapsed().as_secs_f64() > seconds => return Err(TOO_LONG.into()),
            None if self.news.sent.swap(false, Relaxed) => {
                self.since = Some(std::time::Instant::now());
                let r = self.ready.clone();
                self.queue.on_submitted_work_done(move || r.store(true, Relaxed));
            }
            _ => {}
        }
        Ok(())
    }
    /// In the place of one that only checked. Scripts still know it by its number, and wait for what it was asked.
    pub fn become_real(&mut self, g: Gpu) {
        *self = Card { gone: self.gone.clone(), waiting: self.waiting, ..Card::new(g) };
    }
    pub fn end(&mut self) -> Answer<()> {
        self.ended = true;
        self.waiting = 0;
        // Back in this thread, so that `watch` knows of all its work.
        self.lane.get().map(|_| ())
    }
    /// Whether it can be dropped. Before the card is done that would wait for it. To ask after `watch`.
    pub fn over(&self) -> bool {
        self.ended && self.since.is_none()
    }
    pub fn waits(&self) -> bool {
        self.ended || self.waiting > 0
    }
    /// Does it here, or sends it when the device is away or the list is long.
    pub fn give(&mut self, words: usize, job: impl FnOnce() -> Job, here: impl FnOnce(&mut Gpu)) -> Answer<()> {
        if self.lane.far(words) {
            self.busy = true;
            return self.lane.send(job());
        }
        here(self.lane.near().ok_or("no WebGPU")?);
        Ok(())
    }
    pub fn end_task(&mut self) -> Answer<()> {
        if self.lane.near().is_none() && !std::mem::take(&mut self.busy) {
            return Ok(());
        }
        self.give(0, || Job::EndTask, Gpu::end_task)?;
        self.busy = false;
        Ok(())
    }
    pub fn mark(&mut self) -> Answer<Mark> {
        if let Some(g) = self.lane.near() {
            return Ok(Mark(self.device.clone(), End::Here(g.last.clone())));
        }
        let (to, from) = channel();
        self.lane.send(Job::Mark(to))?;
        Ok(Mark(self.device.clone(), End::Later(from)))
    }
    /// Waits for work, but not for ever.
    pub fn wait(&self, m: Mark, seconds: f64) -> Answer<()> {
        if m.0 != self.device {
            return Ok(());
        }
        let i = match m.1 {
            End::Here(i) => i,
            End::Later(r) => r.recv().map_err(|_| "WebGPU had a fault")?,
        };
        i.map_or(Ok(()), |i| wait_for(&self.device, i, seconds))
    }
}
fn wait_for(d: &Device, i: SubmissionIndex, seconds: f64) -> Answer<()> {
    d.poll(PollType::Wait { submission_index: Some(i), timeout: Some(std::time::Duration::from_secs_f64(seconds)) }).map(|_| ()).map_err(|e| if matches!(e, PollError::Timeout) { TOO_LONG.into() } else { format!("the graphics card: {e}") })
}
/// Textures for a render pass that runs again, by the number of the page's texture.
type Again<'a> = Option<&'a [(u32, Texture)]>;
impl Drop for Gpu {
    fn drop(&mut self) {
        // A page may end with open error scopes. wgpu panics when they are closed in another order than the last one first.
        while self.scopes.pop().is_some() {}
        BUDGET.lock().unwrap().change(self.sizes.iter().sum(), 0);
    }
}
impl News {
    fn error(&self, e: (&'static str, String)) {
        let mut l = self.errors.lock().unwrap();
        // A page that draws wrongly does it in every picture.
        if l.len() < 100 {
            l.push(e);
        }
    }
}

/// What must stay as long as this. Commands count for themselves: what they name also stays after they were sent.
fn needs(t: &Thing) -> &[u32] {
    match t {
        Thing::View(v) => std::slice::from_ref(&v.texture),
        Thing::Group(_, r) | Thing::Bundle(_, r) => &r.ids,
        _ => &[],
    }
}
fn texture_bytes(s: Extent3d, f: TextureFormat, levels: u32, samples: u32, d: TextureDimension) -> u64 {
    let flat = d != TextureDimension::D3;
    let one = |l: u32| {
        let e = Extent3d { width: (s.width >> l).max(1), height: (s.height >> l).max(1), depth_or_array_layers: if flat { s.depth_or_array_layers } else { (s.depth_or_array_layers >> l).max(1) } };
        let (w, h) = f.block_dimensions();
        // Nobody may copy these two, so wgpu names no size. The first lies in the memory of the card with 4 bytes for each point.
        let block = f.block_copy_size(None).unwrap_or(if f == TextureFormat::Depth24Plus { 4 } else { 8 }) as u64;
        (e.width.div_ceil(w) as u64).saturating_mul(e.height.div_ceil(h) as u64).saturating_mul(e.depth_or_array_layers as u64).saturating_mul(block)
    };
    (0..levels.min(32)).map(one).fold(0u64, u64::saturating_add).saturating_mul(samples as u64)
}
/// Metal gives whole pages of memory.
fn query_bytes(count: u32) -> u64 {
    (count as u64 * 8).next_multiple_of(16384)
}
fn bytes_of(t: &Thing) -> u64 {
    match t {
        Thing::Buffer(b) => b.size(),
        Thing::Texture(t) => texture_bytes(t.size(), t.format(), t.mip_level_count(), t.sample_count(), t.dimension()),
        // As if it had memory: it may need it at any time.
        Thing::Commands(Some(w)) => w.parts * PART,
        Thing::Queries(q) => query_bytes(q.count()),
        Thing::Lean(l) => texture_bytes(l.thin.size(), l.thin.format(), 1, l.thin.sample_count(), TextureDimension::D2),
        _ => 0,
    }
}
fn from_half(x: u16) -> f32 {
    let (e, m) = ((x >> 10 & 31) as i32, (x & 1023) as f32);
    let v = if e == 0 { m / 1024.0 * 2f32.powi(-14) } else { (1.0 + m / 1024.0) * 2f32.powi(e - 15) };
    if x >> 15 == 1 { -v } else { v }
}

fn constants(j: &Json) -> Vec<(&str, f64)> {
    j["constants"].as_object().map(|o| o.iter().map(|(k, v)| (k.as_str(), v.as_f64().unwrap_or(0.0))).collect()).unwrap_or_default()
}
pub fn name_error(e: &Error) -> (&'static str, String) {
    let kind = match e {
        Error::OutOfMemory { .. } => "GPUOutOfMemoryError",
        Error::Validation { .. } => "GPUValidationError",
        Error::Internal { .. } => "GPUInternalError",
    };
    let mut text = e.to_string();
    let mut s = std::error::Error::source(e);
    while let Some(x) = s {
        let t = x.to_string();
        if !text.contains(&t) {
            text += &format!("\n  {t}");
        }
        s = x.source();
    }
    (kind, text)
}

