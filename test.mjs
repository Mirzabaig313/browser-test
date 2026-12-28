#!/usr/bin/env node
// Tests the benchmark itself, without any browser: right results must pass, and wrong ones must not.   node test.mjs
import { choose } from './wpt/run.mjs';
import { serve } from './browserbench/run.mjs';
import { read as bench } from './browserbench/table.mjs';
import { play, TESTS } from './browserbench/tests.mjs';
import { compare } from './wpt/table.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { deflateSync } from 'node:zlib';
import * as check from './lib/checks.mjs';
import { png, read } from './lib/image.mjs';
import { deadline, middle } from './lib/tools.mjs';
import { order } from './run.mjs';
import { colours, dice, loaded, products, rows, sorted, STEPS, table } from './site/data.mjs';
import { share, wordsOf } from './web.mjs';

const JPEG = '/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAIKADAAQAAAABAAAAEAAAAAD/7QA4UGhvdG9zaG9wIDMuMAA4QklNBAQAAAAAAAA4QklNBCUAAAAAABDUHYzZjwCyBOmACZjs+EJ+/8AAEQgAEAAgAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/bAEMAAgICAgICAwICAwQDAwMEBQQEBAQFBwUFBQUFBwgHBwcHBwcICAgICAgICAoKCgoKCgsLCwsLDQ0NDQ0NDQ0NDf/bAEMBAgICAwMDBgMDBg0JBwkNDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NDf/dAAQAAv/aAAwDAQACEQMRAD8A+d6KKK/Kz/Vgy6KKK/1QP8Bz/9k=';
const T = '0123456789ab', all = parts => Object.values(parts).every(Boolean);
const test = (name, f) => { f(); console.log('ok  ' + name) };
/** A picture out of boxes: [x, y, width, height, colour], the last on top. */
const draw = (w, h, back, boxes) => png(w, h, (x, y) => boxes.findLast(b => typeof b === 'function' ? b(x, y) : x >= b[0] && x < b[0] + b[2] && y >= b[1] && y < b[1] + b[3])?.[4] ?? back);

test('the same token gives the same page, another one another', () => {
  assert.deepEqual(products(T), products(T)); assert.notDeepEqual(products(T), products('0123456789ac'));
  for (let i = 0; i < 300; i++) for (const p of products('token' + i)) assert.equal(+p.price.toFixed(2), p.price, 'what the page says is what is expected');
  assert.equal(rows(T, 10000).length, 10000); assert.equal(loaded(T).length > 500, true);
  const s = sorted(T); assert.equal(s.length, table(T).filter(r => r.stock).length); assert.ok(s.every((r, i) => !i || s[i - 1][1] <= r[1]));
  const d = dice(T); assert.ok(Array.from({ length: 1000 }, () => d(10)).every(v => v >= 0 && v < 10));
});
test('lists: one wrong sign, one missing or one exchanged entry is wrong', () => {
  const r = rows(T, 100); assert.equal(check.same(structuredClone(r), r), undefined);
  assert.match(check.same(r.slice(1), r), /99 instead of 100/); const x = structuredClone(r); x[50][2]++; assert.match(check.same(x, r), /number 50/);
  [x[1], x[2]] = [x[2], x[1]]; assert.match(check.same(x, r), /number 1/); assert.ok(check.same(undefined, r)); assert.ok(check.same([], r));
});
test('PNG: writing and reading, every filter', () => {
  const p = read(png(30, 20, (x, y) => [x * 8, y * 12, 7])); assert.deepEqual([p.width, p.height, ...p.at(29, 19)], [30, 20, 232, 228, 7]);
  assert.throws(() => read(Buffer.from('no picture at all'))); assert.throws(() => read(png(30, 20, () => [1, 2, 3]).subarray(0, 60)));
});
test('JPEG: reading', () => {
  // 32 x 16 points, left half red (214, 40, 57), right half blue (32, 96, 200).
  const p = read(Buffer.from(JPEG, 'base64')); assert.equal(p.width, 32); assert.equal(p.height, 16);
  for (const [x, c] of [[4, [214, 40, 57]], [28, [32, 96, 200]]]) assert.ok(p.at(x, 8).every((v, i) => Math.abs(v - c[i]) < 8), `${p.at(x, 8)}`);
});
const c = colours(T), dark = [0x1f, 0x29, 0x37], paper = [0xf4, 0xf1, 0xea], white = [255, 255, 255];
const round = (() => { const f = (x, y) => (x - 940) ** 2 + (y - 220) ** 2 < 90 ** 2; f[4] = c[3]; return f })(), turned = (() => { const f = (x, y) => Math.abs(x - 180) + Math.abs(y - 560) < 85; f[4] = c[6]; return f })();
const fade = Array.from({ length: 420 }, (_, x) => [40 + x, 360, 1, 60, Array(3).fill(Math.round(x / 420 * 255))]), letters = Array.from({ length: 40 }, (_, i) => [505 + i * 12, 370, 5, 30, [0, 0, 0]]);
const boxes = { flex: [[0, 0, 1280, 80, dark], [40, 20, 200, 40, c[0]], [540, 20, 200, 40, c[0]], [1040, 20, 200, 40, c[0]]], grid: [[40, 120, 133, 90, c[1]], [193, 120, 267, 90, c[2]], [40, 230, 133, 90, c[4]], [193, 230, 267, 90, c[5]]], canvas: [[500, 120, 300, 200, white], [520, 260, 70, 60, c[0]], [610, 200, 70, 120, c[1]], [700, 140, 70, 180, c[2]]], svg: [round], image: [[1060, 120, 200, 100, c[4]], [1060, 220, 200, 100, c[2]]], gradient: fade, text: [[500, 360, 540, 60, white], ...letters], turned: [turned], layer: [[800, 480, 200, 160, c[7]], [850, 520, 100, 80, c[1]]] };
test('screenshot: right, and wrong when any one thing is missing', () => {
  assert.ok(all(check.picture(draw(1280, 720, paper, Object.values(boxes).flat()), T)));
  for (const k of Object.keys(boxes)) { const r = check.picture(draw(1280, 720, paper, Object.entries(boxes).filter(([n]) => n !== k).flatMap(([, b]) => b)), T); assert.equal(r[k], false, k) }
  assert.deepEqual(check.picture(png(1280, 700, () => paper), T), { size: false });
  assert.equal(all(check.picture(draw(1280, 720, paper, Object.values(boxes).flat()), 'ba9876543210')), false, 'the picture of another visit');
});
test('the sequence: only the right step passes', () => {
  const step = k => draw(1280, 720, white, [[40 + k * 50, 300, 50, 120, c[k % 8]]]);
  for (const k of [0, 5, STEPS - 1]) { assert.equal(check.film(step(k), T, k), undefined); assert.ok(check.film(step(k), T, k + 1)) }
});
test('3D: a triangle, not a full, empty or half picture', () => {
  const tri = (() => { const f = (x, y) => { const v = 1 - y / 360, u = (x - 640) / 360; return v > -.5 && v < .8 && Math.abs(u) < (.8 - v) * .7 / 1.3 }; f[4] = c[0]; return f })();
  assert.ok(all(check.scene(draw(1280, 720, c[1], [tri]), T, 'webgl2'))); assert.equal(all(check.scene(draw(1280, 720, c[1], []), T, 'webgl2')), false);
  assert.equal(all(check.scene(draw(1280, 720, c[0], []), T, 'webgl2')), false); assert.equal(all(check.scene(draw(1280, 720, c[1], [[540, 260, 200, 200, c[0]]]), T, 'webgl2')), false);
  assert.equal(check.scene(draw(1280, 720, c[1], [tri]), T, 'three').light, false, 'without light it is not the scene');
});
test('PDF: the number of sheets and the text', () => {
  const make = (n, text) => Buffer.from('%PDF-1.4\n' + Array.from({ length: n }, (_, i) => { const d = deflateSync(Buffer.from(`BT (${text(i + 1)}) Tj ET`)); return `<< /Type /Page >>\n<< /Length ${d.length} >>\nstream\n${d.toString('latin1')}\nendstream\n` }).join('') + '%%EOF', 'latin1'), good = i => `Sheet ${i} of 3 Order ${T}`;
  assert.ok(all(check.pdf(make(3, good), T))); assert.equal(check.pdf(make(1, good), T).sheets, false); assert.equal(check.pdf(make(3, () => 'Sheet'), T).text, false);
  assert.equal(check.pdf(make(3, good), 'ffffffffffff').text, false); assert.deepEqual(check.pdf(Buffer.from('no'), T), { file: false });
});
test('the order: everybody once, in turn the first, and after each of the others', () => {
  for (const keys of [[...'abcdefghij'], [...'abcde']]) {
    const n = keys.length, firsts = new Set(), pairs = new Set(), turns = n % 2 ? 2 * n : n;
    for (let k = 0; k < turns; k++) { const o = order(keys, k); assert.deepEqual([...o].sort(), keys); firsts.add(o[0]); o.forEach((x, i) => i && pairs.add(o[i - 1] + x)) }
    assert.equal(firsts.size, n); assert.equal(pairs.size, n * (n - 1));
  }
});
test('small things', () => { assert.equal(middle([5, 1, 3]), 3); assert.equal(middle([4, 1, 3, 2]), 2.5); assert.equal(share(wordsOf('Der Bär läuft'), wordsOf('bär LÄUFT weit')), 2 / 3) });
test('web-platform-tests: the choice of pages, and what counts', () => {
  const list = { items: { testharness: { dom: { 'a.html': ['x', [null, {}]], 'b.any.js': ['x', ['dom/b.any.html', {}], ['dom/b.any.worker.html', { timeout: 'long' }]], 'c.https.html': ['x', [null, {}]], 'd.html': ['x', [null, { testdriver: true }]] }, css: { 'e.html': ['x', [null, {}]] } } } };
  const c = choose(list, ['dom']); assert.deepEqual(c.run, [{ url: 'dom/a.html', long: false }, { url: 'dom/b.any.html', long: false }, { url: 'dom/b.any.worker.html', long: true }]); assert.equal(Object.values(c.left).reduce((a, b) => a + b), 2);
  const file = (browser, ...rows) => [{ browser, folders: ['dom'], left: {}, commit: 'c' }, ...rows].map(r => JSON.stringify(r)).join('\n'), row = (test, state, ...tests) => ({ test, state, tests });
  // B says two that Chromium does not have, stops before the third, and has no result for the second page. The third page did not run in B.
  const { sum, pages } = compare([file('A', row('dom/1', 'ok', ['x', 0], ['x', 0], ['y', 1], ['z', 0]), row('dom/2', 'ok', ['q', 0]), row('dom/3', 'ok', ['q', 0])), file('B', row('dom/1', 'timeout', ['x', 0], ['own', 0], ['own 2', 0]), row('dom/2', 'nothing'))], 'A');
  assert.equal(pages, 2); assert.deepEqual([sum.all.A.ok, sum.all.A.tests, sum.all.A.whole, sum.all.B.ok, sum.all.B.tests, sum.all.B.whole], [4, 5, 1, 1, 5, 0]);
});
test('browserbench.org: an error in a test is the reason only when its time is over', async () => {
  const run = async (throws, ends) => {
    let now = 0; const heard = {}, t = { ready: 'true', start: 'begin()', done: 'result()' };
    const code = new Function('addEventListener', 'performance', 'setTimeout', 'begin', 'result', 'return ' + play(t, '', 60));
    const text = await Promise.race([code((k, f) => { heard[k] = f }, { now: () => now }, f => { now += 500; if (now < 70000) setImmediate(f) },
      () => { if (throws) heard.unhandledrejection({ reason: new TypeError('no chart') }) }, () => now >= ends * 1000 ? { score: 5, parts: {}, wrong: [] } : null), new Promise(y => setTimeout(y, 400))]);
    return text && { ...JSON.parse(text), at: now / 1000 };
  };
  assert.deepEqual(await run(true, 50), { score: 5, parts: {}, wrong: [], at: 50 });
  const late = await run(true, 1e9); assert.deepEqual([late.wrong, late.at > 56 && late.at < 57], [['not finished, and a script threw: no chart'], true]);
  assert.equal(await run(false, 1e9), undefined);
});
test('browserbench.org: scores, parts and percent of Chromium', () => {
  const file = (who, whole, ...parts) => [{ test: 'motionmark', browser: who, titles: { [who]: who, 'playwright-shell': 'C' } }, { who: 'playwright-shell', state: 'ok', score: 100, mib: 1, parts: Object.fromEntries(TESTS.motionmark.parts.map(p => [p, 100])) }, { who, ...whole }, ...parts.map(([part, state, score]) => ({ who, part, state, score, mib: 7 }))].map(r => JSON.stringify(r)).join('\n');
  const none = bench(file('A', { state: 'too slow', wrong: ['x'] }, ['Leaves', 'ok', 50], ['Suits', 'ok', 200], ['Paths', 'wrong'])), whole = bench(file('B', { state: 'ok', score: 50, mib: 9, parts: Object.fromEntries(TESTS.motionmark.parts.map(p => [p, 50])) }));
  assert.deepEqual([none.me.score, none.ran, Math.round(none.mean * 1000), none.me.mib, none.me.parts.Design.state], [undefined, 2, 1000, 7, 'not tried']); assert.deepEqual([whole.me.score, whole.ran, Math.round(whole.mean * 1000)], [50, 8, 500]);
  for (const x of Object.values(TESTS)) new Function('return ' + play(x, x.one("a'b").before ?? ''));
});
{
  const web = await serve(new URL('site/', import.meta.url).pathname), at = p => fetch(web.at + p), good = await at('data.mjs'), bad = await at('%2e%2e%2frun.mjs');
  assert.deepEqual([good.status, good.headers.get('content-type'), good.headers.get('cross-origin-embedder-policy'), bad.status], [200, 'text/javascript', 'require-corp', 404]); web.end(); console.log('ok  browserbench.org: the server gives its folder and nothing else');
}
await assert.rejects(deadline(new Promise(() => {}), 20)); console.log('ok  the time limit');
if (process.platform === 'linux') {
  const some = hide => spawn('python3', ['-I', '-c', `import ctypes,time\nx=bytearray(30<<20)\nfor i in range(0,len(x),4096): x[i]=1\n${hide ? 'ctypes.CDLL(None).prctl(4,0,0,0,0)\n' : ''}print(1,flush=True)\ntime.sleep(60)`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const meter = spawn('python3', ['-I', '-S', new URL('lib/meter.py', import.meta.url).pathname], { stdio: ['pipe', 'pipe', 'inherit'] }), one = async hide => {
    const c = some(hide); await once(c.stdout, 'data'); meter.stdin.write(JSON.stringify({ not: [meter.pid], fresh: true }) + '\n');
    const r = JSON.parse(String((await once(meter.stdout, 'data'))[0])); c.kill(); await once(c, 'exit'); return r;
  };
  try {
    const open = await one(false), hidden = await one(true);
    assert.ok(open.mib > 30 && !open.rough, JSON.stringify(open));
    if (process.env.GITHUB_ACTIONS) assert.ok(!hidden.rough && Math.abs(hidden.mib - open.mib) < 3, JSON.stringify([open, hidden]));
  } finally { meter.stdin.end() }
  console.log('ok  the meter: the memory of a process that hides it');
}
