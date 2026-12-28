//! The 2D canvas, painted by Core Graphics. Scripts send lists of words, as for the other contexts: flat.js writes them.
//! All numbers were looked at there, but only here they are checked: a list may hold anything.
use crate::check::Words;
use crate::gl::BUDGET;
use crate::letters::{self, Font, Line, Setting};
use crate::picture::{Held, How, Part, Picture, other_space};
use crate::quartz::*;
use serde_json::{Value as Json, json};
use std::collections::{HashMap, VecDeque};
use std::ptr::{null, null_mut};
use std::rc::Rc;

type Answer<T> = Result<T, String>;

/// Further away nothing can be seen, and Core Graphics may take long for it.
const FAR: f64 = 1e7;
/// Pages that save and never restore must not fill the memory.
const DEEPEST: usize = 20_000;
/// So many dashes in one line are painted; more would only take time.
const DASHES: f64 = 200_000.0;
/// Blend modes of Core Graphics that change also what lies beside the shape.
const WIDE: [i32; 4] = [18, 19, 22, 24];
const COPY: i32 = 17;
const CLEAR: i32 = 16;

thread_local!(static RGB: Own = Own::new(unsafe { CGColorSpaceCreateDeviceRGB() }).expect("colours"));
/// One set of colours for everything: then Core Graphics converts nothing.
fn rgb() -> Ref {
    RGB.with(Own::get)
}
fn near(x: f32) -> f64 {
    let x = x as f64;
    if x.is_nan() { 0.0 } else { x.clamp(-FAR, FAR) }
}

#[derive(Clone)]
enum Paint {
    Solid([f64; 4]),
    Line(Own, Point, Point),
    Round(Own, Point, f64, Point, f64),
    Cone(Own, Point, f64),
    /// A picture, its size, in which directions it is repeated, where it lies, and how it is smoothed.
    Tiles(Own, (f64, f64), (bool, bool), Matrix, i32),
    Nothing,
}
#[derive(Clone)]
struct Look {
    m: Matrix,
    alpha: f64,
    blend: i32,
    shadow: Option<([f64; 4], Point, f64)>,
    width: f64,
    cap: i32,
    join: i32,
    miter: f64,
    dash: Rc<(Vec<f64>, f64)>,
    paint: [Paint; 2],
    font: Option<(Rc<Font>, Rc<str>)>,
    how: Setting,
}
impl Look {
    fn new() -> Look {
        let black = Paint::Solid([0.0, 0.0, 0.0, 1.0]);
        Look {
            m: Matrix::ONE, alpha: 1.0, blend: 0, shadow: None, width: 1.0, cap: 0, join: 0, miter: 10.0, dash: Rc::default(), paint: [black.clone(), black], font: None,
            how: Setting { letter: 0.0, word: 0.0, right: false, kern: true },
        }
    }
}

const FULL: &str = "the page has no memory left for this canvas";
pub struct Flat {
    width: u32,
    height: u32,
    alpha: bool,
    /// Its points are in display-p3. Colours and pictures become so before they are painted.
    p3: bool,
    /// Empty until something is painted: many canvases are only made to look at letters.
    data: Vec<u8>,
    /// There was no memory for its points. Whoever reads it is told so and gets no empty picture: with a card process nobody waits for the painting itself.
    full: bool,
    context: Option<Own>,
    look: Look,
    kept: Vec<Look>,
    fonts: HashMap<Rc<str>, Rc<Font>>,
    /// The last lines, because pages measure a text and then write it.
    lines: VecDeque<(Rc<str>, Rc<str>, Setting, Rc<Line>)>,
    hit: bool,
}
impl Drop for Flat {
    fn drop(&mut self) {
        self.let_go();
    }
}

/// Closes what was opened, also when something in between ends early.
struct Saved(Ref);
impl Saved {
    fn new(c: Ref) -> Saved {
        unsafe { CGContextSaveGState(c) };
        Saved(c)
    }
}
impl Drop for Saved {
    fn drop(&mut self) {
        unsafe { CGContextRestoreGState(self.0) };
    }
}

/// A picture for Core Graphics that points at our points. It must not outlive them.
fn image(p: &Picture, p3: bool, copy: bool, smooth: bool) -> Option<Own> {
    if p.width == 0 || p.height == 0 || p.data.len() < p.width as usize * p.height as usize * 4 {
        return None;
    }
    if p.p3 != p3 {
        let how = How { multiply: p.multiplied, p3, ..How::default() };
        return image(&p.cut(Part::all(p), how).ok()?, p3, true, smooth);
    }
    unsafe {
        let from = if copy { Own::new(CGDataProviderCreateWithCFData(data(&p.data)?.get()))? } else { Own::new(CGDataProviderCreateWithData(null_mut(), p.data.as_ptr(), p.data.len(), null()))? };
        // Red first, alpha last: 1 multiplied, 3 not
        Own::new(CGImageCreate(p.width as usize, p.height as usize, 8, 32, p.width as usize * 4, rgb(), (4 << 12) | if p.multiplied { 1 } else { 3 }, from.get(), null(), smooth, 0))
    }
}

/// Reads a path: how many words, then letters with their points. Lines of no length are left out, because they have no direction and
/// Core Graphics would still draw their ends.
fn path(w: &mut Words, m: Option<&Matrix>) -> Answer<Own> {
    let n = w.int();
    let list = w.list(n, 1)?;
    let p = Own::new(unsafe { CGPathCreateMutable() }).ok_or("no memory")?;
    let mut l = Words::new(list);
    let m = m.map_or(null(), |m| m as *const Matrix);
    let (mut open, mut drawn, mut first, mut last) = (false, false, (0.0, 0.0), (0.0, 0.0));
    while l.more() {
        let what = l.next();
        if what > 4 || (what > 0 && !open) {
            return Err("this is no path".into());
        }
        let mut a = [(0.0, 0.0); 3];
        let n = [1, 1, 2, 3, 0][what as usize];
        a[..n].iter_mut().for_each(|p| *p = (near(l.float()), near(l.float())));
        if l.short {
            return Err("a path is too short".into());
        }
        open = true;
        if (1..4).contains(&what) && a[..n].iter().all(|p| *p == last) {
            continue;
        }
        // SAFETY: the path is ours and new, and all numbers are finite.
        unsafe {
            match what {
                0 => {
                    CGPathMoveToPoint(p.get(), m, a[0].0, a[0].1);
                    first = a[0];
                }
                1 => CGPathAddLineToPoint(p.get(), m, a[0].0, a[0].1),
                2 => CGPathAddQuadCurveToPoint(p.get(), m, a[0].0, a[0].1, a[1].0, a[1].1),
                3 => CGPathAddCurveToPoint(p.get(), m, a[0].0, a[0].1, a[1].0, a[1].1, a[2].0, a[2].1),
                _ if drawn => CGPathCloseSubpath(p.get()),
                _ => {}
            }
        }
        // What comes after a closed part begins where that began, and has nothing yet.
        drawn = (1..4).contains(&what);
        last = if n == 0 { first } else { a[n - 1] };
    }
    Ok(p)
}
/// A colour of sRGB for a canvas.
fn color(c: [f64; 4], p3: bool) -> [f64; 4] {
    let c = c.map(|x| x.clamp(0.0, 1.0));
    if !p3 {
        return c;
    }
    let [r, g, b] = other_space([c[0] as f32, c[1] as f32, c[2] as f32], true);
    [r as f64, g as f64, b as f64, c[3]]
}
fn gradient(w: &mut Words, p3: bool) -> Answer<Option<Own>> {
    let n = w.int();
    let list = w.list(n, 5)?;
    let mut l = Words::new(list);
    let (mut places, mut colors) = (vec![], vec![]);
    while l.more() {
        places.push(near(l.float()).clamp(0.0, 1.0));
        colors.extend(color([0; 4].map(|_| near(l.float())), p3));
    }
    // SAFETY: both lists have as many entries as is said.
    Ok(if places.is_empty() { None } else { Own::new(unsafe { CGGradientCreateWithColorComponents(rgb(), colors.as_ptr(), places.as_ptr(), places.len()) }) })
}

impl Flat {
    pub fn new(width: u32, height: u32, alpha: bool, p3: bool, most: u64) -> Answer<Flat> {
        let mut f = Flat { width: 0, height: 0, alpha, p3, data: vec![], full: false, context: None, look: Look::new(), kept: vec![], fonts: HashMap::new(), lines: VecDeque::new(), hit: false };
        f.resize(width, height, most)?;
        Ok(f)
    }
    fn let_go(&mut self) {
        self.context = None;
        BUDGET.lock().unwrap().change(self.data.len() as u64, 0);
        self.data = vec![];
    }
    /// A new size, or the same: everything is as at the beginning.
    pub fn resize(&mut self, width: u32, height: u32, most: u64) -> Answer<()> {
        self.let_go();
        (self.look, self.kept) = (Look::new(), vec![]);
        (self.width, self.height, self.full) = (0, 0, false);
        if width > 65535 || height > 65535 || width as u64 * height as u64 > most {
            return Err("the canvas is too large".into());
        }
        (self.width, self.height) = (width, height);
        Ok(())
    }
    /// The context of Core Graphics. Our points begin at the top, its at the bottom.
    fn open(&mut self) -> Answer<Ref> {
        if let Some(c) = &self.context {
            return Ok(c.get());
        }
        let (w, h) = (self.width as usize, self.height as usize);
        if w == 0 || h == 0 {
            return Err("the canvas has no points".into());
        }
        if self.data.is_empty() {
            if !BUDGET.lock().unwrap().change(0, (w * h * 4) as u64) {
                self.full = true;
                return Err(FULL.into());
            }
            self.data = vec![0; w * h * 4];
            if !self.alpha {
                self.data.chunks_exact_mut(4).for_each(|p| p[3] = 255);
            }
        }
        // SAFETY: the points live as long as the context: both are dropped together, and the list never grows.
        unsafe {
            let c = Own::new(CGBitmapContextCreate(self.data.as_mut_ptr() as Bytes, w, h, 8, w * 4, rgb(), (4 << 12) | if self.alpha { 1 } else { 5 })).ok_or("no memory for a canvas")?;
            CGContextConcatCTM(c.get(), Matrix { a: 1.0, b: 0.0, c: 0.0, d: -1.0, e: 0.0, f: h as f64 });
            CGContextSetShouldSmoothFonts(c.get(), false);
            CGContextSetFillColorSpace(c.get(), rgb());
            CGContextSetStrokeColorSpace(c.get(), rgb());
            // Clips stay when a picture was read in between.
            CGContextSaveGState(c.get());
            Ok(self.context.insert(c).get())
        }
    }
    fn everything(&self) -> Rect {
        Rect { x: 0.0, y: 0.0, w: self.width as f64, h: self.height as f64 }
    }

    /// Paints with everything that is set. `simple`: `f` paints one thing in one colour, so that its shadow needs no layer.
    fn draw(&mut self, simple: bool, f: impl FnOnce(Ref, &Look)) -> Answer<()> {
        let c = self.open()?;
        let look = &self.look;
        let _saved = Saved::new(c);
        // SAFETY: the context is open; every layer that begins here ends here.
        unsafe {
            let mut blend = look.blend;
            if blend == CLEAR {
                CGContextSetBlendMode(c, CLEAR);
                CGContextFillRect(c, self.everything());
                return Ok(());
            }
            if blend == COPY {
                CGContextSetBlendMode(c, CLEAR);
                CGContextFillRect(c, self.everything());
                blend = 0;
            }
            CGContextSetAlpha(c, look.alpha);
            CGContextSetBlendMode(c, blend);
            if let Some((color, d, blur)) = &look.shadow {
                if let Some(color) = Own::new(CGColorCreate(rgb(), color.as_ptr())) {
                    CGContextSetShadowWithColor(c, Point { x: d.x, y: -d.y }, *blur, color.get());
                }
            }
            let layer = WIDE.contains(&blend) || (look.shadow.is_some() && !simple);
            if layer {
                CGContextBeginTransparencyLayer(c, null());
            }
            f(c, look);
            if layer {
                CGContextEndTransparencyLayer(c);
            }
        }
        Ok(())
    }
    /// Fills what the clip leaves. The page's coordinates are set.
    fn cover(c: Ref, paint: &Paint) {
        // 3: also before the first and after the last colour
        unsafe {
            match paint {
                Paint::Line(g, a, b) if a != b => CGContextDrawLinearGradient(c, g.get(), *a, *b, 3),
                Paint::Round(g, a, ar, b, br) if a != b || ar != br => CGContextDrawRadialGradient(c, g.get(), *a, *ar, *b, *br, 3),
                Paint::Cone(g, at, angle) => CGContextDrawConicGradient(c, g.get(), *at, *angle),
                Paint::Tiles(i, (w, h), (x, y), m, smooth) if m.invert().is_some() => {
                    CGContextConcatCTM(c, *m);
                    CGContextSetInterpolationQuality(c, *smooth);
                    if !x || !y {
                        CGContextClipToRect(c, Rect { x: if *x { -FAR } else { 0.0 }, y: if *y { -FAR } else { 0.0 }, w: if *x { 2.0 * FAR } else { *w }, h: if *y { 2.0 * FAR } else { *h } });
                    }
                    CGContextConcatCTM(c, Matrix { a: 1.0, b: 0.0, c: 0.0, d: -1.0, e: 0.0, f: *h });
                    let r = Rect { x: 0.0, y: 0.0, w: *w, h: *h };
                    if *x || *y { CGContextDrawTiledImage(c, r, i.get()) } else { CGContextDrawImage(c, r, i.get()) }
                }
                _ => {}
            }
        }
    }
    /// Fills a path in points of the canvas.
    fn fill(&mut self, p: &Own, even: bool, which: usize) -> Answer<()> {
        if self.look.m.invert().is_none() {
            return Ok(());
        }
        let simple = matches!(self.look.paint[which], Paint::Solid(_));
        self.draw(simple, |c, look| unsafe {
            CGContextAddPath(c, p.get());
            match &look.paint[which] {
                Paint::Solid(x) => {
                    CGContextSetRGBFillColor(c, x[0], x[1], x[2], x[3]);
                    CGContextDrawPath(c, even as i32);
                }
                paint => {
                    if even { CGContextEOClip(c) } else { CGContextClip(c) }
                    CGContextConcatCTM(c, look.m);
                    Self::cover(c, paint);
                }
            }
        })
    }
    /// Whether the dashes of a line can be counted in a reasonable time.
    fn dashes(&self, p: &Own) -> bool {
        let r = unsafe { CGPathGetBoundingBox(p.get()) };
        let one: f64 = self.look.dash.0.iter().sum();
        !self.look.dash.0.is_empty() && (r.w + r.h) / one.max(1e-9) < DASHES
    }
    /// The line around a path, as a shape. The path is in points of the canvas.
    fn stroke(&mut self, p: &Own) -> Answer<()> {
        let Some(back) = self.look.m.invert() else { return Ok(()) };
        let Some(p) = Own::new(unsafe { CGPathCreateCopyByTransformingPath(p.get(), &back) }) else { return Ok(()) };
        let dashes = self.dashes(&p);
        let simple = matches!(self.look.paint[1], Paint::Solid(_));
        self.draw(simple, |c, look| unsafe {
            CGContextConcatCTM(c, look.m);
            CGContextSetLineWidth(c, look.width);
            CGContextSetLineCap(c, look.cap);
            CGContextSetLineJoin(c, look.join);
            CGContextSetMiterLimit(c, look.miter);
            if dashes {
                CGContextSetLineDash(c, look.dash.1, look.dash.0.as_ptr(), look.dash.0.len());
            }
            CGContextAddPath(c, p.get());
            match &look.paint[1] {
                Paint::Solid(x) => {
                    CGContextSetRGBStrokeColor(c, x[0], x[1], x[2], x[3]);
                    CGContextDrawPath(c, 2);
                }
                paint => {
                    CGContextReplacePathWithStrokedPath(c);
                    CGContextClip(c);
                    Self::cover(c, paint);
                }
            }
        })
    }
    fn rectangle(&mut self, kind: u32, r: Rect) -> Answer<()> {
        if self.look.m.invert().is_none() {
            return Ok(());
        }
        match kind {
            0 if matches!(self.look.paint[0], Paint::Solid(_)) => self.draw(true, |c, look| unsafe {
                let Paint::Solid(x) = look.paint[0] else { return };
                CGContextConcatCTM(c, look.m);
                CGContextSetRGBFillColor(c, x[0], x[1], x[2], x[3]);
                CGContextFillRect(c, r);
            }),
            2 => {
                let c = self.open()?;
                let _saved = Saved::new(c);
                unsafe {
                    CGContextSetBlendMode(c, CLEAR);
                    CGContextConcatCTM(c, self.look.m);
                    CGContextFillRect(c, r);
                }
                Ok(())
            }
            _ => {
                let p = Own::new(unsafe { CGPathCreateMutable() }).ok_or("no memory")?;
                let m = self.look.m;
                unsafe {
                    // Not as a rectangle of Core Graphics: that begins somewhere else when a side is negative, which dashes show.
                    CGPathMoveToPoint(p.get(), &m, r.x, r.y);
                    CGPathAddLineToPoint(p.get(), &m, r.x + r.w, r.y);
                    CGPathAddLineToPoint(p.get(), &m, r.x + r.w, r.y + r.h);
                    CGPathAddLineToPoint(p.get(), &m, r.x, r.y + r.h);
                    CGPathCloseSubpath(p.get());
                }
                if kind == 1 { self.stroke(&p) } else { self.fill(&p, false, 0) }
            }
        }
    }
    /// Part `from` of a picture into `to`; both have positive sizes.
    fn picture_into(&mut self, p: &Picture, from: Rect, to: Rect, smooth: i32) -> Answer<()> {
        if self.look.m.invert().is_none() || from.w <= 0.0 || from.h <= 0.0 {
            return Ok(());
        }
        let Some(i) = image(p, self.p3, false, smooth != 1) else { return Ok(()) };
        let whole = [from.x, from.y, from.w, from.h].iter().all(|x| x.fract() == 0.0);
        let all = from == Rect { x: 0.0, y: 0.0, w: p.width as f64, h: p.height as f64 };
        let i = if whole && !all { Own::new(unsafe { CGImageCreateWithImageInRect(i.get(), from) }).ok_or("no such part of a picture")? } else { i };
        self.draw(whole, |c, look| unsafe {
            CGContextConcatCTM(c, look.m);
            CGContextSetInterpolationQuality(c, smooth);
            // A part that ends between two points: the whole picture, larger, with the rest cut off.
            let r = if whole { to } else {
                CGContextClipToRect(c, to);
                let (x, y) = (to.w / from.w, to.h / from.h);
                Rect { x: to.x - from.x * x, y: to.y - from.y * y, w: p.width as f64 * x, h: p.height as f64 * y }
            };
            CGContextConcatCTM(c, Matrix { a: 1.0, b: 0.0, c: 0.0, d: -1.0, e: r.x, f: r.y + r.h });
            CGContextDrawImage(c, Rect { x: 0.0, y: 0.0, ..r }, i.get());
        })
    }

    fn font(&mut self) -> Answer<(Rc<Font>, Rc<str>)> {
        if self.look.font.is_none() {
            self.set_font("10px sans-serif")?;
        }
        self.look.font.clone().ok_or_else(|| "no font".into())
    }
    fn set_font(&mut self, s: &str) -> Answer<()> {
        let f = match self.fonts.get_key_value(s) {
            Some((k, f)) => (f.clone(), k.clone()),
            None => {
                if self.fonts.len() >= 64 {
                    self.fonts.clear();
                }
                let (f, k): (_, Rc<str>) = (letters::open(s)?, s.into());
                self.fonts.insert(k.clone(), f.clone());
                (f, k)
            }
        };
        self.look.font = Some(f);
        Ok(())
    }
    /// Fonts of the page came or went: what was set with others is made again.
    pub fn fonts_changed(&mut self) {
        self.fonts.clear();
        self.lines.clear();
        for l in self.kept.iter_mut().chain([&mut self.look]) {
            if let Some((f, k)) = &mut l.font {
                if let Ok(new) = letters::open(k) {
                    *f = new;
                }
            }
        }
    }
    fn line(&mut self, s: &str) -> Answer<(Rc<Font>, Rc<Line>)> {
        let (font, name) = self.font()?;
        if let Some(l) = self.lines.iter().find(|l| *l.0 == *s && l.1 == name && l.2 == self.look.how) {
            return Ok((font, l.3.clone()));
        }
        let l = Rc::new(font.line(s, &self.look.how)?);
        if self.lines.len() >= 32 {
            self.lines.pop_front();
        }
        if s.len() < 10_000 {
            self.lines.push_back((s.into(), name, self.look.how.clone(), l.clone()));
        }
        Ok((font, l))
    }
    /// How far left of the given place a line begins: 0 left, 1 right, 2 middle.
    fn shift(align: u32, width: f64) -> f64 {
        match align {
            1 => width,
            2 => width / 2.0,
            _ => 0.0,
        }
    }
    fn write(&mut self, s: &str, stroke: bool, at: Point, most: f64, align: u32, base: u32) -> Answer<()> {
        if self.look.m.invert().is_none() || most == 0.0 {
            return Ok(());
        }
        let (font, line) = self.line(s)?;
        if font.size <= 0.0 {
            return Ok(());
        }
        let narrow = if most > 0.0 && line.width > most { most / line.width } else { 1.0 };
        let place = Matrix { a: narrow, b: 0.0, c: 0.0, d: 1.0, e: at.x - Self::shift(align, line.width * narrow), f: at.y + font.base(base) };
        if let (false, Paint::Solid(x)) = (stroke, &self.look.paint[0]) {
            let x = *x;
            return self.draw(true, |c, look| unsafe {
                CGContextConcatCTM(c, look.m);
                CGContextConcatCTM(c, place);
                CGContextSetRGBFillColor(c, x[0], x[1], x[2], x[3]);
                CGContextSetTextMatrix(c, Matrix { d: -1.0, ..Matrix::ONE });
                CGContextSetTextPosition(c, 0.0, 0.0);
                CTLineDraw(line.get(), c);
            });
        }
        let p = Own::new(unsafe { CGPathCreateMutable() }).ok_or("no memory")?;
        line.outline(p.get(), &Matrix { d: -1.0, ..place });
        let m = self.look.m;
        let Some(p) = Own::new(unsafe { CGPathCreateCopyByTransformingPath(p.get(), &m) }) else { return Ok(()) };
        if stroke { self.stroke(&p) } else { self.fill(&p, false, 0) }
    }

    fn paint(w: &mut Words, pictures: &mut HashMap<u32, Held>, most: u64, p3: bool) -> Answer<Paint> {
        let kind = w.next();
        let mut at = || near(w.float());
        Ok(match kind {
            0 => Paint::Solid(color([at(), at(), at(), at()], p3)),
            1 => {
                let (a, b) = (Point { x: at(), y: at() }, Point { x: at(), y: at() });
                gradient(w, p3)?.map_or(Paint::Nothing, |g| Paint::Line(g, a, b))
            }
            2 => {
                let (a, ar, b, br) = (Point { x: at(), y: at() }, at().max(0.0), Point { x: at(), y: at() }, at().max(0.0));
                gradient(w, p3)?.map_or(Paint::Nothing, |g| Paint::Round(g, a, ar, b, br))
            }
            3 => {
                let (a, angle) = (Point { x: at(), y: at() }, at());
                gradient(w, p3)?.map_or(Paint::Nothing, |g| Paint::Cone(g, a, angle))
            }
            4 => {
                let (id, repeat, smooth) = (w.next(), w.next(), quality(w.next()));
                let m = matrix(w);
                let p = pictures.get_mut(&id).ok_or("no such picture")?.points(most)?;
                image(p, p3, true, smooth != 1).map_or(Paint::Nothing, |i| Paint::Tiles(i, (p.width as f64, p.height as f64), (repeat & 1 != 0, repeat & 2 != 0), m, smooth))
            }
            _ => return Err("unknown paint".into()),
        })
    }

    pub fn run(&mut self, list: &[u32], texts: &[String], pictures: &mut HashMap<u32, Held>, most: u64) -> Answer<()> {
        let mut w = Words::new(list);
        while w.more() {
            let what = w.next();
            match what {
                1 => self.look.m = matrix(&mut w),
                2 | 3 | 5 => {
                    // rule or nothing, whether the path is in the page's coordinates, the path
                    let (even, own) = (w.next() == 1, w.next() == 1);
                    let m = self.look.m;
                    let p = path(&mut w, own.then_some(&m))?;
                    if w.short {
                        break;
                    }
                    match what {
                        2 => self.fill(&p, even, 0)?,
                        3 => self.stroke(&p)?,
                        _ => {
                            let c = self.open()?;
                            // An empty clip leaves nothing: Core Graphics would leave everything.
                            unsafe {
                                CGContextAddPath(c, p.get());
                                let r = CGPathGetBoundingBox(p.get());
                                if !r.x.is_finite() || r.w <= 0.0 || r.h <= 0.0 {
                                    CGContextClipToRect(c, Rect { x: -9.0, y: -9.0, w: 1.0, h: 1.0 });
                                } else if even {
                                    CGContextEOClip(c)
                                } else {
                                    CGContextClip(c)
                                }
                            }
                        }
                    }
                }
                4 => {
                    // whether a point lies in a path (0, 1: rule) or on its line (2)
                    let (kind, own) = (w.next(), w.next() == 1);
                    let at = Point { x: near(w.float()), y: near(w.float()) };
                    let m = self.look.m;
                    let p = path(&mut w, own.then_some(&m))?;
                    self.hit = !w.short && self.hits(&p, kind, at);
                }
                6 => {
                    if self.kept.len() >= DEEPEST {
                        return Err("too many states are saved".into());
                    }
                    let c = self.open()?;
                    unsafe { CGContextSaveGState(c) };
                    self.kept.push(self.look.clone());
                }
                7 => {
                    if let Some(l) = self.kept.pop() {
                        let c = self.open()?;
                        unsafe { CGContextRestoreGState(c) };
                        self.look = l;
                    }
                }
                8 => self.look.alpha = near(w.float()).clamp(0.0, 1.0),
                9 => self.look.blend = w.next().min(27) as i32,
                10 => {
                    let color = color([0; 4].map(|_| near(w.float())), self.p3);
                    let (d, blur) = (Point { x: near(w.float()), y: near(w.float()) }, near(w.float()).clamp(0.0, 4096.0));
                    self.look.shadow = (color[3] > 0.0 && (d != Point::default() || blur > 0.0)).then_some((color, d, blur));
                }
                11 => {
                    self.look.width = near(w.float()).abs();
                    (self.look.cap, self.look.join, self.look.miter) = (w.next().min(2) as i32, w.next().min(2) as i32, near(w.float()).abs());
                    let (from, n) = (near(w.float()), w.int());
                    let l: Vec<f64> = w.list(n, 1)?.iter().map(|x| near(f32::from_bits(*x)).max(0.0)).collect();
                    self.look.dash = Rc::new(if l.len() > 1000 || l.iter().sum::<f64>() <= 0.0 { Default::default() } else { (l, from) });
                }
                12 => {
                    let which = w.next() as usize & 1;
                    self.look.paint[which] = Self::paint(&mut w, pictures, most, self.p3)?;
                }
                13 => {
                    let (id, smooth) = (w.next(), quality(w.next()));
                    let mut r = [0; 8].map(|_| near(w.float()));
                    if w.short {
                        break;
                    }
                    let h = pictures.get_mut(&id).ok_or("no such picture")?;
                    h.painted();
                    let p = h.points(most)?;
                    // Only what the picture has.
                    let (sx, sy) = (r[6] / r[2], r[7] / r[3]);
                    let (right, bottom) = ((r[0] + r[2]).min(p.width as f64), (r[1] + r[3]).min(p.height as f64));
                    let (left, top) = (r[0].max(0.0), r[1].max(0.0));
                    if !(sx.is_finite() && sy.is_finite() && right > left && bottom > top) {
                        continue;
                    }
                    (r[4], r[5]) = (r[4] + (left - r[0]) * sx, r[5] + (top - r[1]) * sy);
                    let from = Rect { x: left, y: top, w: right - left, h: bottom - top };
                    self.picture_into(p, from, Rect { x: r[4], y: r[5], w: from.w * sx, h: from.h * sy }, smooth)?;
                }
                14 => {
                    let kind = w.next();
                    let r = Rect { x: near(w.float()), y: near(w.float()), w: near(w.float()), h: near(w.float()) };
                    self.rectangle(kind, r)?;
                }
                15 => {
                    let (stroke, s) = (w.next() == 1, w.next());
                    let (at, most, align, base) = (Point { x: near(w.float()), y: near(w.float()) }, near(w.float()), w.next(), w.next());
                    if w.short {
                        break;
                    }
                    self.write(texts.get(s as usize).ok_or("no such text")?, stroke, at, most, align, base)?;
                }
                16 => {
                    let s = w.next();
                    self.set_font(texts.get(s as usize).ok_or("no such text")?)?;
                    self.look.how = Setting { letter: near(w.float()), word: near(w.float()), right: w.next() == 1, kern: w.next() == 1 };
                }
                17 => {
                    let (a, b) = (self.width, self.height);
                    self.resize(a, b, u64::MAX)?;
                }
                _ => return Err(format!("unknown command {what}")),
            }
        }
        if w.short { Err("the list of commands is too short".into()) } else { Ok(()) }
    }
    fn hits(&self, p: &Own, kind: u32, at: Point) -> bool {
        unsafe {
            if kind < 2 {
                return CGPathContainsPoint(p.get(), null(), at, kind == 1) || self.on_edge(p, at);
            }
            let l = &self.look;
            let Some(back) = l.m.invert() else { return false };
            let Some(mut own) = Own::new(CGPathCreateCopyByTransformingPath(p.get(), &back)) else { return false };
            if self.dashes(&own) {
                let Some(d) = Own::new(CGPathCreateCopyByDashingPath(own.get(), null(), l.dash.1, l.dash.0.as_ptr(), l.dash.0.len())) else { return false };
                own = d;
            }
            let Some(s) = Own::new(CGPathCreateCopyByStrokingPath(own.get(), null(), l.width, l.cap, l.join, l.miter)) else { return false };
            CGPathContainsPoint(s.get(), null(), back.at(at.x, at.y), false)
        }
    }
    /// Points on the edge count as inside; Core Graphics counts only those at the left and the top.
    fn on_edge(&self, p: &Own, at: Point) -> bool {
        unsafe { Own::new(CGPathCreateCopyByStrokingPath(p.get(), null(), 1e-3, 0, 1, 1.0)).is_some_and(|s| CGPathContainsPoint(s.get(), null(), at, false)) }
    }
    pub fn ask(&mut self, name: &str, j: &Json) -> Answer<Json> {
        match name {
            "hit" => Ok(json!(self.hit)),
            // text, align, base line
            "measure" => {
                let s = j[0].as_str().ok_or("no text")?;
                let (font, line) = self.line(s)?;
                let (left, base) = (Self::shift(j[1].as_u64().unwrap_or(0) as u32, line.width), font.base(j[2].as_u64().unwrap_or(3) as u32));
                let ink = line.ink();
                let em = font.size / (font.up + font.down).max(1e-9);
                Ok(json!([
                    line.width, left - ink.x, ink.x + ink.w - left, font.up - base, font.down + base, ink.y + ink.h - base, -ink.y + base, font.up * em - base, font.down * em + base,
                    font.up * 0.8 - base, -base, -font.down - base
                ]))
            }
            _ => Err("unknown question".into()),
        }
    }

    /// Points of a part, not multiplied; outside of the canvas they are empty. The size was checked by the script and is checked here.
    pub fn get(&mut self, x: i32, y: i32, w: u32, h: u32) -> Answer<Vec<u8>> {
        let n = w as u64 * h as u64;
        if n == 0 || n > 1 << 28 {
            return Err("the part is empty or too large".into());
        }
        if self.full {
            return Err(FULL.into());
        }
        let mut out = vec![0u8; n as usize * 4];
        self.common(x, y, w, h, |mine, theirs, len| {
            let (from, to) = (&self.data[mine..mine + len], &mut out[theirs..theirs + len]);
            for (a, b) in from.chunks_exact(4).zip(to.chunks_exact_mut(4)) {
                match a[3] {
                    0 => {}
                    255 => b.copy_from_slice(a),
                    n => {
                        for i in 0..3 {
                            b[i] = ((a[i] as u32 * 255 + n as u32 / 2) / n as u32).min(255) as u8;
                        }
                        b[3] = n;
                    }
                }
            }
        });
        Ok(out)
    }
    /// The rows that a part and the canvas have in common: where they begin in both, in bytes, and how long they are.
    fn common(&self, x: i32, y: i32, w: u32, h: u32, mut f: impl FnMut(usize, usize, usize)) {
        if self.data.is_empty() {
            return;
        }
        let (x, y) = (x as i64, y as i64);
        let (left, right) = (x.max(0), (x + w as i64).min(self.width as i64));
        if left >= right {
            return;
        }
        for row in y.max(0)..(y + h as i64).min(self.height as i64) {
            f(((row * self.width as i64 + left) * 4) as usize, (((row - y) * w as i64 + left - x) * 4) as usize, ((right - left) * 4) as usize);
        }
    }
    /// Puts points into the canvas as they are: nothing that is set matters. `part`: x, y, width, height of the part that is wanted.
    pub fn put(&mut self, data: &[u8], w: u32, h: u32, x: i32, y: i32, part: [i32; 4]) -> Answer<()> {
        if data.len() as u64 != w as u64 * h as u64 * 4 {
            return Err("the points do not fit their size".into());
        }
        let [px, py, pw, ph] = part.map(|x| x as i64);
        let (px, right) = (px.max(0), (px + pw).min(w as i64));
        let (py, bottom) = (py.max(0), (py + ph).min(h as i64));
        if px >= right || py >= bottom || self.width == 0 || self.height == 0 {
            return Ok(());
        }
        self.open()?;
        let mut rows = vec![];
        self.common(x, y, w, h, |mine, theirs, len| rows.push((mine, theirs, len)));
        for (mine, theirs, len) in rows {
            let row = (theirs / 4 / w as usize) as i64;
            if row < py || row >= bottom {
                continue;
            }
            let first = (theirs / 4 % w as usize) as i64;
            for i in 0..len / 4 {
                if (px..right).contains(&(first + i as i64)) {
                    let (a, b) = (&data[theirs + i * 4..][..4], &mut self.data[mine + i * 4..][..4]);
                    let n = if self.alpha { a[3] } else { 255 } as u32;
                    for k in 0..3 {
                        b[k] = ((a[k] as u32 * n + 127) / 255) as u8;
                    }
                    b[3] = n as u8;
                }
            }
        }
        Ok(())
    }
    pub fn picture(&mut self) -> Answer<Picture> {
        if self.full {
            return Err(FULL.into());
        }
        let n = self.width as usize * self.height as usize * 4;
        let data = if self.data.is_empty() { if self.alpha { vec![0; n] } else { [0, 0, 0, 255].repeat(n / 4) } } else { self.data.clone() };
        Ok(Picture { p3: self.p3, ..Picture::new(self.width, self.height, data, true)? })
    }
}
fn quality(x: u32) -> i32 {
    // none, low, medium, high: Core Graphics has its own numbers
    [1, 2, 4, 3][x.min(3) as usize]
}
fn matrix(w: &mut Words) -> Matrix {
    let mut at = || near(w.float());
    Matrix { a: at(), b: at(), c: at(), d: at(), e: at(), f: at() }
}

/// A picture in another size.
pub fn scale(p: &Picture, w: u32, h: u32, how: u32, most: u64) -> Answer<Picture> {
    if w == 0 || h == 0 {
        return Err("the new size is zero".into());
    }
    let mut f = Flat::new(w, h, true, p.p3, most)?;
    f.look.blend = COPY;
    f.picture_into(p, Rect { x: 0.0, y: 0.0, w: p.width as f64, h: p.height as f64 }, Rect { x: 0.0, y: 0.0, w: w as f64, h: h as f64 }, quality(how))?;
    f.picture()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn words(l: &[f32]) -> Vec<u32> {
        l.iter().map(|x| x.to_bits()).collect()
    }
    fn dot(f: &mut Flat, x: i32, y: i32) -> [u8; 4] {
        f.get(x, y, 1, 1).unwrap().try_into().unwrap()
    }
    #[test]
    fn lists_that_are_wrong() {
        let mut f = Flat::new(8, 8, true, false, 1000).unwrap();
        let mut none = HashMap::new();
        for l in [
            vec![1], vec![2, 0, 0], vec![2, 0, 0, u32::MAX], vec![2, 0, 0, 3, 1, 0, 0], vec![2, 0, 0, 2, 0, 0], vec![2, 0, 0, 1, 9], vec![12, 0, 1, 0, 0, 0, 0, u32::MAX], vec![12, 0, 1, 0, 0, 0, 0, 0x4000_0000],
            vec![12, 0, 4, 1, 3, 0, 0, 0, 0, 0, 0, 0], vec![12, 0, 9], vec![13, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0], vec![15, 0, 5, 0, 0, 0, 0, 0], vec![16, 1, 0, 0, 0, 0], vec![99], vec![11, 0, 0, 0, 0, 0, u32::MAX],
        ] {
            assert!(f.run(&l, &[], &mut none, 1000).is_err(), "{l:?}");
        }
        assert!(Flat::new(65536, 1, true, false, u64::MAX).is_err() && Flat::new(100, 100, true, false, 9999).is_err());
        assert!(f.get(0, 0, 0, 5).is_err() && f.get(0, 0, 1 << 20, 1 << 20).is_err());
        assert!(f.put(&[0; 15], 2, 2, 0, 0, [0, 0, 2, 2]).is_err());
    }
    #[test]
    fn numbers_that_are_wild() {
        let mut f = Flat::new(8, 8, true, false, 1000).unwrap();
        let mut none = HashMap::new();
        for x in [f32::NAN, f32::INFINITY, -f32::INFINITY, f32::MAX, 1e-45, -0.0] {
            let mut l = vec![1];
            l.extend(words(&[x, 0.0, 0.0, 1.0, x, 0.0]));
            l.extend([14, 0]);
            l.extend(words(&[x, x, 5.0, x]));
            l.extend([11]);
            l.extend(words(&[x]));
            l.extend([1, 1]);
            l.extend(words(&[x, x]));
            l.push(2);
            l.extend(words(&[x, 1.0]));
            l.extend([3, 0, 1, 6, 0]);
            l.extend(words(&[x, 0.0]));
            l.push(1);
            l.extend(words(&[5.0, x]));
            f.run(&l, &[], &mut none, 1000).unwrap();
        }
        for (x, y) in [(i32::MIN, i32::MIN), (i32::MAX, i32::MAX), (-1, -1), (7, 7)] {
            f.get(x, y, 3, 3).unwrap();
            f.put(&[9; 36], 3, 3, x, y, [i32::MIN, i32::MIN, i32::MAX, i32::MAX]).unwrap();
        }
    }
    #[test]
    fn paints_and_reads() {
        let mut f = Flat::new(4, 4, true, false, 1000).unwrap();
        let mut l = vec![12, 0, 0];
        l.extend(words(&[1.0, 0.0, 0.0, 0.5]));
        l.extend([14, 0]);
        l.extend(words(&[0.0, 0.0, 2.0, 4.0]));
        f.run(&l, &[], &mut HashMap::new(), 1000).unwrap();
        assert_eq!((dot(&mut f, 0, 0), dot(&mut f, 3, 3), dot(&mut f, -1, 0)), ([255, 0, 0, 128], [0; 4], [0; 4]));
        f.put(&[10, 20, 30, 255, 1, 2, 3, 255], 2, 1, 2, 3, [1, 0, 1, 1]).unwrap();
        assert_eq!((dot(&mut f, 2, 3), dot(&mut f, 3, 3)), ([0; 4], [1, 2, 3, 255]));
    }
}
