//! Checks of numbers that come from pages. Every one of them may be anything: negative, huge, not a whole number.

/// A size or an offset. Negative ones and those that no memory can hold are refused.
pub fn size(n: f64) -> Result<usize, String> {
    if n >= 0.0 && n <= 9_007_199_254_740_991.0 { Ok(n as usize) } else { Err("a size is out of range".into()) }
}
/// `n` bytes from `offset` of `b`.
pub fn part(b: &mut [u8], offset: f64, n: f64) -> Result<&mut [u8], String> {
    let (o, n) = (size(offset)?, size(n)?);
    o.checked_add(n).and_then(|end| b.get_mut(o..end)).ok_or_else(|| "out of range".into())
}
/// The first `n` words of `b`.
pub fn words(b: &[u8], n: f64) -> Result<&[u32], String> {
    let n = size(n)?.min(b.len() / 4);
    // An empty list lies nowhere, so its place says nothing.
    if n == 0 {
        return Ok(&[]);
    }
    if b.as_ptr() as usize % 4 != 0 {
        return Err("a list of commands must begin at a whole word".into());
    }
    // SAFETY: the place and the length were just checked, and every pattern of bits is a u32.
    Ok(unsafe { std::slice::from_raw_parts(b.as_ptr() as *const u32, n) })
}

/// Reads a list of commands. A list that ends too early is an error at the first word that is missing.
#[derive(Clone, Copy)]
pub struct Words<'a> {
    list: &'a [u32],
    at: usize,
    pub short: bool,
}
impl<'a> Words<'a> {
    pub fn new(list: &'a [u32]) -> Words<'a> {
        Words { list, at: 0, short: false }
    }
    pub fn at(&self) -> usize {
        self.at
    }
    pub fn more(&self) -> bool {
        self.at < self.list.len()
    }
    pub fn next(&mut self) -> u32 {
        let x = self.list.get(self.at).copied();
        self.short |= x.is_none();
        self.at += 1;
        x.unwrap_or(0)
    }
    pub fn int(&mut self) -> i32 {
        self.next() as i32
    }
    pub fn float(&mut self) -> f32 {
        f32::from_bits(self.next())
    }
    /// Two words, the lower one first: offsets of more than 4 GB do not fit into one.
    pub fn long(&mut self) -> u64 {
        self.next() as u64 | (self.next() as u64) << 32
    }
    /// The next `count` times `each` words as they are.
    pub fn list(&mut self, count: i32, each: i32) -> Result<&'a [u32], String> {
        let n = usize::try_from(count).ok().zip(usize::try_from(each).ok()).and_then(|(a, b)| a.checked_mul(b));
        let l = n.and_then(|n| self.at.checked_add(n)).and_then(|end| self.list.get(self.at..end)).ok_or("a list in the commands is too short")?;
        self.at += l.len();
        Ok(l)
    }
}

/// What a page has taken of something, and how much it may take.
#[derive(Default)]
pub struct Budget {
    pub used: u64,
    pub most: u64,
}
impl Budget {
    /// Whether this much is left.
    pub fn has(&self, bytes: u64) -> bool {
        bytes <= self.most.saturating_sub(self.used)
    }
    /// Whether `new` fits when `old` goes away. Then it is counted.
    pub fn change(&mut self, old: u64, new: u64) -> bool {
        let rest = self.used.saturating_sub(old);
        match rest.checked_add(new) {
            Some(n) if n <= self.most || new <= old => {
                self.used = n;
                true
            }
            _ => false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parts_stay_inside() {
        let mut b = [0u8; 10];
        assert_eq!(part(&mut b, 2.0, 8.0).unwrap().len(), 8);
        assert_eq!(part(&mut b, 10.0, 0.0).unwrap().len(), 0);
        for (o, n) in [(2.0, 9.0), (11.0, 0.0), (-1.0, 2.0), (0.0, -1.0), (f64::NAN, 1.0), (f64::INFINITY, 1.0), (1.8e19, 1.0), (9e15, 9e15)] {
            assert!(part(&mut b, o, n).is_err(), "{o} {n}");
        }
    }
    #[test]
    fn lists_stay_inside() {
        let list = [1, 2, 3, 4];
        let mut w = Words::new(&list);
        w.next();
        assert_eq!(w.list(1, 3).unwrap(), &[2, 3, 4]);
        for (count, each) in [(5, 1), (-1, 4), (0x4000_0000, 4), (i32::MAX, i32::MAX), (i32::MIN, 1), (-2, -2)] {
            assert!(Words::new(&list).list(count, each).is_err(), "{count} {each}");
        }
        let mut w = Words::new(&[7]);
        assert_eq!((w.next(), w.short, w.next(), w.short), (7, false, 0, true));
    }
    #[test]
    fn words_from_bytes() {
        let b = [1u32, 2, 3];
        let raw = unsafe { std::slice::from_raw_parts(b.as_ptr() as *const u8, 12) };
        assert_eq!(words(raw, 2.0).unwrap(), &[1, 2]);
        assert_eq!(words(raw, 1e9).unwrap().len(), 3);
        assert!(words(&raw[1..], 1.0).is_err());
        assert!(words(raw, -1.0).is_err());
        assert_eq!(words(&raw[1..1], 0.0).unwrap().len(), 0);
    }
    #[test]
    fn budgets() {
        let mut b = Budget { used: 0, most: 100 };
        assert!(b.change(0, 60) && b.change(0, 40) && !b.change(0, 1));
        assert!(b.change(60, 10) && b.used == 50 && !b.change(0, u64::MAX));
        // Smaller is always allowed, also above the limit.
        b.most = 10;
        assert!(b.change(50, 40) && b.used == 40);
    }
}
