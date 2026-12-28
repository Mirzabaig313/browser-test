//! Text for the 2D canvas: reads the `font` of CSS, finds the fonts of the system and those of the page, and sets lines with Core Text.
use crate::quartz::*;
use serde_json::{Value as Json, json};
use std::cell::RefCell;
use std::ptr::null;
use std::rc::Rc;

type Answer<T> = Result<T, String>;

/// What a page may ask for: larger letters would only cost memory.
const LARGEST: f64 = 20_000.0;

/// The `font` of CSS, read.
#[derive(Clone, Debug, PartialEq)]
pub struct Style {
    pub italic: bool,
    pub small: bool,
    pub weight: f64,
    /// Per cent of the normal width.
    pub width: f64,
    pub size: f64,
    /// Names in small letters; the generic ones without quotes.
    pub families: Vec<(String, bool)>,
}

/// Splits at spaces and commas, but not inside of quotes. A comma is a piece of its own.
fn pieces(s: &str) -> Option<Vec<(String, bool)>> {
    let (mut out, mut now, mut quote): (Vec<(String, bool)>, String, Option<char>) = (vec![], String::new(), None);
    let mut letters = s.chars();
    while let Some(c) = letters.next() {
        match (quote, c) {
            (Some(q), _) if q == c => {
                out.push((std::mem::take(&mut now), true));
                quote = None;
            }
            (Some(_), _) => now.push(if c == '\\' { letters.next()? } else { c }),
            (None, '"' | '\'') if now.is_empty() => quote = Some(c),
            (None, c) if c.is_ascii_whitespace() || c == ',' => {
                if !now.is_empty() {
                    out.push((std::mem::take(&mut now), false));
                }
                if c == ',' {
                    out.push((",".into(), false));
                }
            }
            (None, ';' | '{' | '}' | '!') => return None,
            (None, '\\') => now.push(letters.next()?),
            _ => now.push(c),
        }
    }
    if !now.is_empty() {
        out.push((now, false));
    }
    quote.is_none().then_some(out)
}
/// A length in points. `base`: the size of the element, for `em` and `%`.
fn length(s: &str, base: f64) -> Option<f64> {
    let named = match s {
        "xx-small" => 9.0,
        "x-small" => 10.0,
        "small" => 13.0,
        "medium" => 16.0,
        "large" => 18.0,
        "x-large" => 24.0,
        "xx-large" => 32.0,
        "xxx-large" => 48.0,
        "larger" => base * 1.2,
        "smaller" => base / 1.2,
        _ => 0.0,
    };
    if named > 0.0 {
        return Some(named);
    }
    let at = s.char_indices().find(|(i, c)| !(c.is_ascii_digit() || *c == '.' || (*i == 0 && *c == '+') || (*c == 'e' && s[i + 1..].starts_with(|d: char| d.is_ascii_digit() || d == '-')))).map_or(s.len(), |(i, _)| i);
    let n: f64 = s[..at].parse().ok()?;
    let one = match &s[at..] {
        "px" => 1.0,
        "pt" => 4.0 / 3.0,
        "pc" => 16.0,
        "in" => 96.0,
        "cm" => 96.0 / 2.54,
        "mm" => 9.6 / 2.54,
        "q" => 2.4 / 2.54,
        "em" => base,
        "rem" => 16.0,
        "ex" | "ch" => base / 2.0,
        "%" => base / 100.0,
        "" if n == 0.0 => 1.0,
        _ => return None,
    };
    (n >= 0.0 && n.is_finite()).then_some(n * one)
}
const GENERIC: [&str; 13] = ["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "-apple-system", "blinkmacsystemfont", "ui-sans-serif", "ui-serif", "ui-monospace", "ui-rounded", "math"];
const WIDTHS: [(&str, f64); 8] = [("ultra-condensed", 50.0), ("extra-condensed", 62.5), ("condensed", 75.0), ("semi-condensed", 87.5), ("semi-expanded", 112.5), ("expanded", 125.0), ("extra-expanded", 150.0), ("ultra-expanded", 200.0)];

/// `None`: this is no font, and what was set before stays.
pub fn read(s: &str, base: f64) -> Option<Style> {
    let mut f = Style { italic: false, small: false, weight: 400.0, width: 100.0, size: 0.0, families: vec![] };
    let p = pieces(s)?;
    let mut i = 0;
    let mut seen = [false; 4];
    // Everything before the size may come in any order, each once.
    loop {
        let (w, quoted) = p.get(i)?;
        let w = w.to_ascii_lowercase();
        if *quoted || w == "," {
            return None;
        }
        let which = match w.as_str() {
            "normal" => 4,
            "italic" | "oblique" => {
                f.italic = true;
                0
            }
            "small-caps" => {
                f.small = true;
                1
            }
            "bold" | "bolder" => {
                f.weight = 700.0;
                2
            }
            "lighter" => {
                f.weight = 100.0;
                2
            }
            _ if WIDTHS.iter().any(|x| x.0 == w) => {
                f.width = WIDTHS.iter().find(|x| x.0 == w)?.1;
                3
            }
            _ => match w.parse::<f64>() {
                Ok(n) if (1.0..=1000.0).contains(&n) => {
                    f.weight = n;
                    2
                }
                _ => break,
            },
        };
        if which < 4 && std::mem::replace(&mut seen[which], true) {
            return None;
        }
        i += 1;
        if i > 4 {
            return None;
        }
    }
    // The size, and the height of a line, which a canvas does not use.
    let w = p[i].0.to_ascii_lowercase();
    let (size, line) = w.split_once('/').map_or((w.as_str(), None), |(a, b)| (a, Some(b)));
    f.size = length(size, base)?.min(LARGEST);
    i += 1;
    let good = |x: &str| x == "normal" || x.parse::<f64>().is_ok_and(|n| n >= 0.0) || length(x, base).is_some();
    match line {
        Some("") => {
            if !good(&p.get(i)?.0) {
                return None;
            }
            i += 1;
        }
        Some(x) if !good(x) => return None,
        Some(_) => {}
        None => {
            if let Some((x, false)) = p.get(i).map(|(a, b)| (a.as_str(), *b)) {
                if let Some(x) = x.strip_prefix('/') {
                    let x = if x.is_empty() { i += 1; &p.get(i)?.0 } else { x };
                    if !good(x) {
                        return None;
                    }
                    i += 1;
                }
            }
        }
    }
    let rest = &p[i..];
    for family in rest.split(|x| x.0 == "," && !x.1) {
        let (name, quoted) = match family {
            [] => return None,
            [(name, true)] => (name.clone(), true),
            _ if family.iter().any(|x| x.1) => return None,
            _ => (family.iter().map(|x| x.0.as_str()).collect::<Vec<_>>().join(" "), false),
        };
        if !quoted && (name.starts_with(|c: char| c.is_ascii_digit()) || matches!(name.to_ascii_lowercase().as_str(), "inherit" | "initial" | "unset" | "revert" | "default")) {
            return None;
        }
        let small = name.to_ascii_lowercase();
        let generic = !quoted && GENERIC.contains(&small.as_str());
        f.families.push((if generic { small } else { name }, generic));
    }
    Some(f)
}
impl Style {
    /// As the page reads it back.
    pub fn show(&self) -> String {
        let mut s = String::new();
        if self.italic {
            s += "italic ";
        }
        if self.small {
            s += "small-caps ";
        }
        if self.weight == 700.0 {
            s += "bold ";
        } else if self.weight != 400.0 {
            s += &format!("{} ", self.weight);
        }
        if let Some(w) = WIDTHS.iter().find(|w| w.1 == self.width) {
            s += &format!("{} ", w.0);
        }
        s += &format!("{}px ", (self.size * 1e4).round() / 1e4);
        let names: Vec<String> = self.families.iter().map(|(n, generic)| if *generic || !n.contains(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_' || !c.is_ascii())) { n.clone() } else { format!("\"{}\"", n.replace('\\', "\\\\").replace('"', "\\\"")) }).collect();
        s + &names.join(", ")
    }
}

/// A font that the page brought.
struct Web {
    id: String,
    family: String,
    italic: bool,
    weight: (f64, f64),
    descriptor: Own,
}
thread_local!(static WEB: RefCell<Vec<Web>> = const { RefCell::new(vec![]) });

/// `about`: `{"italic": bool, "weight": [from, to]}`. An empty `family` only looks whether the file is a font.
pub fn add(id: &str, family: &str, about: &str, file: &[u8]) -> Answer<()> {
    let d = data(file).and_then(|d| Own::new(unsafe { CTFontManagerCreateFontDescriptorFromData(d.get()) })).ok_or("this is no font that can be read")?;
    if family.is_empty() {
        return Ok(());
    }
    let j: Json = serde_json::from_str(about).map_err(|e| e.to_string())?;
    let weight = |i: usize| j["weight"][i].as_f64().unwrap_or(400.0);
    WEB.with_borrow_mut(|w| {
        if w.len() >= 1000 {
            return Err("too many fonts".into());
        }
        w.push(Web { id: id.into(), family: family.to_lowercase(), italic: j["italic"].as_bool().unwrap_or(false), weight: (weight(0), weight(1)), descriptor: d });
        Ok(())
    })
}
pub fn remove(id: &str) {
    WEB.with_borrow_mut(|w| w.retain(|x| x.id != id));
}
/// When a stage ends, the next one on this thread starts without its fonts.
pub fn clear() {
    WEB.with_borrow_mut(Vec::clear);
}

/// Weights of CSS and what Core Text calls them.
const WEIGHTS: [(f64, f64); 9] = [(100.0, -0.8), (200.0, -0.6), (300.0, -0.4), (400.0, 0.0), (500.0, 0.23), (600.0, 0.3), (700.0, 0.4), (800.0, 0.56), (900.0, 0.62)];
fn to_css(x: f64) -> f64 {
    WEIGHTS.iter().min_by(|a, b| (a.1 - x).abs().total_cmp(&(b.1 - x).abs())).map_or(400.0, |w| w.0)
}
/// How far a weight is from the wanted one, in the order that CSS wants.
fn far(wanted: f64, (from, to): (f64, f64)) -> f64 {
    if (from..=to).contains(&wanted) {
        return 0.0;
    }
    let is = if to < wanted { to } else { from };
    let n = (is - wanted).abs();
    let better = match wanted {
        w if w < 400.0 => is < w,
        w if w > 500.0 => is > w,
        w => (is >= w && is <= 500.0) || is < w,
    };
    let between = (400.0..=500.0).contains(&wanted) && is >= wanted && is <= 500.0;
    n + if between { 0.0 } else if better { 1000.0 } else { 2000.0 }
}

/// The face of a family that fits best, and whether it must be made slanted.
fn face(name: &str, generic: bool, s: &Style) -> Option<(Own, bool)> {
    if !generic {
        let small = name.to_lowercase();
        let web = WEB.with_borrow(|w| w.iter().filter(|x| x.family == small).min_by(|a, b| {
            let k = |x: &Web| far(s.weight, x.weight) + if x.italic == s.italic { 0.0 } else { 1e4 };
            k(a).total_cmp(&k(b))
        }).map(|x| (x.descriptor.clone(), s.italic && !x.italic)));
        if web.is_some() {
            return web;
        }
    }
    let name = match name {
        "sans-serif" if generic => "Helvetica",
        "serif" if generic => "Times",
        "monospace" | "ui-monospace" if generic => "Menlo",
        "cursive" if generic => "Apple Chancery",
        "fantasy" if generic => "Papyrus",
        "math" if generic => "STIX Two Math",
        "ui-serif" if generic => "New York",
        _ if generic => return system(s),
        n => n,
    };
    let n = text(name);
    unsafe {
        for k in [kCTFontFamilyNameAttribute, kCTFontNameAttribute] {
            let d = Own::new(CTFontDescriptorCreateWithAttributes(dictionary(&[(k, n.get())]).get()))?;
            let must = array(&[k]);
            // Of a list of attributes a set is wanted; Core Text takes any collection that Core Foundation can count, but only sets are right.
            let Some(all) = Own::new(CTFontDescriptorCreateMatchingFontDescriptors(d.get(), set(&must).get())) else { continue };
            let mut best: Option<(f64, Own, bool)> = None;
            for i in 0..CFArrayGetCount(all.get()) {
                let Some(d) = Own::share(CFArrayGetValueAtIndex(all.get(), i)) else { continue };
                let Some(t) = Own::new(CTFontDescriptorCopyAttribute(d.get(), kCTFontTraitsAttribute)) else { continue };
                let get = |k| read_number(look_up(t.get(), k));
                // Bit 0: italic. The widths of Core Text go from -1 to 1.
                let italic = get(kCTFontSymbolicTrait) as u32 & 1 != 0 || get(kCTFontSlantTrait) > 0.01;
                let width = 100.0 + get(kCTFontWidthTrait) * 100.0;
                let w = to_css(get(kCTFontWeightTrait));
                let n = far(s.weight, (w, w)) + if italic == s.italic { 0.0 } else { 1e4 } + (width - s.width).abs() * 1e3;
                if best.as_ref().is_none_or(|b| n < b.0) {
                    best = Some((n, d, s.italic && !italic));
                }
            }
            if let Some((_, d, slant)) = best {
                return Some((d, slant));
            }
        }
    }
    None
}
fn set(a: &Own) -> Own {
    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFSetCreate(a: Ref, v: *const Ref, n: isize, c: *const std::ffi::c_void) -> Ref;
        static kCFTypeSetCallBacks: std::ffi::c_void;
    }
    unsafe {
        let v = [CFArrayGetValueAtIndex(a.get(), 0)];
        Own::new(CFSetCreate(null(), v.as_ptr(), 1, &kCFTypeSetCallBacks)).expect("a set")
    }
}
/// The font of the menus.
fn system(s: &Style) -> Option<(Own, bool)> {
    unsafe {
        // 2: the font of the system
        let f = Own::new(CTFontCreateUIFontForLanguage(2, 12.0, null()))?;
        let d = Own::new(CTFontCopyFontDescriptor(f.get()))?;
        let w = WEIGHTS.iter().min_by(|a, b| (a.0 - s.weight).abs().total_cmp(&(b.0 - s.weight).abs()))?.1;
        let traits = dictionary(&[(kCTFontWeightTrait, number(w).get()), (kCTFontSlantTrait, number(if s.italic { 1.0 } else { 0.0 }).get())]);
        Some((Own::new(CTFontDescriptorCreateCopyWithAttributes(d.get(), dictionary(&[(kCTFontTraitsAttribute, traits.get())]).get()))?, false))
    }
}

/// How the letters stand, beside the font.
#[derive(Clone, Debug, PartialEq)]
pub struct Setting {
    pub letter: f64,
    pub word: f64,
    pub right: bool,
    pub kern: bool,
}
/// A font of a certain size, ready to write with.
pub struct Font {
    font: Own,
    /// For small letters that are written as capitals.
    small: Option<Own>,
    pub size: f64,
    pub up: f64,
    pub down: f64,
}
impl Font {
    pub fn new(s: &Style) -> Answer<Font> {
        let mut faces: Vec<(Own, bool)> = s.families.iter().filter_map(|(n, g)| face(n, *g, s)).collect();
        if faces.is_empty() {
            faces.push(face("sans-serif", true, s).or_else(|| system(s)).ok_or("this system has no fonts")?);
        }
        unsafe {
            let (mut d, slant) = faces[0].clone();
            if faces.len() > 1 {
                let l: Vec<Ref> = faces[1..].iter().map(|f| f.0.get()).collect();
                d = Own::new(CTFontDescriptorCreateCopyWithAttributes(d.get(), dictionary(&[(kCTFontCascadeListAttribute, array(&l).get())]).get())).ok_or("no font")?;
            }
            // Leans as far as Chrome lets it lean.
            let lean = Matrix { c: 0.25, ..Matrix::ONE };
            // Core Text takes a size of 0 for 12.
            let font = Own::new(CTFontCreateWithFontDescriptor(d.get(), s.size.max(1e-3), if slant { &lean } else { null() })).ok_or("no font")?;
            let (up, down) = (CTFontGetAscent(font.get()), CTFontGetDescent(font.get()));
            // Capitals of seven tenths, as browsers make them for fonts that have none of their own.
            let small = if s.small { Own::new(CTFontCreateWithFontDescriptor(d.get(), s.size.max(1e-3) * 0.7, if slant { &lean } else { null() })) } else { None };
            Ok(Font { font, small, size: s.size, up, down })
        }
    }
    pub fn line(&self, s: &str, how: &Setting) -> Answer<Line> {
        unsafe {
            let (mut capitals, mut places) = (String::new(), vec![]);
            if self.small.is_some() {
                let mut at = 0;
                for c in s.chars() {
                    let from = at;
                    for u in c.to_uppercase() {
                        capitals.push(u);
                        at += u.len_utf16() as isize;
                    }
                    if c.is_lowercase() {
                        places.push(Range { at: from, n: at - from });
                    }
                }
            }
            let s = if self.small.is_some() { &capitals } else { s };
            let t = text(s);
            let a = Own::new(CFAttributedStringCreateMutable(null(), 0)).ok_or("no memory")?;
            CFAttributedStringReplaceString(a.get(), Range { at: 0, n: 0 }, t.get());
            let all = Range { at: 0, n: text_length(&t) };
            let put = |k, v| CFAttributedStringSetAttribute(a.get(), all, k, v);
            put(kCTFontAttributeName, self.font.get());
            for r in places {
                CFAttributedStringSetAttribute(a.get(), r, kCTFontAttributeName, self.small.as_ref().map_or(null(), Own::get));
            }
            put(kCTForegroundColorFromContextAttributeName, kCFBooleanTrue);
            if !how.kern {
                put(kCTKernAttributeName, number(0.0).get());
            }
            if how.letter != 0.0 {
                put(kCTTrackingAttributeName, number(how.letter).get());
                put(kCTLigatureAttributeName, number(0.0).get());
            }
            if how.word != 0.0 {
                for (i, _) in s.encode_utf16().enumerate().filter(|(_, c)| *c == 32 || *c == 160) {
                    CFAttributedStringSetAttribute(a.get(), Range { at: i as isize, n: 1 }, kCTTrackingAttributeName, number(how.letter + how.word).get());
                }
            }
            // 13: the main direction of the text
            let direction = how.right as i8;
            let p = ParagraphSetting { kind: 13, size: 1, value: &direction as *const i8 as *const _ };
            let p = Own::new(CTParagraphStyleCreate(&p, 1)).ok_or("no memory")?;
            put(kCTParagraphStyleAttributeName, p.get());
            let line = Own::new(CTLineCreateWithAttributedString(a.get())).ok_or("no line")?;
            let width = CTLineGetTypographicBounds(line.get(), std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut());
            Ok(Line { line, width, ink: RefCell::new(None) })
        }
    }
    /// How far below its line of letters a text is moved.
    pub fn base(&self, which: u32) -> f64 {
        // The square of the letter, cut where the font says.
        let em = self.size / (self.up + self.down).max(1e-9);
        match which {
            0 => self.up * em,                             // top
            1 => self.up * 0.8,                            // hanging
            2 => (self.up * em - self.down * em) / 2.0,    // middle
            4 => -self.down,                               // ideographic
            5 => -self.down * em,                          // bottom
            _ => 0.0,
        }
    }
}
/// One line of text, set.
pub struct Line {
    line: Own,
    pub width: f64,
    ink: RefCell<Option<Rect>>,
}
impl Line {
    pub fn get(&self) -> Ref {
        self.line.get()
    }
    /// What the letters cover, upwards from the line they stand on.
    pub fn ink(&self) -> Rect {
        // 8: from the shapes of the letters
        let r = *self.ink.borrow_mut().get_or_insert_with(|| unsafe { CTLineGetBoundsWithOptions(self.line.get(), 8) });
        if r.x.is_finite() && r.w > 0.0 { r } else { Rect::default() }
    }
    /// The shapes of the letters. Coloured ones have none.
    pub fn outline(&self, to: Ref, m: &Matrix) {
        unsafe {
            let runs = CTLineGetGlyphRuns(self.line.get());
            for i in 0..CFArrayGetCount(runs) {
                let run = CFArrayGetValueAtIndex(runs, i);
                let n = CTRunGetGlyphCount(run).max(0) as usize;
                let (mut glyphs, mut places) = (vec![0u16; n], vec![Point::default(); n]);
                let all = Range { at: 0, n: 0 };
                CTRunGetGlyphs(run, all, glyphs.as_mut_ptr());
                CTRunGetPositions(run, all, places.as_mut_ptr());
                let font = look_up(CTRunGetAttributes(run), kCTFontAttributeName);
                if font.is_null() {
                    continue;
                }
                for (g, p) in glyphs.iter().zip(&places) {
                    if let Some(shape) = Own::new(CTFontCreatePathForGlyph(font, *g, null())) {
                        let at = m.at(p.x, p.y);
                        CGPathAddPath(to, &Matrix { e: at.x, f: at.y, ..*m }, shape.get());
                    }
                }
            }
        }
    }
}

/// For scripts: `null` when it is no font.
pub fn check(s: &str, base: f64) -> Json {
    read(s, base).map_or(Json::Null, |f| json!({ "text": f.show(), "size": f.size }))
}
pub fn open(s: &str) -> Answer<Rc<Font>> {
    Font::new(&read(s, 10.0).ok_or("no font")?).map(Rc::new)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fonts_of_css() {
        for (s, want) in [
            ("20px serif", "20px serif"),
            ("20PX   SERIF", "20px serif"),
            ("bold italic 12pt/2 'My Font', Arial", "italic bold 16px \"My Font\", Arial"),
            ("small-caps 300 condensed 1.5em / normal a b, monospace", "small-caps 300 condensed 15px \"a b\", monospace"),
            ("normal normal 50% \"serif\"", "5px serif"),
            ("700 1e1px x", "bold 10px x"),
        ] {
            assert_eq!(read(s, 10.0).map(|f| f.show()).as_deref(), Some(want), "{s}");
        }
        for s in ["", "20px", "serif", "20 serif", "-1px serif", "20px 'open", "20px a,", "20px ,a", "bold bold 1px a", "20px serif;", "1px/ a", "20px {a", "italic", "inherit", "1px inherit", "é", "1é a", "20px a 'b'", "/", "1px/x a", "\\"] {
            assert_eq!(read(s, 10.0), None, "{s}");
        }
        assert_eq!(read("1e300px a", 10.0).unwrap().size, LARGEST);
    }
    #[test]
    fn nearest_weight() {
        let pick = |w: f64, l: &[f64]| l.iter().copied().min_by(|a, b| far(w, (*a, *a)).total_cmp(&far(w, (*b, *b)))).unwrap();
        assert_eq!(pick(400.0, &[300.0, 500.0, 700.0]), 500.0);
        assert_eq!(pick(400.0, &[300.0, 700.0]), 300.0);
        assert_eq!(pick(600.0, &[400.0, 900.0]), 900.0);
        assert_eq!(pick(300.0, &[200.0, 400.0]), 200.0);
    }
}
