// ---- The process that draws a picture of a page. It has no page and no scripts of strangers, only what the one of the page has packed: see still.js.

const WIDTH = 1280, HEIGHT = 800, VIEW_WAIT = 12000, VIEW_ROUNDS = 6, VIEW_ROWS = 256, OwnPromise = Promise;
/** The picture that this process is there for. `open`: its requests, number to what is done with the answer. */
let view = null;
const laterView = () => new OwnPromise((f) => { view.next = f; });
/** In place of `step` as long as there is a picture to be made. */
const stepView = () => {
  if (view.over) return -1;
  const f = view.next; if (f) { view.next = null; f(); return 0; }
  const left = view.until - native.now(); if (left > 0) return Math.max(1, left);
  for (const [id, done] of [...view.open]) { view.open.delete(id); letGo(id); done({ error: 'it took too long' }); }
  return 0;
};
/** Fetches a file; `null`: it cannot be had. */
const fileFor = (url, kind, cors, nonce = '') => new OwnPromise((yes) => {
  const done = (j, b) => { const type = lower((j.head ?? []).find((h) => lower(h[0]) === 'content-type')?.[1] ?? ''); yes(j.error !== undefined || !b || (kind !== 'image' && j.status >= 400) ? null : { bytes: b, type, url: j.url || url }); };
  if (!url) { yes(null); return; }
  const near = nearby(url); if (near) { done({ status: 200, url: '', ...near }, near.body); return; }
  if (!/^https?:/.test(url) || view.until <= native.now()) { yes(null); return; }
  const id = send({ url, mode: kind === 'font' || cors ? 'cors' : 'no-cors', for: kind, credentials: cors === 'use-credentials' ? 'include' : 'same-origin', nonce }, undefined, (j, b) => { view.open.delete(id); done(j, b); });
  view.open.set(id, done);
});

/** Gives a sheet to Blood, those before it that it asks for first. One after the other, as their layers count in the order in which they come. */
const giveSheet = async (part, numbers, layer, above, set) => {
  if (part.file) { const f = await part.file; if (!f) { view.missing++; return; } [part, set] = ((r) => [{ text: r[0], base: f.url }, r[1]])(sheetText(f, set)); }
  if (view.rules !== null && /@page|--[\w-]+\s*:/.test(part.text)) view.rules.push(part.text);
  const all = native.pImports(part.text, part.base), next = [];
  for (let i = 0; i < all.length && view.sheets + next.length < 500; i += 3) { const url = join(all[i], all[i + 1] || part.base); if (url && !above.includes(url) && above.length < 6) next.push([url, all[i + 2], fileFor(url, 'style')]); }
  for (const [url, layer, file] of next) await giveSheet({ file }, numbers, layer, [...above, url], set);
  const n = ++view.sheets; numbers.push(n); native.pSheet(n, part.text, part.base, layer);
};

/** Points of a PDF in a length, or `usual`. */
const POINTS = { px: 0.75, pt: 1, in: 72, cm: 72 / 2.54, mm: 72 / 25.4, pc: 12, q: 18 / 25.4, em: 12, rem: 12 }, SHEETS = { a3: [841.89, 1190.55], a4: [595.28, 841.89], a5: [419.53, 595.28], b4: [708.66, 1000.63], b5: [498.9, 708.66], letter: [612, 792], legal: [612, 1008], ledger: [792, 1224] };
const pointsIn = (t, usual) => { const m = /^([\d.]+)([a-z]*)$/.exec(t); if (!m || !isFinite(+m[1])) return usual; return +m[1] === 0 ? 0 : POINTS[m[2]] === undefined ? usual : +m[1] * POINTS[m[2]]; };
/** The sheets: `size` and `margins` are what was asked for, and what the page says in `@page` comes before that. `own`: its size, too. */
const paperFor = (size, margins, own) => {
  let [w, h] = size, m = [...margins]; const names = new Map();
  // Own properties of the page may stand in `@page`, those of its root.
  for (const text of view.rules) for (const rule of text.replace(/\/\*[^]*?\*\//g, '').matchAll(/(?:^|[\s{},;])(?::root|html)\s*(?:,[^{}]*)?\{([^{}]*)\}/g)) for (const [, k, v] of rule[1].matchAll(/(--[\w-]+)\s*:([^;]*)/g)) names.set(k, strip(v));
  const filled = (v) => { for (let i = 0; i < 10 && v.includes('var('); i++) v = v.replace(/var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/, (_, k, usual) => names.get(k) ?? usual ?? ''); return v; };
  for (const text of view.rules) for (const rule of text.replace(/\/\*[^]*?\*\//g, '').matchAll(/@page\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) for (const d of rule[1].replace(/@[\w-]+\s*\{[^{}]*\}/g, '').split(';')) {
    const i = d.indexOf(':'), name = lower(strip(d.slice(0, i))), v = words(lower(filled(d.slice(i + 1))).replace('!important', '')); if (i < 0 || !v.length) continue;
    if (name === 'margin') { const l = v.map((x) => pointsIn(x, NaN)); if (l.length < 5 && l.every((x) => x >= 0)) m = [l[0], l[1] ?? l[0], l[2] ?? l[0], l[3] ?? l[1] ?? l[0]]; }
    else if (name.startsWith('margin-')) { const k = ['top', 'right', 'bottom', 'left'].indexOf(name.slice(7)); if (k >= 0) m[k] = pointsIn(v[0], m[k]); }
    else if (name === 'size') {
      const named = v.map((x) => SHEETS[x]).find(Boolean), l = v.map((x) => pointsIn(x, NaN)).filter((x) => x > 0); let [a, b] = named ?? (l.length ? [l[0], l[1] ?? l[0]] : own ? [w, h] : [Math.min(w, h), Math.max(w, h)]);
      if (v.includes('landscape') ? a < b : v.includes('portrait') && a > b) [a, b] = [b, a];
      // Without `own` only one thing of it counts, as in Chrome: that the sheet lies on its side.
      if (own) [w, h] = [a, b]; else if (a > b && w < h) [w, h] = [h, w];
    }
  }
  // Margins that leave no room are none.
  if (w - m[1] - m[3] < 72 || h - m[0] - m[2] < 72) m = [0, 0, 0, 0];
  return [w - m[1] - m[3], h - m[0] - m[2], 0, ...m];
};
/** The time as Chrome writes it on a sheet, in American English. */
const dateOnPaper = () => { const d = new Date(), two = (x) => String(x).padStart(2, '0'); return `${d.getMonth() + 1}/${d.getDate()}/${two(d.getFullYear() % 100)}, ${d.getHours() % 12 || 12}:${two(d.getMinutes())}\u202f${d.getHours() < 12 ? 'AM' : 'PM'}`; };
/** Makes the picture of a page that came as one piece. */
const makePicture = async (j, piece) => {
  const n = (x, a, b, usual) => Number.isInteger(x) && x >= a && x <= b ? x : usual, v = j.view ?? {}, w0 = n(v.w, 200, 4096, WIDTH), h0 = n(v.h, 200, 4096, HEIGHT);
  const dense = v.scale >= 1 && v.scale <= 4 ? v.scale : 1, [about, mark, ids, ...files] = native.pOpen(piece, w0, h0, dense, v.dark === true, v.touch === true, v.still === true, ...(j.paper ?? (v.media ? [0, 0] : [undefined, undefined])), v.media ? v.media === 'print' : undefined, v.plain === true), { base, sheets, set, bases, window, title } = parseJson(about);
  // A telephone may show a page that is laid out wider than it is, so its picture has fewer points for each of the page.
  if (v.touch === true && window) { const w = n(window[0], 1, 10000, w0), h = n(window[1], 1, 90000, h0); native.pWindow(w, h, dense * w0 / w); }
  for (let i = 0; i < files.length; i += 3) blobs.set(files[i], new Blob([files[i + 2]], { type: files[i + 1] }));
  const roots = ids.trim().split(' ').map(Number), parts = roots.map((_, i) => (sheets[i] ?? []).map((p) => p.url === undefined ? p : { file: fileFor(String(p.url), 'style', p.cors, String(p.nonce)) }));
  for (let i = 0; i < roots.length; i++) { native.pDoc(roots[i]); const numbers = []; for (const p of parts[i]) await giveSheet(p, numbers, 0, [], set || 'utf-8'); native.pSheets(roots[i], numbers.join(' ')); }
  native.pDoc(1); const edge = j.paper ? native.pWindow(...paperFor(j.paper, j.margins ?? [0, 0, 0, 0], j.own === true), j.scale ?? 1, j.sheets ?? '', j.background === false, ...(j.edges ? [...j.edges, dateOnPaper(), String(title ?? ''), String(j.url ?? '')] : [])) : 0; if (j.large || j.jpeg) native.pSize(!!j.large, !!j.jpeg, ...(j.quality ? [j.quality] : []));
  for (let round = 0; round < VIEW_ROUNDS; round++) {
    const list = native.pDraw(!!j.full, j.part, mark, ...(j.area ?? [])), files = [], same = new Map();
    for (let i = 0; i < list.length; i += 5) { const kind = list[i], own = edge > 0 && list[i + 4] === edge; if (own && !/^data:/i.test(list[i + 2])) { files.push([kind, list[i + 1], null, edge]); continue; } const url = own ? list[i + 2] : join(list[i + 2], list[i + 3] || (bases?.[roots.indexOf(list[i + 4])] ?? base)), key = kind + ' ' + url; let f = same.get(key); if (!f) same.set(key, f = fileFor(url, kind ? 'font' : 'image')); files.push([kind, list[i + 1], f, list[i + 4]]); }
    if (!files.length) break;
    for (const [kind, atom, file, doc] of files) { const f = await file; if (!native.pFile(kind, atom, f?.bytes, !kind && !!f && isDrawing(f), doc)) view.missing++; }
  }
  for (;;) {
    const done = native.pPaint(VIEW_ROWS); if (typeof done === 'number') { await laterView(); continue; }
    const [width, height, from, total, parts, cut, roomless, scale, shown, covering, left, top, leaves, lost] = native.pSize(); if (j.paper) return [{ sheets: leaves, lost, cut: !!cut, missing: view.missing }, done]; if (shown || roomless) log('picture', `numbers: ${shown} shown, ${covering} of them on another item, ${roomless} without room`); return [{ places: native.pWhere(), left, top, width, height: Math.round(height * 1000 / scale), scale, from, total, parts, cut: !!cut, roomless, missing: view.missing }, done];
  }
};
const isDrawing = (f) => f.type.startsWith('image/svg') || /^\s*<(\?xml|svg|!--|!doctype svg)/i.test(String.fromCharCode(...new Uint8Array(f.bytes, 0, Math.min(200, f.bytes.byteLength))).replace(/^\xef\xbb\xbf/, ''));
/** What this process does when it is there for a picture only. */
owl.draw = (head, piece) => {
  const j = parseJson(head); view = { open: new Map(), next: null, until: native.now() + VIEW_WAIT, sheets: 0, missing: 0, over: false, rules: j.paper ? [] : null };
  const end = (o, png) => { view.over = true; say({ do: 'answer', n: j.n, ...o }, png); };
  then.call(makePicture(j, piece), ([value, png]) => end({ value }, png), (e) => end({ error: e.message }));
};
owl.step = () => view ? stepView() : -1;
owl.hear = (head, buffer) => { const j = parseJson(head); if (j.do === 'got') arrived(j, buffer); };
owl.rejected = owl.stopped = () => {};
