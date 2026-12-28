//! How much of each point a shape covers, exactly: the area of the shape inside the point.

use crate::geom::IRect;
use crate::path::Flat;

/// Sums of areas for one piece of the picture. For every edge, each point it crosses gets the part of
/// the point to the right of the edge; summed up from the left, that is the covered area.
#[derive(Default)]
pub(crate) struct Cover {
    sums: Vec<f32>,
    /// First and last column touched in each row.
    ends: Vec<(u32, u32)>,
    area: IRect,
}

/// One row of cover.
pub(crate) enum Row<'a> {
    Empty,
    Full,
    Part(&'a [u8]),
}

impl Cover {
    fn stride(&self) -> usize {
        self.area.w() + 2
    }

    /// Sums up `flat` over `area`.
    pub fn fill(&mut self, flat: &Flat, area: IRect) {
        self.area = area;
        self.sums.clear();
        self.sums.resize(self.stride() * area.h(), 0.0);
        self.ends.clear();
        self.ends.resize(area.h(), (u32::MAX, 0));
        let mut from = 0;
        for &end in &flat.ends {
            let p = &flat.points[from..end];
            from = end;
            for i in 0..p.len() {
                self.edge(p[i], p[if i + 1 == p.len() { 0 } else { i + 1 }]);
            }
        }
    }

    fn edge(&mut self, a: [f32; 2], b: [f32; 2]) {
        let (ox, oy) = (self.area.x0 as f32, self.area.y0 as f32);
        let (a, b) = ([a[0] - ox, a[1] - oy], [b[0] - ox, b[1] - oy]);
        if a[1] == b[1] {
            return;
        }
        let (sign, a, b) = if a[1] < b[1] { (1.0, a, b) } else { (-1.0, b, a) };
        let (w, h) = (self.area.w() as f32, self.area.h() as f32);
        if b[1] <= 0.0 || a[1] >= h {
            return;
        }
        let slope = (b[0] - a[0]) / (b[1] - a[1]);
        let x_at = |y: f32| (a[0] + (y - a[1]) * slope).clamp(a[0].min(b[0]), a[0].max(b[0]));
        let (y0, y1) = (a[1].max(0.0), b[1].min(h));
        // Left of the area only the height counts, right of it nothing does.
        let mut cuts = [y0, y0, y1, y1];
        if slope != 0.0 {
            let (p, q) = (a[1] - a[0] / slope, a[1] + (w - a[0]) / slope);
            cuts[1] = p.min(q).clamp(y0, y1);
            cuts[2] = p.max(q).clamp(y0, y1);
        }
        for k in 0..3 {
            let (t, u) = (cuts[k], cuts[k + 1]);
            if u <= t {
                continue;
            }
            let mid = x_at((t + u) / 2.0);
            if mid <= 0.0 {
                self.piece(sign, [0.0, t], [0.0, u]);
            } else if mid < w {
                self.piece(sign, [x_at(t).clamp(0.0, w), t], [x_at(u).clamp(0.0, w), u]);
            }
        }
    }

    /// An edge inside the area, from its upper to its lower end.
    fn piece(&mut self, sign: f32, a: [f32; 2], b: [f32; 2]) {
        let stride = self.stride();
        let slope = (b[0] - a[0]) / (b[1] - a[1]);
        let last = self.area.h() - 1;
        let mut y = a[1];
        let mut x = a[0];
        let mut row = (y as usize).min(last);
        while y < b[1] {
            let end = if row == last { b[1] } else { b[1].min((row + 1) as f32) };
            let next = if end == b[1] { b[0] } else { a[0] + (end - a[1]) * slope };
            let tall = (end - y) * sign;
            let sums = &mut self.sums[row * stride..(row + 1) * stride];
            let (l, r) = if x < next { (x, next) } else { (next, x) };
            let (first, end_col) = ((l as usize).min(stride - 2), (r as usize).min(stride - 2));
            let ends = &mut self.ends[row];
            *ends = (ends.0.min(first as u32), ends.1.max(end_col as u32 + 1));
            if first == end_col {
                let right = tall * ((l + r) * 0.5 - first as f32);
                sums[first] += tall - right;
                sums[first + 1] += right;
            } else {
                // The piece crosses several points of the row: each gets its share.
                let share = tall / (r - l);
                for col in first..=end_col {
                    let (p, q) = (l.max(col as f32), r.min((col + 1) as f32));
                    let part = share * (q - p);
                    let right = part * ((p + q) * 0.5 - col as f32);
                    sums[col] += part - right;
                    sums[col + 1] += right;
                }
            }
            (x, y) = (next, end);
            row = (row + 1).min(last);
        }
    }

    /// The cover of row `y` of the area.
    pub fn row<'a>(&self, y: usize, out: &'a mut Vec<u8>) -> Row<'a> {
        let (first, last) = self.ends[y];
        if first == u32::MAX {
            return Row::Empty;
        }
        let w = self.area.w();
        let sums = &self.sums[y * self.stride()..][..w];
        out.clear();
        out.resize(w, 0);
        let (first, last) = (first as usize, (last as usize + 1).min(w));
        let mut sum = 0.0f32;
        for (o, s) in out[first.min(w)..last].iter_mut().zip(&sums[first.min(w)..last]) {
            sum += s;
            *o = (sum.abs().min(1.0) * 255.0 + 0.5) as u8;
        }
        // Behind the last edge nothing changes.
        let rest = (sum.abs().min(1.0) * 255.0 + 0.5) as u8;
        if rest > 0 {
            out[last..].fill(rest);
            if first == 0 && out[..last].iter().all(|v| *v == 255) && rest == 255 {
                return Row::Full;
            }
        }
        Row::Part(out)
    }
}

/// The cover of a small shape by itself, such as a letter.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Mask {
    /// Where its first point lies.
    pub left: i32,
    pub top: i32,
    pub w: u32,
    pub h: u32,
    pub data: Vec<u8>,
}

/// No mask has a longer side.
pub const MOST_MASK: usize = 4096;

impl Mask {
    /// `None` if the shape is empty or too large for a mask.
    pub fn from_flat(flat: &Flat) -> Option<Mask> {
        let area = flat.bounds();
        if area.is_empty() || area.w() > MOST_MASK || area.h() > MOST_MASK {
            return None;
        }
        let mut cover = Cover::default();
        cover.fill(flat, area);
        let mut data = Vec::with_capacity(area.w() * area.h());
        let mut row = Vec::new();
        for y in 0..area.h() {
            match cover.row(y, &mut row) {
                Row::Empty => data.resize(data.len() + area.w(), 0),
                Row::Full => data.resize(data.len() + area.w(), 255),
                Row::Part(p) => data.extend_from_slice(p),
            }
        }
        Some(Mask { left: area.x0, top: area.y0, w: area.w() as u32, h: area.h() as u32, data })
    }

    pub(crate) fn area(&self) -> IRect {
        IRect { x0: self.left, y0: self.top, x1: self.left + self.w as i32, y1: self.top + self.h as i32 }
    }
}
