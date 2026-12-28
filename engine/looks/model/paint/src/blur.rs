//! Softening, by the bell curve or, when it is wide, by three plain means that come close to it.

/// No blur reaches further than three times this.
pub const MOST_SIGMA: f32 = 300.0;

/// How many points beyond a shape its soft edge reaches.
pub(crate) fn reach(sigma: f32) -> i32 {
    if sigma > 0.0 { (sigma * 3.0).ceil() as i32 } else { 0 }
}

/// Softens `data`, `w` points wide. What lies outside counts as empty.
pub(crate) fn blur<const N: usize>(data: &mut [[u8; N]], w: usize, h: usize, sigma: f32) {
    if sigma <= 0.05 || w == 0 || h == 0 || data.len() < w * h {
        return;
    }
    let mut line = Vec::new();
    let mut next = Vec::new();
    for row in data.chunks_exact_mut(w) {
        soften(row, &mut line, &mut next, sigma);
    }
    // Columns, several at once so that the memory is read in order.
    const AT_ONCE: usize = 16;
    let mut columns = vec![[0u8; N]; h * AT_ONCE];
    for left in (0..w).step_by(AT_ONCE) {
        let n = AT_ONCE.min(w - left);
        for y in 0..h {
            for x in 0..n {
                columns[x * h + y] = data[y * w + left + x];
            }
        }
        for c in columns.chunks_exact_mut(h).take(n) {
            soften(c, &mut line, &mut next, sigma);
        }
        for y in 0..h {
            for x in 0..n {
                data[y * w + left + x] = columns[x * h + y];
            }
        }
    }
}

fn soften<const N: usize>(row: &mut [[u8; N]], line: &mut Vec<[f32; N]>, next: &mut Vec<[f32; N]>, sigma: f32) {
    if row.iter().all(|p| *p == [0; N]) {
        return;
    }
    let n = row.len();
    if sigma < 2.0 {
        let r = reach(sigma) as usize;
        let mut bell: Vec<f32> = (0..=r).map(|i| (-((i * i) as f32) / (2.0 * sigma * sigma)).exp()).collect();
        let sum: f32 = bell[0] + 2.0 * bell[1..].iter().sum::<f32>();
        bell.iter_mut().for_each(|v| *v /= sum);
        line.clear();
        line.resize(n + 2 * r, [0.0; N]);
        for (l, p) in line[r..].iter_mut().zip(row.iter()) {
            *l = p.map(f32::from);
        }
        for (i, p) in row.iter_mut().enumerate() {
            let at = i + r;
            let mut s = line[at].map(|v| v * bell[0]);
            for (d, k) in bell.iter().enumerate().skip(1) {
                for c in 0..N {
                    s[c] += (line[at - d][c] + line[at + d][c]) * k;
                }
            }
            *p = s.map(|v| (v + 0.5) as u8);
        }
        return;
    }
    // Three means of `d` points each, as the rules for SVG describe it.
    let d = ((sigma * 3.0 * (2.0 * std::f32::consts::PI).sqrt() / 4.0 + 0.5) as usize).max(1);
    let sides = if d % 2 == 1 { [(d / 2, d / 2); 3] } else { [(d / 2, d / 2 - 1), (d / 2 - 1, d / 2), (d / 2, d / 2)] };
    // Room at both ends, for what leaves the row and comes back in.
    let room = 3 * (d / 2 + 1);
    line.clear();
    line.resize(n + 2 * room, [0.0; N]);
    for (l, p) in line[room..].iter_mut().zip(row.iter()) {
        *l = p.map(f32::from);
    }
    for (left, right) in sides {
        next.clear();
        let k = 1.0 / (left + right + 1) as f32;
        let mut sum = [0.0f32; N];
        for p in &line[..right.min(line.len())] {
            (0..N).for_each(|c| sum[c] += p[c]);
        }
        for i in 0..line.len() {
            if let Some(p) = line.get(i + right) {
                (0..N).for_each(|c| sum[c] += p[c]);
            }
            if i > left {
                (0..N).for_each(|c| sum[c] -= line[i - left - 1][c]);
            }
            next.push(sum.map(|v| v * k));
        }
        std::mem::swap(line, next);
    }
    for (p, l) in row.iter_mut().zip(&line[room..]) {
        *p = l.map(|v| (v.clamp(0.0, 255.0) + 0.5) as u8);
    }
}
