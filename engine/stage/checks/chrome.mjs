// Runs a page in Chrome through Owl Headless and says the same things about it as `stage` does.
//   node chrome.mjs OWL_HEADLESS_FOLDER CHROME ROOT PAGE [--shot FILE] [--before FILE] [--size 1280x800] [--seconds 40]
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { join, normalize, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const [owl, chrome, root, page, ...rest] = process.argv.slice(2);
const o = {};
for (let i = 0; i < rest.length; i += 2) o[rest[i].slice(2)] = rest[i + 1];
const [width, height] = (o.size ?? '1280x800').split('x').map(Number);
const kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.gltf': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const server = createServer((q, a) => {
  const path = join(root, normalize(decodeURIComponent(q.url.split('?')[0])));
  try { const b = readFileSync(path); a.writeHead(200, { 'content-type': kinds[extname(path)] ?? 'application/octet-stream' }); a.end(b); } catch { a.writeHead(404); a.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { chromium } = await import(join(owl, 'library/index.mjs'));
const mem = join(dirname(fileURLToPath(import.meta.url)), 'mem.py');
// Chrome is a child of the watcher, which is a child of this program. The watcher itself is not counted.
const watcher = () => execFileSync('pgrep', ['-P', String(process.pid), '-f', 'watch.py']).toString().trim();
let most = 0, helper;
const look = () => new Promise((r) => execFile('python3', ['-I', mem, helper], (e, out) => { const n = e ? 0 : parseFloat(out); most = Math.max(most, n); r(n); }));

const begun = performance.now();
const browser = await chromium.launch({ executablePath: chrome });
helper = watcher();
const p = await browser.newPage({ viewport: { width, height } });
const empty = await look();
const told = new Set();
p.on('console', (m) => { const t = m.text().slice(0, 60); if (told.has(t) || told.size > 20) return; told.add(t); if (m.type() !== 'log' || o.log) console.error(`[${m.type()}]`, m.text().slice(0, 500)); });
p.on('pageerror', (e) => console.error('[uncaught]', e.message));
if (o.before) await p.addInitScript({ path: o.before });
const opened = performance.now();
await p.goto(`http://127.0.0.1:${server.address().port}/${page}`, { waitUntil: 'commit' });
let running = true;
const watching = (async () => { while (running) { await look(); await new Promise((r) => setTimeout(r, 100)); } })();
let done;
try { await p.waitForFunction(() => globalThis.done !== undefined, null, { timeout: Number(o.seconds ?? 40) * 1000 }); done = await p.evaluate(() => globalThis.done); } catch (e) { done = { error: e.message.split('\n')[0] }; }
running = false; await watching;
const now = await look();
await new Promise((r) => setTimeout(r, 3000));
const later = await look();
if (done?.picture && o.shot) writeFileSync(o.shot, Buffer.from(done.picture.split(',')[1], 'base64'));
delete done?.picture;
console.log(JSON.stringify({ ...done, startMs: Math.round(opened - begun), emptyMB: Math.round(empty), endMB: Math.round(now), mostMB: Math.round(most), laterMB: Math.round(later) }));
await browser.close();
server.close();
