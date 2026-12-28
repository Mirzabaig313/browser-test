//! Pictures: read from files, turned into what a texture wants, written as files.
use image::{ImageDecoder, ImageFormat};

type Answer<T> = Result<T, String>;

/// Points from top to bottom: red, green, blue, alpha.
#[derive(Clone, Default)]
pub struct Picture {
    pub width: u32,
    pub height: u32,
    pub data: Vec<u8>,
    /// Whether the colours are already multiplied with alpha, as in a canvas.
    pub multiplied: bool,
    /// Whether the colours are those of display-p3 and not of sRGB.
    pub p3: bool,
}

/// A picture that scripts hold, and the file it came from. The points are dropped once the graphics card has them, and made again when
/// they are needed again: three.js keeps every picture of a scene for ever, and a JPEG of 0.5 MB is 16 MB of points.
pub struct Held {
    pub picture: Picture,
    file: std::sync::Arc<Vec<u8>>,
    /// Size of the picture, also while its points are dropped.
    pub size: (u32, u32),
    used: bool,
    /// When a 2D canvas painted it last: games paint the same picture many times a second, and reading the file each time would be slow.
    painted: Option<std::time::Instant>,
}
impl Held {
    pub fn new(picture: Picture, file: Vec<u8>) -> Held {
        Held { size: (picture.width, picture.height), picture, file: std::sync::Arc::new(file), used: false, painted: None }
    }
    /// For another thread. The file is shared, the points are not.
    pub fn copy(&self) -> Held {
        Held { picture: self.picture.clone(), file: self.file.clone(), size: self.size, used: self.used, painted: None }
    }
    pub fn painted(&mut self) {
        self.painted = Some(std::time::Instant::now());
    }
    pub fn points(&mut self, most: u64) -> Answer<&Picture> {
        if self.picture.data.is_empty() && !self.file.is_empty() {
            self.picture = decode(&self.file, most)?;
        }
        self.used = !self.file.is_empty();
        Ok(&self.picture)
    }
    pub fn forget(&mut self) {
        if self.painted.is_some_and(|t| t.elapsed().as_secs() < 3) {
            return;
        }
        self.painted = None;
        if std::mem::take(&mut self.used) {
            self.picture.data = vec![];
        }
    }
    pub fn bytes(&self) -> usize {
        self.picture.data.capacity() + self.file.len()
    }
}

/// Reads a file. `most`: how many points it may have. Turned as its EXIF data says.
pub fn decode(file: &[u8], most: u64) -> Answer<Picture> {
    let format = image::guess_format(file).map_err(|e| e.to_string())?;
    if !matches!(format, ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::WebP | ImageFormat::Gif | ImageFormat::Bmp) {
        return Err(format!("{format:?} is not read here"));
    }
    let mut r = image::ImageReader::with_format(std::io::Cursor::new(file), format);
    let mut l = image::Limits::default();
    (l.max_image_width, l.max_image_height, l.max_alloc) = (Some(32768), Some(32768), Some(most.saturating_mul(8)));
    r.limits(l);
    let mut d = r.into_decoder().map_err(|e| e.to_string())?;
    let (w, h) = d.dimensions();
    if w as u64 * h as u64 > most {
        return Err("the picture is too large".into());
    }
    let turn = d.orientation().map_err(|e| e.to_string())?;
    let mut p = image::DynamicImage::from_decoder(d).map_err(|e| e.to_string())?;
    p.apply_orientation(turn);
    let p = p.into_rgba8();
    Ok(Picture { width: p.width(), height: p.height(), data: p.into_raw(), multiplied: false, p3: false })
}

fn times(c: u8, a: u8) -> u8 {
    ((c as u32 * a as u32 + 127) / 255) as u8
}
fn over(c: u8, a: u8) -> u8 {
    if a == 0 { 0 } else { ((c as u32 * 255 + a as u32 / 2) / a as u32).min(255) as u8 }
}
/// Makes the colours of `row` multiplied with alpha, or not.
fn set_multiplied(row: &mut [u8], is: bool, wanted: bool) {
    if is != wanted {
        for x in row.chunks_exact_mut(4).filter(|x| x[3] != 255) {
            let a = x[3];
            x[..3].iter_mut().for_each(|c| *c = if wanted { times(*c, a) } else { over(*c, a) });
        }
    }
}

/// Which part of a picture goes into a texture. In a texture with depth the layers lie below each other, `rows` apart.
#[derive(Clone, Copy, Debug)]
pub struct Part {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
    pub depth: u32,
    pub rows: u32,
}
impl Part {
    pub fn all(p: &Picture) -> Part {
        Part { x: 0, y: 0, width: p.width, height: p.height, depth: 1, rows: p.height }
    }
    fn fits(&self, p: &Picture) -> bool {
        let right = self.x as u64 + self.width as u64;
        let bottom = if self.depth == 0 { 0 } else { self.y as u64 + (self.depth as u64 - 1) * self.rows as u64 + self.height as u64 };
        self.rows >= self.height && right <= p.width as u64 && bottom <= p.height as u64
    }
}

/// How colours go into a texture.
#[derive(Clone, Copy, Default)]
pub struct How {
    /// Upside down.
    pub flip: bool,
    /// Multiplied with alpha.
    pub multiply: bool,
    /// In display-p3.
    pub p3: bool,
}

impl Picture {
    pub fn new(width: u32, height: u32, data: Vec<u8>, multiplied: bool) -> Answer<Picture> {
        if (width as u64 * height as u64).checked_mul(4) != Some(data.len() as u64) {
            return Err("the size of the picture does not fit its points".into());
        }
        Ok(Picture { width, height, data, multiplied, p3: false })
    }
    /// Room for a part. The size comes from the page: it is looked at before memory is asked for.
    fn room(&self, part: Part) -> Answer<Vec<u8>> {
        if !part.fits(self) {
            return Err("the picture is smaller than that".into());
        }
        Ok(Vec::with_capacity(part.width as usize * part.height as usize * part.depth as usize * 4))
    }
    /// Calls `f` with the rows of a part, colours as wanted.
    fn rows(&self, part: Part, how: How, mut f: impl FnMut(&[u8])) -> Answer<()> {
        let mut row = vec![0u8; part.width as usize * 4];
        for z in 0..part.depth {
            for y in 0..part.height {
                let y = (part.y + z * part.rows + y) as usize;
                let y = if how.flip { self.height as usize - 1 - y } else { y };
                let at = (y * self.width as usize + part.x as usize) * 4;
                let from = &self.data[at..at + row.len()];
                if how.p3 != self.p3 {
                    for (to, c) in row.chunks_exact_mut(4).zip(from.chunks_exact(4)) {
                        to.copy_from_slice(&self.moved([c[0], c[1], c[2], c[3]], how).map(|v| (v.clamp(0.0, 1.0) * 255.0 + 0.5) as u8));
                    }
                    f(&row);
                } else if how.multiply == self.multiplied {
                    f(from);
                } else {
                    row.copy_from_slice(from);
                    set_multiplied(&mut row, self.multiplied, how.multiply);
                    f(&row);
                }
            }
        }
        Ok(())
    }
    /// One point in the other space of colours. Values below 0 and above 1 are colours that the new one does not have.
    fn moved(&self, c: [u8; 4], how: How) -> [f32; 4] {
        let [r, g, b, a] = c.map(|v| v as f32 / 255.0);
        if a == 0.0 {
            return [0.0; 4];
        }
        let s = if self.multiplied { 1.0 / a } else { 1.0 };
        let [r, g, b] = other_space([r * s, g * s, b * s], how.p3);
        let s = if how.multiply { a } else { 1.0 };
        [r * s, g * s, b * s, a]
    }
    pub fn cut(&self, part: Part, how: How) -> Answer<Picture> {
        let mut data = self.room(part)?;
        self.rows(part, how, |r| data.extend_from_slice(r))?;
        Ok(Picture { width: part.width, height: part.height * part.depth, data, multiplied: how.multiply, p3: how.p3 })
    }
    /// The points as a texture of WebGL wants them, without gaps between the rows.
    pub fn convert(&self, part: Part, how: How, format: u32, kind: u32) -> Answer<Vec<u8>> {
        // Which of red, green, blue, alpha are kept.
        let keep: &[usize] = match format {
            0x1908 | 0x8D99 => &[0, 1, 2, 3], // RGBA
            0x1907 | 0x8D98 => &[0, 1, 2],
            0x8227 | 0x8228 => &[0, 1],       // RG
            0x1903 | 0x8D94 | 0x1909 => &[0], // RED, LUMINANCE
            0x190A => &[0, 3],                // LUMINANCE_ALPHA
            0x1906 => &[3],
            _ => return Err(format!("a picture as format {format:#x} is not supported")),
        };
        let mut out = self.room(part)?;
        let mut wrong = false;
        let moves = how.p3 != self.p3;
        // Numbers with a point keep what lies outside of 0 to 1.
        self.rows(part, if moves { How { flip: how.flip, multiply: self.multiplied, p3: self.p3 } } else { how }, |line| {
            if !moves && kind == 0x1401 && keep.len() == 4 {
                out.extend_from_slice(line);
                return;
            }
            for c in line.chunks_exact(4) {
                let mut c = [c[0], c[1], c[2], c[3]];
                let v = if moves { self.moved(c, how) } else { c.map(|v| v as f32 / 255.0) };
                if moves {
                    c = v.map(|v| (v.clamp(0.0, 1.0) * 255.0 + 0.5) as u8);
                }
                let bits = |v: u8, n: u32| (v >> (8 - n)) as u16;
                match kind {
                    0x1401 => keep.iter().for_each(|i| out.push(c[*i])),
                    0x1406 => keep.iter().for_each(|i| out.extend(v[*i].to_ne_bytes())),
                    0x140B | 0x8D61 => keep.iter().for_each(|i| out.extend(half(v[*i]).to_ne_bytes())),
                    0x8368 => {
                        let ten = |v: u8| v as u32 * 1023 / 255;
                        out.extend(((c[3] as u32 >> 6) << 30 | ten(c[2]) << 20 | ten(c[1]) << 10 | ten(c[0])).to_ne_bytes())
                    }
                    0x8C3B => {
                        // Without sign: 5 bits of exponent, then 6, 6 and 5 bits.
                        let f = |v: u8, n: u32| (half(v as f32 / 255.0) as u32) >> (10 - n);
                        out.extend((f(c[0], 6) | f(c[1], 6) << 11 | f(c[2], 5) << 22).to_ne_bytes());
                    }
                    0x8C3E => out.extend(shared_exponent([c[0], c[1], c[2]].map(|v| v as f32 / 255.0)).to_ne_bytes()),
                    0x8363 => out.extend((bits(c[0], 5) << 11 | bits(c[1], 6) << 5 | bits(c[2], 5)).to_ne_bytes()),
                    0x8034 => out.extend((bits(c[0], 5) << 11 | bits(c[1], 5) << 6 | bits(c[2], 5) << 1 | bits(c[3], 1)).to_ne_bytes()),
                    0x8033 => out.extend((bits(c[0], 4) << 12 | bits(c[1], 4) << 8 | bits(c[2], 4) << 4 | bits(c[3], 4)).to_ne_bytes()),
                    _ => wrong = true,
                }
            }
        })?;
        if wrong { Err(format!("a picture as type {kind:#x} is not supported")) } else { Ok(out) }
    }
    /// A file with this picture: PNG, or JPEG with a quality from 0 to 1.
    pub fn encode(&self, jpeg: Option<f64>) -> Answer<Vec<u8>> {
        let mut out = std::io::Cursor::new(vec![]);
        if let Some(q) = jpeg {
            // JPEG has no alpha: on black, as the standard says.
            let mut data = Vec::with_capacity(self.data.len() / 4 * 3);
            self.rows(Part::all(self), How { multiply: true, ..How::default() }, |r| r.chunks_exact(4).for_each(|x| data.extend_from_slice(&x[..3])))?;
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, (q * 100.0).round().clamp(1.0, 100.0) as u8)
                .encode(&data, self.width, self.height, image::ExtendedColorType::Rgb8).map_err(|e| e.to_string())?;
        } else {
            let plain;
            let data = if self.multiplied || self.p3 { plain = self.cut(Part::all(self), How::default())?; &plain.data } else { &self.data };
            image::write_buffer_with_format(&mut out, data, self.width, self.height, image::ColorType::Rgba8, ImageFormat::Png).map_err(|e| e.to_string())?;
        }
        Ok(out.into_inner())
    }
}

/// From sRGB to display-p3 or back: the same curve, other red, green and blue.
pub fn other_space(c: [f32; 3], to_p3: bool) -> [f32; 3] {
    let [r, g, b] = c.map(|v| { let a = v.abs(); (if a <= 0.04045 { a / 12.92 } else { ((a + 0.055) / 1.055).powf(2.4) }).copysign(v) });
    let n = if to_p3 {
        [0.822462 * r + 0.177538 * g, 0.033194 * r + 0.966806 * g, 0.017083 * r + 0.072397 * g + 0.910520 * b]
    } else {
        [1.224940 * r - 0.224940 * g, -0.042057 * r + 1.042057 * g, -0.019638 * r - 0.078636 * g + 1.098274 * b]
    };
    n.map(|v| { let a = v.abs(); (if a <= 0.0031308 { a * 12.92 } else { 1.055 * a.powf(1.0 / 2.4) - 0.055 }).copysign(v) })
}

/// Half precision, for values that are not large.
fn half(v: f32) -> u16 {
    let sign = if v < 0.0 { 0x8000 } else { 0 };
    let b = v.abs().to_bits();
    let e = (b >> 23) as i32 - 127 + 15;
    if e <= 0 { 0 } else { sign | ((e as u32) << 10 | (b & 0x7f_ffff) >> 13) as u16 }
}
/// Three numbers of 9 bits with one exponent of 5 bits, as OpenGL ES 3.0 describes it in 3.8.3.2.
fn shared_exponent(c: [f32; 3]) -> u32 {
    let top = c.iter().fold(0f32, |a, b| a.max(*b));
    if top <= 0.0 {
        return 0;
    }
    let mut e = (top.log2().floor() as i32).max(-16) + 16;
    let scale = |e: i32| 2f32.powi(e - 15 - 9);
    if (top / scale(e) + 0.5).floor() as u32 == 512 {
        e += 1;
    }
    let n = |v: f32| ((v / scale(e) + 0.5).floor() as u32).min(511);
    n(c[0]) | n(c[1]) << 9 | n(c[2]) << 18 | (e as u32) << 27
}

#[cfg(test)]
mod tests {
    use super::*;

    fn four() -> Picture {
        // Red, green / blue, half white
        Picture::new(2, 2, vec![255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 128], false).unwrap()
    }
    #[test]
    fn parts_and_turning() {
        let p = four();
        let one = |x, y, flip| p.cut(Part { x, y, width: 1, height: 1, depth: 1, rows: 1 }, How { flip, ..How::default() }).unwrap().data;
        assert_eq!(one(0, 0, false), [255, 0, 0, 255]);
        assert_eq!(one(0, 0, true), [0, 0, 255, 255]);
        assert_eq!(one(1, 1, true), [0, 255, 0, 255]);
        let layers = p.cut(Part { x: 0, y: 0, width: 1, height: 1, depth: 2, rows: 1 }, How::default()).unwrap();
        assert_eq!(layers.data, [255, 0, 0, 255, 0, 0, 255, 255]);
    }
    #[test]
    fn parts_outside_are_refused() {
        let p = four();
        for (x, y, width, height, depth, rows) in [(1, 0, 2, 1, 1, 1), (0, 2, 1, 1, 1, 1), (u32::MAX, 0, 1, 1, 1, 1), (0, 0, 1, 1, 3, 1), (0, 0, 1, 1, u32::MAX, u32::MAX), (0, 0, 2, 2, 1, 1)] {
            assert!(p.cut(Part { x, y, width, height, depth, rows }, How::default()).is_err());
        }
        assert!(Picture::new(1 << 31, 1 << 31, vec![], false).is_err());
    }
    #[test]
    fn alpha() {
        let m = four().cut(Part::all(&four()), How { multiply: true, ..How::default() }).unwrap();
        assert_eq!(&m.data[12..], [128, 128, 128, 128]);
        assert_eq!(m.cut(Part::all(&m), How::default()).unwrap().data, four().data);
    }
    #[test]
    fn formats() {
        let p = four();
        let get = |f, k| p.convert(Part { x: 0, y: 0, width: 1, height: 1, depth: 1, rows: 1 }, How::default(), f, k).unwrap();
        assert_eq!(get(0x1907, 0x1401), [255, 0, 0]);
        assert_eq!(get(0x1907, 0x8363), 0xF800u16.to_ne_bytes());
        assert_eq!(get(0x1908, 0x140B)[..2], 0x3C00u16.to_ne_bytes());
        // 1.0 with a shared exponent: 256 of 512, exponent 16
        assert_eq!(get(0x1907, 0x8C3E), (256u32 | 16 << 27).to_ne_bytes());
        assert!(p.convert(Part::all(&p), How::default(), 0x1902, 0x1401).is_err());
        assert!(p.convert(Part::all(&p), How::default(), 0x1908, 0x1404).is_err());
    }
    #[test]
    fn files() {
        let p = four();
        let back = decode(&p.encode(None).unwrap(), 4).unwrap();
        assert_eq!(back.data, p.data);
        assert!(decode(&p.encode(None).unwrap(), 3).is_err(), "too many points");
        assert!(decode(b"\x89PNG\r\n\x1a\nnothing", 1 << 20).is_err());
        assert!(decode(b"", 1 << 20).is_err());
        assert_eq!(decode(&p.encode(Some(0.9)).unwrap(), 4).unwrap().data.len(), 16);
    }
}
