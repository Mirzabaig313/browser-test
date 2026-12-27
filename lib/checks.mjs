// What counts as right. Each check gets what the browser gave and what must be there, and says what is wrong, or nothing.
// A check with several parts gives { part: true or false }; the result is right only when all are.
import { inflateSync } from 'node:zlib';
import { BAND, BANDS, colours, STEPS } from '../site/data.mjs';
import { read } from './image.mjs';

/** Exactly the same, to the last sign. */
export function same(got, want) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) return;
  if (Array.isArray(got) && Array.isArray(want)) {
    const i = want.findIndex((w, i) => JSON.stringify(w) !== JSON.stringify(got[i]));
    return `${got.length} instead of ${want.length} entries` + (i < 0 ? '' : `; the first wrong one is number ${i}: ${JSON.stringify(got[i])?.slice(0, 80)} instead of ${JSON.stringify(want[i])?.slice(0, 80)}`);
  }
  return `${a?.slice(0, 120)} instead of ${b?.slice(0, 120)}`;
}

// 16 of 255 steps: colours of a page may change slightly on the way to a picture, above all in a JPEG. The colours on the pages
// are much further apart than that.
const near = (a, b, far = 16) => a.every((v, i) => Math.abs(v - b[i]) <= far);

export function picture(bytes, token) {
  const c = colours(token), p = read(bytes), is = (x, y, want) => near(p.at(x, y), want), paper = [0xf4, 0xf1, 0xea], white = [255, 255, 255];
  if (p.width !== 1280 || p.height !== 720) return { size: false };
  let ink = 0; for (let x = 500; x < 1040; x++) for (let y = 360; y < 420; y++) if (p.at(x, y)[0] < 100) ink++;
  const grey = [60, 160, 250, 340, 440].map(x => p.at(x, 390)[0]);
  return {
    size: true,
    background: is(20, 340, paper) && is(1260, 700, paper),
    flex: is(140, 40, c[0]) && is(640, 40, c[0]) && is(1140, 40, c[0]) && is(390, 40, [0x1f, 0x29, 0x37]),
    grid: is(100, 160, c[1]) && is(330, 160, c[2]) && is(100, 280, c[4]) && is(330, 280, c[5]) && is(183, 160, paper),
    canvas: is(555, 300, c[0]) && is(645, 230, c[1]) && is(735, 150, c[2]) && is(555, 200, white),
    svg: is(940, 220, c[3]) && is(846, 126, paper),
    image: is(1160, 170, c[4]) && is(1160, 270, c[2]),
    gradient: grey[0] < 40 && grey[4] > 215 && grey.every((v, i) => !i || v > grey[i - 1]),
    // Which letters they are is not looked at, only that bold letters of this size were drawn: 5 to 40 % of the box is dark.
    text: ink > 540 * 60 * .05 && ink < 540 * 60 * .4,
    turned: is(180, 560, c[6]) && is(180, 482, c[6]) && is(125, 505, paper),
    layer: is(810, 490, c[7]) && is(900, 560, c[1]),
  };
}

export function tall(bytes, token) {
  const c = colours(token), p = read(bytes);
  if (p.width !== 1280 || p.height !== BAND * BANDS) return { size: false };
  const all = f => Array.from({ length: BANDS }, (_, i) => i).every(f);
  return { size: true, bands: all(i => near(p.at(640, i * BAND + 20), c[i % 8]) && near(p.at(640, i * BAND + BAND - 20), c[i % 8])), boxes: all(i => near(p.at(150, i * BAND + 200), c[(i + 3) % 8])) };
}

/** Picture number k of the sequence: the mark is at its place, and nowhere else. */
export function film(bytes, token, k) {
  const p = read(bytes);
  if (p.width !== 1280 || p.height !== 720) return `the picture is ${p.width}x${p.height}`;
  for (let i = 0; i <= STEPS; i++) {
    const got = p.at(65 + i * 50, 360), want = i === k ? colours(token)[k % 8] : [255, 255, 255];
    if (!near(got, want)) return `place ${i} is ${got} instead of ${want}`;
  }
}

/** A 3D page in a picture: the middle, the corners, and how much of it is not background. */
export function scene(bytes, token, kind) {
  const c = colours(token), p = read(bytes), corners = [[8, 8], [1270, 8], [8, 710], [1270, 710]];
  if (p.width !== 1280 || p.height !== 720) return { size: false };
  let shape = 0, all = 0; const tones = new Set();
  for (let x = 2; x < 1280; x += 4) for (let y = 2; y < 720; y += 4) { const v = p.at(x, y); all++; if (near(v, c[0])) shape++; tones.add(v.map(n => n >> 3).join()) }
  const parts = { size: true, middle: near(p.at(640, 360), c[0]), corners: corners.every(([x, y]) => near(p.at(x, y), c[1])) };
  // The triangle covers 12.8 % of the picture. The knots with their light have hundreds of tones.
  if (kind === 'three') parts.light = tones.size > 200; else parts.shape = shape / all > .11 && shape / all < .15;
  return parts;
}

/** The three sheets of the PDF, and whether their text can be read by a program. */
export function pdf(bytes, token) {
  const raw = bytes.toString('latin1');
  if (!raw.startsWith('%PDF-') || !raw.includes('%%EOF')) return { file: false };
  // Everything that is packed is unpacked, wherever it is. That needs no knowledge of the order of the file.
  const streams = [];
  for (const m of raw.matchAll(/>>\s*stream\r?\n/g)) {
    const from = m.index + m[0].length, d = bytes.subarray(from, raw.indexOf('endstream', from));
    try { streams.push(inflateSync(d, { finishFlush: 2 }).toString('latin1')) } catch { streams.push(d.toString('latin1')) }
  }
  const all = [raw, ...streams].join('\n'), sheets = all.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
  const text = words(streams);
  return { file: true, sheets: sheets === 3, text: [1, 2, 3].every(i => text.some(t => t.includes(`Sheet${i}of3`))) && text.some(t => t.includes('Order' + token)) };
}

/** The text of the pages, once for each table of letters in the file, as it is not looked up which one belongs to which font. */
function words(streams) {
  const hex = s => (s.match(/.{1,4}/g) ?? []).map(h => String.fromCharCode(parseInt(h, 16))).join('');
  const tables = [null];
  for (const s of streams.filter(s => s.includes('beginbfchar') || s.includes('beginbfrange'))) {
    const map = new Map();
    for (const [, part] of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, a, b] of part.matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>/gi)) map.set(parseInt(a, 16), hex(b));
    for (const [, part] of s.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const [, a, b, one, many] of part.matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(?:<([0-9a-f]+)>|\[([^\]]*)\])/gi)) {
      const list = many?.match(/[0-9a-f]+/gi);
      for (let i = parseInt(a, 16); i <= parseInt(b, 16) && i < 65536; i++) { const k = i - parseInt(a, 16); map.set(i, list ? hex(list[k] ?? '') : hex(one.slice(0, -4)) + String.fromCharCode(parseInt(one.slice(-4), 16) + k)) }
    }
    tables.push(map);
  }
  const out = [], pages = streams.filter(s => /\bT[jJ]\b/.test(s));
  for (const map of tables) for (const wide of [2, 1]) {
    let text = '';
    for (const s of pages) for (const [, h, plain] of s.matchAll(/<([0-9a-f\s]+)>|\(((?:\\[\s\S]|[^\\)])*)\)/gi)) {
      const codes = h !== undefined ? Buffer.from(h.replace(/\s/g, ''), 'hex') : Buffer.from(plain.replace(/\\([0-7]{1,3}|[\s\S])/g, (_, c) => /^[0-7]/.test(c) ? String.fromCharCode(parseInt(c, 8)) : { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[c] ?? c), 'latin1');
      for (let i = 0; i + wide <= codes.length; i += wide) { const n = wide === 2 ? codes.readUInt16BE(i) : codes[i]; text += map ? map.get(n) ?? '' : wide === 1 ? String.fromCharCode(n) : '' }
    }
    out.push(text.replace(/\s/g, ''));
  }
  // Letters of one line may use two fonts; that is seen as wrong here. No program tested so far does it.
  return out;
}
