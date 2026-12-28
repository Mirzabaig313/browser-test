//! The C interface of JavaScriptCore, as far as the stage needs it: functions for scripts, bytes, numbers and text.
//!
//! The readers here never run a script. That matters: a page may pass an object whose `valueOf` frees the very bytes that
//! another argument points to. So what is not a plain number or text is an error, and the scripts of the stage convert before they call.
use std::ffi::{c_char, c_void};
use std::ptr::{null, null_mut};
use std::sync::{Arc, Mutex};

pub type Ctx = *const c_void;
pub type Value = *const c_void;
pub type Object = *mut c_void;
type Str = *mut c_void;
pub type Native = extern "C" fn(Ctx, Object, Object, usize, *const Value, *mut Value) -> Value;
type FreeBytes = extern "C" fn(*mut c_void, *mut c_void);

#[repr(C)]
struct ClassDefinition {
    version: i32,
    attributes: u32,
    name: *const c_char,
    parent: *const c_void,
    values: *const c_void,
    functions: *const c_void,
    initialize: *const c_void,
    finalize: Option<extern "C" fn(Object)>,
    others: [*const c_void; 9],
}

// On Linux the program that uses this library has JavaScriptCore in it.
#[cfg_attr(target_os = "macos", link(name = "JavaScriptCore", kind = "framework"))]
unsafe extern "C" {
    fn JSStringCreateWithUTF8CString(s: *const c_char) -> Str;
    fn JSStringCreateWithCharacters(s: *const u16, n: usize) -> Str;
    fn JSStringRelease(s: Str);
    fn JSStringGetLength(s: Str) -> usize;
    fn JSStringGetCharactersPtr(s: Str) -> *const u16;
    fn JSEvaluateScript(c: Ctx, s: Str, this: Object, url: Str, line: i32, e: *mut Value) -> Value;
    fn JSObjectMakeFunctionWithCallback(c: Ctx, name: Str, f: Native) -> Object;
    fn JSObjectMake(c: Ctx, class: *const c_void, data: *mut c_void) -> Object;
    fn JSClassCreate(d: *const ClassDefinition) -> *const c_void;
    fn JSObjectGetPrivate(o: Object) -> *mut c_void;
    fn JSObjectSetProperty(c: Ctx, o: Object, name: Str, v: Value, attributes: u32, e: *mut Value);
    fn JSObjectGetProperty(c: Ctx, o: Object, name: Str, e: *mut Value) -> Value;
    fn JSObjectCallAsFunction(c: Ctx, f: Object, this: Object, n: usize, a: *const Value, e: *mut Value) -> Value;
    fn JSObjectMakeError(c: Ctx, n: usize, a: *const Value, e: *mut Value) -> Object;
    fn JSObjectMakeArrayBufferWithBytesNoCopy(c: Ctx, p: *mut c_void, n: usize, free: FreeBytes, data: *mut c_void, e: *mut Value) -> Object;
    fn JSObjectGetArrayBufferBytesPtr(c: Ctx, o: Object, e: *mut Value) -> *mut c_void;
    fn JSObjectGetArrayBufferByteLength(c: Ctx, o: Object, e: *mut Value) -> usize;
    fn JSObjectGetTypedArrayBytesPtr(c: Ctx, o: Object, e: *mut Value) -> *mut c_void;
    fn JSObjectGetTypedArrayByteLength(c: Ctx, o: Object, e: *mut Value) -> usize;
    fn JSObjectGetTypedArrayByteOffset(c: Ctx, o: Object, e: *mut Value) -> usize;
    fn JSValueGetTypedArrayType(c: Ctx, v: Value, e: *mut Value) -> i32;
    fn JSValueGetType(c: Ctx, v: Value) -> i32;
    fn JSValueMakeNumber(c: Ctx, n: f64) -> Value;
    fn JSValueMakeUndefined(c: Ctx) -> Value;
    fn JSValueMakeString(c: Ctx, s: Str) -> Value;
    fn JSValueToNumber(c: Ctx, v: Value, e: *mut Value) -> f64;
    fn JSValueToStringCopy(c: Ctx, v: Value, e: *mut Value) -> Str;
    fn JSValueProtect(c: Ctx, v: Value);
    fn JSValueUnprotect(c: Ctx, v: Value);
}

struct Text(Str);
impl Text {
    fn new(s: &str) -> Text {
        // Text with NUL or characters outside of ASCII goes through UTF-16.
        unsafe {
            if s.is_ascii() && !s.contains('\0') {
                Text(JSStringCreateWithUTF8CString(std::ffi::CString::new(s).unwrap().as_ptr()))
            } else {
                let wide: Vec<u16> = s.encode_utf16().collect();
                Text(JSStringCreateWithCharacters(wide.as_ptr(), wide.len()))
            }
        }
    }
}
impl Drop for Text {
    fn drop(&mut self) {
        unsafe { JSStringRelease(self.0) }
    }
}

/// A value where there are no scripts: in the process of the card, see far.rs. There the context is null, and a value is a pointer to one of these.
pub enum Plain {
    Nothing,
    Number(f64),
    Text(String),
    Bytes(Vec<u8>),
}
fn plain<'a>(v: Value) -> &'a mut Plain {
    static mut NONE: Plain = Plain::Nothing;
    // SAFETY: without a context values come only from `new_plain` and `plainly`, and one thread has them.
    unsafe { if v.is_null() { &mut *(&raw mut NONE) } else { &mut *(v as *mut Plain) } }
}
fn new_plain(p: Plain) -> Value {
    Box::into_raw(Box::new(p)) as Value
}
/// Calls one of our functions without scripts.
pub fn plainly(f: Native, a: &mut [Plain]) -> Result<Plain, String> {
    let list: Vec<Value> = a.iter_mut().map(|p| p as *mut Plain as Value).collect();
    let mut e = null();
    let v = f(null(), null_mut(), null_mut(), list.len(), list.as_ptr(), &mut e);
    // SAFETY: what comes back was made by `new_plain`, and nobody else has it.
    let own = |v: Value| if v.is_null() { Plain::Nothing } else { *unsafe { Box::from_raw(v as *mut Plain) } };
    if e.is_null() { Ok(own(v)) } else { Err(if let Plain::Text(t) = own(e) { t } else { String::new() }) }
}

/// Any value as text. This may run a script of the page, so natives use `Arguments::text` instead.
pub fn show(c: Ctx, v: Value) -> String {
    if c.is_null() {
        return if let Plain::Text(t) = plain(v) { t.clone() } else { String::new() };
    }
    unsafe {
        let s = JSValueToStringCopy(c, v, null_mut());
        if s.is_null() {
            return "(no text)".into();
        }
        let s = Text(s);
        String::from_utf16_lossy(units(&s))
    }
}
unsafe fn units(s: &Text) -> &[u16] {
    unsafe {
        let n = JSStringGetLength(s.0);
        if n == 0 { &[] } else { std::slice::from_raw_parts(JSStringGetCharactersPtr(s.0), n) }
    }
}
fn kind(c: Ctx, v: Value) -> i32 {
    if c.is_null() {
        return match plain(v) { Plain::Nothing => 0, Plain::Number(_) => 3, Plain::Text(_) => 4, Plain::Bytes(_) => 5 };
    }
    unsafe { JSValueGetType(c, v) }
}
/// A number or a truth value; everything else, NaN too, is 0.
pub fn number(c: Ctx, v: Value) -> f64 {
    // 2: boolean, 3: number
    if !matches!(kind(c, v), 2 | 3) {
        return 0.0;
    }
    let n = if c.is_null() { if let Plain::Number(n) = plain(v) { *n } else { 0.0 } } else { unsafe { JSValueToNumber(c, v, null_mut()) } };
    if n.is_nan() { 0.0 } else { n }
}
pub fn undefined(c: Ctx) -> Value {
    if c.is_null() { null() } else { unsafe { JSValueMakeUndefined(c) } }
}
pub fn make_number(c: Ctx, n: f64) -> Value {
    if c.is_null() { new_plain(Plain::Number(n)) } else { unsafe { JSValueMakeNumber(c, n) } }
}
pub fn make_text(c: Ctx, s: &str) -> Value {
    if c.is_null() { new_plain(Plain::Text(s.into())) } else { unsafe { JSValueMakeString(c, Text::new(s).0) } }
}
pub fn error(c: Ctx, s: &str) -> Value {
    if c.is_null() { return make_text(c, s); }
    unsafe { JSObjectMakeError(c, 1, [make_text(c, s)].as_ptr(), null_mut()) }
}
/// An error of a script with its place.
fn describe(c: Ctx, e: Value) -> String {
    let part = |n: &str| if kind(c, e) == 5 { get(c, e as Object, n) } else { undefined(c) };
    let stack = part("stack");
    let stack = if kind(c, stack) == 4 { show(c, stack) } else { String::new() };
    format!("{} ({}:{})\n{stack}", show(c, e), show(c, part("sourceURL")), show(c, part("line")))
}

/// The bytes of an ArrayBuffer or of a view of one. Valid until a script runs again.
pub fn bytes<'a>(c: Ctx, v: Value) -> Option<&'a mut [u8]> {
    if c.is_null() {
        return if let Plain::Bytes(b) = plain(v) { Some(b) } else { None };
    }
    unsafe {
        let o = v as Object;
        let (p, n) = match JSValueGetTypedArrayType(c, v, null_mut()) {
            // No kind that this interface knows. A Float16Array and a DataView are such too, and then they still have bytes.
            10 if kind(c, v) != 5 || JSObjectGetTypedArrayBytesPtr(c, o, null_mut()).is_null() => return None,
            9 => (JSObjectGetArrayBufferBytesPtr(c, o, null_mut()), JSObjectGetArrayBufferByteLength(c, o, null_mut())),
            _ => {
                let p = JSObjectGetTypedArrayBytesPtr(c, o, null_mut());
                let offset = JSObjectGetTypedArrayByteOffset(c, o, null_mut());
                (if p.is_null() { p } else { p.add(offset) }, JSObjectGetTypedArrayByteLength(c, o, null_mut()))
            }
        };
        Some(if n == 0 || p.is_null() { &mut [] } else { std::slice::from_raw_parts_mut(p as *mut u8, n) })
    }
}

extern "C" fn free_bytes(_: *mut c_void, data: *mut c_void) {
    drop(unsafe { Box::from_raw(data as *mut Vec<u8>) });
}
/// Gives bytes to JavaScript without a copy.
pub fn make_buffer(c: Ctx, v: Vec<u8>) -> Value {
    if c.is_null() {
        return new_plain(Plain::Bytes(v));
    }
    let mut v = Box::new(v);
    let (p, n) = (v.as_mut_ptr(), v.len());
    unsafe { JSObjectMakeArrayBufferWithBytesNoCopy(c, p as *mut c_void, n, free_bytes, Box::into_raw(v) as *mut c_void, null_mut()) }
}

pub fn get(c: Ctx, o: Object, name: &str) -> Value {
    unsafe {
        let mut e = null();
        let v = JSObjectGetProperty(c, o, Text::new(name).0, &mut e);
        if v.is_null() || !e.is_null() { undefined(c) } else { v }
    }
}
pub fn set(c: Ctx, o: Object, name: &str, v: Value) {
    unsafe { JSObjectSetProperty(c, o, Text::new(name).0, v, 0, null_mut()) }
}
pub fn new_object(c: Ctx) -> Object {
    unsafe { JSObjectMake(c, null(), null_mut()) }
}
pub fn function(c: Ctx, o: Object, name: &str, f: Native) {
    set(c, o, name, unsafe { JSObjectMakeFunctionWithCallback(c, Text::new(name).0, f) });
}
pub fn call(c: Ctx, f: Object, a: &[Value]) -> Result<Value, String> {
    if kind(c, f) != 5 {
        return Err("this is not a function".into());
    }
    let mut e = null();
    let v = unsafe { JSObjectCallAsFunction(c, f, null_mut(), a.len(), a.as_ptr(), &mut e) };
    if e.is_null() { Ok(v) } else { Err(describe(c, e)) }
}
pub fn run(c: Ctx, code: &str, url: &str) -> Result<Value, String> {
    let mut e = null();
    let v = unsafe { JSEvaluateScript(c, Text::new(code).0, null_mut(), Text::new(url).0, 1, &mut e) };
    if e.is_null() { Ok(v) } else { Err(describe(c, e)) }
}

/// A script value that Rust holds on to.
pub struct Held {
    c: Ctx,
    pub v: Value,
}
impl Held {
    pub fn new(c: Ctx, v: Value) -> Held {
        unsafe { JSValueProtect(c, v) };
        Held { c, v }
    }
}
impl Drop for Held {
    fn drop(&mut self) {
        unsafe { JSValueUnprotect(self.c, self.v) }
    }
}

/// Numbers of things whose script object is gone. JavaScriptCore may say so on any thread and at any time.
pub type Gone = Arc<Mutex<Vec<u32>>>;
struct Watch {
    id: u32,
    list: Gone,
}
extern "C" fn gone(o: Object) {
    // SAFETY: made by `watched` below, and an object ends only once.
    let w = unsafe { Box::from_raw(JSObjectGetPrivate(o) as *mut Watch) };
    if let Ok(mut l) = w.list.lock() {
        l.push(w.id);
    }
}
/// An object that puts `id` on the list when no script can reach it any more.
pub fn watched(c: Ctx, id: u32, list: &Gone) -> Value {
    struct Class(*const c_void);
    // SAFETY: a class is never changed after it was made.
    unsafe impl Send for Class {}
    unsafe impl Sync for Class {}
    static CLASS: std::sync::OnceLock<Class> = std::sync::OnceLock::new();
    let class = CLASS.get_or_init(|| {
        let d = ClassDefinition { version: 0, attributes: 0, name: c"Hold".as_ptr(), parent: null(), values: null(), functions: null(), initialize: null(), finalize: Some(gone), others: [null(); 9] };
        Class(unsafe { JSClassCreate(&d) })
    });
    unsafe { JSObjectMake(c, class.0, Box::into_raw(Box::new(Watch { id, list: list.clone() })) as *mut c_void) }
}

/// What a script passed to a native function.
pub struct Arguments<'a>(pub Ctx, pub &'a [Value]);
impl Arguments<'_> {
    pub fn number(&self, i: usize) -> f64 {
        self.1.get(i).map_or(0.0, |v| number(self.0, *v))
    }
    pub fn id(&self, i: usize) -> u32 {
        self.number(i) as u32
    }
    pub fn int(&self, i: usize) -> i32 {
        self.number(i) as i64 as i32
    }
    pub fn ints<const N: usize>(&self, from: usize) -> [i32; N] {
        std::array::from_fn(|i| self.int(from + i))
    }
    /// Only a real text: anything else would have to run a script to become one.
    pub fn text(&self, i: usize) -> String {
        self.1.get(i).filter(|v| kind(self.0, **v) == 4).map_or(String::new(), |v| show(self.0, *v))
    }
    pub fn json(&self, i: usize) -> Result<serde_json::Value, String> {
        serde_json::from_str(&self.text(i)).map_err(|e| e.to_string())
    }
    pub fn has_bytes(&self, i: usize) -> bool {
        self.1.get(i).is_some_and(|v| bytes(self.0, *v).is_some())
    }
    pub fn bytes(&self, i: usize) -> Result<&mut [u8], String> {
        self.1.get(i).and_then(|v| bytes(self.0, *v)).ok_or("bytes are needed here".into())
    }
    /// `size` bytes from `offset`.
    pub fn part(&self, i: usize, offset: usize, size: usize) -> Result<&mut [u8], String> {
        crate::check::part(self.bytes(i)?, self.number(offset), self.number(size))
    }
    /// The first `n` words of a list of commands.
    pub fn words(&self, i: usize, n: usize) -> Result<&[u32], String> {
        crate::check::words(self.bytes(i)?, self.number(n))
    }
}
