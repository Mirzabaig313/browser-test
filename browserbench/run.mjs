#!/usr/bin/env node
// Runs one test of browserbench.org in one browser, and before it in Chromium on the same computer. See README.md in this folder.
//     node browserbench/run.mjs --test speedometer --from FOLDER --browser NAME --out FILE [--beside playwright-shell] [--minutes 100] [--only PART,PART]
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { deadline, round, sleep } from '../lib/tools.mjs';
import { computer, helpers, open, versions, where } from '../run.mjs';
import { play, TESTS } from './tests.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const TYPES = { html: 'text/html; charset=UTF-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', map: 'application/json', wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', txt: 'text/plain' };

/** The source of a test at its fixed commit; Git checks what it gets against that number. */
export function get(t, root) {
  const to = join(root, t.repo), git = (...a) => execFileSync('git', a, { cwd: to, stdio: ['ignore', 'ignore', 'inherit'] });
  if (existsSync(join(to, 'ready')) && readFileSync(join(to, 'ready'), 'utf8') === t.commit) return to;
  mkdirSync(to, { recursive: true });
  if (!existsSync(join(to, '.git'))) { git('init', '-q'); git('remote', 'add', 'origin', `https://github.com/WebKit/${t.repo}.git`) }
  git('fetch', '-q', '--depth', '1', 'origin', t.commit); git('checkout', '-q', 'FETCH_HEAD'); writeFileSync(join(to, 'ready'), t.commit);
  return to;
}

/** Gives the files as they are, with the headers that browserbench.org sends. */
export async function serve(folder) {
  const root = resolve(folder), s = createServer((q, r) => {
    let f; try { f = resolve(root, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname)) } catch {}
    const head = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'x-content-type-options': 'nosniff' };
    try {
      if (!f || f !== root && !f.startsWith(root + sep) || f.includes(sep + '.git')) throw 0;
      if (statSync(f).isDirectory()) f = join(f, 'index.html');
      const b = readFileSync(f); r.writeHead(200, { ...head, 'content-type': TYPES[extname(f).slice(1)] ?? 'application/octet-stream', 'content-length': b.length, 'cache-control': 'max-age=86400' }); r.end(b);
    } catch { r.writeHead(404, head); r.end() }
  });
  await new Promise(y => s.listen(0, '127.0.0.1', y));
  return { at: `http://127.0.0.1:${s.address().port}/`, end: () => { s.closeAllConnections(); s.close() } };
}

/** One start of a browser with one page. `code` gives the result of the test; until then only the memory is looked at. */
export async function once(b, block, help, url, code, limit) {
  const from = performance.now(), row = more => ({ seconds: round((performance.now() - from) / 1000, 1), ...more });
  let h, most = 0;
  try { h = await open(b, block, help) } catch (e) { return row({ state: 'did not start', wrong: [String(e.message).slice(0, 200)] }) }
  try {
    const p = await h.page(), end = performance.now() + limit * 1000;
    let text, asked = false, failed = [], looked = 0;
    if (p.play) p.play(url, code, limit).then(v => { text = v }, e => { failed = Array(9).fill(e) });
    else p.go(url).catch(() => {});
    // The page keeps the result. It is asked once a second, and not again before it has answered.
    const ask = `(globalThis.__begun ? globalThis.__result || null : location.href.startsWith('http') && document.readyState === 'complete' ? (globalThis.__begun = 1, void (${code}).then(v => { globalThis.__result = v }), null) : null)`;
    while (performance.now() < end && text === undefined && failed.length < 5) {
      if (!p.play && !asked) { asked = true; p.js(ask).then(v => { failed = []; if (typeof v === 'string') text = v }, e => { failed.push(e) }).finally(() => { asked = false }) }
      if (performance.now() - looked > 3000) { looked = performance.now(); most = Math.max(most, (await help.ask({ also: h.also() })).mib) }
      await sleep(p.play ? 200 : 1000);
    }
    const more = { mib: round(most, 0) };
    if (text !== undefined) { const v = JSON.parse(text); return row({ ...more, state: v.wrong.length || v.score === null ? 'wrong' : 'ok', score: round(v.score, 3), parts: v.parts, ...v.wrong.length ? { wrong: v.wrong } : {} }) }
    if (failed.length) return row({ ...more, state: 'broke off', wrong: [String(failed.at(-1)?.message ?? failed.at(-1)).split('\n')[0].slice(0, 200)] });
    return row({ ...more, state: 'too slow', wrong: [`not finished after ${limit} s`] });
  } catch (e) { return row({ state: 'broke off', wrong: [String(e.message).slice(0, 200)] }) } finally { await h.close() }
}

const load = async name => { const f = [join(HERE, name + '.mjs'), join(HERE, '../browsers', name + '.mjs')].find(existsSync); return f && (await import(pathToFileURL(f))).default };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = { type: 'string' }, { values: v } = parseArgs({ options: { test: text, from: text, browser: text, out: text, beside: text, minutes: text, only: text } }), t = TESTS[v.test];
  const names = [v.beside, v.browser].filter(Boolean), all = {};
  for (const n of names) if (/^[a-z-]+$/.test(n)) all[n] = await load(n);
  if (!t || !v.from || !v.out || !v.browser || names.some(n => !all[n])) { console.error('needed: --test ' + Object.keys(TESTS).join('|') + ' --from FOLDER --browser NAME --out FILE'); process.exit(2) }
  const lacks = Object.values(all).flatMap(b => b.needs).filter(n => !where(n)); if (lacks.length) { console.error('not there: ' + lacks.join(', ')); process.exit(2) }
  const web = await serve(get(t, v.from)), help = await helpers({ site: false }), block = v.test === 'motionmark' ? 'pictures' : 'web', last = performance.now() + (v.minutes ?? 100) * 60000;
  const say = o => { appendFileSync(v.out, JSON.stringify(o) + '\n'); if (o.who) console.log(o.who, o.part ?? 'the whole test', o.state, o.score ?? '', o.seconds + ' s', o.mib + ' MiB', (o.wrong ?? []).join('; ')) };
  mkdirSync(dirname(resolve(v.out)), { recursive: true });
  writeFileSync(v.out, JSON.stringify({ test: v.test, commit: t.commit, browser: v.browser, titles: Object.fromEntries(names.map(n => [n, all[n].title])), versions: versions(all), computer: computer(), run: process.env.GITHUB_RUN_ID }) + '\n');
  for (const n of names) {
    const b = all[n], at = web.at + t.page, some = v.only?.split(',');
    if (!some) { const r = await once(b, block, help, at, play(t, '', t.minutes * 60), t.minutes * 60); say({ who: n, ...r }); if (r.state === 'ok') continue }
    // Without a result of the whole test: every part by itself, with its usual number of rounds.
    for (const part of some ?? t.parts) {
      if (performance.now() > last) { say({ who: n, part, state: 'not tried', seconds: 0, mib: 0, wrong: ['no time left'] }); continue }
      const one = t.one(part), r = await once(b, block, help, at + one.query, play(t, one.before, t.seconds), t.seconds);
      say({ who: n, part, ...r, parts: undefined, score: r.state === 'ok' ? r.parts[part] ?? r.score : undefined });
    }
  }
  help.end(); web.end(); process.exit(0);
}
