//! Pictures from strangers: PNG, JPEG, WebP and GIF, made as small as they are drawn while they are read.
//!
//! Of moving pictures only the first one is read.

use std::io::{BufRead, Cursor, Read, Seek, SeekFrom};
use std::time::{Duration, Instant};

/// Wider or higher pictures are not read.
const MOST_SIDE: u32 = 32_767;
/// Points of a picture that is read row by row, so that only its small copy is in memory.
const MOST_ROWS: u64 = 200_000_000;
/// Points of a picture that must be in memory as a whole.
const MOST_WHOLE: u64 = 40_000_000;
/// Memory that a decoder may ask for.
const MOST_BYTES: usize = 200 << 20;
/// No picture may take longer.
const MOST_TIME: Duration = Duration::from_secs(3);

pub struct Size {
    pub kind: u32,
    pub w: u32,
    pub h: u32,
}

/// The bytes of a picture. They come to an end when the time is over.
struct Bytes<'a> {
    all: Cursor<&'a [u8]>,
    end: Instant,
}

impl<'a> Bytes<'a> {
    fn new(data: &'a [u8], end: Instant) -> Self {
        Bytes { all: Cursor::new(data), end }
    }
    fn check(&self) -> std::io::Result<()> {
        if Instant::now() > self.end { Err(std::io::ErrorKind::TimedOut.into()) } else { Ok(()) }
    }
}

impl Read for Bytes<'_> {
    fn read(&mut self, to: &mut [u8]) -> std::io::Result<usize> {
        self.check()?;
        self.all.read(to)
    }
}

impl BufRead for Bytes<'_> {
    fn fill_buf(&mut self) -> std::io::Result<&[u8]> {
        self.check()?;
        // Not all at once, so that the time is looked at again.
        let rest = self.all.fill_buf()?;
        Ok(&rest[..rest.len().min(65_536)])
    }
    fn consume(&mut self, n: usize) {
        self.all.consume(n);
    }
}

impl Seek for Bytes<'_> {
    fn seek(&mut self, to: SeekFrom) -> std::io::Result<u64> {
        self.all.seek(to)
    }
}

/// A picture made smaller row by row: each point is the mean of the area it covers.
pub struct Shrink<'a> {
    from: (usize, usize),
    w: usize,
    h: usize,
    y: usize,
    line: Vec<[f32; 4]>,
    sum: Vec<[f32; 4]>,
    to: &'a mut [u32],
    opaque: bool,
}

fn pack(c: [f32; 4]) -> u32 {
    let part = |v: f32| (v + 0.5) as u32;
    let a = part(c[3]).min(255);
    part(c[0]).min(a) | part(c[1]).min(a) << 8 | part(c[2]).min(a) << 16 | a << 24
}

/// Where a point of the large picture lies in the small one: the first point it touches, how much of it lies there, and how much in the next.
fn share(i: usize, from: usize, to: usize) -> (usize, f32, f32) {
    let (a, b) = (i as u64 * to as u64, (i as u64 + 1) * to as u64);
    let at = a / from as u64;
    let edge = (at + 1) * from as u64;
    if b <= edge { (at as usize, (b - a) as f32 / from as f32, 0.0) } else { (at as usize, (edge - a) as f32 / from as f32, (b - edge) as f32 / from as f32) }
}

impl<'a> Shrink<'a> {
    pub fn new(from_w: u32, from_h: u32, w: u32, h: u32, to: &'a mut [u32]) -> Option<Self> {
        let (fw, fh, w, h) = (from_w as usize, from_h as usize, w as usize, h as usize);
        if w == 0 || h == 0 || w > fw || h > fh || fw > MOST_SIDE as usize || fh > MOST_SIDE as usize || to.len() != w * h {
            return None;
        }
        to.fill(0);
        Some(Shrink { from: (fw, fh), w, h, y: 0, line: vec![[0.0; 4]; w], sum: vec![[0.0; 4]; w], to, opaque: true })
    }

    /// The next row, colours multiplied by their cover.
    pub fn row(&mut self, points: impl Iterator<Item = [u8; 4]>) {
        if self.y >= self.from.1 {
            return;
        }
        let (fw, fh) = self.from;
        if self.w == fw && self.h == fh {
            for (t, p) in self.to[self.y * fw..(self.y + 1) * fw].iter_mut().zip(points) {
                self.opaque &= p[3] == 255;
                *t = u32::from_le_bytes(p);
            }
            self.y += 1;
            return;
        }
        self.line.fill([0.0; 4]);
        for (i, p) in points.take(fw).enumerate() {
            self.opaque &= p[3] == 255;
            let (at, one, two) = share(i, fw, self.w);
            for c in 0..4 {
                self.line[at][c] += f32::from(p[c]) * one;
            }
            if two > 0.0 {
                for c in 0..4 {
                    self.line[at + 1][c] += f32::from(p[c]) * two;
                }
            }
        }
        let (at, one, two) = share(self.y, fh, self.h);
        for (s, l) in self.sum.iter_mut().zip(&self.line) {
            for c in 0..4 {
                s[c] += l[c] * one;
            }
        }
        self.y += 1;
        // This row ends one of the small picture.
        if share(self.y, fh, self.h).0 != at {
            for ((t, s), l) in self.to[at * self.w..(at + 1) * self.w].iter_mut().zip(&mut self.sum).zip(&self.line) {
                *t = pack(*s);
                *s = l.map(|v| v * two);
            }
        }
    }

    /// None: not one row came. Else whether nothing shines through.
    pub fn done(self) -> Option<bool> {
        (self.y > 0).then_some(self.opaque && self.y == self.from.1)
    }
}

/// A colour times its cover.
fn times([r, g, b, a]: [u8; 4]) -> [u8; 4] {
    let m = |v: u8| ((u32::from(v) * u32::from(a) + 127) / 255) as u8;
    if a == 255 { [r, g, b, a] } else { [m(r), m(g), m(b), a] }
}

/// The points of a row with 1 to 4 parts for each: grey, grey and cover, colour, colour and cover.
fn points(row: &[u8], parts: usize) -> impl Iterator<Item = [u8; 4]> {
    row.chunks_exact(parts.max(1)).map(move |c| match *c {
        [v] => [v, v, v, 255],
        [v, a] => times([v, v, v, a]),
        [r, g, b] => [r, g, b, 255],
        [r, g, b, a] => times([r, g, b, a]),
        _ => [0; 4],
    })
}

fn kind(data: &[u8]) -> u32 {
    match data {
        [0x89, b'P', b'N', b'G', ..] => 1,
        [0xff, 0xd8, 0xff, ..] => 2,
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => 3,
        [b'G', b'I', b'F', b'8', ..] => 4,
        [_, _, _, _, b'f', b't', b'y', b'p', b'a', b'v', b'i', b'f' | b's', ..] => SIZE_ONLY,
        _ => 0,
    }
}

/// AVIF: only its size is read, so that a page keeps its shape. It is not drawn.
const SIZE_ONLY: u32 = 5;

/// The size of an AVIF picture: the largest that its head names. A head is short, so only its first bytes are looked at.
fn avif_size(data: &[u8]) -> Option<(u32, u32)> {
    let head = data.get(..data.len().min(16384))?;
    let number = |b: &[u8]| Some(u32::from_be_bytes(b.try_into().ok()?));
    head.windows(16).filter(|w| w.starts_with(b"ispe")).filter_map(|w| Some((number(&w[8..12])?, number(&w[12..16])?))).max_by_key(|(w, h)| u64::from(*w) * u64::from(*h))
}

/// The size of a picture as it is shown, from its first bytes.
pub fn size(data: &[u8]) -> Option<Size> {
    let end = Instant::now() + MOST_TIME;
    let kind = kind(data);
    let (w, h) = match kind {
        #[cfg(feature = "png")]
        1 => png_reader(data, end)?.info().size(),
        #[cfg(feature = "jpeg")]
        2 => {
            let mut d = jpeg_decoder::Decoder::new(Bytes::new(data, end));
            d.read_info().ok()?;
            let i = d.info()?;
            let (w, h) = (u32::from(i.width), u32::from(i.height));
            if turn(d.exif_data()) > 4 { (h, w) } else { (w, h) }
        }
        #[cfg(feature = "webp")]
        3 => image_webp::WebPDecoder::new(Bytes::new(data, end)).ok()?.dimensions(),
        #[cfg(feature = "gif")]
        4 => {
            let d = gif::DecodeOptions::new().read_info(Bytes::new(data, end)).ok()?;
            (u32::from(d.width()), u32::from(d.height()))
        }
        SIZE_ONLY => avif_size(data)?,
        _ => return None,
    };
    (w > 0 && h > 0 && w <= MOST_SIDE && h <= MOST_SIDE && u64::from(w) * u64::from(h) <= MOST_ROWS).then_some(Size { kind, w, h })
}

/// Draws the picture with `w` times `h` points. Some(true): nothing shines through.
pub fn draw(data: &[u8], w: u32, h: u32, to: &mut [u32]) -> Option<bool> {
    let s = size(data)?;
    if w == 0 || h == 0 || w > s.w || h > s.h || to.len() as u64 != u64::from(w) * u64::from(h) {
        return None;
    }
    let end = Instant::now() + MOST_TIME;
    match s.kind {
        #[cfg(feature = "png")]
        1 => png(data, end, &s, w, h, to),
        #[cfg(feature = "jpeg")]
        2 => jpeg(data, end, w, h, to),
        #[cfg(feature = "webp")]
        3 => webp(data, end, &s, w, h, to),
        #[cfg(feature = "gif")]
        4 => gif(data, end, &s, w, h, to),
        _ => None,
    }
}

fn is_small(w: u32, h: u32) -> bool {
    u64::from(w) * u64::from(h) <= MOST_WHOLE
}

#[cfg(feature = "png")]
fn png_reader(data: &[u8], end: Instant) -> Option<png::Reader<Bytes<'_>>> {
    let mut d = png::Decoder::new_with_limits(Bytes::new(data, end), png::Limits { bytes: MOST_BYTES });
    d.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
    d.set_ignore_text_chunk(true);
    d.read_info().ok()
}

#[cfg(feature = "png")]
fn png(data: &[u8], end: Instant, s: &Size, w: u32, h: u32, to: &mut [u32]) -> Option<bool> {
    let mut r = png_reader(data, end)?;
    let parts = r.output_color_type().0.samples();
    let mut shrink = Shrink::new(s.w, s.h, w, h, to)?;
    if r.info().interlaced {
        if !is_small(s.w, s.h) {
            return None;
        }
        let mut all = vec![0; r.output_buffer_size()?];
        // What came before a fault is shown.
        let _ = r.next_frame(&mut all);
        for row in all.chunks_exact(s.w as usize * parts) {
            shrink.row(points(row, parts));
        }
        return shrink.done();
    }
    while let Ok(Some(row)) = r.next_row() {
        if Instant::now() > end {
            break;
        }
        shrink.row(points(row.data(), parts));
    }
    shrink.done()
}

/// How a photo is turned, 1 to 8 as cameras write it.
#[cfg(feature = "jpeg")]
fn turn(exif: Option<&[u8]>) -> u16 {
    let find = || {
        let d = exif?;
        let big = d.get(..2)? == b"MM";
        let two = |at: usize| d.get(at..at + 2).map(|b| if big { u16::from_be_bytes([b[0], b[1]]) } else { u16::from_le_bytes([b[0], b[1]]) });
        let four = |at: usize| Some(if big { u32::from(two(at)?) << 16 | u32::from(two(at + 2)?) } else { u32::from(two(at + 2)?) << 16 | u32::from(two(at)?) });
        let first = usize::try_from(four(4)?).ok().filter(|f| *f < d.len())?;
        (0..usize::from(two(first)?)).map(|i| first + 2 + 12 * i).find(|at| two(*at) == Some(0x112)).and_then(|at| two(at + 8))
    };
    find().filter(|t| (1..=8).contains(t)).unwrap_or(1)
}

#[cfg(feature = "jpeg")]
fn jpeg(data: &[u8], end: Instant, w: u32, h: u32, to: &mut [u32]) -> Option<bool> {
    let mut d = jpeg_decoder::Decoder::new(Bytes::new(data, end));
    d.set_max_decoding_buffer_size(MOST_BYTES);
    d.read_info().ok()?;
    let turn = turn(d.exif_data());
    let (w, h) = if turn > 4 { (h, w) } else { (w, h) };
    // It is read at a half, a quarter or an eighth where that is still large enough.
    let (fw, fh) = d.scale(u16::try_from(w).ok()?, u16::try_from(h).ok()?).ok()?;
    if !is_small(u32::from(fw), u32::from(fh)) {
        return None;
    }
    let all = d.decode().ok()?;
    let mut plain = if turn > 1 { vec![0; to.len()] } else { Vec::new() };
    let mut shrink = Shrink::new(u32::from(fw), u32::from(fh), w, h, if turn > 1 { &mut plain } else { &mut *to })?;
    let wide = usize::from(fw);
    match d.info()?.pixel_format {
        jpeg_decoder::PixelFormat::L8 => all.chunks_exact(wide).for_each(|r| shrink.row(points(r, 1))),
        jpeg_decoder::PixelFormat::RGB24 => all.chunks_exact(wide * 3).for_each(|r| shrink.row(points(r, 3))),
        jpeg_decoder::PixelFormat::L16 => all.chunks_exact(wide * 2).for_each(|r| shrink.row(r.chunks_exact(2).map(|c| { let v = u16::from_ne_bytes([c[0], c[1]]).to_be_bytes()[0]; [v, v, v, 255] }))),
        jpeg_decoder::PixelFormat::CMYK32 => all.chunks_exact(wide * 4).for_each(|r| {
            shrink.row(r.chunks_exact(4).map(|c| {
                let m = |v: u8| ((255 - u32::from(v)) * (255 - u32::from(c[3])) / 255) as u8;
                [m(c[0]), m(c[1]), m(c[2]), 255]
            }));
        }),
    }
    let opaque = shrink.done()?;
    if turn > 1 {
        let (w, h) = (w as usize, h as usize);
        for y in 0..h {
            for x in 0..w {
                let (r, b) = (w - 1 - x, h - 1 - y);
                let at = match turn {
                    2 => y * w + r,
                    3 => b * w + r,
                    4 => b * w + x,
                    5 => x * h + y,
                    6 => x * h + b,
                    7 => r * h + b,
                    _ => r * h + y,
                };
                to[at] = plain[y * w + x];
            }
        }
    }
    Some(opaque)
}

#[cfg(feature = "webp")]
fn webp(data: &[u8], end: Instant, s: &Size, w: u32, h: u32, to: &mut [u32]) -> Option<bool> {
    if !is_small(s.w, s.h) {
        return None;
    }
    let mut d = image_webp::WebPDecoder::new(Bytes::new(data, end)).ok()?;
    d.set_memory_limit(MOST_BYTES);
    let parts = if d.has_alpha() { 4 } else { 3 };
    let mut all = vec![0; d.output_buffer_size()?];
    if d.is_animated() { d.read_frame(&mut all).map(|_| ()) } else { d.read_image(&mut all) }.ok()?;
    let mut shrink = Shrink::new(s.w, s.h, w, h, to)?;
    for row in all.chunks_exact(s.w as usize * parts) {
        shrink.row(points(row, parts));
    }
    shrink.done()
}

#[cfg(feature = "gif")]
fn gif(data: &[u8], end: Instant, s: &Size, w: u32, h: u32, to: &mut [u32]) -> Option<bool> {
    if !is_small(s.w, s.h) {
        return None;
    }
    let mut o = gif::DecodeOptions::new();
    o.set_color_output(gif::ColorOutput::RGBA);
    o.set_memory_limit(gif::MemoryLimit::Bytes(std::num::NonZeroU64::new(MOST_BYTES as u64)?));
    let mut d = o.read_info(Bytes::new(data, end)).ok()?;
    let f = d.read_next_frame().ok()??;
    let (left, top, fw, fh) = (usize::from(f.left), usize::from(f.top), usize::from(f.width), usize::from(f.height));
    let mut shrink = Shrink::new(s.w, s.h, w, h, to)?;
    // The first picture may cover only a part.
    for y in 0..s.h as usize {
        let row = if y >= top && y < top + fh { f.buffer.get((y - top) * fw * 4..(y - top + 1) * fw * 4) } else { None }.unwrap_or(&[]);
        shrink.row((0..s.w as usize).map(|x| {
            let at = x.wrapping_sub(left).wrapping_mul(4);
            if x < left { [0; 4] } else { row.get(at..at + 4).map_or([0; 4], |c| times([c[0], c[1], c[2], c[3]])) }
        }));
    }
    shrink.done()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Pictures that a test may take: a folder, named from outside.
    fn some() -> Vec<Vec<u8>> {
        let Some(dir) = std::env::var_os("PICTURES") else { return Vec::new() };
        let mut all: Vec<_> = std::fs::read_dir(dir).unwrap().filter_map(|f| f.ok()?.path().into()).collect();
        all.sort();
        all.iter().filter_map(|p| std::fs::read(p).ok()).collect()
    }

    #[test]
    fn means() {
        let mut to = [0; 2];
        let mut s = Shrink::new(3, 2, 2, 1, &mut to).unwrap();
        s.row([[0, 0, 0, 255], [90, 0, 0, 255], [30, 0, 0, 255]].into_iter());
        s.row([[0, 0, 0, 255], [90, 0, 0, 255], [30, 0, 0, 255]].into_iter());
        assert_eq!(s.done(), Some(true));
        assert_eq!((to[0] & 255, to[1] & 255), (30, 50));
        assert_eq!(to[0] >> 24, 255);
    }

    #[test]
    fn no_picture() {
        assert!(size(b"").is_none() && size(b"<svg>").is_none() && size(b"\x89PNG\r\n\x1a\n").is_none());
        assert!(draw(b"GIF89a", 1, 1, &mut [0]).is_none());
    }

    /// Damaged pictures give nothing or something, but no fault, and they end in time.
    #[test]
    fn damaged() {
        let mut dice = 9u64;
        let mut next = |n: usize| { dice = dice.wrapping_mul(0x5851_f42d_4c95_7f2d).wrapping_add(11); (dice >> 30) as usize % n.max(1) };
        for whole in some().iter().filter(|p| p.len() < 60_000) {
            for round in 0..12 {
                let mut bad = whole.clone();
                for _ in 0..1 + round * 2 {
                    let area = if round % 2 == 0 { bad.len().min(300) } else { bad.len() };
                    let at = next(area);
                    bad[at] = next(256) as u8;
                }
                if round % 4 == 3 {
                    bad.truncate(next(whole.len()));
                }
                let begin = Instant::now();
                if let Some(s) = size(&bad) {
                    let (w, h) = (s.w.min(50), s.h.min(40));
                    draw(&bad, w, h, &mut vec![0; (w * h) as usize]);
                }
                assert!(begin.elapsed() < MOST_TIME * 2);
            }
        }
    }
}
