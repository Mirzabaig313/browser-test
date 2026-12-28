//! Control characters in the values of headers. Browsers send and take all but NUL, CR and LF. The libraries for HTTP refuse them, so on
//! their way through a library each is hidden as two bytes that they allow, and shown again on the other side.

/// Stands before a hidden byte, and is hidden itself.
const MARK: u8 = 0xff;
const TURN: u8 = 0x40;

/// These would end a value, so they are never sent and never made.
fn ends(b: u8) -> bool {
    matches!(b, 0 | b'\r' | b'\n')
}

fn is_odd(b: u8) -> bool {
    (b < b' ' && b != b'\t') || b == 0x7f || b == MARK
}

/// One byte of a value that came, for the library.
pub fn hide_one(b: u8, to: &mut Vec<u8>) {
    // What ends a value stays, and the library decides about it.
    if is_odd(b) && !ends(b) { to.extend([MARK, b ^ TURN]) } else { to.push(b) }
}

/// A value to be sent. `None`: it cannot be one.
pub fn hide(value: &[u8]) -> Option<Vec<u8>> {
    if value.iter().any(|b| ends(*b)) {
        return None;
    }
    let mut out = Vec::with_capacity(value.len());
    value.iter().for_each(|b| hide_one(*b, &mut out));
    Some(out)
}

/// Shows what is hidden, in whatever pieces it comes.
#[derive(Clone, Copy, Default)]
pub struct Show {
    marked: bool,
}

impl Show {
    pub fn one(&mut self, b: u8) -> Option<u8> {
        if self.marked {
            self.marked = false;
            // `hide` never makes one that ends a value. Whoever wrote it, it does not become one.
            return Some(b ^ TURN).filter(|b| !ends(*b));
        }
        self.marked = b == MARK;
        (!self.marked).then_some(b)
    }
}

pub fn show(value: &[u8]) -> Vec<u8> {
    let mut s = Show::default();
    value.iter().filter_map(|b| s.one(*b)).collect()
}

#[cfg(test)]
#[test]
fn hidden_and_shown() {
    let all: Vec<u8> = (0..=255).filter(|b| !ends(*b)).collect();
    let hidden = hide(&all).unwrap();
    assert!(http::HeaderValue::from_bytes(&hidden).is_ok());
    assert_eq!(show(&hidden), all);
    for bad in [b"a\0b", b"a\rb", b"a\nb"] {
        assert!(hide(bad).is_none());
    }
    // Nobody can make an end out of two harmless bytes.
    for b in 0..=255u8 {
        assert!(!show(&[MARK, b]).iter().any(|b| ends(*b)));
    }
}
