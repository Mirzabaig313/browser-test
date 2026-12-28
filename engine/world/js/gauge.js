// ---- True sizes and places
//
// Nothing is laid out until a script asks how large something is. With the first such question the page fetches its sheets, waits for them, and
// `looks` lays it out (`gauge.blood`). From then on only what changed is worked out anew before an answer. Pages that ask nothing pay nothing.
// Letters are those of the system, as fonts are not fetched. When only its file knows how large a picture is, the keeper is asked for these two
// numbers and reads no more of the file. Nobody waits for that: until then it counts as 0, as in a browser that is still loading.

/** Time for all sheets, and for all work of `looks` on one page, in ms. Then the last answers stay, and new ones are guessed. Bytes of all sheets. */
const SHEET_WAIT = 8000, GAUGE_WORK = 4000, GAUGE_NODES = 150000, SHEET_BYTES = 20971520;
/** Used up by this page: it may begin again after it was calm. */
let gaugeWork = 0, sheetWait = SHEET_WAIT, sheetBytes = 0, noGauge = false;
/** Sizes of pictures that their files say, by address. `null`: asked for; 0: it cannot be had. */
const pictureSizes = new Map(), PICTURES = 200, SCREENS = 3;
let sizesCame = false;
/** The number of a document at the keeper, whose rules count for what it asks; nothing for the page. */
const frameNumber = (d) => { let b = d.o$box; while (b && !b.n) b = b.up; return b?.n || undefined; };
const askSize = (url, d) => {
  pictureSizes.set(url, null);
  const id = send({ in: frameNumber(d), url, mode: 'no-cors', for: 'size' }, undefined, (j) => {
    pictureSizes.set(url, j.w > 0 && j.h > 0 ? [j.w, j.h] : [0, 0]); const l = pictureWaits.get(url); if (l) { pictureWaits.delete(url); later(() => { for (const f of l) f(pictureSizes.get(url)); }); } if (sizesCame) return;
    sizesCame = true; later(() => { sizesCame = false; if (gauge) for (const p of gauge.pages.values()) p.again = true; if (gauge) { gauge.at = -1; touch(); } });
  });
  // The page is ready without it, and it says nothing about its host.
  const r = running.get(id); r.aside = true; r.url = '';
};
/** For a script that uses the page as a browser: `load` waits for the pictures of the page, and each says whether its file is one. */
const awaitPicture = (e) => {
  const x = more(e), url = e.src, isNew = !didLoad || document.o$text !== undefined || builders.length > 0, had = pictureSizes.get(url); x.loading = true; x.wanted = url; if (isNew) holding++;
  const end = (size) => { if (isNew) { holding--; later(tryLoad); } if (x.wanted !== url) return; x.loading = false; x.broken = !size[0]; fire(e, x.broken ? 'error' : 'load'); };
  if (had) { later(() => end(had)); return; } if (!/^(https?|file):/.test(url) || (url.startsWith('file:') && location.protocol !== 'file:')) { later(() => end(sizeNow(e) ?? [0, 0])); return; }
  if (had === undefined) askSize(url, e.o$d); const l = pictureWaits.get(url); if (l) l.push(end); else pictureWaits.set(url, [end]);
};
const pictureWaits = new Map();
/** Gives the sizes that are known, and asks for others. True: something is another size now. */
const learnSizes = (p) => {
  native.gFace(p.root); const l = native.gMissing(win.h * SCREENS, p.again); let news = p.again = false;
  for (let i = 0; i < l.length; i += 3) {
    const url = join(l[i], l[i + 1] || p.doc.o$base()); if (!url) continue; const s = pictureSizes.get(url);
    if (s) { native.gKnow(l[i + 2], s[0], s[1]); news = true; } else if (s === undefined && pictureSizes.size < PICTURES && (/^https?:/.test(url) || (url.startsWith('file:') && location.protocol === 'file:'))) askSize(url, p.doc);
  }
  return news;
};
/** Width and height that the first bytes of a picture say, or `undefined`. */
const sizeInBytes = (b) => {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length, is_ = (at, s) => at + s.length <= n && [...s].every((c, i) => b[at + i] === c.charCodeAt(0)); if (n < 30 && b[0] !== 60) return undefined;
  if (is_(1, 'PNG')) return [v.getUint32(16), v.getUint32(20)]; if (is_(0, 'GIF8')) return [v.getUint16(6, true), v.getUint16(8, true)]; if (is_(0, 'BM')) return [Math.abs(v.getInt32(18, true)), Math.abs(v.getInt32(22, true))];
  if (is_(0, 'RIFF') && is_(8, 'WEBP')) { if (is_(12, 'VP8X')) return [1 + b[24] + (b[25] << 8) + (b[26] << 16), 1 + b[27] + (b[28] << 8) + (b[29] << 16)]; if (is_(12, 'VP8L')) { const x = v.getUint32(21, true); return [1 + (x & 16383), 1 + (x >>> 14 & 16383)]; } return [v.getUint16(26, true) & 16383, v.getUint16(28, true) & 16383]; }
  if (b[0] === 255 && b[1] === 216) { for (let at = 2; at + 9 < n;) { if (b[at] !== 255) return undefined; const k = b[at + 1]; if (k === 255) { at++; continue; } if (k >= 192 && k <= 207 && k !== 196 && k !== 200 && k !== 204) return [v.getUint16(at + 7), v.getUint16(at + 5)]; at += 2 + v.getUint16(at + 2); } return undefined; }
  const tag = /<svg(\s[^>]*)?>/.exec(new TextDecoder().decode(b.subarray(0, 65536))); if (!tag) return undefined;
  const say_ = (k) => new RegExp(`\\s${k}\\s*=\\s*["']([^"']*)`).exec(tag[1] ?? '')?.[1], side = (k) => { const m = /^\s*(\d+\.?\d*|\.\d+)(px)?\s*$/.exec(say_(k) ?? ''); return m ? +m[1] : 0; }, box_ = (say_('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  let w = side('width'), h = side('height'); const r = box_[2] > 0 && box_[3] > 0 ? box_[2] / box_[3] : 0; if (!w && !h) { w = 300; h = 150; if (r) { if (r > 2) h = 300 / r; else w = 150 * r; } } else { w ||= r ? h * r : 300; h ||= r ? w / r : 150; } return [Math.round(w), Math.round(h)];
};
/** For a script that uses the page as a browser each answer has to be right, so there it waits for the file. */
const sizeNow = (e) => {
  const url = e.src; if (!url) return undefined; const had = pictureSizes.get(url); if (had) return had; if (pictureSizes.size > 20 * PICTURES) return undefined;
  if (/^(data|blob):/i.test(url)) { const near = nearby(url, 'image'); let s; try { s = near?.body && sizeInBytes(new Uint8Array(near.body)); } catch { /* It ends too early. */ } pictureSizes.set(url, s ??= [0, 0]); return s; }
  if (document.o$live === undefined || kin || !(/^https?:/.test(url) || (url.startsWith('file:') && location.protocol === 'file:'))) return undefined;
  const id = nextRequest(), [h] = askNow({ do: 'fetch', id, in: frameNumber(e.o$d), url, mode: 'no-cors', for: 'size', method: 'GET', head: [], redirect: 'follow', credentials: 'include' }, id), j = parseJson(h), s = j.w > 0 && j.h > 0 ? [j.w, j.h] : [0, 0]; pictureSizes.set(url, s); return s;
};
/** What the file of an `<img>` said, when it was asked. */
const knownSize = (e) => {
  if (!pictureSizes.size) return sizeNow(e); const set = attr(e, 'srcset');
  if (set && set.length < 20000) for (const m of set.matchAll(/([^\s,]\S*[^\s,])(?:\s+([\d.]+)x)?/g)) { const u = join(m[1], e.o$d.o$base()), s = u && pictureSizes.get(u); if (s) { const k = +m[2] || 1; return [Math.round(s[0] / k), Math.round(s[1] / k)]; } }
  return pictureSizes.get(e.src) ?? sizeNow(e);
};
/** The last answers: element to `{ at, styles, 0: sizes, 1: frame, 2: frames, 3: content }`. */
let lastSaid = new WeakMap();
// `gauge`: `dirty` nodes whose attributes or text changed; `hosts` of new shadow trees; `at`, `styles`: the state of page and sheets that it knows.

/** Files that are waited for, all at once: for each `{ bytes, type, url }`, or null. */
const filesNow = (list, d) => {
  const out = list.map(() => null), heads = [], places = [];
  list.forEach(({ url, cors, nonce }, i) => {
    const near = url ? nearby(url, 'style') : null;
    if (near) { if (!near.error) out[i] = { bytes: near.body, type: lower((near.head ?? []).find((h) => lower(h[0]) === 'content-type')?.[1] ?? ''), url }; return; }
    if (!url || !/^https?:/.test(url) || sheetWait <= 0) return;
    heads.push({ do: 'fetch', in: frameNumber(d), id: nextRequest(), url, method: 'GET', head: [], mode: cors ? 'cors' : 'no-cors', for: 'style', credentials: cors === 'use-credentials' ? 'include' : 'same-origin', redirect: 'follow', nonce: nonce ?? '' }); places.push(i);
  });
  if (!heads.length) return out;
  const begun = native.now(), came = new Set(), got = native.askAll(heads.map((h) => stringify(h)).join('\n'), heads.map((h) => h.id).join(' '), sheetWait); sheetWait -= native.now() - begun;
  for (let k = 0; k < got.length; k += 2) {
    const j = parseJson(got[k]); came.add(j.id); const i = places[heads.findIndex((h) => h.id === j.id)]; if (j.cookies !== undefined) cookies = j.cookies;
    if (i === undefined || j.error !== undefined || !got[k + 1] || j.status >= 400) continue;
    sheetBytes += got[k + 1].byteLength; if (sheetBytes > SHEET_BYTES) continue;
    out[i] = { bytes: got[k + 1], type: lower((j.head ?? []).find((h) => lower(h[0]) === 'content-type')?.[1] ?? ''), url: j.url || list[i].url };
  }
  for (const h of heads) if (!came.has(h.id)) say({ do: 'stop', id: h.id });
  return out;
};
/** Texts of sheets with all that they import. `parts`: a text with its address, or the address of a file. */
const readSheets = (parts, set, d) => {
  let level = parts.map((p) => ({ ...p, set, above: [], layer: 0, inner: [] })); const top = level; let count = 0;
  while (level.length) {
    const files = level.filter((p) => p.text === undefined), got = filesNow(files, d);
    files.forEach((p, i) => { const f = got[i]; if (!f) return; [p.text, p.set] = sheetText(f, p.set); p.base = f.url; });
    const next = [];
    for (const p of level) {
      if (p.text === undefined) continue; const all = native.gImports(p.text, p.base);
      for (let i = 0; i < all.length && ++count < 500; i += 3) { const url = join(all[i], all[i + 1] || p.base); if (!url || p.above.includes(url) || p.above.length >= 6) continue; const x = { url, cors: null, nonce: '', set: p.set, above: [...p.above, url], layer: all[i + 2], inner: [] }; p.inner.push(x); next.push(x); }
    }
    level = next;
  }
  return top;
};
const giveNow = (p, numbers) => { for (const x of p.inner) giveNow(x, numbers); if (p.text === undefined) return; const n = ++gauge.count; numbers.push(n); native.gSheet(n, p.text, p.base, p.layer); };
/** Gives the sheets of a document, and of its shadow trees, that are new or changed. */
const measureSheets = (p) => {
  p.styles = tally.style; native.gFace(p.root); const missing = [], orders = [];
  for (const root of p.roots) {
    const order = []; orders.push([root, order]);
    viewSheets(nodeAt(root)).forEach((q) => {
      q.url = q.url === undefined ? undefined : String(q.url); const key = q.url === undefined ? 'text ' + q.base + ' ' + q.text : 'file ' + q.url; let x = p.sheets.get(key);
      if (!x) { p.sheets.set(key, x = { part: q, numbers: [] }); missing.push(x); } x.used = p.styles; order.push(x);
    });
  }
  readSheets(missing.map((x) => x.part), p.doc.o$set || 'utf-8', p.doc).forEach((q, i) => giveNow(q, missing[i].numbers));
  for (const [k, x] of p.sheets) { x.part = null; if (x.used !== p.styles) { for (const n of x.numbers) native.gDrop(n); p.sheets.delete(k); } }
  for (const [root, order] of orders) native.gSheets(root, order.flatMap((x) => x.numbers).join(' '));
};
/** Attributes, or the text, of a node that scripts have. */
const lendNode = (i, all) => {
  const n = objects[i]; if (!n) return;
  if (n.o$t === 3) { native.gLend(i, '', n.o$s); return; } if (n.o$t !== 1) return;
  const a = n.o$a; let names = ''; if (a !== null) for (let k = 0; k < a.length; k += 2) { const name = a[k].q ?? a[k]; names += name + ' '; native.gLend(i, name, name === 'style' && tally.policed && isShut(n) ? '' : a[k + 1]); }
  const states = n.o$ce === 2 ? statesOf(n) : ''; if (states) { names += ':state '; native.gLend(i, ':state', states); }
  if (!all) native.gKeep(i, names);
};
const lendTree = (p, top) => {
  p.roots.push(top); if (tally.policed) shutIn(nodeAt(top));
  for (let i = top; i > 0; i = afterAt(i, top)) { const n = objects[i]; if (n === undefined) continue; lendNode(i, true); const s = n.o$x?.shadow; if (s) joinTree(p, n, s); }
};
const joinTree = (p, host, s) => { if (p.roots.includes(s.o$i)) return; native.gJoin(host.o$i, s.o$i, s.o$manual); lendTree(p, s.o$i); };
/** Which elements the mouse is over, for `:hover`. A finger is over nothing. */
const underHand = () => win.touch || !hand.moved ? [] : [...hand.docs.values()].flatMap((x) => allAround(x.over).filter((e) => e.o$c).map(numberOf));
const tellOver = () => { const l = underHand(); for (const i of gauge.over) if (!l.includes(i)) native.gOver(i, false); for (const i of l) native.gOver(i, true); gauge.over = l; };
const setGauge = (g) => { gauge = g; if (clan) for (const w of clan.all) w.gaugeIs(g); };
/** The nodes belong to the page alone again, and `looks` is gone. */
const endGauge = () => { if (gauge === null) return; for (const i of gauge.over) native.gOver(i, false); setGauge(tally.dirty = null); native.gEnd(); };
/** What is known of a document that is measured. `again`: look for sizes of pictures. `at`: where its window begins inside of its frame. */
const pageOf = (doc, root) => ({ doc, root, roots: [], sheets: new Map(), styles: -1, again: false, size: win.size(), at: [0, 0] });
/** Documents of frames that are gone, before their numbers are used for others. */
const leaveFrames = () => { for (const [d, p] of gauge.pages) if (p.box && (p.box.gone || p.box.doc !== d || !p.box.e.o$c)) { native.gUnframe(p.root); gauge.pages.delete(d); } };
/** Takes in the document of a frame, and those around it. Each costs work, so only those that somebody asks about. */
const enterFrame = (d) => {
  if (gauge.pages.has(d)) return true; const b = d.o$box; if (!b || b.gone || b.shut || b.doc !== d || !b.e.o$c || !d.documentElement || !enterFrame(b.e.o$d)) return false;
  const p = pageOf(d, numberOf(d)); p.box = b; if (!native.gFrame(numberOf(b.e), p.root, !!d.o$quirks, LOW.test(d.doctype?.publicId ?? ''))) return false;
  lendTree(p, p.root); gauge.pages.set(d, p); return true;
};
/** Rules for another window were left out when its sheets were read. */
const readAgain = (p) => { native.gFace(p.root); for (const x of p.sheets.values()) for (const n of x.numbers) native.gDrop(n); p.sheets.clear(); p.styles = -1; };
/** Brings one document up to date; those around it are. */
const layPage = (p, look) => {
  if (p.box) {
    native.gAsk(0, numberOf(p.box.e), 0, 0); const [w, h, x, y, other] = native.gFit(p.root); if (w === undefined || !gauge.pages.get(p.box.e.o$d)?.size) { p.size = null; return; }
    p.size = [w, h]; p.at = [x, y];
    if (other) readAgain(p);
  } else { p.size = win.size(); if (native.gWindow(...p.size, win.scale, win.dark, win.touch, win.still, win.media === 'print')) readAgain(p); }
  if (p.styles !== tally.style) measureSheets(p);
  if (look) return;
  const top = p.doc.documentElement; if (top) { native.gAsk(0, numberOf(top), 0, 0); if (learnSizes(p)) native.gAsk(0, numberOf(top), 0, 0); }
};
/** True when sizes in this document can be asked for, and it is laid out as it is now. The world of the page does it for those of frames. */
const layNow = (d, look) => {
  if (noGauge || (d !== document && !d.o$box)) return false;
  if (gauge !== null && gauge.at === tally.version && gauge.styles === tally.style && gauge.pages.has(d)) return true;
  // Only how things look is asked: that needs no places. Frames are as large as their place, so with them all is worked out.
  look = look && gauge !== null && gauge.pages.size === 1 && d === document;
  const follow = gauge === null || gauge.seen !== tally.version || gauge.seenStyles !== tally.style || !gauge.pages.has(d); if (look && !follow) return true;
  const begun = native.now(), waited = sheetWait; if (tally.policed) shutStyles();
  if (gauge === null) {
    if (!document.o$view || !document.documentElement || native.tCount() > GAUGE_NODES) return false;
    native.gBegin(!!document.o$quirks, LOW.test(document.doctype?.publicId ?? ''), ...win.size(), !win.plain);
    const p = pageOf(document, 1); setGauge({ dirty: new Set(), hosts: new Set(), pages: new Map([[document, p]]), count: 0, at: -1, styles: -1, seen: -1, seenStyles: -1, over: [] }); tally.dirty = gauge.dirty;
    lendTree(p, 1);
  } else if (follow) {
    leaveFrames(); for (const i of gauge.dirty) lendNode(i, false);
    for (const i of gauge.hosts) { const n = objects[i], s = n?.o$x?.shadow, p = s && gauge.pages.get(n.o$d); if (p) joinTree(p, n, s); }
  }
  tellOver(); gauge.dirty.clear(); gauge.hosts.clear(); const known = d === document || enterFrame(d);
  if (follow) native.gFollow(); for (const p of gauge.pages.values()) layPage(p, look);
  gauge.seen = tally.version; gauge.seenStyles = tally.style; if (look) { gaugeWork += native.now() - begun - (waited - sheetWait); return true; }
  if (movedOnes.size) for (const e of movedOnes) if (e.o$c) placeAgain(e); else movedOnes.delete(e);
  gauge.at = tally.version; gauge.styles = tally.style; gaugeWork += native.now() - begun - (waited - sheetWait);
  if (gaugeWork > GAUGE_WORK) { log('sizes', `this page asks too often how large something is: after ${Math.round(gaugeWork)} ms of work the answers are guessed`); noGauge = true; endGauge(); return false; }
  return known;
};
const isMeasured = (d = document, look = false) => kin ? kin.layNow(d, look) : layNow(d, look);
/** What does not depend on where things are. */
const ONLY_LOOK = /^(display|visibility|position|float|clear|opacity|color|z-index|cursor|pointer-events|content|white-space|direction|overflow(-[xy])?|(font|text|background|border|transition|animation|outline)(-.*)?|--.*)$/;
/** `what` of an element, see `Gauge.ask`; or what was said last when nothing can be worked out any more. */
const sizeAsked = (what, e) => {
  const now = isMeasured(e.o$d); let a = lastSaid.get(e); if (!now) return a?.[what]; if (!gauge.pages.get(e.o$d).size) return [];
  if (a?.at !== tally.version || a.styles !== tally.style) lastSaid.set(e, a = { at: tally.version, styles: tally.style });
  return a[what] ??= native.gAsk(what, numberOf(e), 0, 0);
};
/** Is it in a document that somebody can see? */
const isLaid = (e) => e.o$c && hasWindow(e.o$d);
/** The size of the window of a document that is measured. */
const windowSize = (d) => gauge?.pages.get(d)?.size ?? (d.o$box ? [0, 0] : win.size());
/** Where that window is in the page. */
const windowAt = (d) => { let x = 0, y = 0; for (let b = d.o$box; b; d = b.e.o$d, b = d.o$box) { const r = frameOf(b.e), a = gauge?.pages.get(d)?.at ?? [0, 0]; x += r.left + a[0]; y += r.top + a[1]; } return [x, y]; };
/** `offset*` and `client*`: left, top, width, height, borders left and top, inner width and height, and what it counts from. */
const NO_SIZE = [0, 0, 0, 0, 0, 0, 0, 0, 0];
const sizesOf = (e) => { if (!isLaid(e)) return NO_SIZE; const s = sizeAsked(0, e); if (s) return s.length ? s : NO_SIZE; const [w, h] = box(e); return [0, 0, w, h, 0, 0, w, h, 0]; };
const frameOf = (e) => { if (!isLaid(e)) return new DOMRect(0, 0, 0, 0); const r = sizeAsked(1, e); return r ? new DOMRect(...r) : new DOMRect(0, 0, ...box(e)); };
const framesOf = (e) => {
  const l = [], r = isLaid(e) ? sizeAsked(2, e) ?? [0, 0, ...box(e)] : []; for (let i = 0; i < r.length; i += 4) l.push(new DOMRect(r[i], r[i + 1], r[i + 2], r[i + 3]));
  l.item = (i) => l[i] ?? null; return l;
};
const contentOf = (e) => { if (!isLaid(e)) return NO_SIZE; const s = sizeAsked(3, e), k = sizesOf(e); return [Math.max(s?.[0] ?? 0, k[6]), Math.max(s?.[1] ?? 0, k[7])]; };
/** For who watches sizes: true ones when the page is laid out already, but only to look is no reason to begin. */
const seenBox = (e) => { if (gauge === null) return box(e); const s = sizesOf(e); return [s[2], s[3]]; };
/** What a ResizeObserver tells. It is worked out when somebody reads it. */
const resized = (e) => {
  let known; const all = () => known ??= (() => {
    const s = sizesOf(e), side = (k) => parseFloat(gauge && native.gStyle(numberOf(e), 0, k)) || 0, l = side('padding-left'), t = side('padding-top');
    const w = Math.max((s[6] || s[2]) - l - side('padding-right'), 0), h = Math.max((s[7] || s[3]) - t - side('padding-bottom'), 0), inner = [{ inlineSize: w, blockSize: h }];
    return { rect: new DOMRect(l, t, w, h), inner, outer: [{ inlineSize: s[2], blockSize: s[3] }] };
  })();
  return { target: e, get contentRect() { return all().rect; }, get borderBoxSize() { return all().outer; }, get contentBoxSize() { return all().inner; }, get devicePixelContentBoxSize() { return all().inner; } };
};
/** Are there sheets in files? What they say is only known when they are fetched. */
const hasFiles = (d) => sheetsOf(d).o$list().some((s) => s.o$owner && is(s.o$owner, 'link') && !s.o$off && s.o$file === undefined && (!s.o$media?.o$t || matchesMedia(s.o$media.o$t)));
/** A property for `getComputedStyle`. A size starts the work, and so does any other when the page has sheets in files; else they come from there only when it runs already. */
const styleNow = (e, k) => {
  const ask = () => { if (!isMeasured(e.o$d, ONLY_LOOK.test(k))) return undefined; const v = native.gStyle(numberOf(e), 0, k); return k === 'font-family' && v ? familiesOf(v) : v; };
  if (!isLaid(e)) return computed(e, k);
  if (k === 'width' || k === 'height' || gauge !== null || hasFiles(e.o$d)) return ask() ?? computed(e, k);
  const v = computed(e, k); return isUnsure(e, k, v) ? ask() ?? v : v;
};
/** The same for `::before` (1), `::after` (2) and `::marker` (3) of an element. Only the engine that lays out knows them. */
const partNow = (e, k, part) => { if (!isLaid(e) || !isMeasured(e.o$d, true)) return ''; return native.gStyle(numberOf(e), part, k) ?? ''; };
/** Names of which one says several: `background` says `background-color`. */
const wholeOf = (k) => { const m = /^(background|margin|padding|border|font|overflow|outline|flex|grid|list-style|text-decoration|transition|animation|columns?|inset)-/.exec(k); return m && m[1]; };
const FULL_COLOR = /^(rgb\(\d+, \d+, \d+\)|rgba\(\d+, \d+, \d+, [\d.]+\))$/;
/** `computed` takes no short forms apart and knows few ways to write a colour. Where that matters, the engine that lays out is asked. */
const isUnsure = (e, k, v) => {
  if (k === 'transform' && v && v !== 'none') return true;
  // Attributes say these too.
  if (e.o$u === SVG && /^(fill|stroke)/.test(k)) return true;
  if (/color$/.test(k) && v && !FULL_COLOR.test(v)) return true;
  const w = wholeOf(k); if (!w) return false;
  if (w === 'border') { const p = k.split('-'); return !!(saidOf(e, 'border') || saidOf(e, `border-${p[1]}`) || saidOf(e, `border-${p.at(-1)}`)); }
  if (w === 'font') { for (let n = e; n && n.o$t === 1; n = n.o$p) if (saidOf(n, 'font')) return true; return false; }
  return !!saidOf(e, w);
};
/** The element at a point, as `root` may see it: of a shadow tree inside only the host. */
const elementAt = (x, y, root) => {
  const d = docOf(root); if ((!root.o$view && !root.o$host && !root.o$box) || !isMeasured(d) || !gauge.pages.get(d).size) return null;
  const n = native.gAsk(4, numberOf(d), +x, +y)[0]; let e = n ? nodeAt(n) : null;
  while (e && (e.o$t !== 1 || rootOf(e) !== root)) e = e.o$t !== 1 ? e.o$p ?? e.o$host ?? null : rootOf(e).o$host ?? null;
  return e;
};
const elementsAt = (x, y, root) => { const out = []; for (let e = elementAt(x, y, root); e?.o$t === 1; e = e.o$p) { const r = frameOf(e); if (!out.length || e === e.o$d.documentElement || (x >= r.left && x < r.right && y >= r.top && y < r.bottom)) out.push(e); } return out; };
