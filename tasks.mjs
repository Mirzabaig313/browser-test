// What every program has to do. A task goes to pages, gives back what it found, and says afterwards whether that is right.
// The clock runs only in `work`, never in `check`.
import { film, pdf, picture, same, scene, tall } from './lib/checks.mjs';
import { sleep } from './lib/tools.mjs';
import { colours, late, loaded, name, PARTS, password, products, rows, sorted, STEPS } from './site/data.mjs';
import { PORT } from './site/port.mjs';

export const URL_ = `http://127.0.0.1:${PORT}`;
const at = (kind, token) => `${URL_}/${kind}/${token}`;
const seen = async token => (await fetch(at('seen', token))).json();

/** Asks until the expression is true. Programs with a documented way of waiting use that. Between two pages an answer may fail. */
export async function until(p, code, ms = 15000) {
  if (p.wait) return void await p.wait(code);
  for (const end = Date.now() + ms; ; await sleep(10)) {
    let last; try { if (await p.js(`!!(${code})`)) return } catch (e) { last = e }
    if (Date.now() > end) throw last ?? new Error(`never true within ${ms / 1000} s: ${code.slice(0, 60)}`);
  }
}

const ROWS = `Array.from(document.querySelectorAll('#rows tr'), r => { const c = r.children; return [+c[0].textContent, c[1].textContent, +c[2].textContent] })`;
const LIST = `Array.from(document.querySelectorAll('#list li'), e => e.textContent)`;
/** What drew it, from the name it gives itself. A name that says neither is not guessed at. */
const whose = by => /swiftshader|llvmpipe|softpipe|software|basic render|fallback|\bcpu\b/i.test(by) ? 'software' : /metal|apple|nvidia|geforce|radeon|\bamd\b|intel|adreno|mali/i.test(by) ? 'graphics card' : 'not said';
const NONE = { none: true };

// Short tasks are done three times in each start. What a program loads only once is then seen in the highest value, not in the middle.
export const TASKS = [
  { name: 'products', block: 'read', times: 3, title: 'Read 60 products',
    async work(p, t) { await p.go(at('products', t)); return p.js(`Array.from(document.querySelectorAll('article'), a => ({ id: +a.dataset.id, name: a.querySelector('h2 a').textContent, price: +a.querySelector('.price b').textContent, stars: parseInt(a.querySelector('.stars').title), stock: a.querySelector('.stock').textContent === 'In stock' }))`) },
    check: (v, t) => same(v, products(t)) },
  { name: 'long', block: 'read', title: 'Read a list of 10,000 rows',
    async work(p, t) { await p.go(at('long', t)); return p.js(ROWS) },
    check: (v, t) => same(v, rows(t, 10000)) },
  { name: 'requests', block: 'read', times: 3, title: `Data from ${PARTS} requests`,
    async work(p, t) { await p.go(at('requests', t)); await until(p, `document.querySelector('#list[data-state=done]')`); return p.js(LIST) },
    check: async (v, t) => same(v, loaded(t)) ?? ((n => n === PARTS ? undefined : `the server saw ${n} requests instead of ${PARTS}`)((await seen(t)).parts)) },
  { name: 'late', block: 'read', times: 3, title: 'A page built late by scripts',
    async work(p, t) { await p.go(at('late', t)); await until(p, `document.querySelector('#app[data-state=done]')`); return p.js(`Array.from(document.querySelectorAll('#app li span'), e => e.textContent)`) },
    check: (v, t) => same(v, late(t)) },
  { name: 'frame', block: 'read', times: 3, title: 'A page in a frame',
    async work(p, t) { await p.go(at('frame', t)); const d = `document.getElementById('inside').contentDocument`; await until(p, `${d} && ${d}.querySelector('#list[data-state=done]')`); return p.js(`Array.from(${d}.querySelectorAll('#list li'), e => e.textContent)`) },
    check: (v, t) => same(v, late(t)) },

  { name: 'form', block: 'act', times: 3, title: 'Fill in and send a form',
    async work(p, t) { await p.go(at('contact', t)); await p.fill('#name', name(t)); await p.fill('#message', `Grüße & “thanks” <${t}>`); await p.click('#copy'); await p.click('#send'); await until(p, `document.getElementById('sent')`) },
    // What counts is what the server got.
    check: async (_, t) => same((await seen(t)).sent, { name: name(t), message: `Grüße & “thanks” <${t}>`, copy: 'yes' }) },
  { name: 'signin', block: 'act', times: 3, title: 'Sign in and stay signed in',
    async work(p, t) {
      const who = `document.getElementById('who').textContent`, all = [];
      await p.go(at('login', t)); await p.fill('#user', name(t)); await p.fill('#password', password(t)); await p.click('#enter');
      await until(p, `document.getElementById('who')`); all.push(await p.js(who));
      await p.go(at('start', t)); await p.go(at('account', t)); all.push(await p.js(who));
      return all;
    },
    check: async (v, t) => same(v, Array(2).fill(`Signed in as ${name(t)}`)) ?? ((n => n >= 2 ? undefined : `the server saw the cookie ${n} times instead of twice`)((await seen(t)).known)) },
  { name: 'sort', block: 'act', times: 3, title: 'Click, sort and filter 2,000 rows',
    async work(p, t) { await p.go(at('table', t)); await p.click('#sort'); await p.click('#stock'); return p.js(`Array.from(document.querySelectorAll('#rows tr'), r => Array.from(r.children, c => +c.textContent))`) },
    check: (v, t) => same(v, sorted(t)) },

  { name: 'screenshot', block: 'pictures', times: 3, title: 'Screenshot', keep: true,
    async work(p, t) { await p.go(at('picture', t)); return await p.shot(false) ?? NONE },
    check: picture },
  { name: 'fullpage', block: 'pictures', times: 3, title: 'Picture of a page 4,000 points high', keep: true,
    async work(p, t) { await p.go(at('tall', t)); return await p.shot(true) ?? NONE },
    check: tall },
  { name: 'pdf', block: 'pictures', times: 3, title: 'PDF with three sheets', keep: true,
    async work(p, t) { if (!p.pdf) return NONE; await p.go(at('paper', t)); return p.pdf() },
    check: pdf },
  { name: 'film', block: 'pictures', title: `${STEPS} changes, each with a picture`,
    async work(p, t, save) {
      await p.go(at('film', t));
      const all = [];
      for (let k = 0; k < STEPS; k++) {
        const from = performance.now(); let b;
        try { await p.js(`show(${k})`); b = await p.shot(false) } catch (e) { throw new Error(`change ${k}: ${e.message}`) }
        if (!b) return NONE;
        all.push({ b, ms: performance.now() - from });
      }
      return all;
    },
    check(v, t, save, row) {
      row.steps = v.map((x, k) => { save(x.b, k); let wrong; try { wrong = film(x.b, t, k) } catch (e) { wrong = e.message } return { ms: Math.round(x.ms * 10) / 10, ...wrong ? { wrong } : {} } });
      const bad = row.steps.filter(s => s.wrong);
      return bad.length ? `${bad.length} of ${STEPS} pictures are wrong: ${bad[0].wrong}` : undefined;
    } },

  ...[['webgl2', 'webgl', 'WebGL2 triangle'], ['three', 'webgl', 'three.js scene'], ['webgpu', 'webgpu', 'WebGPU triangle']].map(([kind, block, title]) => ({ name: kind, block, title, keep: true,
    // The clock stops at the first drawn picture; the counting afterwards is not part of the time.
    async work(p, t, save, row) {
      const from = performance.now();
      await p.go(at(kind, t)); await until(p, `scene.state !== 'starting'`);
      row.ms = performance.now() - from;
      const s = await p.js('scene');
      row.by = s.by;
      if (s.state !== 'drawn') return { fails: s.why ?? s.state };
      row.where = whose(s.by);
      const a = await p.js('scene.frames'), t0 = performance.now(); await sleep(1500);
      const b = await p.js('scene.frames'), t1 = performance.now();
      row.perSecond = Math.round((b - a) / (t1 - t0) * 10000) / 10;
      const shot = await p.shot(false);
      return { inside: s.middle, shot };
    },
    check(v, t, save, row) {
      if (v.fails) return `nothing drawn: ${v.fails}`;
      const inside = !!v.inside && v.inside.every((x, i) => Math.abs(x - colours(t)[0][i]) <= 4);
      if (!v.shot) return { inside, picture: false };
      save(v.shot);
      return { inside, ...scene(v.shot, t, kind) };
    } })),
];

/** One small page for the measurement of many pages at once. */
export const job = { work: async (p, t) => { await p.go(at('job', t)); return p.js(`[document.getElementById('job').textContent, +document.getElementById('job').dataset.count, ${ROWS}]`) }, check: (v, t) => same(v, [t, 300, rows(t, 300)]) };
export const start = { work: async (p, t) => { await p.go(at('start', t)); return p.js(`document.getElementById('ready').textContent`) }, check: (v, t) => same(v, 'ready ' + t) };
