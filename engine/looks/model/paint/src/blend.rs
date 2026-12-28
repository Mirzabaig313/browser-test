//! The ways two colours mix, as "Compositing and Blending" describes them.

use crate::list::Blend;
use crate::pixels::Px;

/// `s` mixed with `d`; both multiplied with their cover.
pub(crate) fn mix(how: Blend, d: Px, s: Px) -> Px {
    let (ad, a) = (f32::from(d[3]) / 255.0, f32::from(s[3]) / 255.0);
    if a == 0.0 {
        return d;
    }
    let plain = |p: Px, a: f32| [0, 1, 2].map(|i| if a > 0.0 { (f32::from(p[i]) / 255.0 / a).min(1.0) } else { 0.0 });
    let (b, c) = (plain(d, ad), plain(s, a));
    let each = |f: fn(f32, f32) -> f32| [f(b[0], c[0]), f(b[1], c[1]), f(b[2], c[2])];
    let mixed = match how {
        Blend::Multiply => each(|b, s| b * s),
        Blend::Screen => each(screen),
        Blend::Overlay => each(|b, s| hard(s, b)),
        Blend::Darken => each(f32::min),
        Blend::Lighten => each(f32::max),
        Blend::ColorDodge => each(|b, s| if b == 0.0 { 0.0 } else if s >= 1.0 { 1.0 } else { (b / (1.0 - s)).min(1.0) }),
        Blend::ColorBurn => each(|b, s| if b >= 1.0 { 1.0 } else if s <= 0.0 { 0.0 } else { 1.0 - ((1.0 - b) / s).min(1.0) }),
        Blend::HardLight => each(hard),
        Blend::SoftLight => each(|b, s| {
            if s <= 0.5 {
                b - (1.0 - 2.0 * s) * b * (1.0 - b)
            } else {
                let d = if b <= 0.25 { ((16.0 * b - 12.0) * b + 4.0) * b } else { b.sqrt() };
                b + (2.0 * s - 1.0) * (d - b)
            }
        }),
        Blend::Difference => each(|b, s| (b - s).abs()),
        Blend::Exclusion => each(|b, s| b + s - 2.0 * b * s),
        Blend::Hue => with_light(with_strength(c, strength(b)), light(b)),
        Blend::Saturation => with_light(with_strength(b, strength(c)), light(b)),
        Blend::Color => with_light(c, light(b)),
        Blend::Luminosity => with_light(b, light(c)),
        Blend::Plus => return [0, 1, 2, 3].map(|i| d[i].saturating_add(s[i])),
        Blend::Normal | Blend::Keep => c,
    };
    let to = |v: f32| (v.clamp(0.0, 1.0) * 255.0 + 0.5) as u8;
    let one = |i: usize| to(a * (1.0 - ad) * c[i] + a * ad * mixed[i] + (1.0 - a) * ad * b[i]);
    [one(0), one(1), one(2), to(a + ad - a * ad)]
}

fn screen(b: f32, s: f32) -> f32 {
    b + s - b * s
}

fn hard(b: f32, s: f32) -> f32 {
    if s <= 0.5 { b * 2.0 * s } else { screen(b, 2.0 * s - 1.0) }
}

fn light(c: [f32; 3]) -> f32 {
    0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
}

fn with_light(c: [f32; 3], to: f32) -> [f32; 3] {
    let d = to - light(c);
    let c = c.map(|v| v + d);
    let l = light(c);
    let (low, high) = (c[0].min(c[1]).min(c[2]), c[0].max(c[1]).max(c[2]));
    let c = if low < 0.0 { c.map(|v| l + (v - l) * l / (l - low).max(1e-6)) } else { c };
    if high > 1.0 { c.map(|v| l + (v - l) * (1.0 - l) / (high - l).max(1e-6)) } else { c }
}

fn strength(c: [f32; 3]) -> f32 {
    c[0].max(c[1]).max(c[2]) - c[0].min(c[1]).min(c[2])
}

fn with_strength(c: [f32; 3], to: f32) -> [f32; 3] {
    let (low, now) = (c[0].min(c[1]).min(c[2]), strength(c));
    if now > 0.0 { c.map(|v| (v - low) * to / now) } else { [0.0; 3] }
}

/// Changes every colour by the same rule; see `Effect::Colors`.
pub(crate) fn colors(data: &mut [Px], m: &[f32; 20]) {
    let mut last = ([0; 4], change([0; 4], m));
    for p in data {
        // Neighbours are often equal.
        if *p != last.0 {
            last = (*p, change(*p, m));
        }
        *p = last.1;
    }
}

fn change(p: Px, m: &[f32; 20]) -> Px {
    let a = f32::from(p[3]) / 255.0;
    let c = [0, 1, 2].map(|i| if a > 0.0 { f32::from(p[i]) / 255.0 / a } else { 0.0 });
    let v = [c[0], c[1], c[2], a, 1.0];
    let one = |r: usize| (0..5).map(|i| m[r * 5 + i] * v[i]).sum::<f32>().clamp(0.0, 1.0);
    let a = one(3);
    let to = |v: f32| (v * 255.0 + 0.5) as u8;
    [to(one(0) * a), to(one(1) * a), to(one(2) * a), to(a)]
}
