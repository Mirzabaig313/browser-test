// Real websites: optional, and never a part of a score. They change, they answer some browsers differently, and nobody can repeat the
// numbers. Each program opens each page once in a run, one after the other. Nothing is done to get around robot checks: a program
// that is refused is refused, and that says more about the website than about the program.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deadline, middle, round, sleep } from './lib/tools.mjs';

export const SITES = ['https://en.wikipedia.org/wiki/WebGPU', 'https://news.ycombinator.com/', 'https://github.com/nodejs/node', 'https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API', 'https://www.bbc.com/news', 'https://www.theguardian.com/international', 'https://docs.python.org/3/library/asyncio-task.html', 'https://react.dev/', 'https://nodejs.org/en', 'https://www.rust-lang.org/', 'https://vercel.com/', 'https://stripe.com/', 'https://www.apple.com/', 'https://www.nasa.gov/', 'https://arxiv.org/abs/1706.03762', 'https://www.npr.org/', 'https://lobste.rs/', 'https://tailwindcss.com/', 'https://threejs.org/examples/webgl_animation_keyframes.html', 'https://webgpu.github.io/webgpu-samples/?sample=rotatingCube'];
/** Chrome says what a page contains. It is also one of the programs, so it is asked only once. */
const MEASURE = 'playwright-chromium', TEXT = `document.body ? document.body.innerText || document.body.textContent || '' : ''`;
/** The different words with three letters or more, in all scripts. */
export const wordsOf = text => new Set(text.toLowerCase().match(/\p{L}{3,}/gu) ?? []);
export const share = (got, all) => { let n = 0; for (const w of all) if (got.has(w)) n++; return all.size ? n / all.size : 0 };

/** Opens the page, waits for `load` and then until the text stays the same for a second, at most 8 seconds. The same for all. */
async function visit(p, url) {
  await p.go(url);
  let text = await p.js(TEXT);
  for (let still = performance.now(), end = still + 8000; performance.now() < end && performance.now() - still < 1000;) { await sleep(200); const now = await p.js(TEXT); if (now !== text) { text = now; still = performance.now() } }
  return { text, title: await p.js('document.title') };
}

export async function web({ all, out, sites, stop, open, helpers, busy, order, words, about }) {
  const keys = Object.keys(all), file = join(out, 'web.jsonl'), begun = Date.now();
  if (!all[MEASURE]) throw new Error(`${MEASURE} is needed: it says what each page contains`);
  mkdirSync(out, { recursive: true });
  if (!existsSync(join(out, 'about-web.json'))) writeFileSync(join(out, 'about-web.json'), JSON.stringify({ started: new Date().toISOString(), ...about }, null, 2) + '\n');
  const done = new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.end).map(r => r.url) : []), help = await helpers({ site: false });
  let over = true;
  for (const [i, url] of SITES.slice(0, sites).entries()) {
    if (done.has(url)) continue;
    if (stop && Date.now() - begun > stop * 1000) { over = false; break }
    let all_;
    const say = row => appendFileSync(file, JSON.stringify({ url, at: new Date().toISOString(), ...row }) + '\n');
    for (const key of [MEASURE, ...order(keys.filter(k => k !== MEASURE), i)]) {
      const row = { program: key, busy: await busy() }; let h, got;
      try {
        await help.ask({ fresh: true, watch: true });
        h = await open(all[key], 'web', help);
        const p = await h.page(), from = performance.now();
        got = await deadline(visit(p, url), 45000, 'not finished');
        row.s = round((performance.now() - from) / 1000);
        const m = await help.ask({ also: h.also() });
        // The text belongs to the website and is not kept, only how much of it there was.
        const w = wordsOf(got.text); all_ ??= key === MEASURE ? w : undefined;
        Object.assign(row, { ok: true, title: got.title.slice(0, 80), words: w.size, of: all_?.size, share: key === MEASURE || !all_ ? undefined : round(share(w, all_), 3), cpu: m.cpu, peak: m.peak });
      } catch (e) { Object.assign(row, { ok: false, error: words(e) }) } finally { await h?.close() }
      say(row);
      console.log(`${url.slice(8, 50).padEnd(42)} ${key.padEnd(20)} ${row.ok ? `${row.s} s, ${row.share === undefined ? 'the measure' : Math.round(row.share * 100) + ' %'}` : 'failed: ' + row.error}`);
      await sleep(1000);
    }
    say({ end: true });
  }
  help.end();
  console.log(over ? 'FINISHED' : 'NOT FINISHED: run the same command again to go on');
  process.exit(0);
}

export function websites(folder, grid, spread) {
  const about = JSON.parse(readFileSync(join(folder, 'about-web.json'), 'utf8')), rows = readFileSync(join(folder, 'web.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)), ended = new Set(rows.filter(r => r.end).map(r => r.url));
  // Without enough words from Chrome there is nothing to compare with.
  const good = new Set(rows.filter(r => r.program === MEASURE && r.ok && r.words >= 20 && ended.has(r.url)).map(r => r.url)), none = [...ended].filter(u => !good.has(u));
  const lines = Object.entries(about.titles).map(([k, title]) => {
    const a = rows.filter(r => r.program === k && good.has(r.url)), ok = a.filter(r => r.ok), n = f => ok.map(r => r[f]).filter(v => v !== undefined);
    return [title, `${ok.length}/${a.length}`, k === MEASURE ? 'the measure' : `${a.filter(r => r.share >= .8).length}/${a.length}`, k === MEASURE ? '–' : `${Math.round((middle(a.map(r => r.share ?? 0)) ?? 0) * 100)} %`, spread(n('s')), spread(n('cpu')), spread(n('peak'))];
  });
  return `### Real websites\n\n${good.size} websites, each opened once by each program on ${about.started.slice(0, 10)}. Not a part of any score. The text is compared with the words that Chrome showed a moment before, which favours programs that use Chromium. A website may refuse a program or show it another page.\n\n` + grid(['Program', 'Opened', 'At least 80 % of the words', 'Middle share of the words', 'Seconds, with waiting for the text', 'Processor time, s', 'Highest memory, MiB'], lines) + '\n' + (none.length ? `\nNot counted, because Chrome itself did not show enough text: ${none.join(', ')}\n` : '') + Object.values(about.leftOut).map(x => `\nLeft out: ${x.title}, because ${x.why}.\n`).join('');
}
