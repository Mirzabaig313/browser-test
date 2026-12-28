//! Draws a list into points, one narrow band of the picture after the other: what a band needs besides
//! its own points stays small, however large the picture is.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};

use crate::blend::mix;
use crate::blur::blur;
use crate::cover::{Cover, Row};
use crate::geom::IRect;
use crate::ink::{Fill, Rgba};
use crate::list::{Blend, Effect, Kept, Kind, Layer, List, Op, Shape, Soft};
use crate::pixels::{Px, by, fade, over};

/// Rows of a band.
const BAND: usize = 64;
/// Points that all marks of one picture may touch together, before it is given up.
pub const MOST_WORK: u64 = 20_000_000_000;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Error {
    /// The points given are not as many as the picture has.
    Size,
    /// The marks would take too long to draw.
    TooMuch,
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Error::Size => "the points do not fit the size of the picture",
            Error::TooMuch => "the picture would take too long to draw",
        })
    }
}

impl std::error::Error for Error {}

/// Draws into `out`, first filled with `ground` if there is one.
pub fn draw(list: &mut List, out: &mut [Px], ground: Option<Rgba>, threads: usize) -> Result<(), Error> {
    list.finish();
    let (w, h) = (list.size.0 as usize, list.size.1 as usize);
    if out.len() != w * h {
        return Err(Error::Size);
    }
    if out.is_empty() {
        return Ok(());
    }
    let shared = Shared { ops: &list.ops, work: AtomicU64::new(0), stop: AtomicBool::new(false), alone: threads <= 1 };
    let area = |i: usize, n: usize| IRect { x0: 0, y0: (i * BAND) as i32, x1: w as i32, y1: (i * BAND + n / w) as i32 };
    let paint = |b: &mut Brush, i: usize, data: &mut [Px]| {
        if let Some(g) = ground {
            data.fill(g.px());
        }
        let area = area(i, data.len());
        b.run(0, shared.ops.len(), &mut Target { area, data }, Cut { bounds: area, mask: None });
    };
    if threads <= 1 {
        let mut brush = Brush::new(&shared);
        for (i, data) in out.chunks_mut(w * BAND).enumerate() {
            paint(&mut brush, i, data);
        }
    } else {
        let bands: Vec<_> = out.chunks_mut(w * BAND).map(|d| std::sync::Mutex::new(Some(d))).collect();
        let next = AtomicUsize::new(0);
        std::thread::scope(|s| {
            for _ in 0..threads.min(bands.len()).min(16) {
                s.spawn(|| {
                    let mut brush = Brush::new(&shared);
                    while let Some(band) = bands.get(next.load(Ordering::Relaxed)) {
                        let i = next.fetch_add(1, Ordering::Relaxed);
                        let band = bands.get(i).unwrap_or(band);
                        let taken = band.lock().ok().and_then(|mut b| b.take());
                        if let Some(data) = taken {
                            paint(&mut brush, i, data);
                        }
                    }
                });
            }
        });
    }
    if shared.stop.load(Ordering::Relaxed) { Err(Error::TooMuch) } else { Ok(()) }
}

struct Shared<'a> {
    ops: &'a [Op],
    work: AtomicU64,
    stop: AtomicBool,
    alone: bool,
}

struct Target<'a> {
    area: IRect,
    data: &'a mut [Px],
}

impl Target<'_> {
    fn row(&mut self, x0: i32, x1: i32, y: i32) -> &mut [Px] {
        let at = (y - self.area.y0) as usize * self.area.w();
        &mut self.data[at + (x0 - self.area.x0) as usize..at + (x1 - self.area.x0) as usize]
    }
}

/// What is seen: a box and, for round cuts, how much of each point.
#[derive(Clone)]
struct Cut {
    bounds: IRect,
    mask: Option<Arc<(IRect, Vec<u8>)>>,
}

impl Cut {
    fn row(&self, x0: i32, x1: i32, y: i32) -> Option<&[u8]> {
        let (area, data) = &**self.mask.as_ref()?;
        let at = (y - area.y0) as usize * area.w();
        Some(&data[at + (x0 - area.x0) as usize..at + (x1 - area.x0) as usize])
    }
}

struct Brush<'a> {
    shared: &'a Shared<'a>,
    cover: Cover,
    row: Vec<u8>,
    both: Vec<u8>,
    colors: Vec<Px>,
    /// Layers of finished groups, to be used again.
    spare: Vec<Vec<Px>>,
}

impl<'a> Brush<'a> {
    fn new(shared: &'a Shared<'a>) -> Brush<'a> {
        Brush { shared, cover: Cover::default(), row: Vec::new(), both: Vec::new(), colors: Vec::new(), spare: Vec::new() }
    }

    /// Whether there is still time for so many points.
    fn may(&self, area: IRect) -> bool {
        let n = (area.w() * area.h()) as u64 + 16;
        if self.shared.work.fetch_add(n, Ordering::Relaxed) > MOST_WORK {
            self.shared.stop.store(true, Ordering::Relaxed);
        }
        !self.shared.stop.load(Ordering::Relaxed)
    }

    fn run(&mut self, from: usize, to: usize, target: &mut Target, whole: Cut) {
        let ops = self.shared.ops;
        let first = covered(&ops[from..to], &whole).map_or(from, |i| from + i);
        let mut cuts = vec![whole];
        let mut i = from;
        while i < to {
            let (op, at) = (&ops[i], i);
            i += 1;
            let cut = &cuts[cuts.len() - 1];
            match &op.kind {
                Kind::Cut(shape) => {
                    let cut = self.cut(cut, shape, op.bounds, i <= first);
                    cuts.push(cut);
                    continue;
                }
                Kind::Uncut => {
                    if cuts.len() > 1 {
                        cuts.pop();
                    }
                    continue;
                }
                Kind::End => continue,
                Kind::Group(l) => i = l.end + 1,
                _ => {}
            }
            let area = op.bounds.meet(cut.bounds);
            if area.is_empty() || at < first || !self.may(area) {
                continue;
            }
            match &op.kind {
                Kind::Fill(shape, fill) => self.fill(area, shape, fill, cut, target),
                Kind::Mask(mask, x, y, fill) => {
                    let w = mask.w as usize;
                    for row in area.y0..area.y1 {
                        let at = (row - y) as usize * w;
                        let cover = &mask.data[at + (area.x0 - x) as usize..at + (area.x1 - x) as usize];
                        self.put(area.x0, area.x1, row, fill, Some(cover), cut, target);
                    }
                }
                Kind::Soft(s) => self.soft(area, s, cut, target),
                Kind::Group(l) => self.group(op, at + 1, l, area, cut, target),
                _ => {}
            }
        }
    }

    fn cut(&mut self, now: &Cut, shape: &Shape, bounds: IRect, is_skipped: bool) -> Cut {
        let bounds = now.bounds.meet(bounds);
        let Shape::Path(flat) = shape else { return Cut { bounds, mask: now.mask.clone() } };
        if bounds.is_empty() || is_skipped || !self.may(bounds) {
            return Cut { bounds, mask: now.mask.clone() };
        }
        if flat.full.is_some_and(|f| f[0] <= bounds.y0 && f[1] >= bounds.y1 && f[2] <= bounds.x0 && f[3] >= bounds.x1) {
            return Cut { bounds, mask: now.mask.clone() };
        }
        self.cover.fill(flat, bounds);
        let mut data = Vec::with_capacity(bounds.w() * bounds.h());
        for y in bounds.y0..bounds.y1 {
            let start = data.len();
            match self.cover.row((y - bounds.y0) as usize, &mut self.row) {
                Row::Empty => data.resize(start + bounds.w(), 0),
                Row::Full => data.resize(start + bounds.w(), 255),
                Row::Part(p) => data.extend_from_slice(p),
            }
            if let Some(m) = now.row(bounds.x0, bounds.x1, y) {
                data[start..].iter_mut().zip(m).for_each(|(d, m)| *d = by(*d, *m));
            }
        }
        Cut { bounds, mask: Some(Arc::new((bounds, data))) }
    }

    fn fill(&mut self, area: IRect, shape: &Shape, fill: &Fill, cut: &Cut, target: &mut Target) {
        let Shape::Path(flat) = shape else {
            for y in area.y0..area.y1 {
                self.put(area.x0, area.x1, y, fill, None, cut, target);
            }
            return;
        };
        let [top, bottom, left, right] = flat.full.unwrap_or_default();
        let is_flat = |y: i32| y >= top && y < bottom;
        if !(is_flat(area.y0) && is_flat(area.y1 - 1)) {
            self.cover.fill(flat, area);
        }
        let mut row = std::mem::take(&mut self.row);
        for y in area.y0..area.y1 {
            if is_flat(y) {
                if right > left {
                    self.put(area.x0, area.x1, y, fill, None, cut, target);
                }
                continue;
            }
            match self.cover.row((y - area.y0) as usize, &mut row) {
                Row::Empty => {}
                Row::Full => self.put(area.x0, area.x1, y, fill, None, cut, target),
                Row::Part(p) => self.put(area.x0, area.x1, y, fill, Some(p), cut, target),
            }
        }
        self.row = row;
    }

    /// One row of colour, as far as the shape and the cuts let it through.
    #[allow(clippy::too_many_arguments)]
    fn put(&mut self, x0: i32, x1: i32, y: i32, fill: &Fill, cover: Option<&[u8]>, cut: &Cut, target: &mut Target) {
        let cover = match (cover, cut.row(x0, x1, y)) {
            (Some(a), Some(b)) => {
                self.both.clear();
                self.both.extend(a.iter().zip(b).map(|(a, b)| by(*a, *b)));
                Some(&self.both[..])
            }
            (a, b) => a.or(b),
        };
        let Some(cover) = cover else {
            let to = target.row(x0, x1, y);
            match fill {
                Fill::Color(c) if c[3] == 255 => to.fill(*c),
                Fill::Color(c) => to.iter_mut().for_each(|d| *d = over(*d, *c)),
                f if f.is_opaque() => f.row(x0, y, to),
                f => {
                    self.colors.resize(to.len(), [0; 4]);
                    f.row(x0, y, &mut self.colors);
                    to.iter_mut().zip(&self.colors).for_each(|(d, s)| *d = over(*d, *s));
                }
            }
            return;
        };
        // Nothing to do at the empty ends.
        let Some(first) = cover.iter().position(|v| *v > 0) else { return };
        let last = cover.iter().rposition(|v| *v > 0).unwrap_or(first) + 1;
        let cover = &cover[first..last];
        let (x0, x1) = (x0 + first as i32, x0 + last as i32);
        let to = target.row(x0, x1, y);
        if let Fill::Color(c) = fill {
            let c = *c;
            for (d, k) in to.iter_mut().zip(cover) {
                *d = over(*d, fade(c, *k));
            }
            return;
        }
        self.colors.resize(to.len(), [0; 4]);
        fill.row(x0, y, &mut self.colors);
        for ((d, s), k) in to.iter_mut().zip(&self.colors).zip(cover) {
            *d = over(*d, fade(*s, *k));
        }
    }

    fn soft(&mut self, area: IRect, s: &Soft, cut: &Cut, target: &mut Target) {
        let fill = Fill::Color(s.color);
        let limit = s.limit.as_ref();
        if let Some(Shape::Path(flat)) = limit {
            self.cover.fill(flat, area);
        }
        let mut soft = Vec::with_capacity(area.w());
        let mut row = std::mem::take(&mut self.row);
        // A place in the whole shape as one in the small mask: its middle stands for all between.
        let small = |v: i32, whole: usize, mask: usize| {
            let v = v as usize;
            if whole == mask || v < mask / 2 { v.min(mask - 1) } else { (v + mask).saturating_sub(whole).max(mask / 2) }
        };
        for y in area.y0..area.y1 {
            soft.clear();
            if y < s.outer.y0 || y >= s.outer.y1 {
                soft.resize(area.w(), 0);
            } else {
                let from = &s.mask[small(y - s.outer.y0, s.outer.h(), s.h) * s.w..][..s.w];
                // Left part, the middle again and again, right part.
                let (whole, half) = (s.outer.w(), s.w / 2);
                let mut at = area.x0;
                while at < area.x1 {
                    let v = at - s.outer.x0;
                    let (value, end) = if v < 0 {
                        (0, s.outer.x0)
                    } else if at >= s.outer.x1 {
                        (0, area.x1)
                    } else if v as usize >= half && (v as usize) < whole - (s.w - half) {
                        (from[half], s.outer.x1 - (s.w - half) as i32)
                    } else {
                        (from[small(v, whole, s.w)], at + 1)
                    };
                    let end = end.min(area.x1);
                    soft.resize(soft.len() + (end - at) as usize, value);
                    at = end;
                }
            }
            if s.is_inside {
                soft.iter_mut().for_each(|v| *v = 255 - *v);
            }
            match limit {
                Some(Shape::Box(b)) => {
                    let is_in = y >= b.y0 && y < b.y1;
                    let (l, r) = if is_in { ((b.x0.clamp(area.x0, area.x1) - area.x0) as usize, (b.x1.clamp(area.x0, area.x1) - area.x0) as usize) } else { (0, 0) };
                    if s.is_inside {
                        soft[..l].fill(0);
                        soft[r.max(l)..].fill(0);
                    } else if r > l {
                        soft[l..r].fill(0);
                    }
                }
                Some(Shape::Path(_)) => match self.cover.row((y - area.y0) as usize, &mut row) {
                    Row::Empty if s.is_inside => soft.fill(0),
                    Row::Full if !s.is_inside => soft.fill(0),
                    Row::Part(p) if s.is_inside => soft.iter_mut().zip(p).for_each(|(s, p)| *s = by(*s, *p)),
                    Row::Part(p) => soft.iter_mut().zip(p).for_each(|(s, p)| *s = by(*s, 255 - *p)),
                    _ => {}
                },
                None => {}
            }
            self.put(area.x0, area.x1, y, &fill, Some(&soft), cut, target);
        }
        self.row = row;
    }

    fn group(&mut self, op: &Op, start: usize, l: &Layer, area: IRect, cut: &Cut, target: &mut Target) {
        let end = l.end;
        if l.effects.is_empty() {
            let mut data = self.spare.pop().unwrap_or_default();
            data.clear();
            data.resize(area.w() * area.h(), [0; 4]);
            self.run(start, end, &mut Target { area, data: &mut data }, Cut { bounds: area, mask: None });
            self.lay(&data, area, area, l, cut, target);
            self.spare.push(data);
            return;
        }
        let kept = {
            // One thread makes it, the others wait.
            let mut kept = l.kept.lock().unwrap_or_else(|e| e.into_inner());
            if kept.is_none() {
                *kept = self.keep(start, end, l, op.bounds).map(Arc::new);
            }
            let k = kept.clone();
            if self.shared.alone && target.area.y1 >= op.bounds.y1 {
                *kept = None;
            }
            k
        };
        if let Some(k) = kept {
            let area = if l.blend == Blend::Keep { area } else { area.meet(k.area) };
            self.lay(&k.data, k.area, area, l, cut, target);
        }
    }

    /// A group with effects, whole.
    fn keep(&mut self, start: usize, end: usize, l: &Layer, bounds: IRect) -> Option<Kept> {
        let reach: i32 = l.effects.iter().map(crate::list::far).sum();
        let area = l.area.grown(reach).meet(bounds.grown(reach));
        if area.is_empty() || area.w() * area.h() > crate::pixels::MOST_POINTS || !self.may(area) {
            return None;
        }
        let mut data = vec![[0; 4]; area.w() * area.h()];
        self.run(start, end, &mut Target { area, data: &mut data }, Cut { bounds: area, mask: None });
        let (w, h) = (area.w(), area.h());
        for e in &l.effects {
            match e {
                Effect::Blur(s) => blur(&mut data, w, h, *s),
                Effect::Colors(m) => crate::blend::colors(&mut data, m),
                Effect::Drop { x, y, sigma, color } => {
                    let (dx, dy) = (x.round() as i64, y.round() as i64);
                    let mut under: Vec<[u8; 1]> = vec![[0]; w * h];
                    for (i, u) in under.iter_mut().enumerate() {
                        let (px, py) = ((i % w) as i64 - dx, (i / w) as i64 - dy);
                        if px >= 0 && py >= 0 && px < w as i64 && py < h as i64 {
                            u[0] = data[py as usize * w + px as usize][3];
                        }
                    }
                    blur(&mut under, w, h, *sigma);
                    let c = color.px();
                    data.iter_mut().zip(&under).for_each(|(d, u)| *d = over(fade(c, u[0]), *d));
                }
            }
        }
        Some(Kept { area, data })
    }

    /// Puts a finished layer down.
    fn lay(&mut self, data: &[Px], from: IRect, area: IRect, l: &Layer, cut: &Cut, target: &mut Target) {
        for y in area.y0..area.y1 {
            let to = target.row(area.x0, area.x1, y);
            let mask = cut.row(area.x0, area.x1, y);
            let k = |i: usize| mask.map_or(l.alpha, |m| by(m[i], l.alpha));
            // Only a mask reaches beyond its own layer.
            let is_in = y >= from.y0 && y < from.y1;
            let row = if is_in { &data[(y - from.y0) as usize * from.w()..][..from.w()] } else { &[][..] };
            if l.blend == Blend::Keep {
                for (i, d) in to.iter_mut().enumerate() {
                    let at = area.x0 + i as i32 - from.x0;
                    let a = if at >= 0 { row.get(at as usize).map_or(0, |p| p[3]) } else { 0 };
                    *d = fade(*d, 255 - by(255 - a, k(i)));
                }
                continue;
            }
            let row = &row[(area.x0 - from.x0) as usize..];
            for (i, (d, s)) in to.iter_mut().zip(row).enumerate() {
                if s[3] == 0 {
                    continue;
                }
                let s = fade(*s, k(i));
                *d = if l.blend == Blend::Normal { over(*d, s) } else { mix(l.blend, *d, s) };
            }
        }
    }
}

/// The last mark that hides everything before it, in the band and the cuts given.
fn covered(ops: &[Op], whole: &Cut) -> Option<usize> {
    let mut found = None;
    let mut open = vec![true];
    let mut i = 0;
    while i < ops.len() {
        let op = &ops[i];
        match &op.kind {
            Kind::Cut(s) => {
                let is_whole = match s {
                    Shape::Box(b) => b.holds(whole.bounds),
                    Shape::Path(p) => p.full.is_some_and(|f| IRect { x0: f[2], y0: f[0], x1: f[3], y1: f[1] }.holds(whole.bounds)),
                };
                open.push(is_whole && open[open.len() - 1]);
            }
            Kind::Uncut => {
                if open.len() > 1 {
                    open.pop();
                }
            }
            Kind::Group(l) => i = l.end,
            Kind::Fill(Shape::Box(b), f) if b.holds(whole.bounds) && open[open.len() - 1] && f.is_opaque() => found = Some(i),
            _ => {}
        }
        i += 1;
    }
    found
}
