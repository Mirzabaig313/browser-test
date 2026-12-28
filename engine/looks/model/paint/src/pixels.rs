//! Finished points: pictures and layers. Colours are multiplied with their cover, in the numbers of
//! sRGB, as CSS mixes them.

pub type Px = [u8; 4];

/// `a * b / 255`, rounded.
#[inline(always)]
pub(crate) fn by(a: u8, b: u8) -> u8 {
    let t = u32::from(a) * u32::from(b) + 128;
    ((t + (t >> 8)) >> 8) as u8
}

#[inline(always)]
pub(crate) fn fade(p: Px, k: u8) -> Px {
    [by(p[0], k), by(p[1], k), by(p[2], k), by(p[3], k)]
}

/// `s` over `d`.
#[inline(always)]
pub(crate) fn over(d: Px, s: Px) -> Px {
    let k = 255 - s[3];
    [0, 1, 2, 3].map(|i| s[i].saturating_add(by(d[i], k)))
}

/// A picture with its colours multiplied by their cover.
#[derive(Clone, PartialEq, Debug)]
pub struct Pixels {
    pub(crate) w: u32,
    pub(crate) h: u32,
    pub(crate) data: Vec<Px>,
    pub(crate) is_opaque: bool,
}

/// No picture has more points.
pub const MOST_POINTS: usize = 64 << 20;

impl Pixels {
    /// From ordinary RGBA bytes. `None` if their number does not fit the size.
    pub fn from_rgba(w: u32, h: u32, rgba: &[u8]) -> Option<Pixels> {
        Pixels::make(w, h, rgba, true)
    }

    /// From bytes whose colours are multiplied already, such as those of a canvas.
    pub fn from_multiplied(w: u32, h: u32, rgba: &[u8]) -> Option<Pixels> {
        Pixels::make(w, h, rgba, false)
    }

    fn make(w: u32, h: u32, rgba: &[u8], multiply: bool) -> Option<Pixels> {
        let n = (w as usize).checked_mul(h as usize)?;
        if n == 0 || n > MOST_POINTS || rgba.len() != n * 4 {
            return None;
        }
        let mut is_opaque = true;
        let data = rgba.chunks_exact(4).map(|p| {
            is_opaque &= p[3] == 255;
            // A colour is never more than its cover.
            if multiply { [by(p[0], p[3]), by(p[1], p[3]), by(p[2], p[3]), p[3]] } else { [p[0].min(p[3]), p[1].min(p[3]), p[2].min(p[3]), p[3]] }
        });
        let data = data.collect();
        Some(Pixels { w, h, data, is_opaque })
    }

    pub fn size(&self) -> (u32, u32) {
        (self.w, self.h)
    }

    /// Made smaller; each new point is the middle of the old ones it covers.
    pub fn smaller(&self, w: u32, h: u32) -> Pixels {
        let (w, h) = (w.clamp(1, self.w), h.clamp(1, self.h));
        let spans = |from: u32, to: u32| -> Vec<(usize, Vec<u32>)> {
            let k = f64::from(from) / f64::from(to);
            (0..to)
                .map(|i| {
                    let (a, b) = (f64::from(i) * k, (f64::from(i + 1) * k).min(f64::from(from)));
                    let first = a as usize;
                    let end = (b.ceil() as usize).max(first + 1);
                    let part = |c: usize| ((b.min(c as f64 + 1.0) - a.max(c as f64)).max(0.0) / k * 4096.0).round() as u32;
                    (first, (first..end.min(from as usize)).map(part).collect())
                })
                .collect()
        };
        let (across, down) = (spans(self.w, w), spans(self.h, h));
        let mut data = Vec::with_capacity(w as usize * h as usize);
        let mut sums = vec![[0u32; 4]; self.w as usize];
        for (top, parts) in &down {
            sums.fill([0; 4]);
            for (row, k) in parts.iter().enumerate() {
                let from = &self.data[(top + row) * self.w as usize..][..self.w as usize];
                for (s, p) in sums.iter_mut().zip(from) {
                    for c in 0..4 {
                        s[c] += u32::from(p[c]) * k;
                    }
                }
            }
            data.extend(across.iter().map(|(left, parts)| {
                let mut s = [0u64; 4];
                for (k, p) in parts.iter().zip(&sums[*left..]) {
                    for c in 0..4 {
                        s[c] += u64::from(p[c]) * u64::from(*k);
                    }
                }
                s.map(|v| ((v + (1 << 23)) >> 24).min(255) as u8)
            }));
        }
        Pixels { w, h, data, is_opaque: self.is_opaque }
    }
}
