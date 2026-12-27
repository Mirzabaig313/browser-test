// Small readers for PNG and JPEG, and a writer for PNG, so that the checks need no packages.
import { crc32, deflateSync, inflateSync } from 'node:zlib';

/** A picture as { width, height, at(x, y) → [r, g, b] }. */
export function read(b) {
  if (b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return readPng(b);
  if (b[0] === 0xff && b[1] === 0xd8) return readJpeg(b);
  throw new Error('neither PNG nor JPEG');
}

function readPng(b) {
  let width, height, bits, kind, palette; const parts = [];
  for (let p = 8; p < b.length;) {
    const n = b.readUInt32BE(p), type = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n);
    if (type === 'IHDR') { width = d.readUInt32BE(0); height = d.readUInt32BE(4); bits = d[8]; kind = d[9]; if (d[12]) throw new Error('interlaced PNG') }
    else if (type === 'PLTE') palette = d; else if (type === 'IDAT') parts.push(d); else if (type === 'IEND') break;
    p += n + 12;
  }
  const k = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind];
  if (bits !== 8 || !k) throw new Error(`PNG with ${bits} bits and colour type ${kind}`);
  const raw = inflateSync(Buffer.concat(parts)), line = width * k, px = Buffer.alloc(line * height);
  if (raw.length < (line + 1) * height) throw new Error('the PNG is cut off');
  for (let y = 0; y < height; y++) {
    const f = raw[y * (line + 1)], from = y * (line + 1) + 1, to = y * line;
    for (let x = 0; x < line; x++) {
      const l = x >= k ? px[to + x - k] : 0, u = y ? px[to - line + x] : 0, c = x >= k && y ? px[to - line + x - k] : 0;
      let g = 0;
      if (f === 1) g = l; else if (f === 2) g = u; else if (f === 3) g = (l + u) >> 1;
      else if (f === 4) { const q = l + u - c, a = Math.abs(q - l), d = Math.abs(q - u), e = Math.abs(q - c); g = a <= d && a <= e ? l : d <= e ? u : c }
      px[to + x] = raw[from + x] + g;
    }
  }
  return { width, height, at: (x, y) => { const i = y * line + x * k; return kind === 3 ? [...palette.subarray(px[i] * 3, px[i] * 3 + 3)] : k < 3 ? [px[i], px[i], px[i]] : [px[i], px[i + 1], px[i + 2]] } };
}

const chunk = (type, d) => { const b = Buffer.alloc(d.length + 12); b.writeUInt32BE(d.length); b.write(type, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, d.length + 8)), d.length + 8); return b };
export function png(width, height, colour) {
  const raw = Buffer.alloc((width * 3 + 1) * height), head = Buffer.alloc(13);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(colour(x, y), y * (width * 3 + 1) + 1 + x * 3);
  head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const COS = Array.from({ length: 8 }, (_, x) => Array.from({ length: 8 }, (_, u) => (u ? 1 : Math.SQRT1_2) * Math.cos((2 * x + 1) * u * Math.PI / 16) / 2));

/** Baseline JPEG only (what browsers write), with all colours in one scan or each in its own. Some programs give no PNG to an agent. */
function readJpeg(b) {
  const quant = [], codes = {}; let width, height, parts, H, V, wide, high, every = 0, p = 2, hold = 0, have = 0;
  const bit = () => { if (!have) { hold = b[p++]; if (hold === 0xff) { if (b[p] === 0) p++; else { p--; hold = 0 } } have = 8 } return hold >> --have & 1 };
  const code = map => { let c = 0; for (let l = 1; l <= 16; l++) { c = c << 1 | bit(); const v = map.get(l << 16 | c); if (v !== undefined) return v } throw new Error('broken JPEG') };
  const value = n => { let v = 0; for (let i = 0; i < n; i++) v = v << 1 | bit(); return n && v < 1 << n - 1 ? v - (1 << n) + 1 : v };
  const f = new Float64Array(64), half = new Float64Array(64);
  const block = (c, bx, by) => {
    f.fill(0); f[0] = (c.last += value(code(c.dc))) * quant[c.q][0];
    for (let k = 1; k < 64; k++) { const s = code(c.ac), n = s & 15; if (!n) { if (s < 0xf0) break; k += 15; continue } k += s >> 4; f[ZIG[k]] = value(n) * quant[c.q][k] }
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { let s = 0; for (let u = 0; u < 8; u++) s += COS[x][u] * f[y * 8 + u]; half[y * 8 + x] = s }
    const at = (by * c.line + bx) * 8;
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) { let s = 128; for (let u = 0; u < 8; u++) s += COS[y][u] * half[u * 8 + x]; c.px[at + y * c.line + x] = s }
  };
  const scan = list => {
    have = 0; for (const c of list) c.last = 0;
    // One colour alone has only the blocks that the picture needs; together they come in groups.
    const one = list.length === 1 && list[0], w = one ? Math.ceil(Math.ceil(width * one.h / H) / 8) : wide, h = one ? Math.ceil(Math.ceil(height * one.v / V) / 8) : high;
    for (let m = 0; m < w * h; m++) {
      if (every && m && m % every === 0) { have = 0; while (!(b[p] === 0xff && b[p + 1] >= 0xd0 && b[p + 1] <= 0xd7)) p++; p += 2; for (const c of list) c.last = 0 }
      const x = m % w, y = Math.floor(m / w);
      if (one) block(one, x, y); else for (const c of list) for (let v = 0; v < c.v; v++) for (let u = 0; u < c.h; u++) block(c, x * c.h + u, y * c.v + v);
    }
    // To the next mark.
    while (p < b.length && !(b[p] === 0xff && b[p + 1] !== 0 && b[p + 1] !== 0xff)) p++;
  };
  for (;;) {
    if (b[p] !== 0xff) throw new Error('the JPEG is broken or cut off');
    const mark = b[p + 1]; if (mark === 0xd9) break;
    const n = b.readUInt16BE(p + 2), d = b.subarray(p + 4, p + 2 + n);
    p += 2 + n;
    if (mark === 0xdb) for (let i = 0; i < d.length;) { const id = d[i] & 15, two = d[i++] >> 4; quant[id] = Array.from({ length: 64 }, () => { const v = two ? d.readUInt16BE(i) : d[i]; i += two ? 2 : 1; return v }) }
    else if (mark === 0xc4) for (let i = 0; i < d.length;) { const id = d[i++], counts = d.subarray(i, i += 16), map = new Map(); let c = 0; for (let l = 1; l <= 16; l++) { for (let k = 0; k < counts[l - 1]; k++) map.set(l << 16 | c++, d[i++]); c <<= 1 } codes[id] = map }
    else if (mark === 0xc0 || mark === 0xc1) {
      height = d.readUInt16BE(1); width = d.readUInt16BE(3); parts = Array.from({ length: d[5] }, (_, i) => ({ id: d[6 + i * 3], h: d[7 + i * 3] >> 4, v: d[7 + i * 3] & 15, q: d[8 + i * 3], last: 0 }));
      H = Math.max(...parts.map(c => c.h)); V = Math.max(...parts.map(c => c.v)); wide = Math.ceil(width / 8 / H); high = Math.ceil(height / 8 / V);
      for (const c of parts) { c.line = wide * c.h * 8; c.px = new Uint8ClampedArray(c.line * high * c.v * 8) }
    } else if (mark > 0xc1 && mark < 0xd0 && mark !== 0xc8 && mark !== 0xcc) throw new Error('this kind of JPEG cannot be read here');
    else if (mark === 0xdd) every = d.readUInt16BE(0);
    else if (mark === 0xda) scan(Array.from({ length: d[0] }, (_, i) => { const c = parts.find(c => c.id === d[1 + i * 2]); c.dc = codes[d[2 + i * 2] >> 4]; c.ac = codes[16 | d[2 + i * 2] & 15]; return c }));
  }
  const take = (c, x, y) => c.px[(y * c.v / V | 0) * c.line + (x * c.h / H | 0)], tidy = v => Math.max(0, Math.min(255, Math.round(v)));
  return { width, height, at: (x, y) => { const Y = take(parts[0], x, y); if (parts.length < 3) return [Y, Y, Y]; const u = take(parts[1], x, y) - 128, v = take(parts[2], x, y) - 128; return [tidy(Y + 1.402 * v), tidy(Y - .344136 * u - .714136 * v), tidy(Y + 1.772 * u)] } };
}
