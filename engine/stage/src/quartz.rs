//! What we use of Core Graphics and Core Text of macOS, and nothing more. Everything here is called on one thread.
#![allow(non_upper_case_globals, clashing_extern_declarations)]
use std::ffi::c_void;

pub type Ref = *const c_void;
pub type Bytes = *mut c_void;

/// A thing of Core Foundation that we own.
pub struct Own(Ref);
impl Own {
    /// For what a function with `Create` or `Copy` in its name gives.
    pub fn new(p: Ref) -> Option<Own> {
        if p.is_null() { None } else { Some(Own(p)) }
    }
    /// For what somebody else owns too.
    pub fn share(p: Ref) -> Option<Own> {
        if p.is_null() { None } else { Some(Own(unsafe { CFRetain(p) })) }
    }
    pub fn get(&self) -> Ref {
        self.0
    }
}
impl Clone for Own {
    fn clone(&self) -> Own {
        Own(unsafe { CFRetain(self.0) })
    }
}
impl Drop for Own {
    fn drop(&mut self) {
        unsafe { CFRelease(self.0) }
    }
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}
/// x' = a x + c y + e, y' = b x + d y + f
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Matrix {
    pub a: f64,
    pub b: f64,
    pub c: f64,
    pub d: f64,
    pub e: f64,
    pub f: f64,
}
impl Matrix {
    pub const ONE: Matrix = Matrix { a: 1.0, b: 0.0, c: 0.0, d: 1.0, e: 0.0, f: 0.0 };
    pub fn invert(&self) -> Option<Matrix> {
        let n = self.a * self.d - self.b * self.c;
        if !n.is_finite() || n.abs() < 1e-30 {
            return None;
        }
        let m = Matrix { a: self.d / n, b: -self.b / n, c: -self.c / n, d: self.a / n, e: (self.c * self.f - self.d * self.e) / n, f: (self.b * self.e - self.a * self.f) / n };
        [m.a, m.b, m.c, m.d, m.e, m.f].iter().all(|x| x.is_finite()).then_some(m)
    }
    pub fn at(&self, x: f64, y: f64) -> Point {
        Point { x: self.a * x + self.c * y + self.e, y: self.b * x + self.d * y + self.f }
    }
}
#[repr(C)]
#[derive(Clone, Copy)]
pub struct Range {
    pub at: isize,
    pub n: isize,
}
#[repr(C)]
pub struct ParagraphSetting {
    pub kind: u32,
    pub size: usize,
    pub value: *const c_void,
}

#[link(name = "CoreFoundation", kind = "framework")]
unsafe extern "C" {
    fn CFRetain(p: Ref) -> Ref;
    fn CFRelease(p: Ref);
    fn CFStringCreateWithBytes(a: Ref, p: *const u8, n: isize, encoding: u32, external: bool) -> Ref;
    fn CFStringGetLength(s: Ref) -> isize;
    fn CFDataCreate(a: Ref, p: *const u8, n: isize) -> Ref;
    fn CFNumberCreate(a: Ref, kind: isize, p: *const c_void) -> Ref;
    fn CFNumberGetValue(n: Ref, kind: isize, p: *mut c_void) -> bool;
    fn CFDictionaryCreate(a: Ref, k: *const Ref, v: *const Ref, n: isize, kc: *const c_void, vc: *const c_void) -> Ref;
    fn CFDictionaryGetValue(d: Ref, k: Ref) -> Ref;
    fn CFArrayCreate(a: Ref, v: *const Ref, n: isize, c: *const c_void) -> Ref;
    pub fn CFArrayGetCount(a: Ref) -> isize;
    pub fn CFArrayGetValueAtIndex(a: Ref, i: isize) -> Ref;
    pub fn CFAttributedStringCreateMutable(a: Ref, most: isize) -> Ref;
    pub fn CFAttributedStringReplaceString(s: Ref, r: Range, with: Ref);
    pub fn CFAttributedStringSetAttribute(s: Ref, r: Range, k: Ref, v: Ref);
    static kCFTypeDictionaryKeyCallBacks: c_void;
    static kCFTypeDictionaryValueCallBacks: c_void;
    static kCFTypeArrayCallBacks: c_void;
    pub static kCFBooleanTrue: Ref;
}
const UTF8: u32 = 0x0800_0100;
pub fn text(s: &str) -> Own {
    // A Rust text is always UTF-8, so there is always a result.
    Own::new(unsafe { CFStringCreateWithBytes(std::ptr::null(), s.as_ptr(), s.len() as isize, UTF8, false) }).expect("a text")
}
pub fn text_length(s: &Own) -> isize {
    unsafe { CFStringGetLength(s.get()) }
}
pub fn data(b: &[u8]) -> Option<Own> {
    Own::new(unsafe { CFDataCreate(std::ptr::null(), b.as_ptr(), b.len() as isize) })
}
pub fn number(x: f64) -> Own {
    // 13: a double
    Own::new(unsafe { CFNumberCreate(std::ptr::null(), 13, &x as *const f64 as *const c_void) }).expect("a number")
}
pub fn read_number(n: Ref) -> f64 {
    let mut x = 0f64;
    if !n.is_null() {
        unsafe { CFNumberGetValue(n, 13, &mut x as *mut f64 as *mut c_void) };
    }
    x
}
pub fn dictionary(l: &[(Ref, Ref)]) -> Own {
    let (k, v): (Vec<Ref>, Vec<Ref>) = l.iter().copied().unzip();
    Own::new(unsafe { CFDictionaryCreate(std::ptr::null(), k.as_ptr(), v.as_ptr(), k.len() as isize, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks) }).expect("a dictionary")
}
pub fn look_up(d: Ref, k: Ref) -> Ref {
    if d.is_null() { d } else { unsafe { CFDictionaryGetValue(d, k) } }
}
pub fn array(l: &[Ref]) -> Own {
    Own::new(unsafe { CFArrayCreate(std::ptr::null(), l.as_ptr(), l.len() as isize, &kCFTypeArrayCallBacks) }).expect("an array")
}

#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    pub fn CGColorSpaceCreateDeviceRGB() -> Ref;
    pub fn CGColorCreate(space: Ref, parts: *const f64) -> Ref;
    pub fn CGBitmapContextCreate(p: Bytes, w: usize, h: usize, bits: usize, row: usize, space: Ref, info: u32) -> Ref;
    pub fn CGContextSaveGState(c: Ref);
    pub fn CGContextRestoreGState(c: Ref);
    pub fn CGContextConcatCTM(c: Ref, m: Matrix);
    pub fn CGContextSetAlpha(c: Ref, a: f64);
    pub fn CGContextSetBlendMode(c: Ref, m: i32);
    pub fn CGContextSetShadowWithColor(c: Ref, offset: Point, blur: f64, color: Ref);
    pub fn CGContextBeginTransparencyLayer(c: Ref, info: Ref);
    pub fn CGContextEndTransparencyLayer(c: Ref);
    pub fn CGContextSetRGBFillColor(c: Ref, r: f64, g: f64, b: f64, a: f64);
    pub fn CGContextSetRGBStrokeColor(c: Ref, r: f64, g: f64, b: f64, a: f64);
    pub fn CGContextSetFillColorSpace(c: Ref, s: Ref);
    pub fn CGContextSetStrokeColorSpace(c: Ref, s: Ref);
    pub fn CGContextSetLineWidth(c: Ref, w: f64);
    pub fn CGContextSetLineCap(c: Ref, x: i32);
    pub fn CGContextSetLineJoin(c: Ref, x: i32);
    pub fn CGContextSetMiterLimit(c: Ref, x: f64);
    pub fn CGContextSetLineDash(c: Ref, phase: f64, l: *const f64, n: usize);
    pub fn CGContextAddPath(c: Ref, p: Ref);
    pub fn CGContextDrawPath(c: Ref, mode: i32);
    pub fn CGContextClip(c: Ref);
    pub fn CGContextEOClip(c: Ref);
    pub fn CGContextClipToRect(c: Ref, r: Rect);
    pub fn CGContextReplacePathWithStrokedPath(c: Ref);
    pub fn CGContextFillRect(c: Ref, r: Rect);
    pub fn CGContextSetInterpolationQuality(c: Ref, q: i32);
    pub fn CGContextSetShouldSmoothFonts(c: Ref, yes: bool);
    pub fn CGContextSetTextMatrix(c: Ref, m: Matrix);
    pub fn CGContextSetTextPosition(c: Ref, x: f64, y: f64);
    pub fn CGContextDrawImage(c: Ref, r: Rect, i: Ref);
    pub fn CGContextDrawTiledImage(c: Ref, r: Rect, i: Ref);
    pub fn CGContextDrawLinearGradient(c: Ref, g: Ref, a: Point, b: Point, options: u32);
    pub fn CGContextDrawRadialGradient(c: Ref, g: Ref, a: Point, ar: f64, b: Point, br: f64, options: u32);
    pub fn CGContextDrawConicGradient(c: Ref, g: Ref, at: Point, angle: f64);
    pub fn CGGradientCreateWithColorComponents(space: Ref, parts: *const f64, places: *const f64, n: usize) -> Ref;
    pub fn CGDataProviderCreateWithData(info: Bytes, p: *const u8, n: usize, free: Ref) -> Ref;
    pub fn CGDataProviderCreateWithCFData(d: Ref) -> Ref;
    pub fn CGImageCreate(w: usize, h: usize, bits: usize, all: usize, row: usize, space: Ref, info: u32, from: Ref, decode: *const f64, smooth: bool, intent: i32) -> Ref;
    pub fn CGImageCreateWithImageInRect(i: Ref, r: Rect) -> Ref;
    pub fn CGPathCreateMutable() -> Ref;
    pub fn CGPathMoveToPoint(p: Ref, m: *const Matrix, x: f64, y: f64);
    pub fn CGPathAddLineToPoint(p: Ref, m: *const Matrix, x: f64, y: f64);
    pub fn CGPathAddQuadCurveToPoint(p: Ref, m: *const Matrix, a: f64, b: f64, x: f64, y: f64);
    pub fn CGPathAddCurveToPoint(p: Ref, m: *const Matrix, a: f64, b: f64, c: f64, d: f64, x: f64, y: f64);
    pub fn CGPathCloseSubpath(p: Ref);
    pub fn CGPathAddPath(p: Ref, m: *const Matrix, other: Ref);
    pub fn CGPathGetBoundingBox(p: Ref) -> Rect;
    pub fn CGPathContainsPoint(p: Ref, m: *const Matrix, x: Point, even: bool) -> bool;
    pub fn CGPathCreateCopyByDashingPath(p: Ref, m: *const Matrix, phase: f64, l: *const f64, n: usize) -> Ref;
    pub fn CGPathCreateCopyByStrokingPath(p: Ref, m: *const Matrix, w: f64, cap: i32, join: i32, miter: f64) -> Ref;
    pub fn CGPathCreateCopyByTransformingPath(p: Ref, m: *const Matrix) -> Ref;
}

#[link(name = "CoreText", kind = "framework")]
unsafe extern "C" {
    pub static kCTFontFamilyNameAttribute: Ref;
    pub static kCTFontNameAttribute: Ref;
    pub static kCTFontTraitsAttribute: Ref;
    pub static kCTFontWeightTrait: Ref;
    pub static kCTFontWidthTrait: Ref;
    pub static kCTFontSlantTrait: Ref;
    pub static kCTFontSymbolicTrait: Ref;
    pub static kCTFontCascadeListAttribute: Ref;
    pub static kCTFontAttributeName: Ref;
    pub static kCTForegroundColorFromContextAttributeName: Ref;
    pub static kCTKernAttributeName: Ref;
    pub static kCTTrackingAttributeName: Ref;
    pub static kCTLigatureAttributeName: Ref;
    pub static kCTParagraphStyleAttributeName: Ref;
    pub fn CTFontDescriptorCreateWithAttributes(d: Ref) -> Ref;
    pub fn CTFontDescriptorCreateCopyWithAttributes(f: Ref, d: Ref) -> Ref;
    pub fn CTFontDescriptorCreateMatchingFontDescriptors(f: Ref, must: Ref) -> Ref;
    pub fn CTFontDescriptorCopyAttribute(f: Ref, k: Ref) -> Ref;
    pub fn CTFontManagerCreateFontDescriptorFromData(d: Ref) -> Ref;
    pub fn CTFontCreateWithFontDescriptor(f: Ref, size: f64, m: *const Matrix) -> Ref;
    pub fn CTFontCreateUIFontForLanguage(kind: u32, size: f64, language: Ref) -> Ref;
    pub fn CTFontCopyFontDescriptor(f: Ref) -> Ref;
    pub fn CTFontGetAscent(f: Ref) -> f64;
    pub fn CTFontGetDescent(f: Ref) -> f64;
    pub fn CTFontCreatePathForGlyph(f: Ref, g: u16, m: *const Matrix) -> Ref;
    pub fn CTParagraphStyleCreate(l: *const ParagraphSetting, n: usize) -> Ref;
    pub fn CTLineCreateWithAttributedString(s: Ref) -> Ref;
    pub fn CTLineDraw(l: Ref, c: Ref);
    pub fn CTLineGetTypographicBounds(l: Ref, up: *mut f64, down: *mut f64, gap: *mut f64) -> f64;
    pub fn CTLineGetBoundsWithOptions(l: Ref, options: usize) -> Rect;
    pub fn CTLineGetGlyphRuns(l: Ref) -> Ref;
    pub fn CTRunGetGlyphCount(r: Ref) -> isize;
    pub fn CTRunGetGlyphs(r: Ref, range: Range, to: *mut u16);
    pub fn CTRunGetPositions(r: Ref, range: Range, to: *mut Point);
    pub fn CTRunGetAttributes(r: Ref) -> Ref;
}
