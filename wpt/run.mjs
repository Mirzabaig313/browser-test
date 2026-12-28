#!/usr/bin/env node
// Runs web-platform-tests in one browser, with their own server and their own list of tests. See README.md in this folder.
//     node wpt/run.mjs --wpt FOLDER --browser NAME --out FILE [--folders A,B or all] [--part 1/4] [--at-once 6] [--host web-platform.test] [--only TEXT] [--stop-after 3000]
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { where, PROGRAMS } from '../fetch.mjs';
import { deadline, sleep } from '../lib/tools.mjs';

export const COMMIT = '4ad746aa56904f76f7ae069c404c66de1e30564d';
/** What programs that read pages and run their scripts need most. Pictures, sound, layout and devices are not in it. */
export const FOLDERS = ['dom', 'html/dom', 'html/semantics/scripting-1', 'custom-elements', 'shadow-dom', 'url', 'encoding', 'fetch/api', 'FileAPI', 'xhr'];
const HERE = dirname(fileURLToPath(import.meta.url));
// Takes the place of the empty file that WPT has for this. Every browser gets the same.
const REPORT = `setup({output: false});
add_completion_callback(function (tests, status) {
  window.__wpt = JSON.stringify({status: status.status, message: status.message, tests: tests.map(function (t) { return [t.name, t.status, t.status ? String(t.message).slice(0, 300) : undefined]; })});
});
`;

/** All tests of the list in these folders: those that run, and why the others do not. */
export function choose(manifest, folders) {
  const run = [], left = {};
  const walk = (o, at) => {
    for (const [k, x] of Object.entries(o)) {
      if (!Array.isArray(x)) { walk(x, at + k + '/'); continue }
      const file = at + k;
      if (!folders.some(f => file.startsWith(f + '/'))) continue;
      for (const [url, more = {}] of x.slice(1)) {
        const u = url ?? file, why = more.testdriver ? 'needs a hand on the mouse or keys (testdriver)' : /\.(https|h2|serviceworker)\./.test(u) ? 'needs https' : /tentative/.test(file) ? 'not agreed yet (tentative)' : undefined;
        if (why) left[why] = (left[why] ?? 0) + 1; else run.push({ url: u, long: more.timeout === 'long' });
      }
    }
  };
  walk(manifest.items.testharness, '');
  return { run: run.sort((a, b) => a.url < b.url ? -1 : 1), left };
}

/** All folders that have such tests, for `--folders all`. */
export const every = manifest => Object.keys(manifest.items.testharness).filter(k => !Array.isArray(manifest.items.testharness[k])).sort();

/** Kinds of tests that this program cannot run at all: how many there are in these folders. */
export function others(manifest, folders) {
  const names = { reftest: 'compare two pictures (reftest)', 'print-reftest': 'compare two printed pages (print-reftest)', crashtest: 'only look whether the browser ends (crashtest)', wdspec: 'test WebDriver (wdspec)', manual: 'need a person (manual)' }, out = {};
  const count = (o, at) => Object.entries(o).reduce((n, [k, x]) => n + (!Array.isArray(x) ? count(x, at + k + '/') : folders.some(f => (at + k).startsWith(f + '/')) ? x.length - 1 : 0), 0);
  for (const [kind, name] of Object.entries(names)) { const n = count(manifest.items[kind] ?? {}, ''); if (n) out[name] = n }
  return out;
}

/** The server of WPT, as it is. */
async function serve(wpt, host, dir) {
  const own = host === 'web-platform.test', port = own ? 8000 : 18000, config = join(dir, 'config.json');
  writeFileSync(join(wpt, 'resources/testharnessreport.js'), REPORT);
  writeFileSync(config, JSON.stringify({ browser_host: host, ...own ? {} : { alternate_hosts: { alt: '127.0.0.1' }, check_subdomains: false }, ports: { http: [port, port + 1], https: [port + 443, port + 444], ws: [port + 2], wss: [port + 3] } }));
  const c = spawn('python3', ['wpt', 'serve', '--no-h2', '--config', config], { cwd: wpt, stdio: ['ignore', 'ignore', 'pipe'], detached: true });
  let said = ''; c.stderr.on('data', d => { said = (said + d).slice(-3000) });
  for (let i = 0; ; i++) {
    if (c.exitCode !== null || i > 600) throw new Error('the server of WPT does not run: ' + said);
    try { if ((await fetch(`http://${host}:${port}/resources/testharness.js`)).ok) break } catch {}
    await sleep(200);
  }
  return { at: `http://${host}:${port}/`, end: how => { try { process.kill(-c.pid, how) } catch {} } };
}

/** One start of the browser. It is started anew when it ends by itself or no longer answers. */
async function begin(browser) {
  const children = [];
  const o = {
    block: 'wpt', where, port: () => 20000 + Math.floor(Math.random() * 20000),
    start(program, args, more = {}) { const c = spawn(program, args, { env: { HOME: process.env.HOME, PATH: process.env.PATH, LANG: 'en_US.UTF-8', TMPDIR: os.tmpdir(), ...more }, stdio: 'ignore' }); c.on('error', () => {}); children.push(c); return c },
    async stop(c) { if (c.exitCode !== null || c.signalCode) return; const over = new Promise(r => c.once('exit', r)); c.kill(); await Promise.race([over, sleep(3000)]); if (c.exitCode === null && !c.signalCode) c.kill('SIGKILL') },
  };
  const h = await deadline(browser.start(o), 30000, 'it did not start');
  return { page: () => deadline(h.page(), 15000, 'no page'), dead: () => children.some(c => c.exitCode !== null || c.signalCode), end: async () => { await deadline(Promise.resolve(h.close()), 8000).catch(() => {}); for (const c of children) await o.stop(c) } };
}

/** The states: ok, or why the page as a whole gave no complete result. */
async function one(h, at, t) {
  const from = performance.now(), end = from + (t.long ? 65000 : 14000), row = { test: t.url };
  const done = more => ({ ...row, ...more, ms: Math.round(performance.now() - from) });
  let p;
  try { p = await h.page() } catch (e) { return done({ state: 'crash', message: e.message.slice(0, 300), tests: [] }) }
  try {
    p.go(at + t.url).catch(() => {});
    for (let pause = 10; performance.now() < end; pause = Math.min(pause * 1.5, 250)) {
      await sleep(pause);
      if (h.dead()) return done({ state: 'crash', message: 'the program ended', tests: [] });
      const v = await deadline(p.js('window.__wpt || null'), 10000).catch(() => null);
      if (v) { const r = JSON.parse(v); return done({ state: ['ok', 'error', 'timeout', 'precondition'][r.status] ?? 'error', ...r.message ? { message: String(r.message).slice(0, 300) } : {}, tests: r.tests.map(x => x[1] ? x : x.slice(0, 2)) }) }
    }
    return done({ state: 'nothing', message: 'no result', tests: [] });
  } finally { await deadline(Promise.resolve(p.close()), 5000).catch(() => { h.stuck = true }) }
}

export async function run({ browser, wpt, out, folders = FOLDERS, part = '1/1', atOnce = 6, host = 'web-platform.test', only, stop = 3000, version }) {
  const dir = mkdtempSync(join(os.tmpdir(), 'wpt-')), old = process.env.HOME;
  const manifest = JSON.parse(readFileSync(join(wpt, 'MANIFEST.json'), 'utf8'));
  if (folders.join() === 'all') folders = every(manifest);
  const { run: all, left } = choose(manifest, folders); Object.assign(left, others(manifest, folders));
  const [k, n] = part.split('/').map(Number), todo = all.filter((t, i) => i % n === k - 1 && (!only || t.url.includes(only)));
  let server = await serve(wpt, host, dir), anew, starts = 1;
  const last = performance.now() + stop * 1000;
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, JSON.stringify({ browser: browser.title, version, commit: COMMIT, folders, part, tests: all.length, left, system: `${process.platform}-${process.arch}` }) + '\n');
  process.env.HOME = dir;
  let next = 0, count = {}, shown = Date.now();
  // A page without a result can also mean that the server of WPT hangs. Then it is started anew, and every page that was open is opened once more.
  const again = new Set();
  const answers = () => fetch(server.at + 'resources/testharness.js', { signal: AbortSignal.timeout(5000) }).then(async r => (await r.text(), r.ok), () => false);
  const repair = () => anew ??= (async () => {
    if (await answers() || await answers()) return false;
    console.log(`the server of WPT does not answer after ${next} pages: started anew`);
    server.end('SIGKILL'); await sleep(1000); server = await serve(wpt, host, dir); starts++;
    return true;
  })().finally(() => { anew = undefined });
  const worker = async () => {
    let h;
    while (next < todo.length && performance.now() < last) {
      const t = todo[next++];
      for (let i = 0; !h; i++) try { h = await begin(browser) } catch (e) { if (i === 4) throw e; await sleep(500) }
      const before = starts, row = await one(h, server.at, t);
      if (row.state === 'nothing' && !again.has(t) && (await repair() || starts !== before)) { again.add(t); todo.push(t); await h.end(); h = undefined; continue }
      appendFileSync(out, JSON.stringify(row) + '\n'); count[row.state] = (count[row.state] ?? 0) + 1;
      if (row.state === 'crash' || row.state === 'nothing' || h.stuck || h.dead()) { await h.end(); h = undefined }
      if (Date.now() - shown > 30000) { shown = Date.now(); console.log(`${next} of ${todo.length}`, JSON.stringify(count)) }
    }
    await h?.end();
  };
  try { await Promise.all(Array.from({ length: atOnce }, worker)) } finally { server.end(); process.env.HOME = old; rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) }
  console.log(`${browser.title}: ${Math.min(next, todo.length)} of ${todo.length}`, JSON.stringify(count));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = { type: 'string' }, { values: v } = parseArgs({ options: { wpt: text, browser: text, out: text, folders: text, part: text, 'at-once': text, host: text, only: text, 'stop-after': text } });
  const file = [join(HERE, v.browser + '.mjs'), join(HERE, '../browsers', v.browser + '.mjs')].find(existsSync);
  if (!v.wpt || !v.out || !file || !/^[a-z-]+$/.test(v.browser) || ['run', 'fetch', 'table'].includes(v.browser)) { console.error('needed: --wpt FOLDER --browser NAME --out FILE'); process.exit(2) }
  const browser = (await import(pathToFileURL(file))).default, lacks = browser.needs.filter(n => !where(n));
  if (lacks.length || browser.lacks) { console.error(browser.lacks || 'not fetched: ' + lacks.join(', ')); process.exit(2) }
  await run({ browser, wpt: resolve(v.wpt), out: v.out, folders: v.folders ? v.folders.split(',') : undefined, part: v.part, atOnce: v['at-once'] ? +v['at-once'] : undefined, host: v.host, only: v.only, stop: v['stop-after'] ? +v['stop-after'] : undefined, version: browser.version ?? PROGRAMS[browser.needs[0]].version });
  process.exit(0);
}
