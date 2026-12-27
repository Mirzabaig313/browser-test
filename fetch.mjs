#!/usr/bin/env node
// Fetches the tested programs in the exact versions of programs.json and refuses every file whose SHA-256 is another one.
//     node fetch.mjs [NAME ...] [--platform linux-x64|darwin-arm64] [--to FOLDER]
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PLATFORM = `${process.platform}-${process.arch}`;
export const CACHE = process.env.BENCH_CACHE || join(HERE, '.cache');
export const PROGRAMS = JSON.parse(readFileSync(join(HERE, 'programs.json'), 'utf8'));

const folder = (name, to = CACHE) => join(to, `${name}-${PROGRAMS[name].version}`);
/** Where the program is after fetching, or nothing when there is none for this computer or it was not fetched. */
export function where(name) {
  const p = PROGRAMS[name], main = typeof p?.main === 'string' ? p.main : p?.main?.[PLATFORM];
  return p && (p.any || p[PLATFORM]) && existsSync(join(folder(name), main)) ? join(folder(name), main) : undefined;
}

async function get(url) {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url); if (!r.ok) throw new Error(`answer ${r.status}`); return Buffer.from(await r.arrayBuffer()) }
    catch (e) { if (i === 3) throw new Error(`${url}: ${e.message}`); await new Promise(r => setTimeout(r, 2000 * 2 ** i)) }
  }
}

async function put(name, platform, to) {
  const p = PROGRAMS[name], files = p.any ?? p[platform], end = folder(name, to), half = end + '.part';
  if (!files) return `none for ${platform}`;
  if (existsSync(end)) return 'is there';
  rmSync(half, { recursive: true, force: true });
  for (const f of files) {
    const data = await get(f.url), sum = createHash('sha256').update(data).digest('hex');
    if (sum !== f.sha256) { rmSync(half, { recursive: true, force: true }); throw new Error(`${f.url} has the SHA-256 ${sum} and not ${f.sha256 || '(none given)'}`) }
    const into = join(half, f.into ?? ''), file = join(half, 'download'), open = join(half, 'open');
    mkdirSync(into, { recursive: true });
    if (!/\.(tgz|tar\.gz|zip)$/.test(f.url)) { writeFileSync(join(half, p.main), data); chmodSync(join(half, p.main), 0o755); continue }
    writeFileSync(file, data); mkdirSync(open);
    if (f.url.endsWith('.zip')) execFileSync('unzip', ['-q', file, '-d', open]); else execFileSync('tar', ['xzf', file, '-C', open]);
    // Most archives hold one folder with everything in it.
    const inside = readdirSync(open), from = inside.length === 1 && !inside[0].endsWith('.app') && readdirSync(open, { withFileTypes: true })[0].isDirectory() ? join(open, inside[0]) : open;
    cpSync(from, into, { recursive: true, verbatimSymlinks: true });
    rmSync(open, { recursive: true }); rmSync(file);
  }
  const main = join(half, typeof p.main === 'string' ? p.main : p.main[platform]);
  if (!existsSync(main)) throw new Error(`${name}: ${p.main} is not in the archive`);
  if (!p.any) chmodSync(main, 0o755);
  renameSync(half, end);
  return 'fetched';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), take = k => { const i = args.indexOf(k); return i < 0 ? undefined : args.splice(i, 2)[1] };
  const platform = take('--platform') ?? PLATFORM, to = take('--to') ?? CACHE, unknown = args.find(n => !PROGRAMS[n]);
  if (unknown) { console.error(`not in programs.json: ${unknown}`); process.exit(2) }
  let bad = 0;
  mkdirSync(to, { recursive: true });
  for (const name of args.length ? args : Object.keys(PROGRAMS)) {
    try { console.log(`${name} ${PROGRAMS[name].version}: ${await put(name, platform, to)}`) } catch (e) { bad++; console.error(`${name}: ${e.message}`) }
  }
  process.exit(bad ? 1 : 0);
}
