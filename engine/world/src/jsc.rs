//! The C interface of JavaScriptCore, and its module loader, which Apple does not document.
//! The same wrapper as in `experiments/stage`. New here: arrays, texts in UTF-16, and modules that arrive later.
use std::ffi::{c_char, c_void};
use std::ptr::{null, null_mut};

use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObject};
use objc2::{Message, class, define_class, msg_send};
use objc2_foundation::{NSArray, NSError, NSString, NSURL};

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

#[link(name = "CoreFoundation", kind = "framework")]
unsafe extern "C" {
    static kCFAllocatorNull: *const c_void;
    fn CFStringCreateWithBytesNoCopy(a: *const c_void, p: *const u8, n: isize, encoding: u32, external: u8, free: *const c_void) -> *const c_void;
    fn CFRelease(x: *const c_void);
}

#[link(name = "JavaScriptCore", kind = "framework")]
unsafe extern "C" {
    fn JSStringCreateWithCFString(s: *const c_void) -> Str;
    fn JSStringGetMaximumUTF8CStringSize(s: Str) -> usize;
    fn JSStringGetUTF8CString(s: Str, to: *mut c_char, n: usize) -> usize;
    fn JSStringCreateWithCharacters(s: *const u16, n: usize) -> Str;
    fn JSStringRelease(s: Str);
    fn JSStringGetLength(s: Str) -> usize;
    fn JSStringGetCharactersPtr(s: Str) -> *const u16;
    fn JSEvaluateScript(c: Ctx, s: Str, this: Object, url: Str, line: i32, e: *mut Value) -> Value;
    fn JSContextGetGlobalObject(c: Ctx) -> Object;
    fn JSContextGetGroup(c: Ctx) -> *const c_void;
    fn JSObjectMakeFunctionWithCallback(c: Ctx, name: Str, f: Native) -> Object;
    fn JSObjectMake(c: Ctx, class: *const c_void, data: *mut c_void) -> Object;
    fn JSClassCreate(d: *const ClassDefinition) -> *const c_void;
    #[allow(dead_code)]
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
    fn JSValueMakeNumber(c: Ctx, n: f64) -> Value;
    fn JSValueMakeUndefined(c: Ctx) -> Value;
    fn JSValueMakeNull(c: Ctx) -> Value;
    fn JSValueProtect(c: Ctx, v: Value);
    fn JSValueMakeBoolean(c: Ctx, b: bool) -> Value;
    fn JSValueToBoolean(c: Ctx, v: Value) -> bool;
    fn JSValueIsObject(c: Ctx, v: Value) -> bool;
    fn JSValueIsNull(c: Ctx, v: Value) -> bool;
    fn JSObjectMakeArray(c: Ctx, n: usize, a: *const Value, e: *mut Value) -> Object;
    fn JSValueMakeString(c: Ctx, s: Str) -> Value;
    fn JSValueIsUndefined(c: Ctx, v: Value) -> bool;
    fn JSValueToNumber(c: Ctx, v: Value, e: *mut Value) -> f64;
    fn JSValueToStringCopy(c: Ctx, v: Value, e: *mut Value) -> Str;
    // Not documented by Apple:
    fn JSContextGroupSetExecutionTimeLimit(g: *const c_void, seconds: f64, f: extern "C" fn(Ctx, *mut c_void) -> bool, data: *mut c_void);
    fn JSGlobalContextSetUnhandledRejectionCallback(c: Ctx, f: Object, e: *mut Value);
    fn JSSynchronousGarbageCollectForDebugging(c: Ctx);
    fn JSContextCreateBacktrace(c: Ctx, most: u32) -> Str;
}

/// A text of JavaScriptCore. It keeps one byte for each letter when none is above 255.
pub struct Text(Str);
impl Text {
    pub fn new(s: &str) -> Text {
        if s.is_ascii() {
            return Text::narrow(s.as_bytes());
        }
        let wide: Vec<u16> = s.encode_utf16().collect();
        if wide.iter().all(|c| *c < 256) {
            return Text::narrow(&wide.iter().map(|c| *c as u8).collect::<Vec<_>>());
        }
        Text::wide(&wide)
    }
    pub fn wide(s: &[u16]) -> Text {
        Text(unsafe { JSStringCreateWithCharacters(s.as_ptr(), s.len()) })
    }
    /// One byte for each letter: ISO 8859-1.
    pub fn narrow(s: &[u8]) -> Text {
        // Only through this function does JavaScriptCore take such a text without making it wide first.
        unsafe {
            let f = CFStringCreateWithBytesNoCopy(null(), s.as_ptr(), s.len() as isize, 0x0201, 0, kCFAllocatorNull);
            if f.is_null() {
                return Text::wide(&s.iter().map(|c| *c as u16).collect::<Vec<_>>());
            }
            let t = Text(JSStringCreateWithCFString(f));
            CFRelease(f);
            t
        }
    }
    pub fn letters(&self) -> &[u16] {
        match unsafe { JSStringGetLength(self.0) } {
            0 => &[],
            n => unsafe { std::slice::from_raw_parts(JSStringGetCharactersPtr(self.0), n) },
        }
    }
    /// The text of a value, not copied. `None` when it has none, such as a symbol.
    pub fn of(c: Ctx, v: Value) -> Option<Text> {
        let s = unsafe { JSValueToStringCopy(c, v, null_mut()) };
        if s.is_null() { None } else { Some(Text(s)) }
    }
}
impl Drop for Text {
    fn drop(&mut self) {
        unsafe { JSStringRelease(self.0) }
    }
}

pub fn text(c: Ctx, v: Value) -> String {
    let Some(s) = Text::of(c, v) else { return "(no text)".into() };
    unsafe {
        let n = JSStringGetLength(s.0);
        if n == 0 {
            return String::new();
        }
        let mut out: Vec<u8> = Vec::with_capacity(JSStringGetMaximumUTF8CStringSize(s.0));
        let got = JSStringGetUTF8CString(s.0, out.as_mut_ptr().cast(), out.capacity());
        // The size counts the 0 at the end. A text with halves of a character gives nothing this way.
        if got > n && got <= out.capacity() {
            out.set_len(got - 1);
            // Half a character at the end is left out without a word, so the letters are counted.
            if let Some(mut t) = String::from_utf8(out).ok().filter(|t| t.len() == n || t.encode_utf16().count() == n) {
                if t.capacity() > t.len() + 256 {
                    t.shrink_to_fit();
                }
                return t;
            }
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(JSStringGetCharactersPtr(s.0), n))
    }
}
pub fn number(c: Ctx, v: Value) -> f64 {
    let n = unsafe { JSValueToNumber(c, v, null_mut()) };
    if n.is_nan() { 0.0 } else { n }
}
pub fn undefined(c: Ctx) -> Value {
    unsafe { JSValueMakeUndefined(c) }
}
pub fn nothing(c: Ctx) -> Value {
    unsafe { JSValueMakeNull(c) }
}
pub fn make_number(c: Ctx, n: f64) -> Value {
    unsafe { JSValueMakeNumber(c, n) }
}
pub fn make_text(c: Ctx, s: &str) -> Value {
    make_string(c, &Text::new(s))
}
pub fn make_string(c: Ctx, s: &Text) -> Value {
    unsafe { JSValueMakeString(c, s.0) }
}
pub fn make_wide(c: Ctx, s: &[u16]) -> Value {
    make_string(c, &Text::wide(s))
}
pub fn make_bool(c: Ctx, b: bool) -> Value {
    unsafe { JSValueMakeBoolean(c, b) }
}
pub fn is_true(c: Ctx, v: Value) -> bool {
    unsafe { JSValueToBoolean(c, v) }
}
/// Neither `undefined` nor `null`.
pub fn is_something(c: Ctx, v: Value) -> bool {
    unsafe { !JSValueIsUndefined(c, v) && !JSValueIsNull(c, v) }
}
pub fn is_object(c: Ctx, v: Value) -> bool {
    unsafe { JSValueIsObject(c, v) }
}
pub fn make_array(c: Ctx, a: &[Value]) -> Value {
    unsafe { JSObjectMakeArray(c, a.len(), a.as_ptr(), null_mut()) }
}
pub fn error(c: Ctx, s: &str) -> Value {
    unsafe { JSObjectMakeError(c, 1, [make_text(c, s)].as_ptr(), null_mut()) }
}
/// An error of a script with its place.
pub fn describe(c: Ctx, e: Value) -> String {
    if !is_object(c, e) {
        return text(c, e);
    }
    let stack = get(c, e as Object, "stack");
    let line = text(c, get(c, e as Object, "line"));
    let url = text(c, get(c, e as Object, "sourceURL"));
    let stack = if unsafe { JSValueIsUndefined(c, stack) } { String::new() } else { text(c, stack) };
    format!("{} ({url}:{line})\n{stack}", text(c, e))
}

/// The bytes of an ArrayBuffer or of a view of one. Valid until the script runs again.
pub fn bytes<'a>(c: Ctx, v: Value) -> Option<&'a mut [u8]> {
    unsafe {
        let o = v as Object;
        let (p, n) = match JSValueGetTypedArrayType(c, v, null_mut()) {
            10 => return None,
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
pub fn global(c: Ctx) -> Object {
    unsafe { JSContextGetGlobalObject(c) }
}
pub fn new_object(c: Ctx) -> Object {
    unsafe { JSObjectMake(c, null(), null_mut()) }
}
pub fn function(c: Ctx, o: Object, name: &str, f: Native) {
    set(c, o, name, unsafe { JSObjectMakeFunctionWithCallback(c, Text::new(name).0, f) });
}
/// Runs a script. What it throws comes back as it is, so that the page can be told.
pub fn run_raw(c: Ctx, code: &Text, url: &str, line: i32) -> Result<Value, Value> {
    let mut e = null();
    let v = unsafe { JSEvaluateScript(c, code.0, null_mut(), Text::new(url).0, line.max(1), &mut e) };
    if e.is_null() { Ok(v) } else { Err(e) }
}
pub fn call(c: Ctx, f: Object, a: &[Value]) -> Result<Value, String> {
    let mut e = null();
    let v = unsafe { JSObjectCallAsFunction(c, f, null_mut(), a.len(), a.as_ptr(), &mut e) };
    if e.is_null() { Ok(v) } else { Err(describe(c, e)) }
}
pub fn run(c: Ctx, code: &str, url: &str) -> Result<Value, String> {
    let mut e = null();
    let v = unsafe { JSEvaluateScript(c, Text::new(code).0, null_mut(), Text::new(url).0, 1, &mut e) };
    if e.is_null() { Ok(v) } else { Err(describe(c, e)) }
}
/// `f` gets the promise and the reason.
pub fn on_rejection(c: Ctx, f: Value) {
    unsafe { JSGlobalContextSetUnhandledRejectionCallback(c, f as Object, null_mut()) }
}
/// Keeps a value that is held outside of the stack.
pub fn keep(c: Ctx, v: Value) {
    unsafe { JSValueProtect(c, v) }
}
/// Where the script is now.
pub fn place(c: Ctx) -> String {
    unsafe {
        let s = JSContextCreateBacktrace(c, 12);
        if s.is_null() {
            return String::new();
        }
        let s = Text(s);
        String::from_utf16_lossy(std::slice::from_raw_parts(JSStringGetCharactersPtr(s.0), JSStringGetLength(s.0)))
    }
}
pub fn collect(c: Ctx) {
    unsafe { JSSynchronousGarbageCollectForDebugging(c) }
}
pub fn limit(c: Ctx, seconds: f64, f: extern "C" fn(Ctx, *mut c_void) -> bool) {
    unsafe { JSContextGroupSetExecutionTimeLimit(JSContextGetGroup(c), seconds, f, null_mut()) }
}

/// A class whose objects tell when they are no longer used. `data` is a number, not an address.
#[allow(dead_code)]
pub fn watched_class(name: &'static std::ffi::CStr, gone: extern "C" fn(Object)) -> *const c_void {
    let d = ClassDefinition {
        version: 0, attributes: 0, name: name.as_ptr(), parent: null(), values: null(), functions: null(),
        initialize: null(), finalize: Some(gone), others: [null(); 9],
    };
    unsafe { JSClassCreate(&d) }
}
#[allow(dead_code)]
pub fn watched(c: Ctx, class: *const c_void, id: usize) -> Value {
    unsafe { JSObjectMake(c, class, id as *mut c_void) }
}
#[allow(dead_code)]
pub fn watched_id(o: Object) -> usize {
    unsafe { JSObjectGetPrivate(o) as usize }
}

// The module loader. `JSScript`, `moduleLoaderDelegate` and `evaluateJSScript:` are in the framework, but not in its headers.

/// Gives the source of a module for its address, or `None` when it comes later, through `Context::deliver`.
pub type Loader = fn(&str) -> Option<Result<String, String>>;
/// Who waits for a module: what to call when it is there, and when it is not.
type Waiting = (String, Retained<AnyObject>, Retained<AnyObject>);
thread_local!(static WAITING: std::cell::RefCell<Vec<Waiting>> = const { std::cell::RefCell::new(vec![]) });
static LOADER: std::sync::OnceLock<Loader> = std::sync::OnceLock::new();

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "OwlStageLoader"]
    struct Delegate;

    impl Delegate {
        #[unsafe(method(context:fetchModuleForIdentifier:withResolveHandler:andRejectHandler:))]
        fn fetch(&self, context: &AnyObject, name: &AnyObject, resolve: &AnyObject, reject: &AnyObject) {
            let name: Retained<NSString> = unsafe { msg_send![name, toString] };
            let name = name.to_string();
            match LOADER.get().map_or(Some(Err("no loader".into())), |f| f(&name)) {
                Some(answer) => unsafe { hand_over(context, answer, &name, resolve, reject) },
                None => WAITING.with(|w| w.borrow_mut().push((name, resolve.retain(), reject.retain()))),
            }
        }
    }
);

unsafe fn hand_over(context: &AnyObject, answer: Result<String, String>, name: &str, resolve: &AnyObject, reject: &AnyObject) {
    unsafe {
        let (to, v): (&AnyObject, Retained<AnyObject>) = match answer.and_then(|source| script(context, &source, name)) {
            Ok(s) => (resolve, msg_send![class!(JSValue), valueWithObject: &*s, inContext: context]),
            Err(e) => (reject, msg_send![class!(JSValue), valueWithNewErrorFromMessage: &*NSString::from_str(&e), inContext: context]),
        };
        let _: Option<Retained<AnyObject>> = msg_send![to, callWithArguments: &*NSArray::from_retained_slice(&[v])];
    }
}

unsafe fn script(context: &AnyObject, source: &str, url: &str) -> Result<Retained<AnyObject>, String> {
    unsafe {
        let machine: Retained<AnyObject> = msg_send![context, virtualMachine];
        let address = NSURL::URLWithString(&NSString::from_str(url)).ok_or("bad address")?;
        let mut e: *mut NSError = null_mut();
        let s: Option<Retained<AnyObject>> = msg_send![class!(JSScript), scriptOfType: 1isize, withSource: &*NSString::from_str(source),
            andSourceURL: &*address, andBytecodeCache: null::<NSURL>(), inVirtualMachine: &*machine, error: &mut e];
        s.ok_or_else(|| if e.is_null() { "the module could not be read".into() } else { (*e).localizedDescription().to_string() })
    }
}

/// Settings of JavaScriptCore for pages that live a few seconds. What is set outside stays, for tests.
fn tune() {
    for (name, value) in [
        // What was read of a function that does not run is let go at each collection: it can be read again. A third of the memory of big pages.
        ("JSC_forceCodeBlockToJettisonDueToOldAge", "1"),
        // Without its compiler it starts seven threads for each collection, which wait for each other more than they help.
        ("JSC_numberOfGCMarkers", "2"),
        // It collects again when the heap is this much larger, not 1.2 times: a tenth less time, 15 MB more on the heaviest page, nothing on others.
        ("JSC_miniVMHeapGrowthFactor", "1.4"),
    ] {
        if std::env::var_os(name).is_none() {
            // Safe: called before JavaScriptCore has started any thread.
            unsafe { std::env::set_var(name, value) }
        }
    }
}

pub struct Context {
    object: Retained<AnyObject>,
    _delegate: Retained<Delegate>,
    pub c: Ctx,
}
impl Context {
    pub fn new(loader: Loader) -> Context {
        let _ = LOADER.set(loader);
        tune();
        unsafe {
            let object: Retained<AnyObject> = msg_send![class!(JSContext), new];
            let delegate: Retained<Delegate> = msg_send![<Delegate as objc2::ClassType>::class(), new];
            let _: () = msg_send![&*object, setModuleLoaderDelegate: &*delegate];
            let c: *mut c_void = msg_send_ref(&object);
            Context { object, _delegate: delegate, c }
        }
    }
    /// Gives a module to all who wait for it. False when nobody does.
    pub fn deliver(&self, name: &str, answer: &Result<String, String>) -> bool {
        let (now, later) = WAITING.with(|w| w.borrow_mut().drain(..).partition::<Vec<_>, _>(|x| x.0 == name));
        // What is told here may ask for more modules, so nothing is held meanwhile.
        WAITING.with(|w| w.borrow_mut().extend(later));
        let any = !now.is_empty();
        for (_, resolve, reject) in now {
            unsafe { hand_over(&self.object, answer.clone(), name, &resolve, &reject) };
        }
        any
    }
    /// Runs a module. The answer is its promise.
    pub fn module(&self, source: &str, url: &str) -> Result<Value, String> {
        unsafe {
            let s = script(&self.object, source, url)?;
            let v: Option<Retained<AnyObject>> = msg_send![&*self.object, evaluateJSScript: &*s];
            let v = v.ok_or("the module gave nothing")?;
            let f: unsafe extern "C" fn(*const AnyObject, objc2::runtime::Sel) -> Value = std::mem::transmute(objc2::ffi::objc_msgSend as *const c_void);
            Ok(f(&*v, objc2::sel!(JSValueRef)))
        }
    }
}
unsafe fn msg_send_ref(o: &AnyObject) -> *mut c_void {
    // The type of the answer is an opaque C struct that objc2 does not know.
    unsafe {
        let f: unsafe extern "C" fn(*const AnyObject, objc2::runtime::Sel) -> *mut c_void = std::mem::transmute(objc2::ffi::objc_msgSend as *const c_void);
        f(o, objc2::sel!(JSGlobalContextRef))
    }
}
