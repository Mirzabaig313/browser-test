//! What a font says about formulas: how far parts stand from each other, and signs that grow with what they hold.
//!
//! The table `MATH` is read by hand. Every place in it is checked; what lies outside of it counts as not said.

use read_fonts::model::Font;
use read_fonts::model::glyph::outline::{DrawMemory, DrawOptions, PathSink};
use read_fonts::types::{GlyphId, Tag};
use std::collections::HashMap;
use std::rc::Rc;

/// Three shares, the lengths of the table and one more share, see `facts`.
pub const FACTS: usize = 3 + LENGTHS + 1;
const LENGTHS: usize = 51;
/// A grown sign has no more pieces than this.
pub const MOST_PIECES: usize = 256;
/// Numbers for each piece: which letter, and how high its base line lies above the foot of the sign.
pub const EACH: usize = 2;
/// A font may list 65,535 forms of a sign, and a page may ask for many signs: no more forms and different pieces than these are looked at.
const MOST_FORMS: usize = 64;
const MOST_PARTS: usize = 32;

#[derive(Clone, Copy)]
struct Table<'a>(&'a [u8]);

impl<'a> Table<'a> {
    fn two(self, at: usize) -> Option<u16> {
        self.0.get(at..at.checked_add(2)?).map(|b| u16::from_be_bytes([b[0], b[1]]))
    }

    fn signed(self, at: usize) -> Option<f32> {
        self.two(at).map(|v| f32::from(v as i16))
    }

    /// The part that begins where the two bytes at `at` say. 0 means there is none.
    fn part(self, at: usize) -> Option<Table<'a>> {
        let from = usize::from(self.two(at)?);
        if from == 0 { None } else { self.0.get(from..).map(Table) }
    }

    /// The place of a letter in a list of letters, which stands in order.
    fn place(self, letter: u16) -> Option<usize> {
        let runs = match self.two(0)? {
            1 => false,
            2 => true,
            _ => return None,
        };
        let (mut from, mut to) = (0, usize::from(self.two(2)?));
        while from < to {
            let i = usize::midpoint(from, to);
            let at = 4 + if runs { 6 * i } else { 2 * i };
            let first = self.two(at)?;
            let last = if runs { self.two(at + 2)? } else { first };
            if letter < first {
                to = i;
            } else if letter > last {
                from = i + 1;
            } else {
                return if runs { Some(usize::from(self.two(at + 4)?) + usize::from(letter - first)) } else { Some(i) };
            }
        }
        None
    }
}

/// How large letters in the first and in deeper scripts are, how tall large signs are, all lengths in the order of the table
/// in parts of the size, and how far the number of a root is raised.
pub fn facts(font: &Font, table: &[u8], to: &mut [f32]) -> Option<usize> {
    let to = to.get_mut(..FACTS)?;
    let c = Table(table).part(4)?;
    let em = f32::from(font.units_per_em().max(1));
    to[0] = c.signed(0)? / 100.0;
    to[1] = c.signed(2)? / 100.0;
    to[2] = f32::from(c.two(6)?) / em;
    for i in 0..LENGTHS {
        to[3 + i] = c.signed(8 + 4 * i)? / em;
    }
    to[3 + LENGTHS] = c.signed(8 + 4 * LENGTHS)? / 100.0;
    Some(FACTS)
}

/// The box around an outline.
#[derive(Clone, Copy)]
pub struct Ink {
    pub x0: f32,
    pub y0: f32,
    pub x1: f32,
    pub y1: f32,
}

impl Ink {
    fn take(&mut self, x: f32, y: f32) {
        self.x0 = self.x0.min(x);
        self.y0 = self.y0.min(y);
        self.x1 = self.x1.max(x);
        self.y1 = self.y1.max(y);
    }
}

impl PathSink for Ink {
    fn move_to(&mut self, x: f32, y: f32) {
        self.take(x, y);
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.take(x, y);
    }
    fn quad_to(&mut self, a: f32, b: f32, x: f32, y: f32) {
        self.take(a, b);
        self.take(x, y);
    }
    fn curve_to(&mut self, a: f32, b: f32, c: f32, d: f32, x: f32, y: f32) {
        self.take(a, b);
        self.take(c, d);
        self.take(x, y);
    }
    fn close(&mut self) {}
}

/// The box around a letter in parts of the size, y upwards. Nothing: the letter shows nothing.
pub fn ink(font: &Font, letter: u32) -> Option<Ink> {
    let mut b = Ink { x0: f32::MAX, y0: f32::MAX, x1: f32::MIN, y1: f32::MIN };
    font.outline_glyphs().get(GlyphId::new(letter))?.draw(&DrawOptions::new(), DrawMemory::default(), &mut b).ok()?;
    let em = f32::from(font.units_per_em().max(1));
    (b.x0 <= b.x1 && b.y0 <= b.y1).then_some(Ink { x0: b.x0 / em, y0: b.y0 / em, x1: b.x1 / em, y1: b.y1 / em })
}

/// A letter that a grown sign is made of.
#[derive(Clone, Copy)]
struct Form {
    letter: u32,
    ink: Option<Ink>,
    wide: f32,
}

/// One end of a piece overlaps the next one by no more than these say.
struct Piece {
    form: Form,
    begins: f32,
    ends: f32,
    long: f32,
    repeats: bool,
}

/// All that a font says about a sign that grows.
struct Sign {
    least: f32,
    widest: f32,
    forms: Vec<Form>,
    pieces: Vec<Piece>,
}

/// What has been read of a font for formulas. Each outline is measured once, however many signs and sizes a page asks for.
#[derive(Default)]
pub struct Signs {
    forms: HashMap<u32, Form>,
    signs: HashMap<u32, Option<Rc<Sign>>>,
}

impl Signs {
    fn form(&mut self, font: &Font, wide: &impl Fn(u32) -> f32, letter: u32) -> Form {
        *self.forms.entry(letter).or_insert_with(|| Form { letter, ink: ink(font, letter), wide: wide(letter) })
    }

    fn read(&mut self, font: &Font, table: &[u8], wide: &impl Fn(u32) -> f32, letter: u32) -> Option<Sign> {
        let v = Table(table).part(8)?;
        let em = f32::from(font.units_per_em().max(1));
        let i = v.part(2)?.place(u16::try_from(letter).ok()?)?;
        if i >= usize::from(v.two(6)?) {
            return None;
        }
        let form = v.part(10 + 2 * i)?;
        let mut sign = Sign { least: f32::from(v.two(0)?) / em, widest: wide(letter), forms: Vec::new(), pieces: Vec::new() };
        for k in 0..usize::from(form.two(2)?).min(MOST_FORMS) {
            let one = self.form(font, wide, u32::from(form.two(4 + 4 * k)?));
            sign.widest = sign.widest.max(one.wide);
            sign.forms.push(one);
        }
        if sign.forms.is_empty() {
            sign.forms.push(self.form(font, wide, letter));
        }
        if let Some(parts) = form.part(0) {
            for k in 0..usize::from(parts.two(4)?).min(MOST_PARTS) {
                let at = 6 + 10 * k;
                let share = |more: usize| parts.two(at + more).map(|v| f32::from(v) / em);
                let form = self.form(font, wide, u32::from(parts.two(at)?));
                sign.pieces.push(Piece { form, begins: share(2)?, ends: share(4)?, long: share(6)?, repeats: parts.two(at + 8)? & 1 != 0 });
            }
        }
        Some(sign)
    }

    /// The first form of a sign that is at least `want` tall in whole points, else one put together. Gives how many pieces, how tall it is,
    /// how wide the widest form is, and how wide this one, all lengths in parts of the size.
    pub fn grow(&mut self, font: &Font, table: &[u8], wide: impl Fn(u32) -> f32, letter: u32, want: f32, points: f32, to: &mut [u32]) -> Option<(usize, f32, f32, f32)> {
        if !self.signs.contains_key(&letter) {
            let new = self.read(font, table, &wide, letter).map(Rc::new);
            self.signs.insert(letter, new);
        }
        self.signs.get(&letter)?.as_ref()?.grow(want, points, to)
    }
}

/// How far a letter reaches above and below its line, in whole points, when its size is `points` points.
fn whole(form: &Form, points: f32) -> Option<(f32, f32)> {
    let b = form.ink?;
    Some(((b.y1 * points - 0.02).ceil() / points, (-b.y0 * points - 0.02).ceil() / points))
}

impl Sign {
    fn grow(&self, want: f32, points: f32, to: &mut [u32]) -> Option<(usize, f32, f32, f32)> {
        let mut put = |n: usize, letter: u32, y: f32| -> Option<()> {
            to.get_mut(n * EACH..n * EACH + EACH)?.copy_from_slice(&[letter, y.to_bits()]);
            Some(())
        };
        let chosen = self.forms.iter().find(|f| whole(f, points).is_some_and(|(up, down)| up + down >= want));
        let some = self.pieces.iter().filter(|p| p.repeats).count();
        let once = self.pieces.len() - some;
        if chosen.is_none() && !self.pieces.is_empty() {
            // As few repeated pieces as reach the height with the least overlap; the overlap then takes what is too much.
            let long = |repeats: bool| self.pieces.iter().filter(|p| p.repeats == repeats).map(|p| p.long).sum::<f32>();
            let (fixed, more) = (long(false), long(true));
            let size = |times: usize| {
                let count = once + some * times;
                (fixed + more * times as f32, (count - 1) as f32)
            };
            let mut times = 1;
            while some > 0 && once + some * (times + 1) <= MOST_PIECES && size(times).0 - size(times).1 * self.least < want {
                times += 1;
            }
            let (full, joints) = size(times);
            let over = if joints > 0.0 { ((full - want) / joints).max(self.least) } else { 0.0 };
            let list: Vec<&Piece> = self.pieces.iter().flat_map(|p| std::iter::repeat_n(p, if p.repeats { times } else { 1 })).collect();
            let (mut y, mut widest) = (0.0, self.widest);
            for (n, p) in list.iter().enumerate() {
                put(n, p.form.letter, y - p.form.ink.map_or(0.0, |b| b.y0))?;
                let next = list.get(n + 1).map_or(0.0, |q| q.begins);
                y += p.long - if n + 1 < list.len() { over.min(p.ends.min(next)).max(self.least) } else { 0.0 };
                widest = widest.max(p.form.wide);
            }
            return Some((list.len(), y, widest, widest));
        }
        let form = chosen.or(self.forms.last())?;
        let (up, down) = whole(form, points)?;
        put(0, form.letter, down)?;
        Some((1, up + down, self.widest, form.wide))
    }
}

/// The table of a font from its bytes.
pub fn table<'a>(font: &read_fonts::FontRef<'a>) -> Option<&'a [u8]> {
    font.table_data(Tag::new(b"MATH")).map(|d| d.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_broken_table_says_nothing() {
        let t = Table(&[0, 1, 0]);
        assert_eq!(t.two(1), Some(256));
        assert_eq!(t.two(2), None);
        assert_eq!(t.two(usize::MAX), None);
        assert!(t.part(0).is_some_and(|p| p.two(0).is_some()));
        assert!(Table(&[0, 9]).part(0).is_none());
    }

    #[test]
    fn letters_have_places() {
        let list = Table(&[0, 1, 0, 2, 0, 7, 0, 9]);
        assert_eq!((list.place(7), list.place(9), list.place(8)), (Some(0), Some(1), None));
        let runs = Table(&[0, 2, 0, 1, 0, 7, 0, 9, 0, 4]);
        assert_eq!((runs.place(7), runs.place(9), runs.place(10)), (Some(4), Some(6), None));
    }
    /// A font of a stranger that lists as many forms and pieces as it can.
    #[test]
    fn a_sign_with_too_many_forms() {
        let path = if cfg!(target_os = "linux") { "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf" } else { "/System/Library/Fonts/Supplemental/Georgia.ttf" };
        let font = Font::new(read_fonts::model::Blob::Shared(std::sync::Arc::new(std::fs::read(path).unwrap())), 0).unwrap();
        let mut t: Vec<u16> = vec![0; 5];
        t[4] = 10; // where the forms begin
        // Least overlap, the list of letters, none for signs that grow sideways, one sign, and where it stands.
        t.extend([0, 12, 0, 1, 0, 18]);
        // One letter: 36.
        t.extend([1, 1, 36]);
        // The sign: its pieces behind the forms, and 16,000 forms, none of them tall enough.
        t.extend([4 + 4 * 16_000u16, 16_000]);
        for i in 0..16_000 {
            t.extend([40 + i % 50, 0]);
        }
        t.extend([0, 0, 60_000]);
        for i in 0..60_000u16 {
            t.extend([40 + i % 50, 0, 0, 100, i % 2]);
        }
        let table: Vec<u8> = t.iter().flat_map(|v| v.to_be_bytes()).collect();
        let mut signs = Signs::default();
        let mut to = [0; MOST_PIECES * EACH];
        let sign = signs.read(&font, &table, &|_| 1.0, 36).unwrap();
        assert_eq!((sign.forms.len(), sign.pieces.len()), (MOST_FORMS, MOST_PARTS));
        for i in 0..20_000 {
            let (count, ..) = signs.grow(&font, &table, |_| 1.0, 36, 50.0 + i as f32, 16.0, &mut to).unwrap();
            assert!(count > MOST_PIECES - MOST_PARTS && count <= MOST_PIECES);
        }
        assert!(signs.forms.len() <= MOST_FORMS + MOST_PARTS);
        assert!(signs.grow(&font, &table, |_| 1.0, 37, 5.0, 16.0, &mut to).is_none());
    }
}
