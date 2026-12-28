// look.mjs OUT : compares ours/N.png with chrome/N.png, writes OUT/table.json and sheets with both beside each other (ours on the left).
import { deflateSync, inflateSync } from 'node:zlib'; import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
const out = process.argv[2], pages = JSON.parse(readFileSync(existsSync(`${out}/pages.json`) ? `${out}/pages.json` : new URL('pages.json', import.meta.url), 'utf8'));
/** Points of a PNG with 8 bits and no interlacing: `{ w, h, data }`, red, green, blue. */
const read = (file) => {
  const b = readFileSync(file), parts = []; let w, h, k;
  for (let i = 8; i < b.length;) { const n = b.readUInt32BE(i), t = b.toString('latin1', i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n); if (t === 'IHDR') { [w, h, k] = [d.readUInt32BE(0), d.readUInt32BE(4), { 0: 1, 2: 3, 6: 4 }[d[9]]]; if (d[8] !== 8 || !k || d[12]) throw new Error('this kind of PNG is not read here'); } if (t === 'IDAT') parts.push(d); i += 12 + n; }
  const raw = inflateSync(Buffer.concat(parts)), s = w * k, data = new Uint8Array(w * h * 3); let old = new Uint8Array(s), row = new Uint8Array(s);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (s + 1)], from = y * (s + 1) + 1;
    for (let x = 0; x < s; x++) {
      const a = x >= k ? row[x - k] : 0, u = old[x], q = x >= k ? old[x - k] : 0; let p = 0;
      if (f === 1) p = a; else if (f === 2) p = u; else if (f === 3) p = (a + u) >> 1; else if (f === 4) { const e = a + u - q, l = Math.abs(e - a), m = Math.abs(e - u), n = Math.abs(e - q); p = l <= m && l <= n ? a : m <= n ? u : q; }
      row[x] = raw[from + x] + p;
    }
    for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) data[(y * w + x) * 3 + c] = row[x * k + (k < 3 ? 0 : c)];
    [old, row] = [row, old];
  }
  return { w, h, data };
};
let table_ = null; const crc = (b) => { table_ ??= Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }); let c = 0xffffffff; for (const x of b) c = table_[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const write = (file, w, h, data) => {
  const rows = Buffer.alloc(h * (w * 3 + 1)); for (let y = 0; y < h; y++) Buffer.from(data.buffer, y * w * 3, w * 3).copy(rows, y * (w * 3 + 1) + 1);
  const part = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(rows)), part('IEND', Buffer.alloc(0))]));
};
/** Shares of points in percent: the same, off by 1 or 2 of 255, by 3 to 16, by more. */
const compare = (a, b) => {
  if (!a || !b) return null; if (a.w !== b.w || a.h !== b.h) return { sizes: `${a.w}x${a.h} and ${b.w}x${b.h}` }; const n = [0, 0, 0, 0];
  for (let i = 0; i < a.data.length; i += 3) { const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])); n[d === 0 ? 0 : d < 3 ? 1 : d < 17 ? 2 : 3]++; }
  const [same, two, some, more] = n.map((x) => Math.round(x / a.data.length * 300 * 1000) / 1000); return { same, two, some, more };
};
/** Made smaller by the mean of the points. */
const small = (p, w, h) => {
  const o = new Uint8Array(w * h * 3); if (!p) { for (let i = 0; i < o.length; i += 3) o[i] = 128; return o; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const x0 = Math.floor(x * p.w / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * p.w / w)), y0 = Math.floor(y * p.h / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * p.h / h)), s = [0, 0, 0]; for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) for (let c = 0; c < 3; c++) s[c] += p.data[(v * p.w + u) * 3 + c]; for (let c = 0; c < 3; c++) o[(y * w + x) * 3 + c] = s[c] / ((x1 - x0) * (y1 - y0)); }
  return o;
};
const seen = readdirSync(`${out}/ours`).filter((f) => f.endsWith('.json')).map((f) => parseInt(f)).sort((a, b) => a - b), rows = [], W = 480, H = 300, SIX = 6; let sheet = null, at = 0, first = 0;
const done = (last) => { if (sheet) write(`${out}/sheet-${first}-${last}.png`, W * 4 + 6, (H + 4) * Math.ceil(at / 2), sheet); sheet = null; };
for (const n of seen) {
  const get = (d) => { try { return JSON.parse(readFileSync(`${out}/${d}/${n}.json`, 'utf8')); } catch { return {}; } }, picture = (d) => { const f = `${out}/${d}/${n}.png`; return existsSync(f) ? read(f) : null; };
  const a = get('ours'), b = get('chrome'), p = picture('ours'), q = picture('chrome'), c = compare(p, q);
  rows.push({ n, name: pages[n].name, points: c, ours: { open: a.openMs, calm: a.calmMs, mb: a.most, errors: a.errors?.length, said: a.said, fail: a.fail || undefined }, chrome: { calm: b.calmMs, mb: b.most, errors: b.errors?.length, card: b.card, fail: b.fail || undefined } });
  console.log(n, pages[n].name, c ? c.sizes ?? `more than 16: ${c.more} %` : 'no picture', `| calm ${a.calmMs} and ${b.calmMs} ms | ${a.most} and ${b.most} MB | error lines ${a.errors?.length} and ${b.errors?.length}`, a.fail ? `| ${a.fail.slice(0, 160)}` : '');
  if (!sheet) { sheet = new Uint8Array((W * 4 + 6) * (H + 4) * SIX * 3).fill(255); at = 0; first = n; }
  [p, q].forEach((x, i) => { const s = small(x, W, H), left = (at % 2) * (2 * W + 4) + i * (W + 1), top = Math.floor(at / 2) * (H + 4); for (let y = 0; y < H; y++) sheet.set(s.subarray(y * W * 3, (y + 1) * W * 3), ((top + y) * (W * 4 + 6) + left) * 3); });
  if (++at === 2 * SIX) done(n);
}
done(seen.at(-1)); writeFileSync(`${out}/table.json`, JSON.stringify(rows, null, 1));
