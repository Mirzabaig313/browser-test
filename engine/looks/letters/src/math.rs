//! What a font says about formulas: how far parts stand from each other, and signs that grow with what they hold.
//!
//! The table `MATH` is read by hand. Every place in it is checked; what lies outside of it counts as not said.

use read_fonts::model::Font;
use read_fonts::model::glyph::outline::{DrawMemory, DrawOptions, PathSink};
use read_fonts::types::{GlyphId, Tag};

/// Three shares, the lengths of the table and one more share, see `facts`.
pub const FACTS: usize = 3 + LENGTHS + 1;
const LENGTHS: usize = 51;
/// A grown sign has no more pieces than this.
pub const MOST_PIECES: usize = 256;
/// Numbers for each piece: which letter, and how high its base line lies above the foot of the sign.
pub const EACH: usize = 2;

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

    /// The place of a letter in a list of letters.
    fn place(self, letter: u16) -> Option<usize> {
        let count = usize::from(self.two(2)?);
        match self.two(0)? {
            1 => (0..count).find(|i| self.two(4 + 2 * i) == Some(letter)),
            2 => (0..count).find_map(|i| {
                let at = 4 + 6 * i;
                let (first, last) = (self.two(at)?, self.two(at + 2)?);
                (first <= letter && letter <= last).then(|| self.two(at + 4).map(|n| usize::from(n) + usize::from(letter - first)))?
            }),
            _ => None,
        }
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

/// One end of a piece overlaps the next one by no more than these say.
struct Piece {
    letter: u32,
    begins: f32,
    ends: f32,
    long: f32,
    repeats: bool,
}

/// How far a letter reaches above and below its line, in whole points, when its size is `points` points.
fn whole(font: &Font, letter: u32, points: f32) -> Option<(f32, f32)> {
    let b = ink(font, letter)?;
    Some(((b.y1 * points - 0.02).ceil() / points, (-b.y0 * points - 0.02).ceil() / points))
}

/// The first form of a sign that is at least `want` tall in whole points, else one put together. Gives how many pieces, how tall it is,
/// how wide the widest form is, and how wide this one, all lengths in parts of the size.
pub fn grow(font: &Font, table: &[u8], wide: impl Fn(u32) -> f32, letter: u32, want: f32, points: f32, to: &mut [u32]) -> Option<(usize, f32, f32, f32)> {
    let v = Table(table).part(8)?;
    let em = f32::from(font.units_per_em().max(1));
    let least = f32::from(v.two(0)?) / em;
    let i = v.part(2)?.place(u16::try_from(letter).ok()?)?;
    if i >= usize::from(v.two(6)?) {
        return None;
    }
    let form = v.part(10 + 2 * i)?;
    let mut widest = wide(letter);
    let mut chosen = None;
    let mut last = letter;
    for k in 0..usize::from(form.two(2)?) {
        last = u32::from(form.two(4 + 4 * k)?);
        widest = widest.max(wide(last));
        if chosen.is_none() && whole(font, last, points).is_some_and(|(up, down)| up + down >= want) {
            chosen = Some(last);
        }
    }
    let mut put = |n: usize, letter: u32, y: f32| -> Option<()> {
        to.get_mut(n * EACH..n * EACH + EACH)?.copy_from_slice(&[letter, y.to_bits()]);
        Some(())
    };
    if let (None, Some(parts)) = (chosen, form.part(0)) {
        let mut all = Vec::new();
        for k in 0..usize::from(parts.two(4)?).min(MOST_PIECES) {
            let at = 6 + 10 * k;
            let share = |more: usize| parts.two(at + more).map(|v| f32::from(v) / em);
            all.push(Piece { letter: u32::from(parts.two(at)?), begins: share(2)?, ends: share(4)?, long: share(6)?, repeats: parts.two(at + 8)? & 1 != 0 });
        }
        let some = all.iter().filter(|p| p.repeats).count();
        // As few repeated pieces as reach the height with the least overlap; the overlap then takes what is too much.
        for times in 1..=MOST_PIECES {
            let list: Vec<&Piece> = all.iter().flat_map(|p| std::iter::repeat_n(p, if p.repeats { times } else { 1 })).collect();
            if list.is_empty() || list.len() > MOST_PIECES {
                break;
            }
            let full: f32 = list.iter().map(|p| p.long).sum();
            let joints = (list.len() - 1) as f32;
            if full - joints * least < want && some > 0 && list.len() + some <= MOST_PIECES {
                continue;
            }
            let over = if joints > 0.0 { ((full - want) / joints).max(least) } else { 0.0 };
            let mut y = 0.0;
            for (n, p) in list.iter().enumerate() {
                put(n, p.letter, y - ink(font, p.letter).map_or(0.0, |b| b.y0))?;
                let next = list.get(n + 1).map_or(0.0, |q| q.begins);
                y += p.long - if n + 1 < list.len() { over.min(p.ends.min(next)).max(least) } else { 0.0 };
                widest = widest.max(wide(p.letter));
            }
            return Some((list.len(), y, widest, widest));
        }
    }
    let letter = chosen.unwrap_or(last);
    let (up, down) = whole(font, letter, points)?;
    put(0, letter, down)?;
    Some((1, up + down, widest, wide(letter)))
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
}
