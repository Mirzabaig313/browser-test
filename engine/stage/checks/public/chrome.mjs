// chrome.mjs CHROME URL OUT.png [FIRST.js]: opens a page in Chrome with the graphics card and prints one line of JSON. FIRST.js runs before the scripts of the page.
import { spawn } from 'node:child_process'; import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const [chrome, url, out, first] = process.argv.slice(2), dir = mkdtempSync(join(tmpdir(), 'public-')), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const c = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--no-sandbox']), '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,800', '--force-device-scale-factor=1', '--disable-background-networking', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const end = await new Promise((r) => { let t = ''; c.stderr.on('data', (d) => { t += d; const m = /ws:\/\/\S+/.exec(t); if (m) r(m[0]); }); });
const port = new URL(end).port; let list; do { list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } while (!list.some((x) => x.type === 'page'));
const ws = new WebSocket(list.find((x) => x.type === 'page').webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let id = 0; const open = new Map(), errors = []; let loaded = 0; const t0 = performance.now();
const say = (method, params = {}) => new Promise((r) => { open.set(++id, r); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => r({ timeout: true }), 30000); });
ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.id) { open.get(j.id)?.(j.result ?? j); open.delete(j.id); return; }
  if (j.method === 'Runtime.exceptionThrown') errors.push('page error: ' + (j.params.exceptionDetails.exception?.description ?? j.params.exceptionDetails.text).slice(0, 200));
  if (j.method === 'Runtime.consoleAPICalled' && j.params.type === 'error') errors.push('console: ' + j.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 200));
  if (j.method === 'Log.entryAdded' && j.params.entry.level === 'error') errors.push('log: ' + j.params.entry.text.slice(0, 160)); if (j.method === 'Page.loadEventFired') loaded = performance.now() - begun; };
await say('Page.enable'); await say('Runtime.enable'); await say('Log.enable'); await say('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await say('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] }); if (first) await say('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(first, 'utf8') });
const ev = async (e) => (await say('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.value;
let begun = performance.now(); await say('Page.navigate', { url }); let s = '', same = performance.now();
while (performance.now() - begun < 45000) { await wait(400); const q = await ev(`globalThis.__show?.(); JSON.stringify([document.readyState, performance.getEntriesByType('resource').length, globalThis.__f ?? 0])`); if (q !== s) { s = q; same = performance.now(); } else if (performance.now() - same > 3500 && /complete/.test(q)) break; }
const calm = same - begun; const p = await say('Page.captureScreenshot', { format: 'png' }); if (p.data) writeFileSync(out, Buffer.from(p.data, 'base64'));
const card = await ev(`(() => { const g = document.createElement('canvas').getContext('webgl'), e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'none'; })()`);
console.log(JSON.stringify({ loadMs: Math.round(loaded), calmMs: Math.round(calm), state: s, title: await ev('document.title'), errors: [...new Set(errors)].slice(0, 12), card }));
await Promise.race([say('Browser.close'), wait(3000)]); await Promise.race([new Promise((r) => c.once('exit', r)), wait(4000)]); c.kill('SIGKILL'); await wait(300); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
process.exit(0);
