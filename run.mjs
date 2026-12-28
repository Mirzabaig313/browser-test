#!/usr/bin/env node
// Runs the benchmark.
//     node run.mjs --web --out FOLDER [--only NAME,NAME] [--sites 20] [--stop-after SECONDS]     real websites instead
//     node run.mjs --out FOLDER [--rounds 5] [--only NAME,NAME] [--blocks read,act] [--stop-after SECONDS] [--max-mib 6000]
// Everything is written to FOLDER at once. With --stop-after it stops between two parts, and the same command goes on from there.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import * as os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { CACHE, PLATFORM, PROGRAMS, where as fetched } from './fetch.mjs';
import { deadline, middle, round, sleep } from './lib/tools.mjs';
import { job, start, TASKS } from './tasks.mjs';
import { web } from './web.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), HOME = os.homedir(), TMP = realpathSync(os.tmpdir());
export const BLOCKS = ['read', 'act', 'pictures', 'webgl', 'webgpu', 'load', 'memory'];
const STEP = 20000, IDLE = 8000, WINDOW = 3000, AT_ONCE = [1, 4, 8], BUSY = .25;
const token = () => randomBytes(6).toString('hex');

/** Nobody needs to know where on a computer the benchmark lay. */
const hide = s => [[CACHE, '<cache>'], [process.env.OWL_DIR || CACHE, '<owl>'], [process.env.OWL_ENGINE ? dirname(process.env.OWL_ENGINE) : CACHE, '<engine>'], [HERE, '<here>'], [TMP, '<tmp>'], [os.tmpdir(), '<tmp>'], [HOME, '<home>'], [process.execPath, 'node']].reduce((t, [a, b]) => t.replaceAll(a, b), String(s));
const words = e => hide(e?.message ?? e).split('\n').filter(l => l.trim() && !/^\s*[╔╚║]/.test(l)).slice(0, 3).join(' | ').slice(0, 300);

/** Owl Headless has no entry in programs.json yet; until then it can only be tested from a folder. The engine in engine/ is built, not fetched. */
export const where = name => { if (name === 'owl-engine') return process.env.OWL_ENGINE && existsSync(process.env.OWL_ENGINE) ? resolve(process.env.OWL_ENGINE) : undefined; const at = fetched(name); return name !== 'owl' ? at : process.env.OWL_DIR ? resolve(process.env.OWL_DIR) : at && dirname(at) };

/** Every file in browsers/ is one tested program. */
export async function programs(only) {
  const all = {}, out = {};
  for (const f of readdirSync(join(HERE, 'browsers')).sort()) {
    const key = f.replace('.mjs', '');
    if (only && !only.includes(key)) continue;
    const b = (await import(pathToFileURL(join(HERE, 'browsers', f)))).default, lacks = b.needs.filter(n => !where(n));
    if (lacks.length) out[key] = { title: b.title, why: lacks.includes('owl-engine') ? 'it is built from engine/, which was not asked for here (OWL_ENGINE)' : lacks.includes('owl') ? 'it is not in programs.json yet, so it is only tested from a folder (OWL_DIR)' : `not there: ${lacks.join(', ')} (run "node fetch.mjs")` };
    else all[key] = b;
  }
  return { all, out };
}

/** A number that changes with every change of the source: Owl has no release to name. */
function ofFolder(dir) {
  const h = createHash('sha256'), walk = d => { for (const e of readdirSync(join(dir, d), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) { const p = join(d, e.name); if (/^\.|^(docs|art|checks)$/.test(e.name)) continue; if (e.isDirectory()) walk(p); else if (/\.(mjs|py|json)$/.test(p)) h.update(p + '\0').update(readFileSync(join(dir, p))) } };
  walk('.');
  return h.digest('hex');
}
export function versions(all) {
  const out = {};
  for (const n of new Set(Object.values(all).flatMap(b => b.needs).concat('three'))) {
    if (n === 'owl-engine') { const dir = dirname(where(n)); out[n] = { version: existsSync(join(dir, 'commit')) ? readFileSync(join(dir, 'commit'), 'utf8').trim() : 'commit unknown', files: ['owl-keeper', 'owl-world', 'libowl_stage.dylib'].filter(f => existsSync(join(dir, f))).map(f => ({ url: `engine/ (${f})`, sha256: createHash('sha256').update(readFileSync(join(dir, f))).digest('hex') })) } }
    else if (n === 'owl' && process.env.OWL_DIR) { const dir = where(n); out[n] = { version: JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version, sourceSha256: ofFolder(dir) } }
    else { const p = PROGRAMS[n]; out[n] = { version: p.version, files: (p.any ?? p[PLATFORM]).map(f => ({ url: f.url, sha256: f.sha256 })) } }
  }
  return out;
}
export function computer() {
  let system = `${os.type()} ${os.release()}`;
  try { system = /PRETTY_NAME="(.*)"/.exec(readFileSync('/etc/os-release', 'utf8'))[1] + ', ' + system } catch {}
  return { system, platform: PLATFORM, processor: os.cpus()[0].model, processors: os.cpus().length, memoryGiB: round(os.totalmem() / 2 ** 30, 1), node: process.version, runner: process.env.GITHUB_ACTIONS ? `GitHub ${process.env.ImageOS ?? ''} ${process.env.ImageVersion ?? ''}`.trim() : undefined };
}

/** How much of all processors other programs use at the moment, from 0 to 1. */
export async function busy() {
  const sum = () => os.cpus().reduce((a, c) => { const t = Object.values(c.times).reduce((x, y) => x + y); return [a[0] + t - c.times.idle, a[1] + t] }, [0, 0]), a = sum();
  await sleep(500);
  const b = sum();
  return b[1] > a[1] ? round((b[0] - a[0]) / (b[1] - a[1])) : 0;
}

/** The website and the meter, once for a run. */
export async function helpers({ site = true } = {}) {
  const line = child => new Promise((yes, no) => { createInterface({ input: child.stdout }).on('line', l => { const w = child.wait; child.wait = undefined; (w ?? yes)(l) }); child.on('exit', () => no(new Error('a helper of the benchmark ended'))) });
  const web = site && spawn(process.execPath, [join(HERE, 'site/server.mjs'), join(dirname(where('three') ?? HERE), '.')], { stdio: ['pipe', 'pipe', 'inherit'] });
  if (web) { const said = await line(web); if (said !== 'ready') throw new Error(said) }
  const meter = spawn('python3', ['-I', '-S', join(HERE, 'lib/meter.py')], { stdio: ['pipe', 'pipe', 'inherit'] }); line(meter).catch(() => {});
  const not = [meter.pid, ...web ? [web.pid] : []];
  let last = Promise.resolve();
  const ask = q => last = last.then(() => new Promise(yes => { meter.wait = l => yes(JSON.parse(l)); meter.stdin.write(JSON.stringify({ not, ...q }) + '\n') }));
  return { ask, end: () => { meter.stdin.end(); web && web.stdin.end() } };
}

/** Starts one program and gives what is needed to use, measure and end it. */
export async function open(b, block, help) {
  const dir = mkdtempSync(join(TMP, 'bt-')), notes = [], children = [], old = process.env.HOME;
  // An empty home: no settings, logins or stored pages of the person, and nothing left behind.
  process.env.HOME = dir;
  const env = { HOME: dir, PATH: process.env.PATH, LANG: 'en_US.UTF-8', TMPDIR: os.tmpdir() };
  const note = (program, args, more = {}) => notes.push(hide([...Object.entries(more).map(([k, v]) => `${k}=${v}`), program, ...args].join(' ')));
  const o = {
    block, dir, env, where, note, port: () => 20000 + Math.floor(Math.random() * 20000),
    start(program, args, more = {}, io = 'ignore') { note(program, args, more); const c = spawn(program, args, { env: { ...env, ...more }, stdio: io === 'pipe' ? ['pipe', 'pipe', 'ignore'] : 'ignore', cwd: dir }); c.on('error', () => {}); children.push(c); return c },
    async stop(c) { if (c.exitCode !== null || c.signalCode) return; const over = new Promise(r => c.once('exit', r)); c.stdin?.end(); c.kill(); await Promise.race([over, sleep(4000)]); if (c.exitCode === null && !c.signalCode) c.kill('SIGKILL') },
  };
  let h;
  const close = async () => {
    const also = h?.also?.() ?? [];
    await deadline(Promise.resolve(h?.close()), 12000).catch(() => {});
    for (const c of children) await o.stop(c);
    // Whatever is still there was started by this program. It must not disturb the next one.
    let left = [];
    for (let i = 0; i < 20; i++) { left = (await help.ask({ also: also.filter(alive), list: true })).list; if (!left.length) break; await sleep(100) }
    for (const [pid] of left) try { process.kill(pid, 'SIGKILL') } catch {}
    process.env.HOME = old;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    return left.map(l => l[1]);
  };
  try { h = await deadline(b.start(o), 25000, 'it did not start') } catch (e) { await close(); throw e }
  return { page: () => deadline(h.page(), STEP, 'no page'), also: () => h.also?.() ?? [], close, says: h.says, settings: h.settings ? [...notes, hide(JSON.stringify(h.settings))] : notes };
}
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } };

/** One task: does it, stops the clock, then looks whether the result is right. */
async function one(task, p, save, limit = STEP) {
  const t = token(), row = { token: t }, from = performance.now();
  let v, time;
  try { v = await deadline(task.work(p, t, save, row), limit, 'not finished'); time = performance.now() - from } catch (e) { return { ...row, ok: false, state: /within \d+ s/.test(e.message) ? 'too slow' : 'error', ms: round(performance.now() - from), error: words(e) } }
  row.ms = round(row.ms ?? time);
  if (v?.none) return { ...row, ok: false, state: 'not offered', ms: undefined };
  if (task.keep && Buffer.isBuffer(v)) save(v);
  let wrong; try { wrong = await task.check(v, t, save, row) } catch (e) { wrong = 'cannot be read: ' + words(e) }
  if (wrong && typeof wrong === 'object') { row.parts = wrong; const bad = Object.keys(wrong).filter(k => !wrong[k]); wrong = bad.length ? 'wrong: ' + bad.join(', ') : undefined }
  return { ...row, ok: !wrong, state: wrong ? 'wrong' : 'right', ...wrong ? { error: words(wrong) } : {} };
}

/** Everything of one block with one program, in a fresh start of it. */
async function part(b, block, help, say, save, o) {
  await help.ask({ fresh: true });
  const from = performance.now(), h = await open(b, block, help), ask = q => help.ask({ also: h.also(), ...q });
  try {
    let p = await h.page();
    const first = await one(start, p), whole = round(performance.now() - from);
    say({ task: 'start', ...first, ms: whole, says: h.says, settings: h.settings, counts: block === 'read' });
    if (block === 'load') return await load(h, p, ask, say, o);
    if (block === 'memory') return await memory(p, ask, say);
    for (const task of TASKS.filter(t => t.block === block)) for (let i = 0; i < (task.times ?? 1); i++) {
      // Leaving a large page costs time. So that the next task does not pay for it, each begins on the same small page.
      await deadline(start.work(p, token()), STEP).catch(() => {});
      const row = await one(task, p, (bytes, k) => save(`${task.name}-${i}`, bytes, k));
      say({ task: task.name, visit: i, ...row });
      // After a task that hangs, the page may still be at work. The next task gets a new one, or none when the program is gone.
      if (row.state === 'too slow' || row.state === 'error') { deadline(Promise.resolve(p.close()), 3000).catch(() => {}); p = await h.page() }
    }
    const m = await ask({});
    say({ task: 'block', cpu: m.cpu, mib: m.mib, processes: m.n, rough: m.rough });
  } finally { const left = await h.close(); if (left.length) say({ task: 'left over', left }) }
}

/** Many pages at once: each of n pages gets the next job as soon as it has done one, for three seconds. */
async function load(h, p, ask, say, o) {
  const pages = [p];
  for (const n of AT_ONCE) {
    const many = mib => say({ task: 'load', n, ok: false, state: 'stopped', error: `stopped by the limit of the benchmark: more than ${o.most} MiB (--max-mib)`, peak: mib });
    // One after the other, with a look at the memory each time: eight browsers at once could take it all.
    try { while (pages.length < n) { pages.push(await h.page()); const { mib } = await ask({}); if (mib > o.most) return many(mib) } } catch (e) { say({ task: 'load', n, ok: false, state: 'error', error: `${n} pages: ${words(e)}` }); return }
    const warm = await Promise.all(pages.map(p => one(job, p)));
    if (warm.every(w => !w.ok)) { say({ task: 'load', n, ok: false, state: warm[0].state, error: warm[0].error }); return }
    const before = await ask({ watch: true, fresh: true }), from = performance.now(), jobs = [];
    let full = 0;
    const guard = setInterval(async () => { const m = await ask({ watch: true }); if (m.mib > o.most) full = m.mib }, 200);
    await Promise.all(pages.map(async p => { while (performance.now() - from < WINDOW && !full) { const r = await one(job, p); jobs.push({ ms: r.ms, ...r.ok ? {} : { error: r.error } }); if (!r.ok && r.state !== 'wrong') await sleep(50) } }));
    const s = (performance.now() - from) / 1000; clearInterval(guard);
    const m = await ask({}), good = jobs.filter(j => !j.error);
    if (full) return many(full);
    say({ task: 'load', n, ok: good.length === jobs.length, state: good.length === jobs.length ? 'right' : 'wrong', perSecond: round(good.length / s, 1), good: good.length, all: jobs.length, seconds: round(s), cpuPerPage: good.length ? round((m.cpu - before.cpu) / good.length * 1000, 1) : undefined, peak: m.peak, ...good.length < jobs.length ? { error: jobs.find(j => j.error).error } : {}, jobs });
  }
}

/** Memory after the start, after one page, the highest on the way through several, and when nothing is asked for some seconds. */
async function memory(p, ask, say) {
  await sleep(500);
  const first = await ask({ watch: true, fresh: true }), wrong = [];
  const go = async name => { const r = await one(TASKS.find(t => t.name === name), p); if (!r.ok) wrong.push(`${name}: ${r.error}`) };
  await go('products'); await sleep(1000);
  const page = await ask({ watch: true });
  for (const name of ['long', 'requests', 'late', 'products', 'long']) await go(name);
  const busy = await ask({ watch: true });
  await sleep(IDLE);
  const idle = await ask({});
  say({ task: 'memory', ok: !wrong.length, state: wrong.length ? 'wrong' : 'right', start: first.mib, page: page.mib, peak: busy.peak, idle: idle.mib, idleCpu: round((idle.cpu - busy.cpu) / IDLE * 100000, 1), cpu: busy.cpu - first.cpu, processes: idle.n, rough: idle.rough, ...wrong.length ? { error: wrong[0] } : {} });
}

/** A balanced order (a Williams square): in as many rounds as there are programs everybody is the first once, and everybody comes once
    after each of the others. So nobody always has the same place or the same neighbour. */
export function order(keys, k) {
  const n = keys.length, a = keys.map((_, i) => keys[((i % 2 ? (i + 1) / 2 : n - i / 2) + k) % n]);
  return n % 2 && Math.floor(k / n) % 2 ? a.reverse() : a;
}

async function main() {
  const { values: v } = parseArgs({ options: { out: { type: 'string' }, rounds: { type: 'string', default: '5' }, only: { type: 'string' }, blocks: { type: 'string' }, 'stop-after': { type: 'string' }, 'max-mib': { type: 'string' }, web: { type: 'boolean' }, sites: { type: 'string', default: '20' } } });
  if (!v.out) { console.error('--out FOLDER is missing'); process.exit(2) }
  const { all, out } = await programs(v.only?.split(',')), keys = Object.keys(all), rounds = +v.rounds, blocks = v.blocks?.split(',') ?? BLOCKS, begun = Date.now();
  if (blocks.some(b => !BLOCKS.includes(b)) || !(rounds > 0)) { console.error(`blocks are ${BLOCKS.join(', ')}; rounds is a number`); process.exit(2) }
  for (const [k, x] of Object.entries(out)) console.log(`LEFT OUT  ${x.title}: ${x.why}`);
  if (!keys.length || !where('three')) { console.error('nothing to test: run "node fetch.mjs" first'); process.exit(1) }
  if (v.web) return await web({ all, out: v.out, sites: +v.sites, stop: v['stop-after'], open, helpers, busy, order, words, about: { computer: computer(), programs: versions(all), titles: Object.fromEntries(keys.map(k => [k, all[k].title])), leftOut: out } });
  const file = join(v.out, 'observations.jsonl'), about = join(v.out, 'about.json'), pictures = join(v.out, 'pictures');
  mkdirSync(pictures, { recursive: true });
  const now = { computer: computer(), programs: versions(all), titles: Object.fromEntries(keys.map(k => [k, all[k].title])), leftOut: out, rounds, blocks, limits: { taskSeconds: STEP / 1000, loadSeconds: WINDOW / 1000, idleSeconds: IDLE / 1000 } };
  if (existsSync(about)) { const { started, ...was } = JSON.parse(readFileSync(about, 'utf8')); if (JSON.stringify(was) !== JSON.stringify(now)) { console.error('this folder has results of another computer, other versions or other options: take a new one'); process.exit(2) } }
  else writeFileSync(about, JSON.stringify({ started: new Date().toISOString(), ...now }, null, 2) + '\n');
  const done = new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.task === 'end').map(r => r.unit) : []);
  const most = +(v['max-mib'] ?? Math.round(os.totalmem() / 2 ** 20 * .6)), help = await helpers(), warm = new Set();
  let stopped = false, warned = 0;
  for (let r = 0; r < rounds && !stopped; r++) for (const [i, block] of blocks.entries()) for (const key of order(keys, r + i * 3)) {
    const unit = `${r}/${block}/${key}`;
    if (stopped || done.has(unit)) continue;
    if (v['stop-after'] && Date.now() - begun > v['stop-after'] * 1000) { stopped = true; break }
    const attempt = token(), base = { unit, attempt, round: r, block, program: key };
    const say = row => { appendFileSync(file, JSON.stringify({ ...base, at: new Date().toISOString(), ...row }) + '\n'); if (row.ok === false) console.log(`  ${key} ${row.task}: ${row.state}${row.error ? ', ' + row.error : ''}`) };
    const save = (name, bytes, k) => { const kind = bytes[0] === 0x89 ? 'png' : bytes[0] === 0xff ? 'jpg' : 'pdf', dir = k === undefined ? pictures : join(pictures, `${key}-${r}-${name}`); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, k === undefined ? `${key}-${r}-${name}.${kind}` : `${String(k).padStart(2, '0')}.${kind}`), bytes) };
    // The first start of a program reads it from the disk, and a Mac examines it. That is not what is measured here.
    if (!warm.has(key)) { warm.add(key); const from = performance.now(); let h; try { h = await open(all[key], block, help); const w = await one(start, await h.page()); say({ task: 'warm-up', state: w.state, ms: round(performance.now() - from) }) } catch (e) { say({ task: 'warm-up', state: 'error', error: words(e) }) } finally { await h?.close() } }
    await sleep(200);
    const share = await busy();
    if (share > BUSY && warned++ < 3) console.log(`WARNING  other programs use ${Math.round(share * 100)} % of the processors: the times are not reliable`);
    say({ task: 'before', busy: share });
    const from = Date.now();
    try { await part(all[key], block, help, say, save, { most }) } catch (e) { say({ task: 'block', ok: false, state: 'error', error: words(e) }) }
    say({ task: 'end', seconds: round((Date.now() - from) / 1000, 1) });
    console.log(`round ${r + 1} ${block} ${key} ${round((Date.now() - from) / 1000, 1)} s`);
  }
  help.end();
  if (warned) console.log(`WARNING  the computer was busy before ${warned} parts`);
  console.log(stopped ? 'NOT FINISHED: run the same command again to go on' : 'FINISHED');
  process.exit(0);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(words(e)); process.exit(1) });
