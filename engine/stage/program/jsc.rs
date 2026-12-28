//! A script context with modules for the test program. JavaScriptCore's module loader is in the framework, but not in Apple's documents.
use std::ffi::{c_char, c_void};
use std::ptr::{null, null_mut};

#[cfg(target_os = "macos")]
use objc2::rc::{Allocated, Retained};
#[cfg(target_os = "macos")]
use objc2::runtime::{AnyObject, NSObject};
#[cfg(target_os = "macos")]
use objc2::{class, define_class, msg_send};
#[cfg(target_os = "macos")]
use objc2_foundation::{NSArray, NSError, NSString, NSURL};

pub type Ctx = *const c_void;
pub type Value = *const c_void;
pub type Object = *mut c_void;
type Str = *mut c_void;
pub type Native = extern "C" fn(Ctx, Object, Object, usize, *const Value, *mut Value) -> Value;
type FreeBytes = extern "C" fn(*mut c_void, *mut c_void);

#[cfg_attr(target_os = "macos", link(name = "JavaScriptCore", kind = "framework"))]
unsafe extern "C" {
    fn JSStringCreateWithUTF8CString(s: *const c_char) -> Str;
    fn JSStringCreateWithCharacters(s: *const u16, n: usize) -> Str;
    fn JSStringRelease(s: Str);
    fn JSStringGetLength(s: Str) -> usize;
    fn JSStringGetCharactersPtr(s: Str) -> *const u16;
    fn JSEvaluateScript(c: Ctx, s: Str, this: Object, url: Str, line: i32, e: *mut Value) -> Value;
    fn JSContextGetGlobalObject(c: Ctx) -> Object;
    fn JSContextGetGroup(c: Ctx) -> *const c_void;
    fn JSObjectMakeFunctionWithCallback(c: Ctx, name: Str, f: Native) -> Object;
    fn JSObjectMake(c: Ctx, class: *const c_void, data: *mut c_void) -> Object;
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
    fn JSValueMakeString(c: Ctx, s: Str) -> Value;
    fn JSValueIsObject(c: Ctx, v: Value) -> bool;
    fn JSValueIsUndefined(c: Ctx, v: Value) -> bool;
    fn JSValueToNumber(c: Ctx, v: Value, e: *mut Value) -> f64;
    fn JSValueToStringCopy(c: Ctx, v: Value, e: *mut Value) -> Str;
    // Not documented by Apple:
    fn JSContextGroupSetExecutionTimeLimit(g: *const c_void, seconds: f64, f: extern "C" fn(Ctx, *mut c_void) -> bool, data: *mut c_void);
    fn JSGlobalContextSetUnhandledRejectionCallback(c: Ctx, f: Object, e: *mut Value);
    fn JSSynchronousGarbageCollectForDebugging(c: Ctx);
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

pub fn text(c: Ctx, v: Value) -> String {
    unsafe {
        let s = JSValueToStringCopy(c, v, null_mut());
        if s.is_null() {
            return "(no text)".into();
        }
        let s = Text(s);
        String::from_utf16_lossy(std::slice::from_raw_parts(JSStringGetCharactersPtr(s.0), JSStringGetLength(s.0)))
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
    unsafe { JSValueMakeString(c, Text::new(s).0) }
}
pub fn error(c: Ctx, s: &str) -> Value {
    unsafe { JSObjectMakeError(c, 1, [make_text(c, s)].as_ptr(), null_mut()) }
}
/// An error of a script with its place.
pub fn describe(c: Ctx, e: Value) -> String {
    // Scripts may throw anything, also a text.
    if !unsafe { JSValueIsObject(c, e) } {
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
pub fn collect(c: Ctx) {
    unsafe { JSSynchronousGarbageCollectForDebugging(c) }
}
pub fn limit(c: Ctx, seconds: f64, f: extern "C" fn(Ctx, *mut c_void) -> bool) {
    unsafe { JSContextGroupSetExecutionTimeLimit(JSContextGetGroup(c), seconds, f, null_mut()) }
}

// The module loader. `JSScript`, `moduleLoaderDelegate` and `evaluateJSScript:` are in the framework, but not in its headers.

/// Gives the source of a module for its address.
pub type Loader = fn(&str) -> Result<String, String>;
#[cfg(target_os = "macos")]
static LOADER: std::sync::OnceLock<Loader> = std::sync::OnceLock::new();

#[cfg(target_os = "macos")]
define_class!(
    #[unsafe(super(NSObject))]
    #[name = "OwlStageTestLoader"]
    struct Delegate;

    impl Delegate {
        #[unsafe(method(context:fetchModuleForIdentifier:withResolveHandler:andRejectHandler:))]
        fn fetch(&self, context: &AnyObject, name: &AnyObject, resolve: &AnyObject, reject: &AnyObject) {
            unsafe {
                let name: Retained<NSString> = msg_send![name, toString];
                let answer = LOADER.get().ok_or("no loader".to_string()).and_then(|f| f(&name.to_string()))
                    .and_then(|source| script(context, &source, &name.to_string()));
                match answer {
                    Ok(s) => {
                        let v: Retained<AnyObject> = msg_send![class!(JSValue), valueWithObject: &*s, inContext: context];
                        let a = NSArray::from_retained_slice(&[v]);
                        let _: Option<Retained<AnyObject>> = msg_send![resolve, callWithArguments: &*a];
                    }
                    Err(e) => {
                        let e: Retained<AnyObject> = msg_send![class!(JSValue), valueWithNewErrorFromMessage: &*NSString::from_str(&e), inContext: context];
                        let a = NSArray::from_retained_slice(&[e]);
                        let _: Option<Retained<AnyObject>> = msg_send![reject, callWithArguments: &*a];
                    }
                }
            }
        }
    }
);

#[cfg(target_os = "macos")]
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

#[cfg(target_os = "macos")]
pub struct Context {
    object: Retained<AnyObject>,
    _delegate: Retained<Delegate>,
    pub c: Ctx,
}
#[cfg(target_os = "macos")]
impl Context {
    pub fn new(loader: Loader) -> Context {
        let _ = LOADER.set(loader);
        unsafe {
            let a: Allocated<AnyObject> = msg_send![class!(JSContext), alloc];
            let object: Retained<AnyObject> = msg_send![a, init];
            let delegate: Retained<Delegate> = msg_send![<Delegate as objc2::ClassType>::class(), new];
            let _: () = msg_send![&*object, setModuleLoaderDelegate: &*delegate];
            let c: *mut c_void = msg_send_ref(&object);
            Context { object, _delegate: delegate, c }
        }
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
#[cfg(target_os = "macos")]
unsafe fn msg_send_ref(o: &AnyObject) -> *mut c_void {
    // The type of the answer is an opaque C struct that objc2 does not know.
    unsafe {
        let f: unsafe extern "C" fn(*const AnyObject, objc2::runtime::Sel) -> *mut c_void = std::mem::transmute(objc2::ffi::objc_msgSend as *const c_void);
        f(o, objc2::sel!(JSGlobalContextRef))
    }
}

/// On Linux only what C has: a module must be one file without `import`, and runs as an async function.
#[cfg(not(target_os = "macos"))]
pub struct Context {
    pub c: Ctx,
}
#[cfg(not(target_os = "macos"))]
impl Context {
    pub fn new(_: Loader) -> Context {
        unsafe extern "C" {
            fn JSGlobalContextCreate(class: *const c_void) -> Ctx;
        }
        Context { c: unsafe { JSGlobalContextCreate(null()) } }
    }
    pub fn module(&self, source: &str, url: &str) -> Result<Value, String> {
        let place = serde_json::to_string(url).map_err(|e| e.to_string())?;
        run(self.c, &format!("(async()=>{{'use strict';{}\n}})()", source.replace("import.meta.url", &place)), url)
    }
}
