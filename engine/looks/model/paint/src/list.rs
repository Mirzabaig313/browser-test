//! The list of what is drawn, in order. Nothing is drawn here: another painter, such as one for the
//! graphics card, can take the same list.

use std::sync::{Arc, Mutex};

use crate::blur::{MOST_SIGMA, blur, reach};
use crate::cover::{Cover, Mask, Row};
use crate::geom::{Affine, FAR, IRect, Rect};
use crate::ink::{Fill, Ink, Rgba};
use crate::path::{Flat, Path, Radii};
use crate::pixels::{Pixels, Px};

/// Longer lists end here; `is_cut` tells so.
pub const MOST_MARKS: usize = 4 << 20;
/// Groups inside groups; deeper ones are drawn without their effect.
pub const MOST_GROUPS: usize = 40;
/// Round cuts inside each other; deeper ones cut only their box.
pub const MOST_CUTS: usize = 64;

#[derive(Clone, Debug)]
pub(crate) enum Shape {
    Box(IRect),
    Path(Arc<Flat>),
}

impl Shape {
    pub fn bounds(&self) -> IRect {
        match self {
            Shape::Box(b) => *b,
            Shape::Path(p) => p.bounds(),
        }
    }
}

/// How a group mixes with what is under it.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub enum Blend {
    #[default]
    Normal,
    Multiply,
    Screen,
    Overlay,
    Darken,
    Lighten,
    ColorDodge,
    ColorBurn,
    HardLight,
    SoftLight,
    Difference,
    Exclusion,
    Hue,
    Saturation,
    Color,
    Luminosity,
    /// Added up.
    Plus,
    /// What is under it stays only where the group covers: a mask.
    Keep,
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Effect {
    Blur(f32),
    /// Four rows for red, green, blue and cover: factors for the four, and what is added, from 0 to 1.
    Colors([f32; 20]),
    /// A shadow in the shape of all that the group holds.
    Drop { x: f32, y: f32, sigma: f32, color: Rgba },
}

#[derive(Clone, PartialEq, Debug)]
pub struct Group {
    pub alpha: f32,
    pub blend: Blend,
    pub effects: Vec<Effect>,
}

impl Default for Group {
    fn default() -> Group {
        Group { alpha: 1.0, blend: Blend::Normal, effects: Vec::new() }
    }
}

#[derive(Debug)]
pub(crate) struct Layer {
    /// The place in the list of its end.
    pub end: usize,
    pub alpha: u8,
    pub blend: Blend,
    pub effects: Vec<Effect>,
    /// Where its content lies.
    pub area: IRect,
    /// The finished points, if the effects need all of them at once.
    pub kept: Mutex<Option<Arc<Kept>>>,
}

#[derive(Debug)]
pub(crate) struct Kept {
    pub area: IRect,
    pub data: Vec<Px>,
}

/// A soft shape: a small mask whose middle row and column are repeated.
#[derive(Debug)]
pub(crate) struct Soft {
    /// Where the whole soft shape lies.
    pub outer: IRect,
    pub mask: Vec<u8>,
    pub w: usize,
    pub h: usize,
    pub color: Px,
    /// The light part is soft, and the shadow lies inside `limit`; otherwise it lies outside of it.
    pub is_inside: bool,
    pub limit: Option<Shape>,
}

#[derive(Debug)]
pub(crate) enum Kind {
    Fill(Shape, Fill),
    Mask(Arc<Mask>, i32, i32, Fill),
    Soft(Box<Soft>),
    Cut(Shape),
    Uncut,
    Group(Box<Layer>),
    End,
}

#[derive(Debug)]
pub(crate) struct Op {
    /// The points it can change.
    pub bounds: IRect,
    pub kind: Kind,
}

enum Open {
    Cut { before: IRect, is_round: bool },
    Group { at: Option<usize>, before: IRect, content: IRect },
}

pub struct List {
    pub(crate) size: (u32, u32),
    pub(crate) ops: Vec<Op>,
    /// Applied to all that is added.
    pub place: Affine,
    clip: IRect,
    content: IRect,
    open: Vec<Open>,
    groups: usize,
    cuts: usize,
    /// Something was left out because a limit was reached.
    pub is_cut: bool,
}

impl List {
    pub fn new(w: u32, h: u32) -> List {
        let mut l = List { size: (0, 0), ops: Vec::new(), place: Affine::NONE, clip: IRect::default(), content: IRect::default(), open: Vec::new(), groups: 0, cuts: 0, is_cut: false };
        l.clear(w, h);
        l
    }

    /// Empties the list for a picture of this size.
    pub fn clear(&mut self, w: u32, h: u32) {
        let (w, h) = (w.min(1 << 20), h.min(1 << 20));
        self.size = (w, h);
        self.ops.clear();
        self.open.clear();
        self.place = Affine::NONE;
        self.clip = IRect { x0: 0, y0: 0, x1: w as i32, y1: h as i32 };
        self.content = IRect::default();
        (self.groups, self.cuts, self.is_cut) = (0, 0, false);
    }

    pub fn len(&self) -> usize {
        self.ops.len()
    }

    pub fn is_empty(&self) -> bool {
        self.ops.is_empty()
    }

    /// Closes all that is still open. The painter asks for it.
    pub fn finish(&mut self) {
        while let Some(o) = self.open.last() {
            match o {
                Open::Cut { .. } => self.uncut(),
                Open::Group { .. } => self.end_group(),
            }
        }
    }

    fn add(&mut self, bounds: IRect, kind: Kind) {
        let bounds = bounds.meet(self.clip);
        if bounds.is_empty() {
            return;
        }
        if self.ops.len() >= MOST_MARKS {
            self.is_cut = true;
            return;
        }
        self.content = self.content.join(bounds);
        self.ops.push(Op { bounds, kind });
    }

    fn fill_shape(&mut self, shape: Shape, ink: &Ink) {
        if shape.bounds().meet(self.clip).is_empty() {
            return;
        }
        if let Some(fill) = Fill::new(ink, &self.place) {
            self.add(shape.bounds(), Kind::Fill(shape, fill));
        }
    }

    /// A box in the picture; `None` for what cannot be drawn.
    fn boxed(&self, r: Rect, radii: Radii) -> Option<Shape> {
        if r.is_empty() || !self.place.is_sound() || [r.x0, r.y0, r.x1, r.y1].iter().any(|v| v.abs() > FAR) {
            return None;
        }
        let radii = radii.fitted(r.w(), r.h());
        if self.place.is_upright() {
            let to = self.place.around(r);
            let whole = to.whole().filter(|b| !b.is_empty());
            if radii.is_none() && let Some(b) = whole {
                return Some(Shape::Box(b));
            }
            let mut flat = Path::from_box(r, radii).flat(&self.place)?;
            if let Some(b) = whole {
                // Between the round corners all rows are full.
                let k = radii.scaled(self.place.0[0], self.place.0[3]).0;
                let (top, bottom) = (k[0][1].max(k[1][1]).ceil() as i32, k[2][1].max(k[3][1]).ceil() as i32);
                if b.y1 - b.y0 > top + bottom {
                    flat.full = Some([b.y0 + top, b.y1 - bottom, b.x0, b.x1]);
                }
            }
            return Some(Shape::Path(Arc::new(flat)));
        }
        Some(Shape::Path(Arc::new(Path::from_box(r, radii).flat(&self.place)?)))
    }

    pub fn fill_box(&mut self, r: Rect, radii: Radii, ink: &Ink) {
        if let Some(shape) = self.boxed(r, radii) {
            self.fill_shape(shape, ink);
        }
    }

    pub fn fill_path(&mut self, path: &Path, ink: &Ink) {
        if let Some(flat) = self.flat(path) {
            self.fill_shape(Shape::Path(Arc::new(flat)), ink);
        }
    }

    fn flat(&self, path: &Path) -> Option<Flat> {
        path.flat(&self.place).filter(|_| self.place.is_sound())
    }

    /// The part of a box that lies outside another inside it: a frame.
    pub fn fill_ring(&mut self, r: Rect, radii: Radii, hole: Rect, hole_radii: Radii, ink: &Ink) {
        if hole.is_empty() {
            return self.fill_box(r, radii, ink);
        }
        let radii = radii.fitted(r.w(), r.h());
        let mut path = Path::from_box(r, radii);
        path.round_box(hole, hole_radii, true);
        let Some(mut flat) = self.flat(&path) else { return };
        // Between the corners a frame is two upright bars.
        let whole = |r: Rect| self.place.around(r).whole();
        if self.place.is_upright() && let (Some(a), Some(b)) = (whole(r), whole(hole)) && a.holds(b) {
            let (k, i) = (radii.scaled(self.place.0[0], self.place.0[3]).0, hole_radii.scaled(self.place.0[0], self.place.0[3]).0);
            let top = a.y0 + (k[0][1].max(k[1][1]).ceil() as i32).max(b.y0 - a.y0 + i[0][1].max(i[1][1]).ceil() as i32);
            let bottom = a.y1 - (k[2][1].max(k[3][1]).ceil() as i32).max(a.y1 - b.y1 + i[2][1].max(i[3][1]).ceil() as i32);
            if bottom > top {
                flat.full = Some([top, bottom, 0, 0]);
                self.fill_shape(Shape::Box(IRect { x0: a.x0, y0: top, x1: b.x0, y1: bottom }), ink);
                self.fill_shape(Shape::Box(IRect { x0: b.x1, y0: top, x1: a.x1, y1: bottom }), ink);
            }
        }
        self.fill_shape(Shape::Path(Arc::new(flat)), ink);
    }

    /// A letter drawn before, with its origin at these whole points; `place` does not move it.
    pub fn mask(&mut self, mask: &Arc<Mask>, x: i32, y: i32, ink: &Ink) {
        if x.unsigned_abs() > FAR as u32 || y.unsigned_abs() > FAR as u32 {
            return;
        }
        let a = mask.area();
        let to = IRect { x0: a.x0 + x, y0: a.y0 + y, x1: a.x1 + x, y1: a.y1 + y };
        if to.meet(self.clip).is_empty() || mask.data.len() != a.w() * a.h() {
            return;
        }
        if let Some(fill) = Fill::new(ink, &self.place) {
            self.add(to, Kind::Mask(mask.clone(), to.x0, to.y0, fill));
        }
    }

    /// The shadow of the box `r`, softened by `sigma`. Nothing of it is drawn inside `under`.
    pub fn shadow(&mut self, r: Rect, radii: Radii, sigma: f32, color: Rgba, under: Option<(Rect, Radii)>) {
        let limit = under.and_then(|(r, k)| self.boxed(r, k));
        self.soft(r, radii, sigma, color, false, limit);
    }

    /// The shadow that the frame of the box `inside` throws into it; `light` is the part it leaves free.
    pub fn inner_shadow(&mut self, inside: Rect, radii: Radii, light: Rect, light_radii: Radii, sigma: f32, color: Rgba) {
        let Some(limit) = self.boxed(inside, radii) else { return };
        if light.is_empty() {
            return self.fill_shape(limit, &Ink::Color(color));
        }
        self.soft(light, light_radii, sigma, color, true, Some(limit));
    }

    fn soft(&mut self, r: Rect, radii: Radii, sigma: f32, color: Rgba, is_inside: bool, limit: Option<Shape>) {
        if r.is_empty() || color.3 == 0 || !sigma.is_finite() || sigma < 0.0 || !self.place.is_sound() {
            return;
        }
        // Turned shadows keep their size but not their turn's skew; the middle is right.
        let k = self.place.stretch();
        let sigma = (sigma * k).min(MOST_SIGMA);
        let (r, radii) = if self.place.is_upright() {
            (self.place.around(r), radii.fitted(r.w(), r.h()).scaled(self.place.0[0], self.place.0[3]))
        } else {
            let flat = self.boxed(r, radii);
            let Some(shape) = flat else { return };
            let far = reach(sigma);
            let bounds = shape.bounds().grown(far);
            return self.soft_shape(&shape, bounds, sigma, color, is_inside, limit);
        };
        if [r.x0, r.y0, r.x1, r.y1].iter().any(|v| v.abs() > FAR) {
            return;
        }
        let far = reach(sigma);
        // On whole points, so that the middle can be repeated.
        let to = IRect { x0: r.x0.round() as i32, y0: r.y0.round() as i32, x1: (r.x1.round() as i32).max(r.x0.round() as i32 + 1), y1: (r.y1.round() as i32).max(r.y0.round() as i32 + 1) };
        let outer = to.grown(far);
        let bounds = if is_inside { limit.as_ref().map_or(outer, Shape::bounds) } else { outer };
        if bounds.meet(self.clip).is_empty() {
            return;
        }
        let corner = radii.most().ceil() as usize + far as usize + 1;
        let (w, h) = (to.w().min(2 * corner + 1), to.h().min(2 * corner + 1));
        let small = Path::from_box(Rect::new(0.0, 0.0, w as f32, h as f32), radii);
        let Some(flat) = small.flat(&Affine::moved(far as f32, far as f32)) else { return };
        let (w, h) = (w + 2 * far as usize, h + 2 * far as usize);
        let mut mask = grey(&flat, IRect { x0: 0, y0: 0, x1: w as i32, y1: h as i32 });
        blur(as_ones(&mut mask), w, h, sigma);
        self.add(bounds, Kind::Soft(Box::new(Soft { outer, mask, w, h, color: color.px(), is_inside, limit })));
    }

    /// The same for a shape that stands turned: its mask has every point.
    fn soft_shape(&mut self, shape: &Shape, bounds: IRect, sigma: f32, color: Rgba, is_inside: bool, limit: Option<Shape>) {
        let far = reach(sigma);
        let outer = bounds.meet(self.clip.grown(far));
        if outer.is_empty() || outer.w() * outer.h() > crate::pixels::MOST_POINTS {
            return;
        }
        let Shape::Path(flat) = shape else { return };
        let mut mask = grey(flat, outer);
        blur(as_ones(&mut mask), outer.w(), outer.h(), sigma);
        let to = if is_inside { limit.as_ref().map_or(outer, Shape::bounds) } else { outer };
        self.add(to, Kind::Soft(Box::new(Soft { outer, mask, w: outer.w(), h: outer.h(), color: color.px(), is_inside, limit })));
    }

    /// Only what lies inside the box is seen of all that follows, until `uncut`.
    pub fn cut_box(&mut self, r: Rect, radii: Radii) {
        let shape = self.boxed(r, radii);
        self.cut(shape);
    }

    pub fn cut_path(&mut self, path: &Path) {
        let shape = self.flat(path).map(|f| Shape::Path(Arc::new(f)));
        self.cut(shape);
    }

    fn cut(&mut self, shape: Option<Shape>) {
        let before = self.clip;
        // A shape without an inside hides all.
        let bounds = shape.as_ref().map_or(IRect::default(), Shape::bounds);
        self.clip = self.clip.meet(bounds);
        let is_round = matches!(shape, Some(Shape::Path(_)));
        self.cuts += usize::from(is_round);
        let shape = match shape {
            Some(s) if self.cuts <= MOST_CUTS || !is_round => s,
            _ => {
                self.is_cut |= is_round;
                Shape::Box(bounds)
            }
        };
        self.ops.push(Op { bounds: self.clip, kind: Kind::Cut(shape) });
        self.open.push(Open::Cut { before, is_round });
    }

    pub fn uncut(&mut self) {
        let Some(Open::Cut { before, is_round }) = self.open.last() else { return };
        self.clip = *before;
        self.cuts -= usize::from(*is_round);
        self.open.pop();
        if matches!(self.ops.last(), Some(Op { kind: Kind::Cut(_), .. })) {
            // Nothing was drawn in it.
            self.ops.pop();
        } else {
            self.ops.push(Op { bounds: self.clip, kind: Kind::Uncut });
        }
    }

    /// All that follows until `end_group` is drawn apart and put down as one.
    pub fn group(&mut self, g: Group) {
        let content = std::mem::take(&mut self.content);
        let before = self.clip;
        if self.groups >= MOST_GROUPS || self.ops.len() >= MOST_MARKS {
            self.is_cut = true;
            self.open.push(Open::Group { at: None, before, content });
            return;
        }
        self.groups += 1;
        let effects: Vec<Effect> = g.effects.into_iter().filter_map(sound).take(16).collect();
        // What lies outside the picture can reach into it.
        self.clip = if self.clip.is_empty() { self.clip } else { self.clip.grown(effects.iter().map(far).sum()) };
        let alpha = (g.alpha.clamp(0.0, 1.0) * 255.0).round() as u8;
        let layer = Layer { end: 0, alpha, blend: g.blend, effects, area: IRect::default(), kept: Mutex::new(None) };
        self.open.push(Open::Group { at: Some(self.ops.len()), before, content });
        self.ops.push(Op { bounds: before, kind: Kind::Group(Box::new(layer)) });
    }

    pub fn end_group(&mut self) {
        let Some(Open::Group { at, before, content }) = self.open.last() else { return };
        let (at, before, content) = (*at, *before, *content);
        self.open.pop();
        let own = std::mem::replace(&mut self.content, content);
        let inside = self.clip;
        self.clip = before;
        let Some(at) = at else {
            self.content = self.content.join(own);
            return;
        };
        self.groups -= 1;
        let end = self.ops.len();
        let Kind::Group(layer) = &mut self.ops[at].kind else { return };
        layer.end = end;
        layer.area = own.meet(inside);
        let keeps = layer.blend == Blend::Keep;
        let grown = if own.is_empty() { own } else { own.grown(layer.effects.iter().map(far).sum()) };
        let bounds = if keeps { before } else { grown.meet(before) };
        if bounds.is_empty() || (layer.alpha == 0 && !keeps) {
            self.ops.truncate(at);
            return;
        }
        self.ops[at].bounds = bounds;
        self.content = self.content.join(bounds);
        self.ops.push(Op { bounds, kind: Kind::End });
    }
}

/// How far an effect reaches beyond what it is made from.
pub(crate) fn far(e: &Effect) -> i32 {
    match e {
        Effect::Blur(s) => reach(*s),
        Effect::Drop { x, y, sigma, .. } => reach(*sigma) + x.abs().max(y.abs()).ceil() as i32,
        Effect::Colors(_) => 0,
    }
}

fn sound(e: Effect) -> Option<Effect> {
    match e {
        Effect::Blur(s) => (s > 0.05).then(|| Effect::Blur(s.min(MOST_SIGMA))),
        Effect::Drop { x, y, sigma, color } if x.is_finite() && y.is_finite() && sigma.is_finite() => {
            let near = |v: f32| v.clamp(-2000.0, 2000.0);
            Some(Effect::Drop { x: near(x), y: near(y), sigma: sigma.clamp(0.0, MOST_SIGMA), color })
        }
        Effect::Colors(m) if m.iter().all(|v| v.is_finite()) => Some(Effect::Colors(m)),
        _ => None,
    }
}

/// The cover of a shape in an area, point by point.
fn grey(flat: &Flat, area: IRect) -> Vec<u8> {
    let mut cover = Cover::default();
    cover.fill(flat, area);
    let mut out = Vec::with_capacity(area.w() * area.h());
    let mut row = Vec::new();
    for y in 0..area.h() {
        match cover.row(y, &mut row) {
            Row::Empty => out.resize(out.len() + area.w(), 0),
            Row::Full => out.resize(out.len() + area.w(), 255),
            Row::Part(p) => out.extend_from_slice(p),
        }
    }
    out
}

fn as_ones(data: &mut [u8]) -> &mut [[u8; 1]] {
    data.as_chunks_mut::<1>().0
}

/// A picture from a list of its own, for what is repeated.
impl List {
    pub fn into_pixels(mut self) -> Option<Pixels> {
        let (w, h) = self.size;
        if w as usize * h as usize > crate::pixels::MOST_POINTS {
            return None;
        }
        let mut data = vec![[0; 4]; w as usize * h as usize];
        crate::band::draw(&mut self, &mut data, None, 1).ok()?;
        let is_opaque = data.iter().all(|p| p[3] == 255);
        (!data.is_empty()).then_some(Pixels { w, h, data, is_opaque })
    }
}
