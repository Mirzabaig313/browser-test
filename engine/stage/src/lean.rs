//! Less memory for what is drawn with several samples, and for depth.
//!
//! Such a texture is large (16 MB for each 1280 x 800 with four samples of 8 bits), and pages nearly always clear it, draw, resolve it into
//! an ordinary texture, and never look at it again. But they say `storeOp: 'store'`, so it has to be there for a later pass that loads it.
//! The graphics chips of Apple can keep it in their own small memory while they draw ("memoryless"), and then nothing is left of it.
//!
//! So here a texture that only passes have used has no memory. In its place we keep how it was made: the commands of the last pass that
//! drew it. When something wants its contents after all, the texture gets real memory and that pass runs again into it, before anything
//! else. That gives the right result because all that the pass reads is still as it was: before anything changes that, we either see that
//! the texture is cleared again anyway, or run the pass at once.
//!
//! - A submission that would change what a kept pass reads is held back until the next one, at most until the end of the task: usually
//!   that one clears the texture (first the shadows are drawn, then the picture).
//! - A pass that writes anything else than its attachments cannot run twice. Then the texture is an ordinary one.
//! - A texture that had to be made real stays so for a number of passes that grows each time, so pages that need the contents
//!   pay for it a few times only.
use std::collections::HashSet;
use std::hash::{BuildHasherDefault, Hasher};
use std::rc::Rc;

use wgpu::*;

use crate::gpu::{Gpu, Thing, wait};

/// Numbers of things need little mixing.
#[derive(Default)]
pub struct Plain(u64);
impl Hasher for Plain {
    fn finish(&self) -> u64 {
        self.0
    }
    fn write(&mut self, _: &[u8]) {}
    fn write_u32(&mut self, n: u32) {
        self.0 = (n as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15);
    }
}
pub type Set = HashSet<u32, BuildHasherDefault<Plain>>;

/// A texture without memory, as long as nobody wants its contents.
pub struct Lean {
    /// Has no memory. Passes that clear it and throw it away draw into this one.
    pub thin: Texture,
    /// Has memory. While there is one, the contents are in it.
    pub real: Option<Texture>,
    /// Another one with each change of `real`: commands that were recorded for the old one do not fit.
    pub age: u32,
    /// Something other than a pass can see it.
    pub exposed: bool,
    /// How many passes more it stays real, and how often it had to become so.
    wait: u32,
    times: u32,
    size: Extent3d,
    samples: u32,
    format: TextureFormat,
    usage: TextureUsages,
    views: Vec<TextureFormat>,
}
impl Lean {
    /// Whether the next pass that clears it may do without memory.
    pub fn may(&self) -> bool {
        !self.exposed && (self.real.is_none() || self.wait == 0)
    }
    fn make(&self, d: &Device) -> Texture {
        texture(d, self.size, self.samples, self.format, self.usage, &self.views)
    }
}
fn texture(d: &Device, size: Extent3d, sample_count: u32, format: TextureFormat, usage: TextureUsages, view_formats: &[TextureFormat]) -> Texture {
    d.create_texture(&TextureDescriptor { label: None, size, mip_level_count: 1, sample_count, dimension: TextureDimension::D2, format, usage, view_formats, texture_binding_view_dimension: None })
}

/// What a group or a bundle leads to.
#[derive(Default)]
pub struct Reach {
    /// All things that it needs.
    pub ids: Vec<u32>,
    /// Those that a shader could write.
    pub storage: Vec<u32>,
    /// A bundle whose shaders write.
    pub writes: bool,
}

/// A render pass that draws into textures of this kind, or a copy with one of them (then only `real` says something).
#[derive(Default)]
pub struct Pass {
    /// Its words, from the command that begins it.
    pub from: usize,
    pub to: usize,
    /// Cleared, without memory. Those that are also stored.
    pub cleared: Vec<u32>,
    pub stored: Vec<u32>,
    /// Drawn into real memory: the texture, its age, and whether it could have been without.
    pub real: Vec<(u32, u32, bool)>,
    pub reads: Set,
}
/// What was seen while commands were turned into a command buffer.
#[derive(Default)]
pub struct Seen {
    /// All things, and those of the present pass.
    pub ids: Set,
    pub now: Set,
    pub storage: Vec<u32>,
    pub shader_writes: bool,
    pub draws: u64,
    /// Command buffers of Metal that wgpu makes for it: two for a pass.
    pub parts: u64,
    pub passes: Vec<Pass>,
    /// What is written, and after how many of `passes`.
    pub writes: Vec<(usize, u32)>,
}
impl Seen {
    pub fn id(&mut self, i: u32) -> bool {
        self.now.insert(i)
    }
    pub fn reach(&mut self, i: u32, r: &Reach) {
        if self.id(i) {
            self.now.extend(&r.ids);
            self.storage.extend(&r.storage);
            self.shader_writes |= r.writes;
        }
    }
    pub fn write(&mut self, i: u32) {
        self.writes.push((self.passes.len(), i));
    }
    /// The end of a pass: notes what its shaders could write. Whether they could, and what the pass has read.
    pub fn end_pass(&mut self) -> (bool, Set) {
        let writes = std::mem::take(&mut self.shader_writes);
        for i in std::mem::take(&mut self.storage) {
            if writes {
                self.write(i);
            }
        }
        let now = std::mem::take(&mut self.now);
        self.ids.extend(&now);
        (writes, now)
    }
}
/// Commands that can be turned into a command buffer once more.
#[derive(Default)]
pub struct Kept {
    /// Empty where nothing of this kind is used.
    pub words: Vec<u32>,
    pub passes: Vec<Pass>,
    /// Everything they name. It stays alive as long as this.
    pub ids: Vec<u32>,
}
impl Kept {
    /// Whether the first that happens to a texture is that it is cleared. Nothing if it is not used.
    fn clears(&self, t: u32) -> Option<bool> {
        self.passes.iter().find_map(|p| if p.real.iter().any(|r| r.0 == t) { Some(false) } else { p.cleared.contains(&t).then_some(true) })
    }
}
pub struct Work {
    pub buffer: CommandBuffer,
    pub writes: Vec<u32>,
    pub kept: Rc<Kept>,
    /// wgpu has found a mistake in it, and will refuse it.
    pub wrong: bool,
    pub parts: u64,
}
/// How the contents of a texture without memory came to be.
struct Pending {
    texture: u32,
    kept: Rc<Kept>,
    pass: usize,
}
impl Pending {
    fn reads(&self, id: u32) -> bool {
        self.kept.passes[self.pass].reads.contains(&id)
    }
}
#[derive(Default)]
pub struct Store {
    pending: Vec<Pending>,
    held: Vec<Work>,
    /// For the tests and for measuring: how often a pass ran again.
    pub again: u64,
}

impl Store {
    pub fn trim(&mut self) {
        self.held.shrink_to_fit();
        self.pending.shrink_to_fit();
    }
}

impl Gpu {
    /// Makes a texture that may do without memory, if this one can.
    pub fn lean_texture(&self, d: &TextureDescriptor) -> Option<Thing> {
        let known = TextureUsages::RENDER_ATTACHMENT | TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_SRC | TextureUsages::COPY_DST;
        // Wrong ones are left to wgpu, which tells the page.
        let most = self.device.limits().max_texture_dimension_2d;
        let right = |n: u32| n > 0 && n <= most;
        let fits = d.usage.contains(TextureUsages::RENDER_ATTACHMENT) && known.contains(d.usage) && d.dimension == TextureDimension::D2 && d.mip_level_count == 1 && d.size.depth_or_array_layers == 1
            && right(d.size.width) && right(d.size.height) && (d.sample_count == 4 || d.sample_count == 1 && d.format.has_depth_aspect());
        if !fits || self.plain_only {
            return None;
        }
        let thin = texture(&self.device, d.size, d.sample_count, d.format, TextureUsages::RENDER_ATTACHMENT | TextureUsages::TRANSIENT_ATTACHMENT, d.view_formats);
        Some(Thing::Lean(Box::new(Lean { thin, real: None, age: 0, exposed: false, wait: 0, times: 0, size: d.size, samples: d.sample_count, format: d.format, usage: d.usage, views: d.view_formats.to_vec() })))
    }
    pub fn lean(&mut self, id: u32) -> Option<&mut Lean> {
        match self.things.get_mut(id as usize) {
            Some(Thing::Lean(l)) => Some(l),
            _ => None,
        }
    }
    /// From now on something else than passes can see the texture.
    pub fn expose(&mut self, id: u32) {
        if self.lean(id).is_some_and(|l| !l.exposed) {
            self.settle(id);
            self.lean(id).unwrap().exposed = true;
        }
    }

    /// Gives the texture memory, with the contents that it should have.
    pub fn settle(&mut self, id: u32) {
        let device = self.device.clone();
        let at = self.store.pending.iter().position(|p| p.texture == id);
        let Some(l) = self.lean(id) else { return };
        if l.real.is_some() {
            // Here because a pass could not do without: it need not try again soon.
            l.wait = l.wait.max(1);
            return;
        }
        let Some(at) = at else {
            // Nothing was drawn, or it was thrown away: a new texture is empty, as it should be.
            let t = l.make(&device);
            self.became_real(id, t);
            return;
        };
        let (kept, n) = (self.store.pending[at].kept.clone(), self.store.pending[at].pass);
        // Everything that this pass drew, at once: who wants the colours often wants the depth too.
        let (same, others): (Vec<_>, Vec<_>) = std::mem::take(&mut self.store.pending).into_iter().partition(|p| Rc::ptr_eq(&p.kept, &kept) && p.pass == n);
        self.store.pending = others;
        let mut targets = vec![];
        for p in &same {
            if let Some(l) = self.lean(p.texture) {
                targets.push((p.texture, l.make(&device)));
            }
        }
        // The page has already got the errors of this pass.
        let scope = device.push_error_scope(ErrorFilter::Validation);
        let pass = &kept.passes[n];
        if let Ok(b) = self.walk(&kept.words[pass.from..pass.to], Some(&targets), &mut Seen::default()) {
            self.last = self.queue.submit([b]);
        }
        drop(scope.pop());
        self.store.again += 1;
        for (id, t) in targets {
            self.became_real(id, t);
        }
        for p in same {
            self.let_go(p.kept);
        }
        self.let_go(kept);
    }
    fn became_real(&mut self, id: u32, t: Texture) {
        let l = self.lean(id).unwrap();
        l.real = Some(t);
        l.age += 1;
        l.wait = 1;
        l.times = (l.times + 1).min(12);
    }
    pub fn let_go(&mut self, k: Rc<Kept>) {
        if let Ok(k) = Rc::try_unwrap(k) {
            k.ids.into_iter().for_each(|i| self.unref(i));
        }
    }
    /// The contents of a texture are no longer of interest.
    pub fn forget(&mut self, texture: u32) {
        if let Some(i) = self.store.pending.iter().position(|p| p.texture == texture) {
            let p = self.store.pending.swap_remove(i);
            self.let_go(p.kept);
        }
    }

    /// Before something outside of the lists of commands changes a thing or ends it.
    pub fn touch(&mut self, id: u32) {
        self.force();
        while let Some(p) = self.store.pending.iter().find(|p| p.reads(id)) {
            let t = p.texture;
            self.settle(t);
        }
    }
    /// Sends everything that waits. For whoever wants an answer of the graphics card, and at the end of a task.
    pub fn force(&mut self) {
        if self.writes.is_some() || !self.store.held.is_empty() {
            self.go(vec![], false);
        }
    }

    /// Between two tasks. Also lets go of contents that nobody can ask for any more: the page has no way to the texture.
    pub fn end_task(&mut self) {
        self.force();
        let gone = |g: &Gpu, i: u32, kept: u32| g.refs[i as usize] == (kept, true);
        let list: Vec<u32> = self.store.pending.iter().map(|p| p.texture).filter(|t| self.refs[*t as usize].1).collect();
        for t in list {
            // Who else has it: its views, and commands that are kept.
            let kept = |i: u32| {
                let mut l: Vec<_> = self.store.pending.iter().filter(|p| p.kept.ids.contains(&i)).map(|p| Rc::as_ptr(&p.kept)).collect();
                l.sort();
                l.dedup();
                l.len() as u32
            };
            let views: Vec<u32> = (0..self.things.len() as u32).filter(|i| matches!(&self.things[*i as usize], Thing::View(v) if v.texture == t)).collect();
            if views.iter().all(|v| gone(self, *v, kept(*v))) && gone(self, t, kept(t) + views.len() as u32) {
                self.forget(t);
            }
        }
    }

    pub fn submit(&mut self, keys: &[u32]) {
        let mut list = vec![];
        for k in keys {
            let i = self.finished(*k);
            if let Some(Thing::Commands(c)) = self.things.get_mut(i as usize) {
                let work = c.take();
                self.open -= work.as_ref().map_or(0, |w| w.parts);
                list.extend(work);
                self.release(i);
            }
        }
        if list.iter().any(|w| w.wrong || w.kept.ids.iter().any(|i| self.unfit(*i))) {
            // Such a submission does nothing but give an error. So it must not take along what waits, and changes nothing here.
            self.force();
            // wgpu cannot destroy a set of queries, so it does not know of this one.
            if list.iter().any(|w| w.kept.ids.iter().any(|i| self.unfit(*i) && matches!(self.things.get(*i as usize), Some(Thing::Queries(_))))) {
                self.fault("GPUValidationError", "a set of queries was destroyed".into());
            }
            let mut out = vec![];
            for w in list {
                out.push(w.buffer);
                self.let_go(w.kept);
            }
            self.send(&mut out);
            return;
        }
        self.go(list, true);
    }
    fn go(&mut self, new: Vec<Work>, may_hold: bool) {
        // Only what draws into no texture of this kind can wait: so a kept pass is never itself among those that wait.
        let simple = new.iter().all(|w| w.kept.passes.is_empty());
        let mut all = std::mem::take(&mut self.store.held);
        if let Some(w) = self.writes.take() {
            self.belt.finish();
            all.push(Work { buffer: w.finish(), writes: std::mem::take(&mut self.written), kept: Rc::default(), wrong: false, parts: 1 });
        }
        all.extend(new);

        // Whose contents would be lost by this?
        let clears = |l: &[Work], t: u32| l.iter().find_map(|w| w.kept.clears(t)) == Some(true);
        let in_danger: Vec<u32> = self.store.pending.iter().filter(|p| {
            !clears(&all, p.texture) && all.iter().any(|w| w.writes.iter().any(|i| p.reads(*i)))
                || all.iter().any(|w| w.kept.passes.iter().any(|q| q.real.iter().any(|r| r.0 == p.texture)))
        }).map(|p| p.texture).collect();
        if !in_danger.is_empty() {
            if may_hold && simple && self.no_scopes() && all.len() < 64 {
                self.store.held = all;
                return;
            }
            in_danger.into_iter().for_each(|t| self.settle(t));
        }

        let mut out = vec![];
        let mut rest = all.into_iter();
        while let Some(mut w) = rest.next() {
            let old = w.kept.passes.iter().any(|p| {
                p.real.iter().any(|r| self.lean(r.0).is_some_and(|l| l.real.is_none() || l.age != r.1)) || p.cleared.iter().any(|t| self.lean(*t).is_some_and(|l| l.exposed))
            });
            if old {
                // Something has changed since they were recorded.
                self.send(&mut out);
                for t in w.kept.passes.iter().flat_map(|p| p.cleared.iter().copied().chain(p.real.iter().map(|r| r.0))) {
                    self.settle(t);
                }
                let again = self.record(&w.kept.words);
                self.let_go(w.kept);
                match again {
                    Ok(x) => w = x,
                    Err(_) => continue,
                }
            }
            let Work { buffer, kept: k, .. } = w;
            out.push(buffer);
            let mut fresh = vec![];
            for (n, p) in k.passes.iter().enumerate() {
                for t in &p.cleared {
                    self.forget(*t);
                    if let Some(l) = self.lean(*t) && l.real.take().is_some() {
                        l.age += 1;
                    }
                }
                for (t, _, could) in &p.real {
                    if let Some(l) = self.lean(*t) && *could {
                        l.wait = l.wait.saturating_sub(1);
                    }
                }
                for t in &p.stored {
                    let again = k.passes[n + 1..].iter().any(|q| q.cleared.contains(t)) || clears(rest.as_slice(), *t);
                    if !again {
                        self.store.pending.push(Pending { texture: *t, kept: k.clone(), pass: n });
                        fresh.push((*t, n));
                    }
                }
            }
            for (t, n) in fresh {
                if rest.as_slice().iter().any(|w| w.writes.iter().any(|i| k.passes[n].reads.contains(i))) {
                    self.send(&mut out);
                    self.settle(t);
                }
            }
            self.let_go(k);
        }
        self.send(&mut out);
    }
    fn send(&mut self, out: &mut Vec<CommandBuffer>) {
        self.last = self.queue.submit(std::mem::take(out));
        self.news.sent.store(true, std::sync::atomic::Ordering::Relaxed);
        self.recall();
    }

    /// Commands as they are needed for `go`: a texture that must have its contents gets them now, and then we begin again.
    pub fn record(&mut self, words: &[u32]) -> Result<Work, String> {
        use crate::gpu::Stop;
        loop {
            let mut seen = Seen::default();
            let scope = self.device.push_error_scope(ErrorFilter::Validation);
            let result = self.walk(words, None, &mut seen);
            let mistake = wait(scope.pop());
            let buffer = match result {
                Ok(b) => b,
                Err(Stop::Fault(e)) => return Err(e),
                Err(Stop::Need(t)) => {
                    self.settle(t);
                    continue;
                }
            };
            // What a pass reads and later commands change: its texture cannot be made again after them.
            let late = seen.passes.iter().enumerate().find_map(|(n, p)| {
                let t = *p.stored.iter().find(|t| !seen.passes[n + 1..].iter().any(|q| q.cleared.contains(t)))?;
                seen.writes.iter().any(|(at, i)| *at > n && p.reads.contains(i)).then_some(t)
            });
            if let Some(t) = late {
                self.settle(t);
                continue;
            }
            let wrong = mistake.is_some();
            if let Some(e) = mistake {
                let (kind, text) = crate::gpu::name_error(&e);
                self.fault(kind, text);
            }
            let ids: Vec<u32> = seen.ids.into_iter().collect();
            self.hold(&ids);
            let kept = Rc::new(Kept { words: if seen.passes.is_empty() { vec![] } else { words.to_vec() }, passes: seen.passes, ids });
            self.draws += seen.draws;
            return Ok(Work { buffer, writes: seen.writes.into_iter().map(|w| w.1).collect(), kept, wrong, parts: 1 + seen.parts });
        }
    }

    /// A texture that stands in for an attachment when a pass runs again only for the others.
    pub fn stand_in(&self, view: u32) -> Option<TextureView> {
        let Some(Thing::View(v)) = self.things.get(view as usize) else { return None };
        let (size, samples) = match self.things.get(v.texture as usize)? {
            Thing::Texture(t) => (Extent3d { width: (t.width() >> v.level).max(1), height: (t.height() >> v.level).max(1), depth_or_array_layers: 1 }, t.sample_count()),
            Thing::Lean(l) => (l.size, l.samples),
            _ => return None,
        };
        Some(texture(&self.device, size, samples, v.format, TextureUsages::RENDER_ATTACHMENT, &[]).create_view(&Default::default()))
    }
}
