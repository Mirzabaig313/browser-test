//! Takes the packing off an answer while it arrives.
use std::io::{self, BufRead, BufReader, Read};

/// Bytes between two packings. The limits of the caller are for what comes from the network and for what comes out at the end: neither sees these.
const BETWEEN: u64 = 16 << 20;

/// Puts a reader for each packing that the server names around `from`.
pub fn unpacked<'a>(from: impl Read + 'a, how: &str) -> Result<Box<dyn Read + 'a>, String> {
    let mut out: Box<dyn Read + 'a> = Box::new(from);
    // The last one named was put on last. More than two are no real answer but a way to make much out of little.
    let all: Vec<_> = how.split(',').map(|h| h.trim().to_ascii_lowercase()).filter(|h| !h.is_empty() && h != "identity").collect();
    if all.len() > 2 {
        return Err("the answer is packed too many times".into());
    }
    for (n, h) in all.iter().rev().enumerate() {
        if n > 0 {
            out = Box::new(Between(out, BETWEEN));
        }
        out = match h.as_str() {
            "gzip" | "x-gzip" => later(out, |r| Ok(Box::new(flate2::read::MultiGzDecoder::new(r)))),
            // Some servers leave out the frame that belongs around it. With it, the first byte says 8 as the method and 32 KB at most.
            "deflate" => later(out, |mut r| {
                let framed = r.fill_buf()?.first().is_some_and(|b| b & 15 == 8 && b >> 4 <= 7);
                Ok(if framed { Box::new(flate2::read::ZlibDecoder::new(r)) } else { Box::new(flate2::read::DeflateDecoder::new(r)) })
            }),
            "br" => later(out, |mut r| {
                // The mark of windows up to 1 GB, which are not allowed on the web.
                if r.fill_buf()?.first().is_some_and(|b| b & 0x7f == 0x11) {
                    return Err(io::Error::new(io::ErrorKind::InvalidData, "its window is too large"));
                }
                Ok(Box::new(brotli_decompressor::Decompressor::new(r, 4096)))
            }),
            _ => return Err("the answer is packed in a way that was not asked for".into()),
        };
    }
    Ok(out)
}

struct Between<'a>(Box<dyn Read + 'a>, u64);

impl Read for Between<'_> {
    fn read(&mut self, to: &mut [u8]) -> io::Result<usize> {
        let n = self.0.read(to)?;
        self.1 = self.1.checked_sub(n as u64).ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "too much between two packings"))?;
        Ok(n)
    }
}

type Source<'a> = BufReader<Box<dyn Read + 'a>>;
type Make<'a> = fn(Source<'a>) -> io::Result<Box<dyn Read + 'a>>;

/// Looks at the first byte before it unpacks: nothing at all stays nothing, as in browsers.
enum Later<'a> {
    Before(Option<Source<'a>>, Make<'a>),
    In(Box<dyn Read + 'a>),
    Nothing,
}

fn later<'a>(from: Box<dyn Read + 'a>, make: Make<'a>) -> Box<dyn Read + 'a> {
    Box::new(Later::Before(Some(BufReader::with_capacity(16_384, from)), make))
}

impl Read for Later<'_> {
    fn read(&mut self, to: &mut [u8]) -> io::Result<usize> {
        loop {
            match self {
                Later::Nothing => return Ok(0),
                Later::In(r) => return r.read(to),
                Later::Before(from, make) => {
                    let Some(mut r) = from.take() else { return Ok(0) };
                    *self = if r.fill_buf()?.is_empty() { Later::Nothing } else { Later::In(make(r)?) };
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    /// As it comes from the network: in small pieces.
    struct Slow<'a>(&'a [u8]);
    impl Read for Slow<'_> {
        fn read(&mut self, to: &mut [u8]) -> io::Result<usize> {
            let n = to.len().min(3);
            self.0.read(&mut to[..n])
        }
    }
    fn all(b: &[u8], how: &str) -> Result<Vec<u8>, String> {
        let mut out = vec![];
        unpacked(Slow(b), how)?.take(1 << 20).read_to_end(&mut out).map_err(|e| e.to_string())?;
        Ok(out)
    }
    /// A block of brotli that is not packed.
    const HELLO: &[u8] = &[0x0b, 0x02, 0x80, b'h', b'e', b'l', b'l', b'o', 0x03];

    #[test]
    fn there_and_back() {
        let text = b"hello hello hello hello".repeat(50);
        let gz = |t: &[u8]| {
            let mut g = flate2::write::GzEncoder::new(vec![], flate2::Compression::default());
            g.write_all(t).unwrap();
            g.finish().unwrap()
        };
        let mut z = flate2::write::ZlibEncoder::new(vec![], flate2::Compression::default());
        z.write_all(&text).unwrap();
        let z = z.finish().unwrap();
        assert_eq!(all(&gz(&text), "gzip").unwrap(), text);
        assert_eq!(all(&z, "deflate").unwrap(), text);
        assert_eq!(all(&z[2..z.len() - 4], "Deflate").unwrap(), text);
        assert_eq!(all(&text, "identity").unwrap(), text);
        assert_eq!(all(HELLO, "br").unwrap(), b"hello");
        assert_eq!(all(&gz(&gz(&text)), "gzip, gzip").unwrap(), text);
        for how in ["gzip", "deflate", "br"] {
            assert_eq!(all(b"", how).unwrap(), b"", "{how}");
        }
    }

    #[test]
    fn what_is_broken() {
        for (b, how) in [(&b"no gzip at all"[..], "gzip"), (&[0x1f, 0x8b, 8, 0, 0, 0], "gzip"), (&[0xff; 40], "deflate"), (&[0x11, 0x20, 0, 0, 0], "br"), (&[0xff; 40], "br"), (&HELLO[..6], "br"), (b"x", "zstd"), (b"x", "gzip, gzip, gzip")] {
            assert!(all(b, how).is_err(), "{how} {b:?}");
        }
    }

    /// A little that becomes much and then little again: only the limit between the two sees it.
    #[test]
    fn much_in_between() {
        use flate2::{Compression, read::GzEncoder};
        let pack = |from: &mut dyn Read| {
            let mut out = Vec::new();
            GzEncoder::new(from, Compression::fast()).read_to_end(&mut out).unwrap();
            out
        };
        for (n, fine) in [(1 << 20, true), (40 << 20, false)] {
            // Empty packings one after the other are nothing at the end.
            let mut one = pack(&mut io::empty());
            one = one.repeat(n / one.len());
            assert_eq!(all(&pack(&mut &one[..]), "gzip, gzip").is_ok(), fine);
        }
    }

    /// Any bytes at all: an error is fine, a panic or no end is not.
    #[test]
    fn noise() {
        let mut x = 0x9e37_79b9_7f4a_7c15u64;
        let mut next = || {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            x
        };
        for i in 0..60_000 {
            let mut b: Vec<u8> = if i % 2 == 0 { (0..next() % 80).map(|_| next() as u8).collect() } else { HELLO.to_vec() };
            if i % 2 == 1 {
                let at = next() as usize % b.len();
                b[at] = next() as u8;
            }
            let _ = all(&b, ["br", "gzip", "deflate"][i % 3]);
        }
    }
}
