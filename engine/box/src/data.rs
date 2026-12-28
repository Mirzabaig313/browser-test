//! The data of ICU (languages, regions, times) lies in the ready made JavaScriptCore as many small parts, most of them packed with zstd. ICU asks here
//! for each part that it opens. The parts and the words they were packed with are in the program itself, nothing here comes from a page.

use std::io::Read;
use std::slice::from_raw_parts;
use std::sync::Mutex;

use ruzstd::decoding::{BlockDecodingStrategy, Dictionary, FrameDecoder};

unsafe extern "C" {
    static bun_icu_zstd_dict: u8;
    static bun_icu_zstd_dict_size: u32;
}

/// What was unpacked: where it lay, and how it is now. ICU keeps pointers into it, so it stays.
static DONE: Mutex<Vec<(usize, &'static [u128], i32)>> = Mutex::new(Vec::new());
/// The largest part is far smaller.
const MOST: u64 = 32 << 20;

/// Reads from a part whose length ICU does not always know. A frame of zstd says itself where it ends.
struct Part(*const u8);
impl Read for Part {
    fn read(&mut self, to: &mut [u8]) -> std::io::Result<usize> {
        // SAFETY: the decoder asks only for what the frame has, and the frame is a whole one: it is part of the program.
        unsafe {
            std::ptr::copy_nonoverlapping(self.0, to.as_mut_ptr(), to.len());
            self.0 = self.0.add(to.len());
        }
        Ok(to.len())
    }
}

fn unpack(at: *const u8) -> Result<(&'static [u128], i32), String> {
    // SAFETY: both are in the program, beside the parts.
    let words = unsafe { from_raw_parts(&raw const bun_icu_zstd_dict, bun_icu_zstd_dict_size as usize) };
    let mut decoder = FrameDecoder::new();
    let words = Dictionary::decode_dict(words).map_err(|e| format!("its words: {e}"))?;
    let number = words.id;
    decoder.add_dict(words).map_err(|e| e.to_string())?;
    let mut part = Part(at);
    decoder.init(&mut part).map_err(|e| e.to_string())?;
    // The parts do not say which words they need. There is only this one list.
    decoder.force_dict(number).map_err(|e| e.to_string())?;
    let size = decoder.content_size();
    if size == 0 || size > MOST {
        return Err(format!("it says that it has {size} bytes"));
    }
    decoder.decode_blocks(&mut part, BlockDecodingStrategy::All).map_err(|e| e.to_string())?;
    // Whole pieces of 16 bytes: ICU reads numbers in it, so it has to lie as straight as in the program.
    let mut room = vec![0_u128; (size as usize).div_ceil(16)];
    // SAFETY: the same memory as bytes, and no more than there is.
    let bytes = unsafe { std::slice::from_raw_parts_mut(room.as_mut_ptr().cast::<u8>(), size as usize) };
    decoder.read_exact(bytes).map_err(|e| e.to_string())?;
    Ok((&*room.leak(), size as i32))
}

/// ICU asks this for each part. What is not packed is given back as it is, and so is what cannot be read: ICU then says that it has no such data.
///
/// # Safety
/// `at` is null or a part of ICU's data, `length` a number that can be written.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn bun_icu_maybe_decompress(at: *const u8, length: *mut i32) -> *const u8 {
    // SAFETY: a part has at least the four bytes of its mark.
    if at.is_null() || unsafe { from_raw_parts(at, 4) } != [0x28, 0xb5, 0x2f, 0xfd] {
        return at;
    }
    let Ok(mut done) = DONE.lock() else { return at };
    let known = done.iter().find(|one| one.0 == at as usize).map(|one| (one.1, one.2));
    let (data, size) = match known.map_or_else(|| unpack(at), Ok) {
        Ok(it) => it,
        Err(why) => {
            eprintln!("owl-world: a part of ICU's data cannot be read: {why}");
            return at;
        }
    };
    if known.is_none() {
        done.push((at as usize, data, size));
    }
    // SAFETY: said above.
    unsafe { *length = size };
    data.as_ptr().cast()
}
