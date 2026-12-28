// ---- What a worker has instead of a page: it is alone on its thread, and all it wants from others goes out as letters.
//
// The other side is `crew.js`. A letter is one line of JSON that says what it is, then for messages what `wire` in `pack.js` made, and bytes.

/** The clock of the page was moved on so far. */
let clock = owl.ahead, still = false;
const jobs = [], dues = [];
/** Messages that came before the script of the worker was through. */
let begun = false, closing = false, saidSo = false; const early = [];
const mailTo = (head, body = '', bytes) => { native.crewPost(0, `${stringify(head)}\n${body}`, bytes); };
const kids = new Map(); let lastKid = 0, lastAsked = 0;
host = {
  number: 0, home: '', alone: false, refused: new Set(), channels: new Map(), running: ((m) => ({ get: (id) => m.get(id), set: (id, r) => { m.set(id, r); }, delete: (id) => m.delete(id) }))(new Map()), post: mailTo,
  skew: () => clock, later: (f) => { if (!closing) jobs.push(f); },
  placeTimer(t, run) { t.run = run; let a = 0, b = dues.length; while (a < b) { const m = (a + b) >> 1; if (dues[m].at <= t.at) a = m + 1; else b = m; } dues.splice(a, 0, t); },
  takeTimer(t) { const i = dues.indexOf(t); if (i >= 0) dues.splice(i, 1); },
  log: (level, text) => mailTo({ crew: 'log', level, text: text.slice(0, 4000) }), fault: (what) => mailTo({ crew: 'fault', what }), cookies() {},
  /** Only within this worker. The page gives each request a number of its own. */
  nextRequest: () => ++lastAsked,
  /** Those of all worlds lie with the page. */
  blobs: {
    get(u) { const id = ++lastAsked, [h, b] = native.ask(stringify({ do: 'blob', id, url: u }), id), j = parseJson(h); return j.type === undefined ? undefined : new Blob([new Uint8Array(b)], { type: j.type }); },
    set(u, b) { mailTo({ crew: 'blob', url: u, type: b.type }, '', b.o$b); }, delete(u) { mailTo({ crew: 'noblob', url: u }); },
  },
  start(s, tell) { const n = ++lastKid; kids.set(n, tell); mailTo({ crew: 'start', n, s }); return { send: (m) => sendOver((h, b, x) => mailTo({ ...h, crew: 'tokid', n }, b, x), {}, m), end: () => { kids.delete(n); mailTo({ crew: 'endkid', n }); } }; },
  send: (m) => sendOver(mailTo, { crew: 'message' }, m),
  ready() { begun = true; for (const f of early.splice(0)) jobs.push(f); },
  // The script that says so runs on to its end, and what it sends until then still arrives.
  close() { closing = true; jobs.length = 0; },
};
owl.hear = (text, bytes) => {
  const i = text.indexOf('\n'), j = parseJson(i < 0 ? text : text.slice(0, i)), body = i < 0 ? '' : text.slice(i + 1), whenBegun = (f) => { if (begun) jobs.push(f); else early.push(f); };
  if (closing) return;
  switch (j.crew ?? j.do) {
    case 'got': jobs.push(() => arrived(j, bytes)); return;
    case 'begin': host.number = j.number; host.home = j.home; host.alone = j.alone; for (const x of j.refused) host.refused.add(x); jobs.push(() => owl.begin({ ...j.o, text: body })); return;
    case 'message': { const m = unwire(body, bytes); whenBegun(() => owl.message(m)); return; }
    case 'connect': { const m = unwire(body, bytes); whenBegun(() => owl.connect(m)); return; }
    case 'port': hearPort(j, body, bytes); return;
    case 'show': jobs.push(() => showStage()); return;
    case 'sweep': mailTo({ crew: 'swept', id: j.id }); return;
    case 'channel': hearChannel(j.name, unwire(body, bytes)); return;
    case 'fromkid': { const m = unwire(body, bytes); jobs.push(() => kids.get(j.n)?.message(m)); return; }
    case 'badkid': jobs.push(() => kids.get(j.n)?.error(j.what)); return;
  }
};
let inARow = 0;
/** What draws, when this worker does: see `easel.js`. */
let turnStage = () => 0, showStage = () => {};
/** One thing that is to be done. Gives how long there is nothing more, in ms, or below 0 when only a letter can bring something. */
owl.step = (ahead, isStill) => {
  if (closing && !saidSo) { saidSo = true; mailTo({ crew: 'close' }); }
  clock = ahead; still = isStill; const due = () => !still && !closing && dues.length > 0 && dues[0].at <= now();
  // A timer that is due has its turn after fifty tasks, as in the page.
  if (jobs.length && !(++inARow > 50 && due())) { const f = jobs.shift(); try { f(); } catch (e) { report(e); } turnStage(); return 0; }
  inARow = 0; if (due()) { const t = dues[0]; try { t.run(t); } catch (e) { report(e); } turnStage(); return 0; }
  const card = turnStage(); if (jobs.length) return 0;
  if (closing || !dues.length || still) { if (card) { native.crewRest(now() + card, -1); return card; } native.crewRest(-1, -1); return -1; }
  const t = now(); native.crewRest(dues[0].at, dues.find((x) => x.deep < 3 && !x.every && x.at - t <= 3000)?.at ?? -1); return Math.min(card || Infinity, Math.max(0.01, dues[0].at - t));
};
