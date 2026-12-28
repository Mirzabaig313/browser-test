// ---- Scripts, in the order that the standard wants: https://html.spec.whatwg.org/multipage/scripting.html#prepare-the-script-element

let currentScript = null;
/** Builders that are at work: the one of the page, and above it those of `document.write`. */
const builders = [];
/** Texts of `document.write` by the script that runs now. */
let written = '', writing = false, fromFile = false, writer = null, floor = 0, deepWrites = 0;
const deferred = [], ordered = [];
/** Scripts for which the `load` event waits. */
let holding = 0;
/** What goes on when the time limit ends the script that runs now, see `owl.stopped`. */
let rest = null;
const heldOn = (run, next) => { const old = rest; rest ??= next; try { run(); } finally { rest = old; } };
/** Scripts of the agent without an answer yet, as functions that answer that they were ended. */
const asked_ = new Set();
let parsed = false, contentLoaded = false, didLoad = false, blocked = false;
const JS = new Set('application/ecmascript application/javascript application/x-ecmascript application/x-javascript text/ecmascript text/javascript text/javascript1.0 text/javascript1.1 text/javascript1.2 text/javascript1.3 text/javascript1.4 text/javascript1.5 text/jscript text/livescript text/x-ecmascript text/x-javascript'.split(' '));
/** `language` counts only in HTML: in SVG no browser looks at it. */
const kindOf = (e) => { const t = attr(e, 'type'), l = e.o$u === SVG ? null : attr(e, 'language'); if (t === '' || (t === null && !l)) return 'classic'; const m = t !== null ? lower(t) : `text/${lower(l)}`; return JS.has(t !== null ? strip(m) : m) ? 'classic' : m === 'module' || m === 'importmap' ? m : ''; };

/** Files of scripts: asked for once, also when the page names them again. */
const files = new Map();
/** `marks`: what the policy of the page may ask of a script, for the keeper: its nonce, its sums, and whether a script put it there. */
const file = (url, mode, credentials, charset, marks) => {
  const key = `${mode} ${url}`; let f = files.get(key);
  if (!f) {
    files.set(key, f = { text: null, bytes: null, label: '', error: null, here: false, then: [] });
    const done = (j, b) => { f.here = true; if (j.error !== undefined || (j.status !== 0 && (j.status < 200 || j.status > 299))) { f.error = j.error ?? `the server answered ${j.status}`; log('network', `${url}: ${f.error}`); } else { const type = (j.head ?? []).find((h) => h[0] === 'content-type')?.[1] ?? ''; f.type = type; f.bytes = b; f.label = native.encoding(/charset="?([^;"\s]+)/i.exec(type)?.[1] ?? '') || native.encoding(charset ?? '') || document.o$set; } for (const t of f.then.splice(0)) t(f); };
    const near = nearby(url, 'script'); if (near) later(() => done(near, near.body)); else send({ url, mode, credentials, for: 'script', ...marks }, null, done);
  }
  return f;
};
/** Lets the bytes go now and not at the next collection. */
const free = (f) => { const b = f.bytes; f.bytes = null; b.transfer(0); };
const when = (f, done) => { f.users = (f.users ?? 0) + 1; if (f.here) done(f); else f.then.push(done); };
/** The nonce of the last script that had one. Modules that a script takes in are asked for with it: who asked for them is not known here. */
let lastNonce = '';
const marksOf = (e, parser) => { const nonce = nonceOf(e); if (nonce) lastNonce = nonce; return { nonce, integrity: attr(e, 'integrity') ?? '', free: !parser, policy: lower(attr(e, 'referrerpolicy') ?? '') || undefined }; };
const wayOf = (e) => { const c = attr(e, 'crossorigin'); return c === null ? ['script', 'include'] : ['cors', lower(c) === 'use-credentials' ? 'include' : 'same-origin']; };

/** Runs a script of the agent in this world, and gives what it gives. */
const runHere = (code) => native.evaluate(code, 'owl:script', 1, document.o$base());
/** The world of an element in a frame; null: ours. */
const worldNear = (e) => { const b = e ? docOf(e).o$box : undefined; return b === undefined ? null : liven(b); };
/** Looks at a script that came into the page. `parser`: it stands in the page as it was sent. */
const prepare = (e, parser) => {
  if (!e.o$d.o$view) return e.o$c && e.o$d.o$box !== undefined ? liven(e.o$d.o$box, e)?.prepare(e, parser) ?? null : null;
  const x = more(e); if (tally.policed && e.o$c) hideNonce(e); if (x.started || !e.o$c || win.plain) return null;
  // In a drawing the address is in `href`. An address that is there and empty is a fault and no missing one.
  const src = e.o$u === SVG ? attr(e, 'href') ?? e.getAttributeNS('http://www.w3.org/1999/xlink', 'href') : attr(e, 'src'), kind = kindOf(e); if (!kind) return null;
  // Only the text right in it counts.
  let text = ''; if (src === null) { for (let c = e.o$f; c; c = c.o$n) if (c.o$t === 3 || c.o$t === 4) text += c.o$s; if (text === '') return null; }
  x.started = true;
  if (kind === 'classic' && (hasAttr(e, 'nomodule') || (hasAttr(e, 'for') && hasAttr(e, 'event') && !(lower(strip(attr(e, 'for'))) === 'window' && /^onload(\(\))?$/i.test(strip(attr(e, 'event'))))))) return null;
  x.home = e.o$d; const base = document.o$base(), url = src === null ? null : join(src, base);
  if (src !== null && (src === '' || !url)) { later(() => fire(e, 'error')); return null; }
  if (tally.policed) { if (src === null) { if (refusesText(document, 'script-src-elem', text, e)) return null; } else if (refuses(document, 'script-src-elem', url, marksOf(e, parser))) { later(() => fire(e, 'error')); return null; } }
  if (kind === 'importmap') { if (src !== null) { later(() => fire(e, 'error')); return null; } try { native.importMap(text, base); } catch (x) { report(new TypeError(x.message)); } return null; }
  const isAsync = hasAttr(e, 'async') || (!parser && x.async !== false);
  const marks = marksOf(e, parser);
  if (kind === 'module') {
    const from = url && again(url); if (from) preload(from, marks);
    const s = { e, module: true, url: from, text, base, marks };
    if (isAsync) { holding++; later(() => runModule(s, () => { holding--; })); } else if (parser) deferred.push(s); else { holding++; s.done = () => { holding--; }; ordered.push(s); later(runOrdered); }
    return null;
  }
  if (url === null) { runClassic(e, text, document.o$url, 1, false); return null; }
  const f = file(url, ...wayOf(e), attr(e, 'charset'), marks), s = { e, f, url };
  if (isAsync) { holding++; when(f, () => later(() => { holding--; runFile(s); })); return null; }
  if (!parser) { holding++; s.done = () => { holding--; }; ordered.push(s); when(f, () => later(runOrdered)); return null; }
  if (hasAttr(e, 'defer')) { deferred.push(s); return null; }
  return s;
};
/** A script that went to another document since it was looked at does not run. */
const isGone = (e) => e.o$x.home !== undefined && e.o$x.home !== e.o$d;
/** Is it the file that the page meant? Kept, as pages name the same file several times. */
const isMeant = (f, m) => { const all = f.whole ??= new Map(); let is = all.get(m); if (is === undefined) all.set(m, is = f.bytes !== null && isWhole(m, f.bytes)); return is; };
const runFile = ({ e, f, url }) => { if (isGone(e)) return; if (f.error !== null || (hasAttr(e, 'integrity') && !isMeant(f, attr(e, 'integrity')))) { fire(e, 'error'); return; } if (f.bytes !== null) { f.text = native.source(new Uint8Array(f.bytes), f.label, url); free(f); } runClassic(e, f.text, url, 1, true); };
const runClassic = (e, text, url, line, tell) => {
  const old = currentScript, was_ = [writing, written, writer, floor, fromFile]; fromFile = tell; currentScript = rootOf(e).o$host ? null : e; writing = builders.length > 0 && !parsed; written = ''; writer = e; floor = builders.length;
  const was = tally.me; tally.me = kin ? G : null; try { native.run(text, url, line, tell ? url : document.o$base(), tell); } catch (x) { report(x); } tally.me = was;
  // What was written before a file that is still missing comes first: the last builder goes on first.
  const w = written, at = floor; currentScript = old; [writing, written, writer, floor, fromFile] = was_;
  if (w) builders.splice(at, 0, writtenBy(e, w));
  if (tell) fire(e, 'load');
};
const writtenBy = (e, text) => { const b = new Builder(text, nameKey(e.o$p), document.o$quirks, true, e.o$p ?? document.body, true, true); b.written = !!e.o$p && e.o$p === document.head; return b; };
const nameKey = (e) => !e || e.o$t !== 1 ? 'h:body' : (e.o$u === HTML ? 'h:' : e.o$u === SVG ? 's:' : 'm:') + e.o$q;
/** Scripts that a script added with `async = false` keep their order. */
const runOrdered = () => { const s = ordered[0]; if (!s || s.busy) return; if (s.module) { s.busy = true; runModule(s, () => { ordered.shift(); s.done(); later(runOrdered); }); return; } if (!s.f.here) return; ordered.shift(); s.done(); heldOn(() => runFile(s), runOrdered); later(runOrdered); };
define(W.HTMLScriptElement = element('HTMLScriptElement', 'script', `src:u type noModule:b defer:b ${CROSS} integrity ${POLICY} ${PRIORITY} charset event htmlFor blocking:t:render`, {
  get text() { let s = ''; for (let c = this.o$f; c; c = c.o$n) if (c.o$t === 3 || c.o$t === 4) s += c.o$s; return s; }, set text(v) { setText(this, str(v)); },
  get async() { return hasAttr(this, 'async') || (!this.o$x?.parser && this.o$x?.async !== false); }, set async(v) { more(this).async = !!v; if (v) setAttr(this, 'async', ''); else removeAttr(this, 'async'); },
}), 'supports', { value: (t) => ['classic', 'module', 'importmap'].includes(str(t)), configurable: true, writable: true });
define(W, 'HTMLScriptElement', { enumerable: false });
const hookIn = (e) => { if (!e.o$x?.parser && !e.o$x?.started) tally.inserted.push([e, (e) => prepare(e, false)]); };
W.HTMLScriptElement.prototype.o$hook = {
  // In the page as it was sent, a script runs at its end and not at its beginning.
  in(e) { if (!e.o$x?.parser) prepare(e, false); }, kids(e) { if (e.o$c) hookIn(e); }, attr(e, k, old, v) { if (k === 'src' && v !== null && e.o$c) hookIn(e); },
  copy(a, b) { if (a.o$x?.started) more(b).started = true; },
};
{ class SVGScriptElement extends SVGElement {} W.SVGScriptElement = SVGScriptElement; define(W, 'SVGScriptElement', { enumerable: false }); define(SVGScriptElement.prototype, Symbol.toStringTag, { value: 'SVGScriptElement', configurable: true });
  const h = W.HTMLScriptElement.prototype.o$hook; SVGScriptElement.prototype.o$hook = { ...h, attr(e, k, old, v) { if ((k.l ?? k) === 'href' && v !== null && e.o$c) hookIn(e); } }; svgMakers.set('script', elementMaker(SVGScriptElement)); }
tellLoud();

// ---- Modules. JavaScriptCore reads and runs them; what they take in is asked for here.

const asked = new Set();
const preload = (url, marks) => { if (!url || asked.has(url)) return; owl.want(url, marks); };
owl.want = (url, marks) => {
  if (coming.has(url)) return; coming.add(url); asked.add(url); marks ??= asking ?? { nonce: lastNonce, free: true }; const at = url.replace(KIND, ''), head = acceptOf(url), key = `cors ${at}`;
  const json = /owl:json/.test(KIND.exec(url)?.[0]); if (tally.policed && refuses(document, json ? 'connect-src' : /owl:css/.test(KIND.exec(url)?.[0]) ? 'style-src-elem' : 'script-src-elem', at, marks)) { later(() => { coming.delete(url); lostModule(url, 2, `${at}: ${REFUSED.error}`); }); return; }
  const f = file(at, 'cors', 'same-origin', 'utf-8', { ...marks, head, ...(json ? { for: undefined } : {}) }); holding++;
  when(f, () => {
    holding--; coming.delete(url); if (f.error !== null) { files.delete(key); lostModule(url, 2, `${at}: ${f.error}`); return; }
    if (marks?.integrity && !isWhole(marks.integrity, f.bytes ?? new ArrayBuffer(0))) { lostModule(url, 2, `${at}: this is not the file that was meant`); return; }
    if (f.bytes === null && at === url) askingFor(marks, at, () => native.deliver(url, f.text, url)); else askingFor(marks, at, () => deliverModule(url, f.type, f.bytes, (text, base) => { const s = new CSSStyleSheet({ baseURL: base }); s.replaceSync(text); return s; }));
    // A module is asked for once. When the page names the file as a plain script as well, it is fetched again.
    if (f.bytes !== null && f.users === 1) { files.delete(key); free(f); }
  });
};
/** Modules that have not come to their end, as functions that go on without them. */
const atWork = new Set();
const runModule = ({ e, url, text, base, marks }, then_) => {
  if (isGone(e)) { then_(); return; } const done = () => { if (atWork.delete(done)) then_(); }; atWork.add(done);
  let p; try { p = url ? native.module(`import ${stringify(url)};`, `owl:script-${++lastModule}`, base) : askingFor(marks, undefined, () => native.module(text, `${base}#owl-script-${++lastModule}`, base)); } catch (x) { p = Promise.reject(x); }
  then.call(p, () => { if (url) fire(e, 'load'); done(); }, (x) => { x = lostWhy(x); if (x?.o$gone) { log('error', x.message); fire(e, 'error'); } else { report(x); if (url) fire(e, 'load'); } done(); });
};

// ---- Writing into the page

const writeInto = (doc, s) => {
  if (!doc.o$html) fail('InvalidStateError', 'this is no HTML');
  if (doc === document && writing) {
    written += s; const n = blocked || deepWrites > 20 ? 0 : closedUntil(written); if (n === 0) return;
    const part = written.slice(0, n), at = floor; written = written.slice(n); builders.push(writtenBy(writer, part)); deepWrites++; try { buildOn(at); } finally { deepWrites--; } return;
  }
  // A file that comes late must not wipe out the page.
  if (doc === document && (!parsed || fromFile)) { log('warn', 'document.write from a script that the page does not wait for was left out'); return; }
  if (doc.o$text === undefined) openAgain(doc);
  doc.o$text += s; if (closedUntil(doc.o$text) === doc.o$text.length && doc.o$text) { writeOut(doc); return; } if (!doc.o$due) { doc.o$due = true; if (doc.o$view) later(() => writeOut(doc)); else writeOut(doc); }
};
const openAgain = (doc) => { if (!doc.o$html) fail('InvalidStateError', 'this is no HTML'); if (doc === document && !parsed) return doc; if (doc.o$box) { stopBox(doc.o$box); if (/^about:/.test(doc.o$url)) doc.o$url = document.o$url; } doc.o$text = ''; doc.o$due = doc.o$begun = false; for (const c of childrenOf(doc)) remove(c); doc.o$e = null; flush(); if (live) live.opened(doc); return doc; };
/** How much of a written text can be built now: up to where every element in it has its end. The rest waits for what follows. */
const UNREAD = new Set('script style textarea title xmp iframe noembed noframes'.split(' '));
const closedUntil = (s) => {
  if (s.length > 65536 || !/<\/|<body/i.test(s)) return 0; const open = [], tag = /<!--[^]*?-->|<![^>-][^>]*>|<(\/?)([a-z][^\s\/>]*)(?:"[^"]*"|'[^']*'|[^'">])*>/gi; let good = 0, m;
  while ((m = tag.exec(s))) {
    if (m[2] !== undefined) {
      const name = lower(m[2]); if (m[1]) { const i = open.lastIndexOf(name); if (i >= 0) open.length = i; }
      else if (UNREAD.has(name)) { const end = new RegExp(`</${name}[\\s/>]`, 'gi'); end.lastIndex = tag.lastIndex; const e = end.exec(s); if (!e) return good; tag.lastIndex = e.index; open.push(name); }
      else if (name === 'body') open.length = 0; // What follows goes to its end.
      else if (!VOID.has(name) && !m[0].endsWith('/>')) open.push(name);
    }
    if (open.length === 0) good = tag.lastIndex;
  }
  return good;
};
const writeOut = (doc) => {
  doc.o$due = false; if (doc.o$text === undefined) return;
  if (!doc.o$view && doc.o$box !== undefined && RUNS.test(doc.o$text)) { const w = liven(doc.o$box); if (w) { w.writeOut(doc); return; } }
  // What comes after the first part goes to the end of the page, so that no script runs twice. What is still open in it is built, and once more with what follows.
  const text = doc.o$text, body = doc.o$begun ? doc.body : null; if (!text) return;
  if (!body) { doc.o$begun = closedUntil(text) === text.length || RUNS.test(text); doc.o$text = doc.o$begun ? '' : text; doc.o$tail = undefined; for (const c of childrenOf(doc)) remove(c); writePart(doc, text, null); return; }
  let n = RUNS.test(text) ? text.length : closedUntil(text); n = text.indexOf('<', n); if (n < 0) n = text.length;
  if (doc.o$tail !== undefined) { for (let c = doc.o$tail ? doc.o$tail.o$n : body.o$f; c;) { const next = c.o$n; if (c.o$p === body) remove(c); c = next; } doc.o$tail = undefined; }
  doc.o$text = text.slice(n); if (n > 0) writePart(doc, text.slice(0, n), body);
  // A part for a place in the page cannot be taken back.
  if (doc.o$text && !LATER.test(doc.o$text)) { doc.o$tail = body.o$l; writePart(doc, doc.o$text, body); }
};
const LATER = /<template\s[^>]*\bfor\b/i;
const writePart = (doc, text, body) => {
  const b = body ? new Builder(text, 'h:body', doc.o$quirks, doc.o$view, body, doc.o$view, true) : new Builder(text, null, false, doc.o$view, doc, doc.o$view, true); if (!body) doc.o$quirks = b.quirks;
  if (doc.o$view) { const at = builders.length; builders.push(b); buildOn(at); } else b.run();
};
const closeAgain = (doc) => { if (doc.o$text === undefined) return; if (doc.o$text && doc.o$begun && LATER.test(doc.o$text) && doc.body) { const t = doc.o$text; doc.o$text = ''; writePart(doc, t, doc.body); } if (doc.o$view) later(() => { doc.o$text = undefined; if (live) live.state('dom', doc); const end = () => { if (kin) kin.loaded(); else { fire(W, 'load'); if (live) live.state('load', doc); } }; if (live && !kin) live.waits.push(end); else later(end); }); else { doc.o$text = undefined; const b = doc.o$box; if (b) { holdLoad(b); b.done = false; b.built = true; later(() => { if (b.doc === doc) finishDoc(b); }); } } };

// ---- From the first element to `load`

/** What `body` has for the window, such as `onload`, counts from when its object is there. */
let heardBody = false; const hearBody = () => { heardBody ||= document.body !== null; };
/** `<meta http-equiv=refresh>`: leads on when the page is there. To itself it would never end. */
const followMeta = () => {
  if (leaving) return;
  const e = allElements(document, (e) => is(e, 'meta') && lower(attr(e, 'http-equiv') ?? '') === 'refresh', 'meta')[0], m = e && /^[\s]*(\d+)?(?:\.[\d.]*)?[\s]*(?:[;,\s][\s]*(?:url[\s]*=[\s]*)?([^]*))?$/i.exec(attr(e, 'content') ?? ''); if (!m || (m[1] === undefined && !m[2])) return;
  const q = /^(['"])([^]*?)(?:\1|$)/.exec(m[2] ?? ''), url = join(strip(q ? q[2] : m[2] ?? ''), document.o$base()); if (!url || /^javascript:/i.test(url)) return;
  if (!m[2] || url.replace(/#.*$/, '') === document.o$url.replace(/#.*$/, '')) { log('info', 'the page wants to be loaded again and again, which is not done'); return; }
  if (document.o$box?.flags) return; setTimeout(() => goTo(url, undefined, 'replace'), Math.min(+(m[1] ?? 0) * 1000, 2147483647));
};
/** The first field that asks for it has the focus when the page is there, unless a script gave it to another one. */
const autoFocus = () => { if (document.activeElement !== document.body) return; const e = allElements(document, (e) => hasAttr(e, 'autofocus') && canFocus(e), withAttr('autofocus'))[0]; if (e) moveFocus(e); };
/** The page wanted to go to an address that brought no page: it stays and goes on. */
const stay = () => { leaving = false; const was = acted; wake(); acted = was; windowsLeft = 0; };
/** Builds on until a script is missing. */
const goOn = () => heldOn(() => buildOn(-1), goOn);
/** `down`: how many builders were there before, when what was written is built within a script. -1: this is not within one. */
/** A script that waits until those who observe the page have heard of what stands before it. */
let due = null;
const buildOn = (down) => {
  if (blocked) return;
  while (builders.length > Math.max(down, 0)) {
    const b = builders.at(-1), old = due !== null && due.b === b ? due.e : null, e = old ?? b.run(); due = null; flush(); hearBody();
    if (e !== null && old === null && telling && down < 0) { due = { b, e }; later(goOn); return; }
    if (e === null) { builders.splice(builders.indexOf(b), 1); continue; }
    // One that was taken to another document in between never runs.
    if (e.o$x) { e.o$x.parser = false; if (old !== null && e.o$d !== document) e.o$x.started = true; } const s = prepare(e, true);
    // The promises of a script come before the next element.
    if (s === null) { if (down >= 0) continue; later(goOn); return; }
    if (!ahead.done) ahead(b);
    blocked = true; when(s.f, () => later(() => { blocked = false; heldOn(() => runFile(s), goOn); later(goOn); })); return;
  }
  if (!parsed && down < 0) { parsed = true; moments.parsed = now(); document.o$ready = 'interactive'; rest = runDeferred; fire(document, 'readystatechange'); later(runDeferred); }
};
/** Asks for all scripts further down, so that they come at the same time. */
const ahead = (b) => {
  ahead.done = true; const l = native.tAhead(b.k), base = document.o$base();
  for (let i = 0; i < l.length;) {
    const a = {}, end = i + 1 + 2 * +l[i]; for (i++; i < end; i += 2) a[l[i]] = l[i + 1];
    const t = lower(a.type ?? ''), u = a.src && join(a.src, base); if (u && (t === '' || JS.has(t)) && a.nomodule === undefined && !(tally.policed && refuses(document, 'script-src-elem', u, { nonce: a.nonce, integrity: a.integrity }, true))) file(u, ...(a.crossorigin === undefined ? ['script', 'include'] : ['cors', a.crossorigin === 'use-credentials' ? 'include' : 'same-origin']), a.charset, { nonce: a.nonce ?? '', integrity: a.integrity ?? '', free: false });
  }
};
/** Scripts of a page in XML run when all of it is there: a simplification that few notice. */
const xmlScripts = [], runXml = () => { const e = xmlScripts.shift(); if (!e) { goOn(); return; } const s = prepare(e, true); if (s === null) later(runXml); else when(s.f, () => later(() => { runFile(s); later(runXml); })); };
const runDeferred = () => {
  const s = deferred[0];
  if (s) { if (s.module) { deferred.shift(); runModule(s, () => later(runDeferred)); } else when(s.f, () => later(() => { deferred.shift(); heldOn(() => runFile(s), runDeferred); later(runDeferred); })); return; }
  if (contentLoaded) return; contentLoaded = true; moments.ready = now(); fire(document, 'DOMContentLoaded', { bubbles: true }); if (live) live.state('dom', document); later(tryLoad);
};
const tryLoad = () => { if (didLoad || !contentLoaded || (holding > 0 && !onlyOthers()) || blocked || builders.length) return; didLoad = true; moments.load = now(); autoFocus(); followMeta(); if (kin) { kin.loaded(); later(() => fireAs(G, document, 'pageshow', { persisted: false }, PageTransitionEvent)); return; } document.o$ready = 'complete'; fire(document, 'readystatechange'); fireAs(W, document, 'load'); if (live) live.state('load', document); later(() => fireAs(W, document, 'pageshow', { persisted: false }, PageTransitionEvent)); };

// ---- When is a page finished? When nothing is on its way, no timer is due soon, and what still moves changes nothing.

/** Most that the clock is moved on for one page or one action, and the longest that one timer is waited for. */
const MOST_AHEAD = 5000, LONGEST_TIMER = 3000;
let calm = false, jumped = 0, barren = 0, seen = -1, seenAt = 0, seenRequests = 0, begunAt = 0, jumps = true, questions = 0;
/** Pictures of animations since something came or was done, and when the first one was. After a second of the page (or two real ones, when it is slow)
 * an animation that writes in the page each time, such as a counter, is without an end too. */
let pictures = 0, animatedAt = 0;
const animates = () => pictures >= 60 || (pictures >= 12 && native.now() - animatedAt > 2000), endless = () => barren >= 12 && animates();
/** When its pictures take longer than they may, one is always due: every second time it is asked first whether the page is finished. */
let asksFirst = false;
/** The agent did something: then every request is waited for, because its answer may be what the agent wants. */
let acted = false, frozen = false, actedAt = 0, windowsLeft = 0;
/** Whether what the agent did a moment ago can still open a window. */
const mayOpen = () => acted && windowsLeft > 0 && native.now() - actedAt < 5000 && windowsLeft-- > 0;
const wake = () => { calm = frozen = false; acted = true; windowsLeft = 1; actedAt = native.now(); jumped = 0; barren = pictures = 0; seen = -1; seenAt = begunAt = textAt = native.now(); if (crewed) native.crewStill(0); };

/** How much text the page has, hidden or not, and when that changed last. Cheap, so that it can be asked before each wait. */
let textSize = 0, textAt = 0, measured = -1, oldSize = 0;
const sizeOf = (top) => { const l = native.tSize(numberOf(top), tally.shadows > 0); let n = l[0]; for (let i = 1; i < l.length; i++) { const e = nodeAt(l[i]); if (e.o$t !== 1) n += e.o$s.length; else if (e.o$x?.shadow) n += sizeOf(e.o$x.shadow); } return n; };
/** What answers did for the text, by address without the question and by host: how many came, how many were empty, and after how many the text changed. */
const places_ = new Map(), fresh = [];
const NOTHING = { came: 0, empty: 0, fruit: 0 };
const partsOf = (r) => { if (!r.parts) { const m = /^\w+:\/\/([^/?#]*)([^?#]*)/.exec(r.url ?? ''); r.parts = m ? [m[1], m[1] + m[2]] : ['', '']; } return r.parts; };
const cameFrom = (r, j) => {
  const empty = j.error !== undefined || j.status === 204 || r.got === 0 || (r.got < 100 && /^image\//.test((j.head ?? []).find((h) => h[0] === 'content-type')?.[1] ?? ''));
  for (const k of partsOf(r)) { let p = places_.get(k); if (!p) { if (places_.size > 2000) return; places_.set(k, p = { ...NOTHING }); } p.came++; if (empty) p.empty++; else { if (fresh.length > 400) fresh.splice(0, 200); fresh.push([p, native.now()]); } }
};
const lookAtText = () => {
  if (measured === tally.version) return; measured = tally.version; const n = sizeOf(document), t = native.now(); if (n === textSize) return;
  // A counter or an advertisement is no new text: it has to be one part in a hundred.
  const big = Math.abs(n - oldSize) > Math.max(20, oldSize / 100); textSize = n; if (big) { oldSize = n; textAt = t; barren = 0; } for (const [p, at] of fresh.splice(0)) if (t - at < 700) p.fruit++;
};
/** The part of a host that belongs to one owner, guessed: a wrong guess only changes how long is waited. */
const ownerOf = (host) => { const l = host.replace(/:\d+$/, '').split('.'), n = l.length; return /^[\d.]+$/.test(host) || n < 3 ? l.join('.') : l.slice(l[n - 1].length === 2 && l[n - 2].length < 4 ? -3 : -2).join('.'); };
/** How long a request is worth waiting for, in ms, by what the requests before it did. */
const LONG = 4000;
const worth = (r) => {
  if (r.aside) return 0; if (r.line) return 1000; if (acted || textSize < 500) return LONG; if (r.brief) return didLoad ? 0 : 300;
  const [host, place] = partsOf(r), p = places_.get(place) ?? NOTHING, h = places_.get(host) ?? NOTHING, own = host === location.host;
  if (p.came && p.empty === p.came) return 0;
  if (!p.fruit && (p.came > 1 || (!own && h.came > 2 && !h.fruit))) return 300;
  return h.fruit || ownerOf(host) === ownerOf(location.host) ? LONG : 1000;
};
/** Is a request on its way that may well bring text: to the page's own people, at an address that was not asked before? */
const promising = () => { for (const r of running.values()) if (worth(r) === LONG && !places_.has(partsOf(r)[1])) return true; return false; };
/** For how long a page that is there with its text did not change it, in ms. What begins with `load` gets a third of that. */
const stillFor = () => { const t = native.now(); return didLoad && !acted && textSize >= 500 ? Math.min(t - textAt, 3 * (t - moments.load)) : 0; };
/** Requests that count. One that takes long while the text stays the same is most likely a line that is held open. */
const waitsFor = () => {
  const t = native.now(); let n = 0; if (stillFor() > (promising() ? 2500 : 700)) return 0;
  for (const r of running.values()) { const w = worth(r); if (w && ((!didLoad && !r.brief) || t - r.begun < w || (w === LONG && t - seenAt < 1500))) n++; }
  return n;
};
/** `load` waits for scripts of others no longer than half a second when the page has its text. They still run when they come. */
const onlyOthers = () => {
  if (live || !contentLoaded || blocked || builders.length || textSize < 500) return false; const t = native.now(); if (t - Math.max(moments.ready, textAt) < 500) return false;
  let n = 0; for (const r of running.values()) { if (r.aside) continue; if (worth(r) > 1000) return false; n++; } return n > 0;
};
/** Scripts can work on for many seconds after the text is there: advertisements, measuring. What waits then stands still like the page, until the agent does something. */
let lookedText = 0;
const busyEnough = () => {
  if (!contentLoaded || acted) return false; const t = native.now(); if (t - lookedText < 100) return false; lookedText = t; lookAtText(); if (!didLoad && holding > 0) tryLoad();
  return stillFor() > 1500 && !promising();
};
/** A little more than asked, because the clock is rounded. */
const ahead_ = (ms) => { skew += Math.ceil(ms * 10 + 1) / 10; if (crewed) native.crewStill(-1, skew, now()); };
/** What the agent answers to the first question of the page during its order. */
let given = null, asks = 0, more_ = 0;
const MOST_ASKS = 20;
const moreAsked = () => { if (more_ > 0) say({ do: 'ask', kind: 'more', count: more_ }); more_ = asks = 0; };
/** `alert`, `confirm` and `prompt`: nobody waits. `null` without an answer. */
const askAgent = (kind, text, usual = '') => {
  if (live) return live.dialog(kind, text, usual); if (kin) return kin.askAgent(kind, text); let a = null; if (kind !== 'alert') { a = given; given = null; }
  if (asks++ < MOST_ASKS) say({ do: 'ask', kind, text: cut(text, 500), yes: a !== null && lower(strip(a)) !== 'no' }); else more_++;
  return a;
};
/** The agent waits for a text to come or to go: `{ n, until, gone, end, at, next }`. A script waits for something else: `test` gives `true`, a promise, or what is missing
 * (`why`), and `sleeps` is for the time alone. `rests`: nothing in the page goes on any more. */
let sought = null;
const flat_ = (s) => lower(s).replace(/\s+/g, ' ').trim();
const seekEnd = (value) => { const { n, why } = sought; sought = null; jumps = jumped_; answer(n, why && value !== 'yes' ? `${value}\n${why}` : value); };
const seekBad = (e) => { const { n } = sought; sought = null; jumps = jumped_; say({ do: 'answer', n, error: show(e) }); };
/** Nothing is on its way that could change the page. */
const isAlone = () => { const others = threads ? native.crewState() : null; return !timers.length && !frames.size && !running.size && !(others && (others[0] > 0 || others[1] >= 0)); };
/** Asks once. A promise is waited for, and only one at a time. */
const probe = (s) => {
  if (s.busy || s.sleeps) return; const rests = s.rests; let r; try { r = s.test(rests); } catch (e) { seekBad(e); return; }
  if (r === true) { seekEnd('yes'); return; } if (!isObject(r)) { s.why = r; return; }
  s.busy = true; then.call(r, (v) => { s.busy = false; if (sought !== s) return; if (v) seekEnd('yes'); else if (rests && isAlone()) seekEnd('never'); }, (e) => { s.busy = false; if (sought === s) seekBad(e); });
};
let jumped_ = true;
const seek = () => {
  const t = native.now(), s = sought; if (t >= s.end) { look(s, t); if (sought) seekEnd('late'); return; }
  s.rests = false; if (t >= s.next && (s.test || s.at !== tally.version)) look(s, t);
};
/** Reading takes time on a large page, so it is done for no more than a fifth of it. */
const look = (s, t) => {
  if (s.test || s.sleeps) { probe(s); s.next = native.now() + Math.max(30, 4 * (native.now() - t)); return; }
  const old = [items, twins]; s.at = tally.version; let text; try { text = flat_(readPage()); } finally { [items, twins] = old; } s.next = native.now() + Math.max(30, 4 * (native.now() - t));
  if ((s.until === '' || text.includes(s.until)) && (s.gone === '' || !text.includes(s.gone))) seekEnd('yes');
};
/** Nothing is due soon. What is left has its time, by the real clock. -1: the page is at rest. */
const seekOn = () => {
  const s = sought; s.rests = true; look(s, native.now()); if (sought === null) return -1;
  if (!s.sleeps && !s.busy && isAlone()) { seekEnd('never'); return -1; }
  frozen = jumps = false; barren = 0; acted = true; const t = now(); return Math.max(1, Math.min((timers[0]?.at ?? Infinity) - t, frames.size ? frameAt - t : Infinity, sought.end - native.now(), 100));
};
let inRow = 0;
const LATE = 100;
/** `<link rel=expect blocking=render>` in the head: no picture before the element that it names is there. */
let expectAt = -1, expects = false;
const waitsForPart = () => {
  if (parsed) return false; if (expectAt === tally.version) return expects; expectAt = tally.version;
  const here = document.o$url.replace(/#[^]*$/, ''), isOne = (e) => {
    if (e.o$x?.expected || !is(e, 'link') || !e.closest('head') || !words(lower(attr(e, 'rel') ?? '')).includes('expect') || !words(lower(attr(e, 'blocking') ?? '')).includes('render')) return false;
    const u = join(attr(e, 'href') ?? '', document.o$base()), i = u?.indexOf('#') ?? -1, m = attr(e, 'media'); if (i < 0 || i === u.length - 1 || u.slice(0, i) !== here || (m && !W.matchMedia(m).matches)) return false;
    const all = [u.slice(i + 1), unquoted(u.slice(i + 1))]; if (!all.some((k) => byId(document, k) || allElements(document, (a) => is(a, 'a') && attr(a, 'name') === k, 'a').length)) return true; more(e).expected = true; return false;
  };
  return expects = allElements(document, isOne, 'link').length > 0;
};
const step = () => {
  if (leaving) return -1;
  if (sought !== null) seek();
  if (maySweep()) sweep();
  if (frozen) return -1;
  if (!calm && busyEnough()) { frozen = true; return finish(); }
  // When there is always a task, such as with messages that a page sends itself, a timer that is due has its turn after fifty of them.
  // So has one that is 100 ms late, and so have the pictures: tasks can be long, and a page that waits for the card waits for them too.
  if (!calm && (frames.size || timers.length)) {
    const t = now(); if (tasks.length) inRow++;
    if (frames.size && frameAt + LATE <= t && !endless() && !waitsForPart() && !(timers[0]?.at < frameAt)) { barren++; if (pictures++ === 0) animatedAt = native.now(); runFrame(); return 0; }
    if (timers.length && tasks.length && (inRow > 50 && timers[0].at <= t || timers[0].at + LATE <= t)) { inRow = 0; barren++; runTimer(timers[0]); return 0; }
  }
  if (tasks.length) {
    const f = tasks.shift(); tally.me = null; try { f(); } catch (e) { broken = f; report(e); broken = null; } if (!tasks.length) flush();
    // A page can wait for the graphics card with one message after the other, so that there is always a task.
    if (stage && native.now() - turnedAt > 1) turnStage();
    return 0;
  }
  const nap = turnStage(); if (tasks.length) return 0;
  if (calm) return -1;
  // An animation can ask the card something with every picture, so that there is always an answer on its way.
  if (nap && !endless()) return nap;
  const t = now(); if (seen !== tally.version || seenRequests !== requests) { if (seenRequests !== requests) pictures = 0; seen = tally.version; seenRequests = requests; seenAt = native.now(); if ((acted || textSize < 500) && !animates()) barren = 0; }
  const timer = timers[0];
  if (frames.size && frameAt <= t && !(endless() && (asksFirst = !asksFirst)) && !waitsForPart() && !(timer && timer.at < frameAt)) { barren++; if (pictures++ === 0) animatedAt = native.now(); runFrame(); return 0; }
  if (timer && timer.at <= t) { barren++; runTimer(timer); return 0; }
  if (lookAround()) return 0;
  lookAtText(); tryLoad(); if (clan !== null) for (const w of clan.all) if (w !== clan.main) w.tryLoad(); if (tasks.length) return 0;
  saveStores();
  // An animation without an end: when its pictures change nothing that can be read, the next one comes with the next timer that is waited for.
  if (barren >= 12 && frames.size && jumps && !questions) { const due = timers.find((t) => t.deep < 3 && !t.every && t.at - now() <= LONGEST_TIMER); if (due) frameAt = Math.max(frameAt, due.at); }
  // Workers have timers of their own. One that computes is waited for, but not for ever, and one that is only busy with messages not for long.
  const others = threads ? native.crewState() : null, theirs = others && others[1] >= 0 ? others[1] : Infinity, soon_ = !!others && others[2] >= 0 && others[2] - t <= LONGEST_TIMER;
  const mine = Math.min(timer?.at ?? Infinity, frames.size ? frameAt : Infinity), next = Math.min(mine, theirs), wait = next - t, busy = waitsFor();
  if (others && (others[0] > 0 || theirs <= t) && (questions > 0 || native.now() - begunAt < (others[3] > 0 ? 10000 : 2000) || native.now() - seenAt < 2000)) return Math.max(1, Math.min(mine - t, 250));
  if (!didLoad || busy) return Math.max(1, Math.min(wait, 250));
  // Never below 0 here: that means that there is nothing to wait for. A picture can be due already, when an animation without an end let this question go first.
  if (questions > 0) { if (next === Infinity) return owl.withCard ? 1000 : -1; if (jumps) { ahead_(wait); return 0; } return Math.max(wait, 0); }
  if (wait <= LONGEST_TIMER && (barren < 12 || soon_ || timers.some((t) => t.deep < 3 && !t.every && t.at - now() <= LONGEST_TIMER)) && jumped + wait <= MOST_AHEAD) { jumped += Math.max(wait, 1); if (theirs < mine) barren++; if (!jumps) return Math.max(wait, 1); ahead_(wait); return 0; }
  return finish();
};
const finish = () => {
  if (sought !== null) { const n = seekOn(); if (n >= 0) return n; }
  moreAsked(); given = null; endGauge();
  calm = wasCalm = true; if (crewed) native.crewStill(frozen ? 2 : 1); if (tally.loosened > 0) sweep(); let nodes = 0; for (let i = 1; i > 0; i = afterAt(i, 1)) nodes++;
  say({ do: 'calm', stats: { nodes, requests, errors: faults.length, first_errors: faults.slice(0, 5), ahead_ms: Math.round(skew), loaded_ms: Math.round(moments.load) } });
  return -1;
};
owl.step = () => (live ? live.step() : step());
/** A script of the agent that comes before those of the page. No policy holds it. */
let firstCode = '';
const runFirst = (code) => { try { native.run(code, 'owl:first', 1, document.o$base(), false); } catch (e) { report(e); } };
/** The task in which our own code failed because the page had changed the language: it has another turn. */
let broken = null;
{ const { heal } = owl; owl.heal = (from) => { heal(from); if (broken) { tasks.unshift(broken); broken = null; } }; }
owl.rejected = (promise, reason) => { later(() => { const e = trust(new PromiseRejectionEvent('unhandledrejection', { promise, reason, cancelable: true })); if (dispatch(G, e)) { if (live) live.fault(reason, document.o$live); let m; try { m = show(reason); } catch { m = 'something'; } log('uncaught', `a promise was refused: ${m}${reason?.stack ? '\n' + String(reason.stack).split('\n').slice(0, 5).join('\n') : ''}`); } }); };
/** Everything on the stack was ended with the script, ours too, and no `finally` has run: what was in the middle of its work goes on from here. */
const goesOn = () => {
  const next = rest; rest = null; currentScript = null; if (written && writer) builders.splice(floor, 0, writtenBy(writer, written)); written = ''; writing = fromFile = false; writer = null; floor = deepWrites = 0;
  if (telling) { telling = false; if (heard.size || signalled.size) tellSoon(); } if (next) { later(next); return; }
  for (const f of [...atWork, ...asked_]) later(f);
};
owl.stopped = () => { if (tasks.length > 10000) tasks.length = 0; faults.push('a script ran too long and was ended'); goesOn(); if (clan !== null) for (const w of clan.all) if (w !== clan.main) w.goesOn(); };
owl.open = (head, start, encoding, type) => {
  atBegin = Object.getOwnPropertyNames(W).length;
  origin0 = realNow() - native.now(); let text = null; const j = parseJson(head); agentName = j.agent; win.set(j.view); if (j.view?.language) speak(win.language = j.view.language); win.plain = j.view?.plain === true; if (win.touch) haveTouch(); owl.no3d = j.no_3d === true; firstCode = j.first ?? ''; if (j.live) { live = withLive(j.live); firstCode = live.binds.length || live.firsts.length ? 'live' : ''; later(firstLive); } else if (firstCode) later(() => runFirst(firstCode)); for (const x of j.refused ?? []) refused.add(x); jumps = j.jump !== false; document.o$since = sinceOf(j.head); if (j.meta) native.tLoud('meta'); for (const [t, r] of rulesIn(j.head)) addRules(document, t, r, true); cookies = j.cookies ?? ''; loadStores(j.store);
  document.o$url = places[0].url = j.url; document.o$set = encoding; document.o$referrer = j.referrer ?? ''; document.o$ready = 'loading'; W.origin = location.origin; const secure = /^https:/.test(j.url) || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname); define(W, 'isSecureContext', { get: () => secure, set: undefined, enumerable: true, configurable: true });
  const kind = lower(type).split(';')[0].trim(); wake(); acted = false;
  if (/^(text|application)\/xml$|\+xml$/.test(kind)) { document.o$html = false; document.o$kind = kind; try { parseXml(native.pageText(), document); } catch (e) { if (!e.xml) throw e; log('error', e.message); } for (const e of allElements(document, (e) => e.o$q === 'script' && (e.o$u === HTML || e.o$u === SVG))) { const x = more(e); x.started = false; x.parser = true; xmlScripts.push(e); } later(runXml); return; }
  if (kind && kind !== 'text/html' && !/^\s*<(!doctype|html)/i.test(start)) { document.o$kind = kind; text = `<html><head></head><body><pre>${quoteText(native.pageText())}</pre></body></html>`; }
  const b = new Builder(text, null, false, !win.plain, document, true, true); document.o$quirks = b.quirks; builders.push(b); later(goOn);
};

// ---- In a frame: see `kin.js`

if (kin) {
  /** The text of the frame becomes its document, with its scripts. */
  me.begin = (text) => { stopEval(); const b = new Builder(text, null, false, !win.plain, document, true, true); document.o$quirks = b.quirks; builders.push(b); later(goOn); };
  /** All of it is there already, and now scripts can come. */
  me.resume = () => { stopEval(); parsed = contentLoaded = didLoad = true; for (const e of allElements(document, (e) => hasAttr(e, 'id') || hasAttr(e, 'name'))) { if (attr(e, 'id')) nameThe(attr(e, 'id')); if (e.o$x) NAMED.in(e); } };
  me.runUrl = (url, done) => { if (tally.policed && refusesText(document, 'script-src-elem', url, null, true)) { later(done); return; } later(() => { let code = url.slice(11); try { code = decodeURIComponent(code); } catch { /* As it is. */ } try { const x = native.run(code, location.href, 1, document.o$base()); if (typeof x === 'string') kin.frames.goBox(kin.box, 'about:srcdoc', undefined, undefined, x); else done(); } catch (e) { report(e); done(); } }); };
  me.end = () => native.end(); shownWorld(me); kin.give(me); crossClasses();
}
