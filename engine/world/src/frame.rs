//! What the page process and the one that keeps it say to each other: a JSON text and some bytes, each with its length before it.
use std::io::{self, Read, Write};

use serde_json::Value as Json;

/// Neither side takes a longer message: 16 MB of a page as text can be three times as long in JSON.
const MOST: usize = 96 << 20;

pub fn send(to: &mut impl Write, head: &Json, body: &[u8]) -> io::Result<()> {
    send_text(to, &head.to_string(), body)
}
pub fn send_text(to: &mut impl Write, head: &str, body: &[u8]) -> io::Result<()> {
    if head.len() > MOST || body.len() > MOST {
        return Err(io::Error::other("this message is too long"));
    }
    let mut out = Vec::with_capacity(8 + head.len());
    out.extend((head.len() as u32).to_le_bytes());
    out.extend((body.len() as u32).to_le_bytes());
    out.extend(head.as_bytes());
    to.write_all(&out)?;
    to.write_all(body)?;
    to.flush()
}

/// `None` when the other side is gone.
pub fn receive(from: &mut impl Read) -> io::Result<Option<(String, Vec<u8>)>> {
    let mut size = [0u8; 8];
    if let Err(e) = from.read_exact(&mut size) {
        return if e.kind() == io::ErrorKind::UnexpectedEof { Ok(None) } else { Err(e) };
    }
    let n = |i: usize| u32::from_le_bytes(size[i..i + 4].try_into().unwrap()) as usize;
    if n(0) > MOST || n(4) > MOST {
        return Err(io::Error::other("this message is too long"));
    }
    // Grows with what really comes, so a length alone takes no memory.
    let mut part = |n: usize| -> io::Result<Vec<u8>> {
        let mut v = Vec::new();
        from.by_ref().take(n as u64).read_to_end(&mut v)?;
        if v.len() == n { Ok(v) } else { Err(io::ErrorKind::UnexpectedEof.into()) }
    };
    let (head, body) = (part(n(0))?, part(n(4))?);
    Ok(Some((String::from_utf8(head).map_err(io::Error::other)?, body)))
}

#[cfg(test)]
#[test]
fn there_and_back() {
    let mut b = vec![];
    send(&mut b, &serde_json::json!({"do": "ü"}), b"xyz").unwrap();
    let mut r = &b[..];
    assert_eq!(receive(&mut r).unwrap(), Some((r#"{"do":"ü"}"#.into(), b"xyz".to_vec())));
    assert_eq!(receive(&mut r).unwrap(), None);
    assert!(receive(&mut &[255u8; 8][..]).is_err());
    assert!(receive(&mut &b[..12]).is_err());
}
