//! Where a word may part at the end of a line. The rules of the languages come with the system.
//!
//! The library of the system is opened when the first page asks for it, so others pay nothing.

use std::collections::HashMap;
use std::ffi::{CStr, c_char, c_int, c_void};

type Ref = *const c_void;

#[repr(C)]
struct Range {
    at: isize,
    len: isize,
}

unsafe extern "C" {
    fn dlopen(path: *const c_char, mode: c_int) -> *mut c_void;
    fn dlsym(library: *mut c_void, name: *const c_char) -> *mut c_void;
}

/// The few functions that are needed.
struct System {
    string: unsafe extern "C" fn(Ref, *const u16, isize) -> Ref,
    locale: unsafe extern "C" fn(Ref, Ref) -> Ref,
    knows: unsafe extern "C" fn(Ref) -> u8,
    before: unsafe extern "C" fn(Ref, isize, Range, usize, Ref, *mut u32) -> isize,
    release: unsafe extern "C" fn(Ref),
}

#[derive(Default)]
pub struct Parts {
    asked: bool,
    system: Option<System>,
    /// The rules of a language, or nothing if the system has none.
    ways: HashMap<Vec<u8>, Option<Ref>>,
}

/// More languages than this on one page are not real.
const MOST_WAYS: usize = 32;

fn load() -> Option<System> {
    if !cfg!(target_os = "macos") {
        return None;
    }
    let path: &CStr = c"/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation";
    // SAFETY: a fixed path of the system; 1 is `RTLD_LAZY`.
    let library = unsafe { dlopen(path.as_ptr(), 1) };
    if library.is_null() {
        return None;
    }
    let find = |name: &CStr| {
        // SAFETY: the library is open and stays so.
        let f = unsafe { dlsym(library, name.as_ptr()) };
        if f.is_null() { None } else { Some(f) }
    };
    // SAFETY: these are the types of the functions in the headers of the system.
    unsafe {
        Some(System {
            string: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(Ref, *const u16, isize) -> Ref>(find(c"CFStringCreateWithCharacters")?),
            locale: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(Ref, Ref) -> Ref>(find(c"CFLocaleCreate")?),
            knows: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(Ref) -> u8>(find(c"CFStringIsHyphenationAvailableForLocale")?),
            before: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(Ref, isize, Range, usize, Ref, *mut u32) -> isize>(find(c"CFStringGetHyphenationLocationBeforeIndex")?),
            release: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(Ref)>(find(c"CFRelease")?),
        })
    }
}

impl Parts {
    /// Writes the bytes of `word` before which it may part, from the last to the first.
    pub fn of(&mut self, tongue: &[u8], word: &str, to: &mut [u32]) -> Option<usize> {
        if tongue.is_empty() || tongue.len() > 40 || word.len() > 400 {
            return None;
        }
        // Signs around a word are not part of it.
        let inner = word.trim_start_matches(|c: char| !c.is_alphanumeric());
        let before = word.len() - inner.len();
        let word = inner.trim_end_matches(|c: char| !c.is_alphanumeric());
        // Names are left whole, except in German, where every noun begins like one.
        if word.starts_with(|c: char| c.is_ascii_uppercase()) && !tongue[..tongue.len().min(2)].eq_ignore_ascii_case(b"de") {
            return None;
        }
        if !self.asked {
            self.asked = true;
            self.system = load();
        }
        let s = self.system.as_ref()?;
        let string = |text: &str| {
            let v: Vec<u16> = text.encode_utf16().collect();
            // SAFETY: the characters are copied while the call runs.
            let r = unsafe { (s.string)(std::ptr::null(), v.as_ptr(), v.len() as isize) };
            if r.is_null() { None } else { Some((r, v.len())) }
        };
        if !self.ways.contains_key(tongue) {
            if self.ways.len() >= MOST_WAYS {
                return None;
            }
            let (name, _) = string(std::str::from_utf8(tongue).ok()?)?;
            // SAFETY: `name` is a string of the system; each thing made here is given back or kept.
            let way = unsafe {
                let way = (s.locale)(std::ptr::null(), name);
                (s.release)(name);
                if way.is_null() {
                    None
                } else if (s.knows)(way) == 0 {
                    (s.release)(way);
                    None
                } else {
                    Some(way)
                }
            };
            self.ways.insert(tongue.to_vec(), way);
        }
        let way = (*self.ways.get(tongue)?)?;
        // Two letters stay on each side, and shorter words are left whole.
        let starts: Vec<usize> = word.char_indices().map(|(i, _)| i).collect();
        if starts.len() < 5 {
            return None;
        }
        let (text, len) = string(word)?;
        let (mut n, mut at) = (0, len as isize);
        while n < to.len() && at > 0 {
            // SAFETY: `text` and `way` are alive, and the range lies inside of the text.
            at = unsafe { (s.before)(text, at, Range { at: 0, len: len as isize }, 0, way, std::ptr::null_mut()) };
            if at <= 0 || at as usize >= len {
                break;
            }
            // From places in UTF-16 to bytes.
            let (mut units, mut byte) = (0, 0);
            for c in word.chars() {
                if units >= at as usize {
                    break;
                }
                units += c.len_utf16();
                byte += c.len_utf8();
            }
            if byte >= starts[2] && byte <= starts[starts.len() - 2] {
                to[n] = (before + byte) as u32;
                n += 1;
            }
        }
        // SAFETY: it was made above and nobody else has it.
        unsafe { (s.release)(text) };
        Some(n)
    }
}
