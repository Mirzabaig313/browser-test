//! Places: boxes, moves and turns.

/// `x' = a*x + c*y + e`, `y' = b*x + d*y + f`.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Affine(pub [f32; 6]);

impl Affine {
    pub const NONE: Affine = Affine([1.0, 0.0, 0.0, 1.0, 0.0, 0.0]);

    pub fn moved(x: f32, y: f32) -> Affine {
        Affine([1.0, 0.0, 0.0, 1.0, x, y])
    }

    pub fn scale(x: f32, y: f32) -> Affine {
        Affine([x, 0.0, 0.0, y, 0.0, 0.0])
    }

    /// Clockwise on the screen.
    pub fn turn(degrees: f32) -> Affine {
        let (s, c) = match degrees.rem_euclid(360.0) {
            0.0 => (0.0, 1.0),
            90.0 => (1.0, 0.0),
            180.0 => (0.0, -1.0),
            270.0 => (-1.0, 0.0),
            d => d.to_radians().sin_cos(),
        };
        Affine([c, s, -s, c, 0.0, 0.0])
    }

    /// First `first`, then this.
    pub fn after(self, first: Affine) -> Affine {
        let (m, n) = (self.0.map(f64::from), first.0.map(f64::from));
        Affine([
            (m[0] * n[0] + m[2] * n[1]) as f32,
            (m[1] * n[0] + m[3] * n[1]) as f32,
            (m[0] * n[2] + m[2] * n[3]) as f32,
            (m[1] * n[2] + m[3] * n[3]) as f32,
            (m[0] * n[4] + m[2] * n[5] + m[4]) as f32,
            (m[1] * n[4] + m[3] * n[5] + m[5]) as f32,
        ])
    }

    pub fn at(&self, p: [f32; 2]) -> [f32; 2] {
        let m = &self.0;
        [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]]
    }

    /// The way back; `None` if this presses everything flat.
    pub fn back(&self) -> Option<Affine> {
        let m = self.0.map(f64::from);
        let d = m[0] * m[3] - m[1] * m[2];
        if !d.is_finite() || d.abs() < 1e-12 {
            return None;
        }
        let r = [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
        let r = Affine(r.map(|v| v as f32));
        r.is_sound().then_some(r)
    }

    pub fn is_sound(&self) -> bool {
        self.0.iter().all(|v| v.is_finite())
    }

    /// Boxes stay upright, and nothing is mirrored.
    pub fn is_upright(&self) -> bool {
        self.0[1] == 0.0 && self.0[2] == 0.0 && self.0[0] > 0.0 && self.0[3] > 0.0
    }

    /// How much longer things get, about.
    pub fn stretch(&self) -> f32 {
        (self.0[0] * self.0[3] - self.0[1] * self.0[2]).abs().sqrt()
    }

    /// The upright box around `r` after this.
    pub fn around(&self, r: Rect) -> Rect {
        let p = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]].map(|p| self.at(p));
        Rect::around(&p)
    }
}

#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct Rect {
    pub x0: f32,
    pub y0: f32,
    pub x1: f32,
    pub y1: f32,
}

impl Rect {
    pub fn new(x: f32, y: f32, w: f32, h: f32) -> Rect {
        Rect { x0: x, y0: y, x1: x + w.max(0.0), y1: y + h.max(0.0) }
    }

    pub fn around(points: &[[f32; 2]]) -> Rect {
        let mut r = Rect { x0: f32::MAX, y0: f32::MAX, x1: f32::MIN, y1: f32::MIN };
        for p in points {
            r = Rect { x0: r.x0.min(p[0]), y0: r.y0.min(p[1]), x1: r.x1.max(p[0]), y1: r.y1.max(p[1]) };
        }
        r
    }

    pub fn w(&self) -> f32 {
        self.x1 - self.x0
    }

    pub fn h(&self) -> f32 {
        self.y1 - self.y0
    }

    pub fn is_empty(&self) -> bool {
        // Also true when a side is not a number.
        !(self.x1 > self.x0 && self.y1 > self.y0)
    }

    pub fn grown(&self, by: f32) -> Rect {
        Rect { x0: self.x0 - by, y0: self.y0 - by, x1: self.x1 + by, y1: self.y1 + by }
    }

    /// All points this touches.
    pub fn outer(&self) -> IRect {
        if self.is_empty() {
            return IRect::default();
        }
        IRect { x0: whole(self.x0.floor()), y0: whole(self.y0.floor()), x1: whole(self.x1.ceil()), y1: whole(self.y1.ceil()) }
    }

    /// The same box in whole points, if its sides lie on them.
    pub fn whole(&self) -> Option<IRect> {
        let near = |v: f32| (v - v.round()).abs() < 1.0 / 256.0;
        (near(self.x0) && near(self.y0) && near(self.x1) && near(self.y1))
            .then(|| IRect { x0: whole(self.x0.round()), y0: whole(self.y0.round()), x1: whole(self.x1.round()), y1: whole(self.y1.round()) })
    }
}

/// Far outside any picture, and far from the end of the numbers.
pub(crate) const FAR: f32 = 1e8;

fn whole(v: f32) -> i32 {
    v.clamp(-FAR, FAR) as i32
}

/// Whole points; the right and lower sides are outside.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub struct IRect {
    pub x0: i32,
    pub y0: i32,
    pub x1: i32,
    pub y1: i32,
}

impl IRect {
    pub fn meet(self, o: IRect) -> IRect {
        let r = IRect { x0: self.x0.max(o.x0), y0: self.y0.max(o.y0), x1: self.x1.min(o.x1), y1: self.y1.min(o.y1) };
        if r.is_empty() { IRect::default() } else { r }
    }

    pub fn join(self, o: IRect) -> IRect {
        match (self.is_empty(), o.is_empty()) {
            (true, _) => o,
            (_, true) => self,
            _ => IRect { x0: self.x0.min(o.x0), y0: self.y0.min(o.y0), x1: self.x1.max(o.x1), y1: self.y1.max(o.y1) },
        }
    }

    pub fn grown(self, by: i32) -> IRect {
        IRect { x0: self.x0 - by, y0: self.y0 - by, x1: self.x1 + by, y1: self.y1 + by }
    }

    pub fn is_empty(&self) -> bool {
        self.x1 <= self.x0 || self.y1 <= self.y0
    }

    pub fn holds(&self, o: IRect) -> bool {
        self.x0 <= o.x0 && self.y0 <= o.y0 && self.x1 >= o.x1 && self.y1 >= o.y1
    }

    pub fn w(&self) -> usize {
        (self.x1 - self.x0).max(0) as usize
    }

    pub fn h(&self) -> usize {
        (self.y1 - self.y0).max(0) as usize
    }
}
