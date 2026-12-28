//! Where a word may part at the end of a line. The rules of the languages come with the system; Linux has none of its own,
//! so there they are part of this library, for those languages whose rules everybody may use.
//!
//! The library of the system is opened when the first page asks for it, so others pay nothing.

// The way through the system is there on Linux too, but nobody goes it.
#![cfg_attr(target_os = "linux", allow(dead_code))]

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

/// The places in a word by the rules that are part of this library.
#[cfg(target_os = "linux")]
fn known(tongue: &[u8], word: &str, before: usize, to: &mut [u32]) -> Option<usize> {
    use hypher::Lang;
    if tongue.len() > 2 && tongue[2] != b'-' && tongue[2] != b'_' {
        return None;
    }
    let way = match &tongue.get(..2)?.to_ascii_lowercase()[..] {
        b"en" => Lang::English,
        b"de" => Lang::German,
        b"fr" => Lang::French,
        b"es" => Lang::Spanish,
        b"it" => Lang::Italian,
        b"da" => Lang::Danish,
        b"nl" => Lang::Dutch,
        b"uk" => Lang::Ukrainian,
        _ => return None,
    };
    // Two letters stay on each side, in English three at the end, and shorter words are left whole. So are words with
    // a sign inside that the rules of the language don't know.
    let end = if matches!(way, Lang::English) { 3 } else { 2 };
    let has_marks = matches!(way, Lang::French | Lang::Italian | Lang::Ukrainian);
    let is_known = |c: char| match way {
        Lang::English => c.is_ascii_alphabetic(),
        _ => c.is_alphabetic() || has_marks && matches!(c, '\'' | '\u{2019}'),
    };
    if word.chars().count() < 5 || !word.chars().all(is_known) {
        return None;
    }
    let mut at = before;
    let mut all: Vec<u32> = hypher::hyphenate_bounded(word, way, 2, end)
        .map(|x| {
            at += x.len();
            at as u32
        })
        .collect();
    // The last piece ends where the word does.
    all.pop();
    let n = all.len().min(to.len());
    for (t, x) in to.iter_mut().zip(all.iter().rev()) {
        *t = *x;
    }
    Some(n)
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    #[test]
    fn words_part() {
        let mut to = [0u32; 32];
        let mut of = |tongue: &[u8], word: &str| super::Parts::default().of(tongue, word, &mut to).map(|n| to[..n].to_vec());
        assert_eq!(of(b"en-US", "extensive,"), Some(vec![5, 2]));
        assert_eq!(of(b"en", "Extensive"), None);
        assert_eq!(of(b"en", "four"), None);
        // Three letters stay at the end.
        assert_eq!(of(b"en", "gather"), Some(vec![]));
        assert_eq!(of(b"en", "maker's"), None);
        assert_eq!(of(b"en", "return_exceptions"), None);
        assert_eq!(of(b"de", "Silbentrennung").map(|x| x.len()), Some(3));
        assert_eq!(of(b"xx", "extensive"), None);
        assert_eq!(of(b"eng", "extensive"), None);
        assert!(of(b"fr", "«développement»").is_some_and(|x| x.iter().all(|i| "«développement»".is_char_boundary(*i as usize))));
        assert_eq!(super::Parts::default().of(b"en", "extensive", &mut to[..1]), Some(1));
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
        #[cfg(target_os = "linux")]
        {
            return known(tongue, word, before, to);
        }
        #[cfg(not(target_os = "linux"))]
        self.by_system(tongue, word, before, to)
    }

    #[cfg(not(target_os = "linux"))]
    fn by_system(&mut self, tongue: &[u8], word: &str, before: usize, to: &mut [u32]) -> Option<usize> {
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
