// The same conformance tests in Chrome, to know which of them fail there too:
//   node conformance-chrome.mjs OWL_HEADLESS_FOLDER CHROME TESTS_FOLDER LIST OUT.json     (BEFORE=wpt.js for the web-platform-tests)
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const [owl, chrome, root, list, out] = process.argv.slice(2);
const kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer((q, a) => { const path = join(root, normalize(decodeURIComponent(q.url.split('?')[0]))); try { const b = readFileSync(path); a.writeHead(200, { 'content-type': kinds[extname(path)] ?? 'application/octet-stream' }); a.end(b); } catch { a.writeHead(404); a.end(); } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { chromium } = await import(join(owl, 'library/index.mjs'));
const known = existsSync(out) ? JSON.parse(readFileSync(out)) : {}, end = Date.now() + 95000;
let browser, used = 0;
for (const t of readFileSync(list, 'utf8').split('\n').filter(Boolean)) {
  if (known[t] || Date.now() > end) continue;
  // The memory on the card of old pages comes back late, so there is a new browser every 15 tests, and after one that ended it.
  if (!browser || used++ % 15 === 14) { await browser?.close().catch(() => {}); browser = await chromium.launch({ executablePath: chrome }); }
  try {
    const p = await browser.newPage(); await p.addInitScript({ path: join(dirname(fileURLToPath(import.meta.url)), process.env.BEFORE ?? 'harness.js') });
    await p.goto(`http://127.0.0.1:${server.address().port}/${t}`, { waitUntil: 'commit' }); await p.waitForFunction(() => globalThis.done !== undefined, null, { timeout: +(process.env.MOST ?? 12) * 1000 }); known[t] = await p.evaluate(() => globalThis.done);
    await p.close();
  } catch (e) { known[t] ??= { end: String(e).slice(0, 200) }; await browser.close().catch(() => {}); browser = null; }
  writeFileSync(out, JSON.stringify(known));
}
await browser?.close(); server.close();
console.log(Object.keys(known).length, 'run,', Object.values(known).filter((r) => r.pass && !r.fail).length, 'without a fault');
