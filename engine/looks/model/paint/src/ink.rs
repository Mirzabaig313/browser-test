//! What shapes are filled with: colours, gradients, pictures.

use std::sync::Arc;

use crate::geom::Affine;
use crate::pixels::{Pixels, Px, by, fade};

/// Red, green, blue and cover, as CSS writes them: not multiplied.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub struct Rgba(pub u8, pub u8, pub u8, pub u8);

impl Rgba {
    pub(crate) fn px(self) -> Px {
        [by(self.0, self.3), by(self.1, self.3), by(self.2, self.3), self.3]
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Way {
    /// From one place to another.
    Line { from: [f32; 2], to: [f32; 2] },
    /// From the middle outwards; the last colour stands on the ellipse with these half sides.
    Round { middle: [f32; 2], radii: [f32; 2] },
    /// Around the middle, clockwise from `start` degrees; 0 is up.
    Around { middle: [f32; 2], start: f32 },
}

/// Colours that go over into each other.
#[derive(Clone, PartialEq, Debug)]
pub struct Gradient {
    pub way: Way,
    /// Where each colour stands, 0 to 1 along the way or beyond, never falling.
    pub stops: Vec<(f32, Rgba)>,
    pub repeats: bool,
}

pub enum Ink<'a> {
    Color(Rgba),
    /// The gradient lies where `place` puts it.
    Gradient { gradient: &'a Gradient, place: Affine, alpha: f32 },
    /// The picture, one unit for each of its points, lies where `place` puts it. It is repeated across
    /// and down where asked; elsewhere its edge goes on.
    Picture { picture: &'a Arc<Pixels>, place: Affine, repeat: (bool, bool), alpha: f32 },
}

/// A gradient has no more colours.
pub const MOST_STOPS: usize = 4096;

#[derive(Clone, Debug)]
pub(crate) enum Fill {
    Color(Px),
    Wash(Arc<Wash>),
    Picture(Arc<Tile>),
}

impl Fill {
    /// With `m` in force. `None` if there is nothing to see.
    pub fn new(ink: &Ink, m: &Affine) -> Option<Fill> {
        match ink {
            Ink::Color(c) => (c.3 > 0).then(|| Fill::Color(c.px())),
            Ink::Gradient { gradient, place, alpha } => Wash::new(gradient, &m.after(*place), *alpha),
            Ink::Picture { picture, place, repeat, alpha } => Tile::new(picture, m.after(*place), *repeat, *alpha),
        }
    }

    pub fn is_opaque(&self) -> bool {
        match self {
            Fill::Color(c) => c[3] == 255,
            Fill::Wash(w) => w.is_opaque,
            Fill::Picture(t) => t.alpha == 255 && t.picture.is_opaque,
        }
    }
}

#[derive(Clone, Debug)]
pub(crate) struct Wash {
    way: Way,
    back: Affine,
    /// Places and colours, multiplied, 0 to 255.
    stops: Vec<(f32, [f32; 4])>,
    repeats: bool,
    is_opaque: bool,
}

impl Wash {
    fn new(g: &Gradient, place: &Affine, alpha: f32) -> Option<Fill> {
        let alpha = alpha.clamp(0.0, 1.0);
        let n = g.stops.len();
        if n == 0 || n > MOST_STOPS || alpha <= 0.0 || g.stops.iter().any(|s| !s.0.is_finite()) || g.stops.windows(2).any(|w| w[1].0 < w[0].0) {
            return None;
        }
        let lit = |c: Rgba| {
            let a = f32::from(c.3) * alpha;
            [f32::from(c.0) * a / 255.0, f32::from(c.1) * a / 255.0, f32::from(c.2) * a / 255.0, a]
        };
        let stops: Vec<_> = g.stops.iter().map(|s| (s.0, lit(s.1))).collect();
        let last = Fill::Color(stops[n - 1].1.map(|v| (v + 0.5) as u8));
        let is_flat = match g.way {
            Way::Line { from, to } => from == to,
            Way::Round { radii, .. } => !(radii[0] > 0.0 && radii[1] > 0.0),
            Way::Around { .. } => false,
        };
        let Some(back) = place.back() else { return Some(last) };
        if n == 1 || is_flat || (g.repeats && stops[n - 1].0 - stops[0].0 < 1e-6) {
            return Some(last);
        }
        let is_opaque = alpha == 1.0 && g.stops.iter().all(|s| s.1.3 == 255);
        Some(Fill::Wash(Arc::new(Wash { way: g.way, back, stops, repeats: g.repeats, is_opaque })))
    }

    fn pick(&self, mut t: f32, near: &mut usize) -> Px {
        let s = &self.stops;
        let (first, last) = (s[0].0, s[s.len() - 1].0);
        if self.repeats {
            t = first + (t - first).rem_euclid(last - first);
        }
        if t.is_nan() || t < first {
            return s[0].1.map(|v| (v + 0.5) as u8);
        }
        if t >= last {
            return s[s.len() - 1].1.map(|v| (v + 0.5) as u8);
        }
        // Neighbours lie mostly between the same two colours.
        let i = *near;
        let i = if i + 1 < s.len() && s[i].0 <= t && t < s[i + 1].0 { i } else { s.partition_point(|v| v.0 <= t) - 1 };
        *near = i;
        let (a, b) = (&s[i], &s[i + 1]);
        let k = (t - a.0) / (b.0 - a.0);
        [0, 1, 2, 3].map(|c| (a.1[c] + (b.1[c] - a.1[c]) * k + 0.5) as u8)
    }

    fn row(&self, x: i32, y: i32, out: &mut [Px]) {
        let m = &self.back.0;
        let start = self.back.at([x as f32 + 0.5, y as f32 + 0.5]);
        let mut near = 0;
        match self.way {
            Way::Line { from, to } => {
                let (dx, dy) = (to[0] - from[0], to[1] - from[1]);
                let l = dx * dx + dy * dy;
                let t = ((start[0] - from[0]) * dx + (start[1] - from[1]) * dy) / l;
                let step = (m[0] * dx + m[1] * dy) / l;
                if step.abs() * out.len() as f32 <= 1e-5 {
                    out.fill(self.pick(t, &mut near));
                    return;
                }
                for (i, o) in out.iter_mut().enumerate() {
                    *o = self.pick(t + step * i as f32, &mut near);
                }
            }
            Way::Round { middle, radii } => {
                let (px, py) = ((start[0] - middle[0]) / radii[0], (start[1] - middle[1]) / radii[1]);
                let (sx, sy) = (m[0] / radii[0], m[1] / radii[1]);
                for (i, o) in out.iter_mut().enumerate() {
                    let (x, y) = (px + sx * i as f32, py + sy * i as f32);
                    *o = self.pick((x * x + y * y).sqrt(), &mut near);
                }
            }
            Way::Around { middle, start: from } => {
                for (i, o) in out.iter_mut().enumerate() {
                    let (x, y) = (start[0] + m[0] * i as f32 - middle[0], start[1] + m[1] * i as f32 - middle[1]);
                    let t = ((x.atan2(-y).to_degrees() - from) / 360.0).rem_euclid(1.0);
                    *o = self.pick(t, &mut near);
                }
            }
        }
    }
}

#[derive(Clone, Debug)]
pub(crate) struct Tile {
    picture: Arc<Pixels>,
    back: Affine,
    repeat: (bool, bool),
    alpha: u8,
    /// Its points lie exactly on those of the picture: where the first one is.
    exact: Option<(i32, i32)>,
}

impl Tile {
    fn new(picture: &Arc<Pixels>, place: Affine, repeat: (bool, bool), alpha: f32) -> Option<Fill> {
        let alpha = (alpha.clamp(0.0, 1.0) * 255.0).round() as u8;
        let mut picture = picture.clone();
        let mut place = place;
        // Drawn much smaller than it is: made smaller first, or points between would be lost.
        let m = place.0;
        let (kx, ky) = ((m[0] * m[0] + m[1] * m[1]).sqrt(), (m[2] * m[2] + m[3] * m[3]).sqrt());
        if kx < 0.6 || ky < 0.6 {
            let less = |k: f32, n: u32| if k < 0.6 { ((n as f32 * k).round() as u32).clamp(1, n) } else { n };
            let small = picture.smaller(less(kx, picture.w), less(ky, picture.h));
            place = place.after(Affine::scale(picture.w as f32 / small.w as f32, picture.h as f32 / small.h as f32));
            picture = Arc::new(small);
        }
        let back = place.back().filter(|_| alpha > 0)?;
        let m = back.0;
        let near = |a: f32, b: f32| (a - b).abs() < 1e-3;
        let exact = near(m[0], 1.0) && near(m[3], 1.0) && m[1] == 0.0 && m[2] == 0.0 && near(m[4], m[4].round()) && near(m[5], m[5].round());
        let exact = exact.then(|| (m[4].round() as i32, m[5].round() as i32));
        Some(Fill::Picture(Arc::new(Tile { picture, back, repeat, alpha, exact })))
    }

    fn row(&self, x: i32, y: i32, out: &mut [Px]) {
        let (w, h) = (self.picture.w as i32, self.picture.h as i32);
        let wrap = |v: i32, n: i32, again: bool| if again { v.rem_euclid(n) } else { v.clamp(0, n - 1) } as usize;
        let line = |v: i32| &self.picture.data[wrap(v, h, self.repeat.1) * w as usize..][..w as usize];
        if let Some((dx, dy)) = self.exact {
            let from = line(y.saturating_add(dy));
            let left = x.saturating_add(dx);
            if left >= 0 && left as usize + out.len() <= from.len() {
                out.copy_from_slice(&from[left as usize..][..out.len()]);
            } else {
                for (i, o) in out.iter_mut().enumerate() {
                    *o = from[wrap(left.saturating_add(i as i32), w, self.repeat.0)];
                }
            }
        } else {
            let m = &self.back.0;
            let start = self.back.at([x as f32 + 0.5, y as f32 + 0.5]);
            // Four neighbours, each by its nearness; 256 steps between two points.
            let split = |v: f32, n: i32, again: bool| {
                let v = v - 0.5;
                let v = if again { v.rem_euclid(n as f32) } else { v.clamp(-1.0, n as f32) };
                let f = v.floor();
                (wrap(f as i32, n, again), wrap(f as i32 + 1, n, again), ((v - f) * 256.0) as u32)
            };
            let mix = |a: Px, b: Px, k: u32| [0, 1, 2, 3].map(|c| u32::from(a[c]) * (256 - k) + u32::from(b[c]) * k);
            let put = |o: &mut Px, r0: &[Px], r1: &[Px], u: f32, ky: u32| {
                let (x0, x1, kx) = split(u, w, self.repeat.0);
                let (p, q) = (mix(r0[x0], r0[x1], kx), mix(r1[x0], r1[x1], kx));
                *o = [0, 1, 2, 3].map(|c| ((p[c] * (256 - ky) + q[c] * ky + 32768) >> 16) as u8);
            };
            if m[1] == 0.0 {
                let (y0, y1, ky) = split(start[1], h, self.repeat.1);
                let (r0, r1) = (line(y0 as i32), line(y1 as i32));
                for (i, o) in out.iter_mut().enumerate() {
                    put(o, r0, r1, start[0] + m[0] * i as f32, ky);
                }
            } else {
                for (i, o) in out.iter_mut().enumerate() {
                    let (y0, y1, ky) = split(start[1] + m[1] * i as f32, h, self.repeat.1);
                    put(o, line(y0 as i32), line(y1 as i32), start[0] + m[0] * i as f32, ky);
                }
            }
        }
        if self.alpha < 255 {
            out.iter_mut().for_each(|p| *p = fade(*p, self.alpha));
        }
    }
}

impl Fill {
    /// The colours of a row that starts at `x`, `y`.
    pub fn row(&self, x: i32, y: i32, out: &mut [Px]) {
        match self {
            Fill::Color(c) => out.fill(*c),
            Fill::Wash(w) => w.row(x, y, out),
            Fill::Picture(t) => t.row(x, y, out),
        }
    }
}
