//! Outlines: lines and curves, and the straight pieces they are drawn from.

use crate::geom::{Affine, FAR, Rect};

/// How far a straight piece may lie from its curve, in points.
const NEAR: f32 = 0.04;
/// An outline has no more straight pieces.
const MOST_PIECES: usize = 1 << 20;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Step {
    Move([f32; 2]),
    Line([f32; 2]),
    Quad([f32; 2], [f32; 2]),
    Cubic([f32; 2], [f32; 2], [f32; 2]),
}

/// Closed outlines. What lies inside is counted by direction: a hole runs against its outside.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Path {
    pub steps: Vec<Step>,
}

/// The round parts of a box, each across and down: upper left, upper right, lower right, lower left.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct Radii(pub [[f32; 2]; 4]);

impl Radii {
    pub const NONE: Radii = Radii([[0.0; 2]; 4]);

    pub fn all(r: f32) -> Radii {
        Radii([[r; 2]; 4])
    }

    pub fn is_none(&self) -> bool {
        self.0.iter().all(|r| !(r[0] > 0.0 && r[1] > 0.0))
    }

    pub fn most(&self) -> f32 {
        self.0.iter().flatten().fold(0.0, |a, b| a.max(*b))
    }

    pub fn scaled(&self, x: f32, y: f32) -> Radii {
        Radii(self.0.map(|r| [r[0] * x, r[1] * y]))
    }

    /// For a box that is smaller by these sides: top, right, bottom, left. Negative sides make it larger;
    /// then sharp corners stay sharp.
    pub fn less(&self, side: [f32; 4]) -> Radii {
        let at = [[3, 0], [1, 0], [1, 2], [3, 2]];
        let mut r = self.0;
        for (r, s) in r.iter_mut().zip(at) {
            let is_round = r[0] > 0.0 && r[1] > 0.0;
            *r = if is_round { [(r[0] - side[s[0]]).max(0.0), (r[1] - side[s[1]]).max(0.0)] } else { [0.0; 2] };
        }
        Radii(r)
    }

    /// As CSS says: all radii shrink together until neighbours fit on their side.
    pub fn fitted(&self, w: f32, h: f32) -> Radii {
        let r = self.0.map(|r| if r[0] > 0.0 && r[1] > 0.0 { r } else { [0.0; 2] });
        let fit = |a: f32, b: f32, side: f32| if a + b > side && a + b > 0.0 { (side / (a + b)).max(0.0) } else { 1.0 };
        let k = fit(r[0][0], r[1][0], w).min(fit(r[3][0], r[2][0], w)).min(fit(r[0][1], r[3][1], h)).min(fit(r[1][1], r[2][1], h));
        Radii(r.map(|r| [r[0] * k, r[1] * k]))
    }
}

/// How far the handles of a curve stand off to make a quarter of a circle.
const ROUND: f32 = 0.447_715_2;

impl Path {
    pub fn start(&mut self, x: f32, y: f32) {
        self.steps.push(Step::Move([x, y]));
    }

    pub fn line(&mut self, x: f32, y: f32) {
        self.steps.push(Step::Line([x, y]));
    }

    pub fn polygon(points: &[[f32; 2]]) -> Path {
        let mut steps: Vec<Step> = points.iter().map(|p| Step::Line(*p)).collect();
        if let Some(Step::Line(p)) = steps.first().copied() {
            steps[0] = Step::Move(p);
        }
        Path { steps }
    }

    /// A box, clockwise; with `is_hole` the other way round.
    pub fn round_box(&mut self, r: Rect, radii: Radii, is_hole: bool) {
        if r.is_empty() {
            return;
        }
        let k = radii.fitted(r.w(), r.h()).0;
        // The corner, the way in and the way out, clockwise.
        let corners = [
            ([r.x0, r.y0], [0.0, 1.0], [1.0, 0.0]),
            ([r.x1, r.y0], [-1.0, 0.0], [0.0, 1.0]),
            ([r.x1, r.y1], [0.0, -1.0], [-1.0, 0.0]),
            ([r.x0, r.y1], [1.0, 0.0], [0.0, -1.0]),
        ];
        let order = if is_hole { [3, 2, 1, 0] } else { [0, 1, 2, 3] };
        for (n, i) in order.into_iter().enumerate() {
            let (c, mut a, mut b) = corners[i];
            if is_hole {
                (a, b) = (b, a);
            }
            let off = |d: [f32; 2], f: f32| [c[0] + d[0] * k[i][0] * f, c[1] + d[1] * k[i][1] * f];
            let from = off(a, 1.0);
            self.steps.push(if n == 0 { Step::Move(from) } else { Step::Line(from) });
            if k[i][0] > 0.0 && k[i][1] > 0.0 {
                self.steps.push(Step::Cubic(off(a, ROUND), off(b, ROUND), off(b, 1.0)));
            }
        }
    }

    pub fn from_box(r: Rect, radii: Radii) -> Path {
        let mut p = Path::default();
        p.round_box(r, radii, false);
        p
    }

    /// A line as a shape of `width`, with half circles at its ends if they are `round`.
    pub fn stroke(a: [f32; 2], b: [f32; 2], width: f32, round: bool) -> Path {
        let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
        let long = (dx * dx + dy * dy).sqrt();
        let h = width / 2.0;
        let (ux, uy) = if long > 1e-6 { (dx / long, dy / long) } else { (1.0, 0.0) };
        let turned = Affine([ux, uy, -uy, ux, a[0], a[1]]);
        let end = if round { h } else { 0.0 };
        let flat = Path::from_box(Rect { x0: -end, y0: -h, x1: long + end, y1: h }, if round { Radii::all(h) } else { Radii::NONE });
        flat.moved(&turned)
    }

    pub fn moved(&self, m: &Affine) -> Path {
        let at = |p: &[f32; 2]| m.at(*p);
        let steps = self.steps.iter().map(|s| match s {
            Step::Move(p) => Step::Move(at(p)),
            Step::Line(p) => Step::Line(at(p)),
            Step::Quad(a, p) => Step::Quad(at(a), at(p)),
            Step::Cubic(a, b, p) => Step::Cubic(at(a), at(b), at(p)),
        });
        Path { steps: steps.collect() }
    }

    /// Straight pieces after `m`. `None` if a place is no number or there are too many pieces.
    pub fn flat(&self, m: &Affine) -> Option<Flat> {
        let mut out = Flat::default();
        let mut now = [0.0f32; 2];
        let mut first = 0;
        let mut sound = true;
        let close = |out: &mut Flat, first: usize| {
            if out.points.len() > first + 2 {
                out.ends.push(out.points.len());
            } else {
                out.points.truncate(first);
            }
        };
        for step in &self.steps {
            let mut at = |p: &[f32; 2]| {
                let q = m.at(*p);
                sound &= q[0].abs() <= FAR && q[1].abs() <= FAR;
                q
            };
            match step {
                Step::Move(p) => {
                    close(&mut out, first);
                    first = out.points.len();
                    now = at(p);
                    out.points.push(now);
                }
                Step::Line(p) => {
                    now = at(p);
                    out.points.push(now);
                }
                Step::Quad(a, p) => {
                    let (a, p) = (at(a), at(p));
                    let bend = far(now, a, p);
                    let n = pieces(bend / 4.0);
                    for i in 1..n {
                        let t = i as f32 / n as f32;
                        let u = 1.0 - t;
                        out.points.push([0, 1].map(|k| u * u * now[k] + 2.0 * u * t * a[k] + t * t * p[k]));
                    }
                    out.points.push(p);
                    now = p;
                }
                Step::Cubic(a, b, p) => {
                    let (a, b, p) = (at(a), at(b), at(p));
                    let bend = far(now, a, b).max(far(a, b, p));
                    let n = pieces(bend * 0.75);
                    for i in 1..n {
                        let t = i as f32 / n as f32;
                        let u = 1.0 - t;
                        out.points.push([0, 1].map(|k| u * u * u * now[k] + 3.0 * u * u * t * a[k] + 3.0 * u * t * t * b[k] + t * t * t * p[k]));
                    }
                    out.points.push(p);
                    now = p;
                }
            }
            if !sound || out.points.len() > MOST_PIECES {
                return None;
            }
        }
        close(&mut out, first);
        Some(out)
    }

    /// Every edge moves outwards by `by`: letters made bold that have no bold of their own.
    pub fn grown(&self, by: f32) -> Path {
        let mut out = Path::default();
        let mut i = 0;
        // Which way round the outside runs, by the area of all outlines together.
        let turn = if self.area() >= 0.0 { by } else { -by };
        while i < self.steps.len() {
            let end = (i + 1..self.steps.len()).find(|&j| matches!(self.steps[j], Step::Move(_))).unwrap_or(self.steps.len());
            let part = &self.steps[i..end];
            let mut points: Vec<[f32; 2]> = Vec::new();
            for s in part {
                match s {
                    Step::Move(p) | Step::Line(p) => points.push(*p),
                    Step::Quad(a, p) => points.extend([*a, *p]),
                    Step::Cubic(a, b, p) => points.extend([*a, *b, *p]),
                }
            }
            let n = points.len();
            let same = |a: [f32; 2], b: [f32; 2]| (a[0] - b[0]).abs() < 1e-4 && (a[1] - b[1]).abs() < 1e-4;
            let way = |a: [f32; 2], b: [f32; 2]| {
                let (x, y) = (b[0] - a[0], b[1] - a[1]);
                let l = (x * x + y * y).sqrt().max(1e-6);
                [x / l, y / l]
            };
            let moved: Vec<[f32; 2]> = (0..n)
                .map(|k| {
                    let p = points[k];
                    // Points that lie on each other move together.
                    let before = (1..n).map(|d| points[(k + n - d) % n]).find(|q| !same(*q, p));
                    let next = (1..n).map(|d| points[(k + d) % n]).find(|q| !same(*q, p));
                    let (Some(a), Some(b)) = (before, next) else { return p };
                    let (u, v) = (way(a, p), way(p, b));
                    let (na, nb) = ([u[1], -u[0]], [v[1], -v[0]]);
                    let dot = na[0] * nb[0] + na[1] * nb[1];
                    // Sharp corners are not drawn out into needles.
                    let k = turn / (1.0 + dot).max(0.4);
                    [p[0] + (na[0] + nb[0]) * k, p[1] + (na[1] + nb[1]) * k]
                })
                .collect();
            let mut m = moved.into_iter();
            let mut next = || m.next().unwrap_or_default();
            for s in part {
                out.steps.push(match s {
                    Step::Move(_) => Step::Move(next()),
                    Step::Line(_) => Step::Line(next()),
                    Step::Quad(..) => Step::Quad(next(), next()),
                    Step::Cubic(..) => Step::Cubic(next(), next(), next()),
                });
            }
            i = end;
        }
        out
    }

    /// Twice the area, positive if the outside runs clockwise on the screen.
    fn area(&self) -> f32 {
        let (mut sum, mut first, mut now) = (0.0, [0.0; 2], [0.0f32; 2]);
        let cross = |a: [f32; 2], b: [f32; 2]| a[0] * b[1] - a[1] * b[0];
        for s in &self.steps {
            match s {
                Step::Move(p) => {
                    sum += cross(now, first);
                    (first, now) = (*p, *p);
                }
                Step::Line(p) | Step::Quad(_, p) | Step::Cubic(_, _, p) => {
                    sum += cross(now, *p);
                    now = *p;
                }
            }
        }
        sum + cross(now, first)
    }

    /// The outline as a line of `width`, cut into dashes of `on` and gaps of `off`, for dashed frames
    /// with round corners. `off` of 0 gives one line.
    pub fn dashes(&self, width: f32, on: f32, off: f32, round: bool) -> Path {
        let mut out = Path::default();
        let Some(flat) = self.flat(&Affine::NONE) else { return out };
        if on.is_nan() || off.is_nan() || on + off < 0.1 {
            return out;
        }
        let mut from = 0;
        for &end in &flat.ends {
            let p = &flat.points[from..end];
            from = end;
            let long: f32 = (0..p.len()).map(|i| dist(p[i], p[(i + 1) % p.len()])).sum();
            // A whole number of dashes.
            let n = (long / (on + off)).round().clamp(1.0, 10_000.0);
            let step = long / n;
            let gap = step * off / (on + off);
            let (mut left, mut is_on) = (step - gap, true);
            for i in 0..p.len() {
                let (mut a, b) = (p[i], p[(i + 1) % p.len()]);
                loop {
                    let d = dist(a, b);
                    if d <= left || left < 1e-4 && d < 1e-4 {
                        if is_on && d > 0.0 {
                            out.steps.extend(Path::stroke(a, b, width, round).steps);
                        }
                        left -= d;
                        break;
                    }
                    let t = left / d;
                    let mid = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
                    if is_on {
                        out.steps.extend(Path::stroke(a, mid, width, round).steps);
                    }
                    a = mid;
                    is_on = !is_on || gap <= 0.0;
                    left = if is_on { step - gap } else { gap }.max(1e-3);
                }
            }
        }
        out
    }
}

fn dist(a: [f32; 2], b: [f32; 2]) -> f32 {
    ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2)).sqrt()
}

/// How far a curve bends away from evenly spaced points.
fn far(a: [f32; 2], b: [f32; 2], c: [f32; 2]) -> f32 {
    ((a[0] - 2.0 * b[0] + c[0]).powi(2) + (a[1] - 2.0 * b[1] + c[1]).powi(2)).sqrt()
}

fn pieces(bend: f32) -> u32 {
    ((bend / NEAR).sqrt().ceil() as u32).clamp(1, 200)
}

/// Closed outlines of straight pieces, in points of the picture.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Flat {
    pub(crate) points: Vec<[f32; 2]>,
    /// Behind the last point of each outline.
    pub(crate) ends: Vec<usize>,
    /// Rows that are full from one side to the other: top, bottom, left, right.
    pub(crate) full: Option<[i32; 4]>,
}

impl Flat {
    pub fn bounds(&self) -> crate::geom::IRect {
        if self.points.is_empty() { Default::default() } else { Rect::around(&self.points).outer() }
    }
}
