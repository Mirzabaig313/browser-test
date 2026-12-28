//! Reads fonts and pictures, behind a few C functions. This is in Rust because both come from strangers.
//!
//! It decides nothing about how a page looks: it says what is in a font, puts the letters of one word in one
//! font beside each other, and gives their outlines, all as numbers.
//!
//! The caller never gets a pointer. A font has a number, and a wrong or old number finds nothing.
//! Memory of the caller is read or written only while a function runs.

mod math;
mod parts;
mod pictures;

use std::cell::RefCell;
use std::collections::HashMap;
use std::path::Path;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::{Arc, OnceLock};

use read_fonts::model::glyph::bitmap::{Origin, Pixels};
use read_fonts::model::glyph::color::{Brush, Color, ColorStop, CompositeMode, Extend, PaintSink};
use read_fonts::model::glyph::outline::{DrawMemory, DrawOptions, PathSink};
use read_fonts::model::{Blob, Font, Source};
use read_fonts::types::{BoundingBox, GlyphId, Matrix, Tag};
use read_fonts::{FontRef, TableProvider};

/// A packed font may not grow larger than this.
const MOST_BYTES: usize = 64 << 20;
/// Longer pieces of text are not one word.
const MOST_TEXT: usize = 1 << 16;
/// Kept versions of one font, by weight and size.
const MOST_KEPT: usize = 64;

struct Open {
    font: Font,
    /// Which font of its file it is.
    index: u32,
    facts: [f32; FACTS],
    has_weight: bool,
    has_size: bool,
    /// Axes that the page sets itself. They win over weight and size.
    own: Vec<(Tag, f32)>,
    /// The font at a weight and, if its letters change with the size, at a size.
    at: HashMap<(u32, u32), Font>,
    /// Signs of formulas that grow.
    signs: math::Signs,
}

#[derive(Default)]
struct Shelf {
    last: u32,
    open: HashMap<u32, Open>,
    /// Fonts of the system are opened once and stay: every page uses the same few.
    files: HashMap<(String, u32), u32>,
    buffer: Option<harfrust::Buffer>,
    parts: parts::Parts,
}

thread_local! {
    static SHELF: RefCell<Shelf> = RefCell::default();
}

/// Runs `f` with the fonts. A panic must not run into Blood: it becomes `otherwise`.
fn with<T: Copy>(otherwise: T, f: impl FnOnce(&mut Shelf) -> Option<T>) -> T {
    catch_unwind(AssertUnwindSafe(|| SHELF.with(|s| s.try_borrow_mut().ok().and_then(|mut s| f(&mut s))))).ok().flatten().unwrap_or(otherwise)
}

/// Bytes of the caller.
///
/// # Safety
/// `at` must be null or point to `len` bytes that stay readable and unchanged for `'a`.
unsafe fn bytes<'a>(at: *const u8, len: usize) -> Option<&'a [u8]> {
    if len == 0 {
        return Some(&[]);
    }
    if at.is_null() || len > isize::MAX as usize {
        return None;
    }
    // SAFETY: not null and not too long, as just checked; the caller vouches for the rest.
    Some(unsafe { std::slice::from_raw_parts(at, len) })
}

/// Numbers of the caller.
///
/// # Safety
/// `at` must be null or point to `len` numbers that nobody changes for `'a`.
unsafe fn numbers<'a>(at: *const u32, len: usize) -> Option<&'a [u32]> {
    if len == 0 {
        return Some(&[]);
    }
    if at.is_null() || !at.is_aligned() || len > isize::MAX as usize / 4 {
        return None;
    }
    // SAFETY: not null, aligned and not too long, as just checked; the caller vouches for the rest.
    Some(unsafe { std::slice::from_raw_parts(at, len) })
}

/// Room of the caller for numbers.
///
/// # Safety
/// `at` must be null or point to `len` numbers that nobody else uses for `'a`.
unsafe fn room<'a, T>(at: *mut T, len: usize) -> Option<&'a mut [T]> {
    if len == 0 {
        return Some(&mut []);
    }
    if at.is_null() || !at.is_aligned() || len > isize::MAX as usize / size_of::<T>() {
        return None;
    }
    // SAFETY: not null, aligned and not too long, as just checked; the caller vouches for the rest.
    Some(unsafe { std::slice::from_raw_parts_mut(at, len) })
}

/// Weight, slanted, narrow, weight can change, size can change, up, down, gap, height of x, height of capitals: the last five in parts of the size; then 1 if its letters are pictures, 2 if they have several colours; then the width of a common letter and of all letters laid over each other; last whether it has small capitals of its own.
const FACTS: usize = 14;

fn facts(data: &[u8], index: u32) -> Option<[f32; FACTS]> {
    let font = FontRef::from_index(data, index).ok()?;
    let head = font.head().ok()?;
    let em = f32::from(head.units_per_em()).max(1.0);
    let hhea = font.hhea().ok()?;
    let bits = head.mac_style().bits();
    let os2 = font.os2().ok();
    let (mut a, mut d) = (f32::from(hhea.ascender().to_i16()), -f32::from(hhea.descender().to_i16()));
    let mut gap = f32::from(hhea.line_gap().to_i16());
    // The other heights count where the font wishes it, but on macOS only for fonts with the table `STAT`.
    let asks = |wish: bool| wish && (cfg!(target_os = "linux") || font.table_data(Tag::new(b"STAT")).is_some());
    if let Some(o) = &os2
        && (asks(o.fs_selection().bits() & (1 << 7) != 0) || (a == 0.0 && d == 0.0))
    {
        (a, d) = (f32::from(o.s_typo_ascender()), -f32::from(o.s_typo_descender()));
        gap = f32::from(o.s_typo_line_gap());
    }
    let said = os2.as_ref().map_or(400, |o| o.us_weight_class());
    let said = if said < 10 { said * 100 } else { said };
    let weight = if bits & 1 != 0 { said.max(700) } else { said };
    let slanted = bits & 2 != 0 || os2.as_ref().is_some_and(|o| o.fs_selection().bits() & 0x201 != 0);
    let narrow = os2.as_ref().is_some_and(|o| o.us_width_class() != 5 && o.us_width_class() != 0);
    let x = os2.as_ref().and_then(|o| o.sx_height()).map_or(0.5 * em, f32::from);
    let cap = os2.as_ref().and_then(|o| o.s_cap_height()).map_or(0.7 * em, f32::from);
    // The table `trak` sets letters wider or closer by their size.
    let sets = font.table_data(Tag::new(b"trak")).is_some();
    let has = |tag: &[u8; 4]| font.table_data(Tag::new(tag)).is_some();
    let colors = if has(b"sbix") || has(b"CBDT") { 1.0 } else if has(b"COLR") && has(b"CPAL") { 2.0 } else { 0.0 };
    let yes = |b: bool| if b { 1.0 } else { 0.0 };
    let common = os2.as_ref().map_or(0.0, |o| f32::from(o.x_avg_char_width()));
    let widest = f32::from(head.x_max()) - f32::from(head.x_min());
    Some([f32::from(weight), yes(slanted), yes(narrow), 0.0, yes(sets), a / em, d / em, gap.max(0.0) / em, if x > 0.0 { x / em } else { 0.5 }, if cap > 0.0 { cap / em } else { 0.7 }, colors, common.max(0.0) / em, widest.max(0.0) / em, yes(font.table_data(Tag::new(b"GSUB")).is_some_and(|t| switches_have(t.as_bytes(), b"smcp")))])
}

/// Does the table `GSUB` name this switch? Its list begins where the bytes 6 and 7 say: how many, then four letters and a place for each.
fn switches_have(table: &[u8], tag: &[u8; 4]) -> bool {
    let two = |at: usize| table.get(at..at + 2).map(|b| usize::from(u16::from_be_bytes([b[0], b[1]])));
    let Some(from) = two(6) else { return false };
    let Some(count) = two(from) else { return false };
    (0..count).any(|i| table.get(from + 2 + i * 6..from + 6 + i * 6) == Some(tag.as_slice()))
}

/// How high the letter x is drawn, in parts of the size.
fn drawn_high(font: &Font) -> Option<f32> {
    let x = font.charmap().map_unicode(u32::from('x')).filter(|g| g.to_u32() != 0)?;
    let mut top = Top(0.0);
    font.outline_glyphs().get(x)?.draw(&DrawOptions::new(), DrawMemory::default(), &mut top).ok()?;
    let high = top.0 / f32::from(font.units_per_em().max(1));
    (high > 0.0 && high < 4.0).then_some(high)
}

/// Remembers only the highest point of an outline.
struct Top(f32);

impl PathSink for Top {
    fn move_to(&mut self, _: f32, y: f32) {
        self.0 = self.0.max(y);
    }
    fn line_to(&mut self, _: f32, y: f32) {
        self.0 = self.0.max(y);
    }
    fn quad_to(&mut self, _: f32, _: f32, _: f32, y: f32) {
        self.0 = self.0.max(y);
    }
    fn curve_to(&mut self, _: f32, _: f32, _: f32, _: f32, _: f32, y: f32) {
        self.0 = self.0.max(y);
    }
    fn close(&mut self) {}
}

fn put(shelf: &mut Shelf, data: &[u8], blob: Blob, index: u32) -> Option<u32> {
    let mut facts = facts(data, index)?;
    let font = Font::new(blob, index)?;
    let has = |tag: &[u8; 4]| font.axes().iter().any(|a| a.tag() == Tag::new(tag));
    let (has_weight, has_size) = (has(b"wght"), has(b"opsz"));
    // For fonts of the PostScript kind browsers measure the letter x itself instead of believing the file, and for old ones that say nothing.
    let file = FontRef::from_index(data, index).ok()?;
    let silent = file.os2().ok().and_then(|o| o.sx_height()).is_none_or(|x| x <= 0);
    if (silent || file.table_data(Tag::new(b"CFF ")).is_some())
        && let Some(x) = drawn_high(&font)
    {
        // On Linux it is measured as drawn at its size, in whole points: that is said by a minus.
        facts[8] = if silent && cfg!(target_os = "linux") { -x } else { x };
    }
    facts[3] = if has_weight { 1.0 } else { 0.0 };
    if has_size {
        facts[4] = 1.0;
    }
    // Text asks for the ordinary width, which need not be the one that the file begins with.
    let own: Vec<(Tag, f32)> = font.axes().iter().filter(|a| a.tag() == Tag::new(b"wdth") && a.default_value() != 100.0).map(|a| (a.tag(), 100f32.min(a.max_value()).max(a.min_value()))).collect();
    shelf.last += 1;
    shelf.open.insert(shelf.last, Open { font, index, facts, has_weight, has_size, own, at: HashMap::new(), signs: math::Signs::default() });
    Some(shelf.last)
}

/// Opens a font from its bytes, packed or not, and gives its number, or 0.
///
/// # Safety
/// `at` must be null or point to `len` readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_open(at: *const u8, len: usize, index: u32) -> u32 {
    // SAFETY: as the caller promises.
    let Some(raw) = (unsafe { bytes(at, len) }) else { return 0 };
    with(0, |shelf| {
        // The size after unpacking stands at the same place in both kinds.
        let whole = |raw: &[u8]| raw.get(16..20).map(|b| u32::from_be_bytes([b[0], b[1], b[2], b[3]]) as usize);
        let data = match raw.get(..4)? {
            b"wOFF" if whole(raw)? <= MOST_BYTES => wuff::decompress_woff1(raw).ok()?,
            b"wOF2" if whole(raw)? <= MOST_BYTES => wuff::decompress_woff2(raw).ok()?,
            b"wOFF" | b"wOF2" => return None,
            _ if raw.len() > MOST_BYTES => return None,
            _ => raw.to_vec(),
        };
        let data = Arc::new(data);
        put(shelf, &data.clone(), Blob::Shared(data), index)
    })
}

struct Mapped(memmap2::Mmap);

impl AsRef<[u8]> for Mapped {
    fn as_ref(&self) -> &[u8] {
        &self.0
    }
}

/// 1: Linux, 0: macOS.
#[unsafe(no_mangle)]
pub extern "C" fn owl_letters_system() -> u32 {
    u32::from(cfg!(target_os = "linux"))
}

/// The folders of Linux for fonts. Every distribution sorts them in its own way, so files are found by their names.
const FOLDERS: [&str; 2] = ["/usr/share/fonts", "/usr/local/share/fonts"];
/// More entries are not looked at, nor folders deeper than this, and no more files are kept open.
const MOST_ENTRIES: usize = 20_000;
const DEEPEST: u32 = 8;
const MOST_OPEN: usize = 200;

/// Families of which these faces are used: the names of the files in `LINUX` in `letters.blood`. A test compares the two lists.
const USED: [(&str, &str); 8] = [
    ("Regular.ttf Bold.ttf Italic.ttf BoldItalic.ttf", "LiberationSans- LiberationSerif- LiberationMono- LiberationSansNarrow- Gelasio- NotoSans- NotoSerif- Roboto- OpenSans-"),
    (
        "Regular.ttf Bold.ttf Italic.ttf BoldItalic.ttf Light.ttf LightItalic.ttf Medium.ttf MediumItalic.ttf Semibold.ttf SemiboldItalic.ttf Black.ttf BlackItalic.ttf",
        "Lato-",
    ),
    ("Regular.ttc Bold.ttc", "NotoSansCJK- NotoSerifCJK-"),
    (".ttf -Bold.ttf -Oblique.ttf -BoldOblique.ttf", "DejaVuSans DejaVuSansMono"),
    (".ttf -Bold.ttf -Italic.ttf -BoldItalic.ttf", "DejaVuSerif"),
    ("R.ttf B.ttf RI.ttf BI.ttf", "Ubuntu- UbuntuMono-"),
    (
        "Regular.ttf Bold.ttf",
        "NotoSansMono- NotoSansArabic- NotoSansHebrew- NotoSansThai- NotoSansDevanagari- NotoSansBengali- NotoSansGurmukhi- NotoSansGujarati- NotoSansOriya- NotoSansTamil- NotoSansTelugu- NotoSansKannada- NotoSansMalayalam- NotoSansSinhala- NotoSansLao- NotoSansMyanmar- NotoSansEthiopic- NotoSansKhmer- NotoSansArmenian- NotoSerifTibetan- NotoSerifDevanagari- NotoNastaliqUrdu- NotoSansSymbols-",
    ),
    ("Regular.ttf .ttf", "NotoSansMath- NotoSansSymbols2- NotoColorEmoji DejaVuMathTeXGyre"),
];

fn is_used(name: &str) -> bool {
    USED.iter().any(|(ends, begins)| begins.split(' ').any(|b| name.strip_prefix(b).is_some_and(|e| ends.split(' ').any(|x| x == e))))
}

/// A font that is open, and its length. Both are kept, because a closed process may neither open a file nor ask for its size.
type Files = HashMap<String, (std::fs::File, usize)>;

/// One table for all threads.
static PLACES: OnceLock<Files> = OnceLock::new();

/// Finds the fonts of Linux and opens those that are used. Call it before the process is closed to files; on macOS it does nothing.
#[unsafe(no_mangle)]
pub extern "C" fn owl_letters_ready() {
    if cfg!(target_os = "linux") {
        let _ = catch_unwind(places);
    }
}

fn places() -> &'static Files {
    PLACES.get_or_init(|| {
        let mut all = Files::new();
        let mut left = MOST_ENTRIES;
        for folder in FOLDERS {
            look_in(Path::new(folder), DEEPEST, &mut left, &mut all);
        }
        all
    })
}

/// Links are not followed. Of two files with one name the first by path is taken, so that it is always the same one.
fn look_in(folder: &Path, deep: u32, left: &mut usize, all: &mut Files) {
    // Also the folder itself may be a link.
    if !std::fs::symlink_metadata(folder).is_ok_and(|m| m.is_dir()) {
        return;
    }
    let Ok(list) = std::fs::read_dir(folder) else { return };
    let mut list: Vec<_> = list.take(*left).flatten().collect();
    *left -= list.len();
    list.sort_by_key(std::fs::DirEntry::file_name);
    for x in list {
        let Ok(kind) = x.file_type() else { continue };
        if kind.is_dir() && deep > 0 {
            look_in(&x.path(), deep - 1, left, all);
        } else if kind.is_file()
            && all.len() < MOST_OPEN
            && let Ok(name) = x.file_name().into_string()
            && is_used(&name)
            && !all.contains_key(&name)
            && let Some(file) = open_plain(&x.path())
        {
            all.insert(name, file);
        }
    }
}

/// `O_NOFOLLOW`, which the standard library does not name.
const NO_LINK: i32 = if cfg!(target_os = "macos") {
    0x100
} else if cfg!(target_arch = "aarch64") {
    0x8000
} else {
    0x2_0000
};

/// A regular file, and no link even if it was changed for one just now.
fn open_plain(path: &Path) -> Option<(std::fs::File, usize)> {
    use std::os::unix::fs::OpenOptionsExt;
    let file = std::fs::OpenOptions::new().read(true).custom_flags(NO_LINK).open(path).ok()?;
    let m = file.metadata().ok()?;
    let len = usize::try_from(m.len()).ok()?;
    (m.is_file() && len > 0).then_some((file, len))
}

/// Opens a font of the system, by its path, or on Linux by the name of its file. Only files below its own folders for fonts are taken.
///
/// # Safety
/// `at` must be null or point to `len` readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_file(at: *const u8, len: usize, index: u32) -> u32 {
    // SAFETY: as the caller promises.
    let Some(path) = (unsafe { bytes(at, len) }) else { return 0 };
    with(0, |shelf| {
        let path = std::str::from_utf8(path).ok()?;
        let by_name = cfg!(target_os = "linux") && !path.contains('/');
        if !by_name && !(path.starts_with("/System/Library/Fonts/") || path.starts_with("/System/Library/PrivateFrameworks/FontServices.framework/")) || path.contains("..") {
            return None;
        }
        let key = (path.to_owned(), index);
        if let Some(n) = shelf.files.get(&key) {
            return Some(*n);
        }
        let map = if by_name {
            let (file, len) = places().get(path)?;
            // SAFETY: a file of the system that programs may not write to. With the length said, nothing is asked of the system but the map.
            unsafe { memmap2::MmapOptions::new().len(*len).map(file) }
        } else {
            let file = std::fs::File::open(path).ok()?;
            // SAFETY: as above.
            unsafe { memmap2::Mmap::map(&file) }
        };
        let map = Arc::new(Mapped(map.ok()?));
        let n = put(shelf, &map.clone().0, Blob::Shared(map), index)?;
        shelf.files.insert(key, n);
        Some(n)
    })
}

/// The same font with axes set by the page: pairs of four letters as a number and the bits of an `f32`.
/// Gives the number of the new font, or 0 if the font has none of these axes.
///
/// # Safety
/// `axes` must be null or point to `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_vary(font: u32, axes: *const u32, len: usize) -> u32 {
    // SAFETY: as the caller promises.
    let Some(axes) = (unsafe { numbers(axes, len) }) else { return 0 };
    with(0, |shelf| {
        let old = shelf.open.get(&font)?;
        let own: Vec<(Tag, f32)> = axes
            .chunks_exact(2)
            .take(16)
            .map(|p| (Tag::from_be_bytes(p[0].to_be_bytes()), f32::from_bits(p[1])))
            .filter_map(|(tag, v)| old.font.axes().iter().find(|a| a.tag() == tag && v.is_finite()).map(|a| (tag, v.min(a.max_value()).max(a.min_value()))))
            .collect();
        if own.is_empty() {
            return None;
        }
        let mut own = own;
        own.extend(old.own.iter().filter(|o| axes.chunks_exact(2).all(|p| Tag::from_be_bytes(p[0].to_be_bytes()) != o.0)));
        let new = Open { font: old.font.clone(), index: old.index, facts: old.facts, has_weight: old.has_weight, has_size: old.has_size, own, at: HashMap::new(), signs: math::Signs::default() };
        shelf.last += 1;
        shelf.open.insert(shelf.last, new);
        Some(shelf.last)
    })
}

/// Gives a font of a page back. Those of the system stay.
#[unsafe(no_mangle)]
pub extern "C" fn owl_letters_close(font: u32) {
    with((), |shelf| if shelf.files.values().any(|n| *n == font) { None } else { shelf.open.remove(&font).map(|_| ()) });
}

/// Writes the facts about a font. Gives how many it wrote.
///
/// # Safety
/// `at` must be null or point to room for `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_facts(font: u32, at: *mut f32, len: usize) -> usize {
    // SAFETY: as the caller promises.
    let Some(to) = (unsafe { room(at, len) }) else { return 0 };
    with(0, |shelf| {
        let f = shelf.open.get(&font)?;
        to.get_mut(..FACTS)?.copy_from_slice(&f.facts);
        Some(FACTS)
    })
}

/// Writes the bytes of a word before which it may part with a hyphen, from the last to the first. Gives how many.
///
/// # Safety
/// `tongue` and `word` must be null or point to so many readable bytes, `at` must be null or point to room for `most` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_parts(tongue: *const u8, tongue_len: usize, word: *const u8, len: usize, at: *mut u32, most: usize) -> usize {
    // SAFETY: as the caller promises.
    let (Some(tongue), Some(word), Some(to)) = (unsafe { (bytes(tongue, tongue_len), bytes(word, len), room(at, most)) }) else { return 0 };
    with(0, |shelf| shelf.parts.of(tongue, std::str::from_utf8(word).ok()?, to))
}

/// How tall an x is at a weight and a size, in parts of the size; 0: the font does not say.
#[unsafe(no_mangle)]
pub extern "C" fn owl_letters_high(font: u32, weight: f32, size: f32) -> f32 {
    with(0.0, |shelf| {
        let font = shelf.open.get_mut(&font)?.at(weight, size);
        Some(font.metrics().x_height?.to_f64() as f32 / f32::from(font.units_per_em().max(1)))
    })
}

/// Writes for 256 letters from `block * 256` on whether the font has them: a bit each, in eight numbers.
///
/// # Safety
/// `at` must be null or point to room for `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_covers(font: u32, block: u32, at: *mut u32, len: usize) -> usize {
    // SAFETY: as the caller promises.
    let Some(to) = (unsafe { room(at, len) }) else { return 0 };
    with(0, |shelf| {
        let to = to.get_mut(..8)?;
        to.fill(0);
        let map = shelf.open.get(&font)?.font.charmap();
        for i in 0..256u32 {
            if block < 0x1100 && map.map_unicode(block * 256 + i).is_some_and(|g| g.to_u32() != 0) {
                to[(i / 32) as usize] |= 1 << (i % 32);
            }
        }
        Some(8)
    })
}

impl Open {
    /// The font at a weight and a size.
    fn at(&mut self, weight: f32, size: f32) -> Font {
        if !self.has_weight && !self.has_size && self.own.is_empty() {
            return self.font.clone();
        }
        let key = (if self.has_weight { weight.to_bits() } else { 0 }, if self.has_size { size.to_bits() } else { 0 });
        if self.at.len() >= MOST_KEPT && !self.at.contains_key(&key) {
            self.at.clear();
        }
        let (font, own, has_weight, has_size) = (&self.font, &self.own, self.has_weight, self.has_size);
        self.at
            .entry(key)
            .or_insert_with(|| {
                let mut axes: Vec<(Tag, f32)> = Vec::new();
                if has_weight {
                    axes.push((Tag::new(b"wght"), weight));
                }
                if has_size {
                    axes.push((Tag::new(b"opsz"), size));
                }
                axes.retain(|a| own.iter().all(|o| o.0 != a.0));
                axes.extend_from_slice(own);
                font.instance_builder().variations(axes).build()
            })
            .clone()
    }
}

/// How many numbers `owl_letters_shape` writes for each letter.
const EACH: usize = 5;

/// Puts the letters of a word beside each other, in the order in which they are seen. Writes for each: its number in
/// the font, the byte of the text it begins at, how far it goes on, and how far it is moved to the right and up;
/// the last three are parts of the size, as bits of an `f32`. Gives how many letters there are, also when they do not fit.
///
/// # Safety
/// `text` must be null or point to `len` readable bytes, `switches` to `pairs` numbers, `at` must be null or point to room for `most` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_shape(font: u32, weight: f32, size: f32, back: bool, switches: *const u32, pairs: usize, text: *const u8, len: usize, at: *mut u32, most: usize) -> usize {
    // SAFETY: as the caller promises.
    let (Some(text), Some(to)) = (unsafe { (bytes(text, len), room(at, most)) }) else { return 0 };
    // SAFETY: as the caller promises.
    let Some(switches) = (unsafe { numbers(switches, pairs) }) else { return 0 };
    with(0, |shelf| {
        let text = std::str::from_utf8(text).ok().filter(|t| t.len() <= MOST_TEXT)?;
        let font = shelf.open.get_mut(&font)?.at(weight, size);
        // Pairs of a switch of the font, four letters as one number, and its value.
        let set: Vec<harfrust::Feature> = switches.chunks_exact(2).take(200).map(|p| harfrust::Feature::new(Tag::from_be_bytes(p[0].to_be_bytes()), p[1], ..)).collect();
        let mut b = shelf.buffer.take().unwrap_or_default();
        b.reset();
        b.push_str(text);
        b.guess_segment_properties();
        b.set_direction(if back { harfrust::Direction::RightToLeft } else { harfrust::Direction::LeftToRight });
        let done = harfrust::shape(&harfrust::ShaperFont::new(&font), &mut b, harfrust::ShapeOptions::new().features(&set).point_size((size > 0.0).then_some(size))).is_ok();
        let k = 1.0 / f32::from(font.units_per_em().max(1));
        let mut n = 0;
        if done {
            for (i, p) in b.glyph_infos().iter().zip(b.glyph_positions()) {
                if let Some(to) = to.get_mut(n * EACH..n * EACH + EACH) {
                    let part = |v: i32| (v as f32 * k).to_bits();
                    to.copy_from_slice(&[i.glyph_id, i.cluster, part(p.x_advance), part(p.x_offset), part(p.y_offset)]);
                }
                n += 1;
            }
        }
        shelf.buffer = Some(b);
        Some(n)
    })
}

/// An outline as numbers: 1 x y begins, 2 x y is a line, 3 with two points and 4 with three are curves, 5 closes.
struct Pen<'a> {
    to: &'a mut [f32],
    n: usize,
    k: f32,
}

impl Pen<'_> {
    fn put(&mut self, what: f32, points: &[f32]) {
        if let Some(to) = self.to.get_mut(self.n..self.n + 1 + points.len()) {
            to[0] = what;
            for (t, p) in to[1..].iter_mut().zip(points) {
                *t = p * self.k;
            }
        }
        self.n += 1 + points.len();
    }
}

impl PathSink for Pen<'_> {
    fn move_to(&mut self, x: f32, y: f32) {
        self.put(1.0, &[x, y]);
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.put(2.0, &[x, y]);
    }
    fn quad_to(&mut self, a: f32, b: f32, x: f32, y: f32) {
        self.put(3.0, &[a, b, x, y]);
    }
    fn curve_to(&mut self, a: f32, b: f32, c: f32, d: f32, x: f32, y: f32) {
        self.put(4.0, &[a, b, c, d, x, y]);
    }
    fn close(&mut self) {
        self.put(5.0, &[]);
    }
}

/// Writes the outline of a letter in parts of the size, y upwards. Gives how many numbers it has, also when they do not fit.
///
/// # Safety
/// `at` must be null or point to room for `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_outline(font: u32, weight: f32, size: f32, letter: u32, at: *mut f32, len: usize) -> usize {
    // SAFETY: as the caller promises.
    let Some(to) = (unsafe { room(at, len) }) else { return 0 };
    with(0, |shelf| {
        let font = shelf.open.get_mut(&font)?.at(weight, size);
        let mut pen = Pen { to, n: 0, k: 1.0 / f32::from(font.units_per_em().max(1)) };
        font.outline_glyphs().get(GlyphId::new(letter))?.draw(&DrawOptions::new(), DrawMemory::default(), &mut pen).ok()?;
        Some(pen.n)
    })
}

/// The table of a font for formulas.
fn for_math(f: &Open) -> Option<&[u8]> {
    let Source::Blob(data) = f.font.source() else { return None };
    math::table(&FontRef::from_index(data, f.index).ok()?)
}

/// Writes what a font says about formulas, see `math::facts`. Gives how many numbers it wrote; 0: it is no font for formulas.
///
/// # Safety
/// `at` must be null or point to room for `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_math(font: u32, at: *mut f32, len: usize) -> usize {
    // SAFETY: as the caller promises.
    let Some(to) = (unsafe { room(at, len) }) else { return 0 };
    with(0, |shelf| {
        let f = shelf.open.get(&font)?;
        math::facts(&f.font, for_math(f)?, to)
    })
}

/// Writes the box around a letter in parts of the size, y upwards: left, foot, right, top. 1: it shows something.
///
/// # Safety
/// `at` must be null or point to room for `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_ink(font: u32, letter: u32, at: *mut f32, len: usize) -> u32 {
    // SAFETY: as the caller promises.
    let Some(to) = (unsafe { room(at, len) }) else { return 0 };
    with(0, |shelf| {
        let b = math::ink(&shelf.open.get(&font)?.font, letter)?;
        to.get_mut(..4)?.copy_from_slice(&[b.x0, b.y0, b.x1, b.y1]);
        Some(1)
    })
}

/// A sign that is at least `want` parts of the size tall, for a size of `points`. Writes how tall it is, how wide the widest form of it, and how wide this one, then
/// for each piece which letter it is and how high its base line lies above the foot. Gives how many pieces; 0: it does not grow.
///
/// # Safety
/// `at` must be null or point to room for `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_grow(font: u32, letter: u32, want: f32, points: f32, at: *mut u32, len: usize) -> usize {
    // SAFETY: as the caller promises.
    let Some(to) = (unsafe { room(at, len) }) else { return 0 };
    with(0, |shelf| {
        let f = shelf.open.get_mut(&font)?;
        let mut signs = std::mem::take(&mut f.signs);
        let f = &*f;
        let em = f32::from(f.font.units_per_em().max(1));
        let widths = f.font.glyph_metrics();
        let (head, rest) = to.split_at_mut_checked(3)?;
        let grown = for_math(f).and_then(|table| signs.grow(&f.font, table, |g| widths.h_advance(GlyphId::new(g)) / em, letter, want, points.clamp(0.1, 10000.0), rest));
        shelf.open.get_mut(&font)?.signs = signs;
        let (count, tall, widest, wide) = grown?;
        head.copy_from_slice(&[tall.to_bits(), widest.to_bits(), wide.to_bits()]);
        Some(count)
    })
}

/// A letter that is a picture: writes where it lies, in parts of the size: left, upper edge above the base line, width, height. 1: it is one.
///
/// # Safety
/// `at` must be null or point to room for `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_sign(font: u32, letter: u32, size: f32, at: *mut f32, len: usize) -> u32 {
    // SAFETY: as the caller promises.
    let Some(to) = (unsafe { room(at, len) }) else { return 0 };
    with(0, |shelf| {
        let font = &shelf.open.get(&font)?.font;
        let sign = font.bitmap_strikes().select_bitmap(GlyphId::new(letter), Some(size))?;
        let (x, y) = (f32::from(sign.ppem_x().max(1)), f32::from(sign.ppem_y().max(1)));
        let up = match sign.origin() {
            Origin::TopLeft => sign.inner_y_bearing(),
            Origin::BottomLeft => sign.inner_y_bearing().saturating_add(sign.height() as i32),
        };
        let em = f32::from(font.units_per_em().max(1));
        to.get_mut(..4)?.copy_from_slice(&[
            sign.x_bearing() as f32 / em + sign.inner_x_bearing() as f32 / x,
            sign.y_bearing() as f32 / em + up as f32 / y,
            sign.width() as f32 / x,
            sign.height() as f32 / y,
        ]);
        Some(1)
    })
}

/// Draws such a letter into `w` times `h` points, colours multiplied by their cover. 1: it is there.
///
/// # Safety
/// `at` must be null or point to room for `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_paint(font: u32, letter: u32, size: f32, w: u32, h: u32, at: *mut u32, len: usize) -> u32 {
    // SAFETY: as the caller promises.
    let Some(to) = (unsafe { room(at, len) }) else { return 0 };
    with(0, |shelf| {
        let sign = shelf.open.get(&font)?.font.bitmap_strikes().select_bitmap(GlyphId::new(letter), Some(size))?;
        match sign.pixels() {
            Pixels::Png(data) => pictures::draw(data, w, h, to).map(|_| 1),
            Pixels::Bgra(p) => {
                let mut shrink = pictures::Shrink::new(p.width(), p.height(), w, h, to)?;
                for row in p.rows() {
                    shrink.row(row.chunks_exact(4).map(|c| [c[2].min(c[3]), c[1].min(c[3]), c[0].min(c[3]), c[3]]));
                }
                shrink.done().map(|_| 1)
            }
            Pixels::Mask(_) => None,
        }
    })
}

/// The steps that paint a letter of several colours, as numbers in parts of the size, y upwards. 1 and six numbers: all that follows is moved;
/// 2: no longer. 3 and a letter: only inside of its outline; 4 and a box: only inside of that; 5: no longer. 6: fill, with red, green, blue
/// and cover from 0 to 1. 7 to 9: fill with a gradient, along a line, between two circles, around a point; then how it goes on, how many colours,
/// and for each its place and colour. 10 and a mode: a layer begins; 11: it ends. A red below 0 stands for the colour of the text.
struct Steps<'a> {
    all: Vec<f32>,
    colors: &'a [Color],
    k: f32,
}

/// Letters with more steps are not drawn.
const MOST_STEPS: usize = 100_000;

impl Steps<'_> {
    fn put(&mut self, x: &[f32]) {
        if self.all.len() + x.len() <= MOST_STEPS {
            self.all.extend_from_slice(x);
        } else {
            // Never cut in the middle: the whole letter is left out.
            self.all.resize(MOST_STEPS + 1, 0.0);
        }
    }

    fn color(&self, index: u16, alpha: f32) -> [f32; 4] {
        match self.colors.get(usize::from(index)) {
            _ if index == 0xffff => [-1.0, 0.0, 0.0, alpha],
            Some(c) => [f32::from(c.red()) / 255.0, f32::from(c.green()) / 255.0, f32::from(c.blue()) / 255.0, f32::from(c.alpha()) / 255.0 * alpha],
            None => [0.0; 4],
        }
    }

    fn gradient(&mut self, head: &[f32], extend: Extend, stops: &[ColorStop]) {
        let how = if extend == Extend::Repeat { 1.0 } else if extend == Extend::Reflect { 2.0 } else { 0.0 };
        self.put(head);
        self.put(&[how, stops.len() as f32]);
        for s in stops {
            let c = self.color(s.palette_index, s.alpha);
            self.put(&[s.offset, c[0], c[1], c[2], c[3]]);
        }
    }
}

impl PaintSink for Steps<'_> {
    fn push_transform(&mut self, m: Matrix<f32>) {
        self.put(&[1.0, m.xx, m.yx, m.xy, m.yy, m.dx * self.k, m.dy * self.k]);
    }
    fn pop_transform(&mut self) {
        self.put(&[2.0]);
    }
    fn push_clip_glyph(&mut self, glyph: GlyphId) {
        self.put(&[3.0, glyph.to_u32() as f32]);
    }
    fn push_clip_box(&mut self, b: BoundingBox<f32>) {
        let k = self.k;
        self.put(&[4.0, b.x_min * k, b.y_min * k, b.x_max * k, b.y_max * k]);
    }
    fn pop_clip(&mut self) {
        self.put(&[5.0]);
    }
    fn fill(&mut self, brush: Brush<'_>) {
        let k = self.k;
        match brush {
            Brush::Solid { palette_index, alpha } => {
                let c = self.color(palette_index, alpha);
                self.put(&[6.0, c[0], c[1], c[2], c[3]]);
            }
            Brush::LinearGradient { p0, p1, color_stops, extend } => self.gradient(&[7.0, p0.x * k, p0.y * k, p1.x * k, p1.y * k], extend, color_stops),
            Brush::RadialGradient { c0, r0, c1, r1, color_stops, extend } => self.gradient(&[8.0, c0.x * k, c0.y * k, r0 * k, c1.x * k, c1.y * k, r1 * k], extend, color_stops),
            Brush::SweepGradient { c0, start_angle, end_angle, color_stops, extend } => self.gradient(&[9.0, c0.x * k, c0.y * k, start_angle, end_angle], extend, color_stops),
        }
    }
    fn push_layer(&mut self, mode: CompositeMode) {
        self.put(&[10.0, f32::from(mode as u8)]);
    }
    fn pop_layer(&mut self) {
        self.put(&[11.0]);
    }
}

/// Writes these steps. Gives how many numbers there are, also when they do not fit; 0: the letter has no colours of its own.
///
/// # Safety
/// `at` must be null or point to room for `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_letters_steps(font: u32, letter: u32, at: *mut f32, len: usize) -> usize {
    // SAFETY: as the caller promises.
    let Some(to) = (unsafe { room(at, len) }) else { return 0 };
    with(0, |shelf| {
        let font = &shelf.open.get(&font)?.font;
        let glyph = font.color_glyphs().get(GlyphId::new(letter))?;
        let palette = font.palettes().get(0)?;
        let mut steps = Steps { all: Vec::new(), colors: palette.colors(), k: 1.0 / f32::from(font.units_per_em().max(1)) };
        glyph.paint(&mut steps).ok()?;
        let n = steps.all.len();
        if n > MOST_STEPS {
            return None;
        }
        if let Some(to) = to.get_mut(..n) {
            to.copy_from_slice(&steps.all);
        }
        Some(n)
    })
}

/// Reads the head of a picture: writes its width and height as it is shown, and whether it moves. Gives its kind: 1 PNG, 2 JPEG, 3 WebP, 4 GIF; 0: none of these, or too large.
///
/// # Safety
/// `from` must be null or point to `count` readable bytes, `at` must be null or point to room for `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_pictures_size(from: *const u8, count: usize, at: *mut u32, len: usize) -> u32 {
    // SAFETY: as the caller promises.
    let (Some(data), Some(to)) = (unsafe { (bytes(from, count), room(at, len)) }) else { return 0 };
    guarded(|| {
        let s = pictures::size(data)?;
        to.get_mut(..2)?.copy_from_slice(&[s.w, s.h]);
        Some(s.kind)
    })
}

/// Draws a picture into `w` times `h` points, not more than it has, with colours multiplied by their cover. 0: it is damaged from the beginning, too large or takes too long;
/// 1: done; 2: done, and nothing shines through. Of one that is damaged later the good part is drawn.
///
/// # Safety
/// `from` must be null or point to `count` readable bytes, `at` must be null or point to room for `len` numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_pictures_draw(from: *const u8, count: usize, w: u32, h: u32, at: *mut u32, len: usize) -> u32 {
    // SAFETY: as the caller promises.
    let (Some(data), Some(to)) = (unsafe { (bytes(from, count), room(at, len)) }) else { return 0 };
    guarded(|| pictures::draw(data, w, h, to).map(|opaque| if opaque { 2 } else { 1 }))
}

/// Runs `f`. A panic must not run into Blood: it becomes 0.
fn guarded(f: impl FnOnce() -> Option<u32>) -> u32 {
    catch_unwind(AssertUnwindSafe(f)).ok().flatten().unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn open(path: &str) -> u32 {
        // SAFETY: a text of ours.
        unsafe { owl_letters_file(path.as_ptr(), path.len(), 0) }
    }

    fn shape(font: u32, text: &str, back: bool) -> (usize, Vec<u32>) {
        let mut to = vec![0; 200];
        // SAFETY: a text and room of ours.
        let n = unsafe { owl_letters_shape(font, 400.0, 16.0, back, std::ptr::null(), 0, text.as_ptr(), text.len(), to.as_mut_ptr(), to.len()) };
        (n, to)
    }

    /// Two fonts whose letters are as wide as each other.
    const SANS: &str = if cfg!(target_os = "linux") { "LiberationSans-Regular.ttf" } else { "/System/Library/Fonts/Helvetica.ttc" };

    #[test]
    fn a_word() {
        let f = open(SANS);
        assert_ne!(f, 0);
        let (n, to) = shape(f, "Owl", false);
        assert_eq!(n, 3);
        assert_eq!((to[1], to[6], to[11]), (0, 1, 2));
        assert!((f32::from_bits(to[2]) - 0.778).abs() < 0.001);
        let mut cover = [0u32; 8];
        let mut line = [0f32; 200];
        // SAFETY: room of ours.
        unsafe {
            assert_eq!(owl_letters_covers(f, 0, cover.as_mut_ptr(), 8), 8);
            assert!(owl_letters_outline(f, 400.0, 16.0, to[0], line.as_mut_ptr(), line.len()) > 20);
        }
        assert_ne!(cover[2] & 2, 0);
        assert_eq!(line[0], 1.0);
        // A font of the system is open once and stays.
        owl_letters_close(f);
        assert_eq!(open(SANS), f);
        assert_eq!(shape(f, "Owl", false).0, 3);
    }

    #[test]
    fn only_fonts_of_the_system() {
        assert_eq!(open("/etc/hosts"), 0);
        assert_eq!(open("/System/Library/Fonts/../../../etc/hosts"), 0);
    }

    /// The names in `letters.blood` and those that are opened here are the same.
    #[test]
    fn all_fonts_of_linux_are_opened() {
        let text = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../letters.blood")).unwrap();
        let mut n = 0;
        for line in text.lines().filter(|l| l.trim_start().starts_with("There {")) {
            let files = line.split("files: \"").nth(1).unwrap().split('"').next().unwrap();
            for one in files.split(['|', ';']) {
                let one = one.split('#').next().unwrap();
                for end in if one.ends_with('*') { &["Regular.ttf", "Bold.ttf", "Italic.ttf", "BoldItalic.ttf"][..] } else { &[""][..] } {
                    let name = format!("{}{end}", one.trim_end_matches('*'));
                    assert!(is_used(&name), "{name}");
                    n += 1;
                }
            }
        }
        assert!(n > 100);
        assert!(!is_used("NotoSansCuneiform-Regular.ttf") && !is_used("passwd") && !is_used("Roboto-Regular.ttf.sh"));
    }

    #[test]
    fn links_are_not_followed() {
        use std::os::unix::fs::symlink;
        let top = std::env::temp_dir().join(format!("owl-letters-{}", std::process::id()));
        let (fonts, other) = (top.join("fonts"), top.join("other"));
        std::fs::create_dir_all(fonts.join("deep")).unwrap();
        std::fs::create_dir_all(&other).unwrap();
        std::fs::write(fonts.join("deep/Roboto-Regular.ttf"), "right").unwrap();
        std::fs::write(fonts.join("Roboto-Empty.ttf"), "").unwrap();
        std::fs::write(other.join("Roboto-Bold.ttf"), "secret").unwrap();
        std::fs::write(other.join("Roboto-Italic.ttf"), "secret").unwrap();
        symlink(other.join("Roboto-Bold.ttf"), fonts.join("Roboto-Bold.ttf")).unwrap();
        symlink(&other, fonts.join("linked")).unwrap();
        symlink(&fonts, top.join("whole")).unwrap();
        let look = |at: &Path, deep: u32, entries: usize| {
            let (mut all, mut left) = (Files::new(), entries);
            look_in(at, deep, &mut left, &mut all);
            let mut names: Vec<_> = all.into_iter().map(|(n, f)| (n, f.1)).collect();
            names.sort();
            names
        };
        let right = vec![("Roboto-Regular.ttf".to_owned(), 5)];
        let found = [look(&fonts, 8, 100), look(&fonts, 0, 100), look(&fonts, 8, 0), look(&top.join("whole"), 8, 100)];
        let link = open_plain(&fonts.join("Roboto-Bold.ttf")).is_none();
        std::fs::remove_dir_all(&top).unwrap();
        assert_eq!(found, [right, vec![], vec![], vec![]]);
        assert!(link);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn how_long_the_look_takes() {
        for _ in 0..5 {
            let (mut all, mut left) = (Files::new(), MOST_ENTRIES);
            let from = std::time::Instant::now();
            for folder in FOLDERS {
                look_in(Path::new(folder), DEEPEST, &mut left, &mut all);
            }
            println!("fonts: {:.2} ms, {} entries, {} open", from.elapsed().as_secs_f64() * 1000.0, MOST_ENTRIES - left, all.len());
            assert!(!all.is_empty());
        }
    }

    /// Damaged fonts give nothing or something, but never end the program.
    #[test]
    fn damaged() {
        let whole = if cfg!(target_os = "linux") { std::fs::read("/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf") } else { std::fs::read("/System/Library/Fonts/Supplemental/Georgia.ttf") }.unwrap();
        let mut dice = 7u64;
        for round in 0..300 {
            let mut bad = whole.clone();
            for _ in 0..1 + round % 40 {
                dice = dice.wrapping_mul(0x5851_f42d_4c95_7f2d).wrapping_add(11);
                // Most tables that matter begin near the start.
                let area = if round % 2 == 0 { 400 } else { bad.len() };
                let at = (dice >> 20) as usize % area;
                bad[at] = (dice >> 50) as u8;
            }
            if round % 5 == 0 {
                bad.truncate((dice >> 30) as usize % whole.len());
            }
            // SAFETY: bytes of ours.
            let f = unsafe { owl_letters_open(bad.as_ptr(), bad.len(), 0) };
            let (n, to) = shape(f, "fi Ä ok", round % 3 == 0);
            for i in 0..n.min(40) {
                let mut line = [0f32; 500];
                // SAFETY: room of ours.
                unsafe { owl_letters_outline(f, 400.0, 16.0, to[i * EACH], line.as_mut_ptr(), line.len()) };
            }
            owl_letters_close(f);
        }
    }
}
