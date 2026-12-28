// ---- Frames: https://html.spec.whatwg.org/multipage/document-sequences.html
//
// The document of a frame of the same website is one more root in the tree of this page, so that scripts reach it as any other node. It costs
// what its nodes cost. The keeper alone decides which website a document is of, and gives none of another one: such a frame is `shut`. So is one
// whose `sandbox` makes it a website of its own. A page without frames has only the empty set below.

/**
 * `e`: the element. `up`: the frame around it, or null for the page. `doc`: what is in it now. `n`: its number at the keeper, 0 when the keeper
 * did not give its document. `flags`: what `sandbox` allows, or null. `view`: what scripts have as its window. `win`: what that stands for now.
 */
const boxes = kin ? kin.boxes : new Set();
const boxOf = (e) => e.o$x?.box ?? null;
/** The page or a frame that scripts can see: only there links lead somewhere, and frames begin. */
const hasWindow = (d) => d.o$view || d.o$box !== undefined;
/** Names and numbers of frames on the window. */
let numbered = 0;
/** What was on the window before a script of the page ran. All others are the page's own and not for its frames. */
let atBegin = 0;
const SET_NAMES = { gb18030: 'gb18030', big5: 'Big5', shift_jis: 'Shift_JIS', macintosh: 'macintosh', replacement: 'replacement' };
/** An encoding as `characterSet` writes it. */
const setName = (s) => SET_NAMES[s] ?? (/^(windows|x-)/.test(s) ? s : s.toUpperCase());
/** Whom a link, a form or `open` with this `target` means: a frame, or null for the page. */
const targetOf = (d, name) => {
  const own_ = d.o$box ?? null; if (name === null || name === undefined) { const b = allElements(d, (e) => is(e, 'base') && hasAttr(e, 'target'), 'base')[0]; name = b ? attr(b, 'target') : ''; }
  switch (lower(name)) { case '': case '_self': return own_; case '_parent': return own_?.up ?? null; case '_top': case '_blank': return null; }
  if (own_?.name === name) return own_; for (const b of boxes) if (b.name === name) return b; return null;
};
/** Whether a target that is no frame means a window of its own. */
const isNewWindow = (d, name) => { if (name === null || name === undefined) { const b = allElements(d, (e) => is(e, 'base') && hasAttr(e, 'target'), 'base')[0]; name = b ? attr(b, 'target') : ''; } return !['', '_self', '_parent', '_top'].includes(lower(name)) && name !== W.name; };
/** Leads the page or a frame to an address. A frame with `sandbox` leads the page only where that is allowed. `fresh`: it may be a window of its own. */
const leadTo = (d, name, url, post, how, fresh = false) => {
  const to = targetOf(d, name), own_ = d.o$box; if (to !== null) { goBox(to, url, post); return; }
  fresh &&= isNewWindow(d, name); if (own_?.flags && !own_.flags.has(fresh || lower(name ?? '') === '_blank' ? 'allow-popups' : 'allow-top-navigation')) { log('warn', `a frame may not lead the page to ${url.slice(0, 100)}`); return; }
  if (fresh) { if (kin) kin.newWindow(url); else newWindow(url); return; }
  if (kin) kin.goTop(url, post, how); else goTo(url, post, how);
};

define(W, 'length', { get: () => numbered || kin ? framesIn(document).length : 0, set(v) { define(W, 'length', { value: v, writable: true, enumerable: true, configurable: true }); }, enumerable: true, configurable: true });


/** The rest is read by JavaScriptCore when the first frame comes: a page without one does not pay for it. */
let dropBox, attrBox, goBox, stopBox, holdLoad, finishDoc, framesIn, boxNamed, viewOf, winOf;
let openBox = (e) => { if (!hasWindow(e.o$d)) return; ({ openBox, dropBox, attrBox, goBox, stopBox, holdLoad, finishDoc, framesIn, boxNamed, viewOf, winOf } = withFrames()); openBox(e); };
const withFrames = () => {
  const DEEPEST = 8, MOST = 50;
  /** Frames that wait because the page has as many as it may have. */
  const queued = new Set();
  const taken = () => { let n = 0; for (const b of boxes) if (b.n || b.asked) n++; return n; };
  const nextQueued = () => { for (const f of queued) { if (taken() >= MOST) return; queued.delete(f); f(); } };
  const isFrame = (e) => boxOf(e) !== null, FRAMES = withTags('iframe', 'frame');
  /** The frames of a document in its order, without those in shadow roots. */
  const framesIn = (d) => allElements(d, isFrame, FRAMES).map(boxOf);
  const plainUrl = (u) => u.replace(/#[^]*$/, '');
  const flagsFor = (e, up) => { const s = e.o$q === 'iframe' ? attr(e, 'sandbox') : null, mine = s === null ? null : new Set(words(lower(s))); return mine && up?.flags ? mine.intersection(up.flags) : mine ?? up?.flags ?? null; };

  const openBox = (e) => {
    const d = e.o$d, up = d.o$box ?? null; if (!hasWindow(d) || boxOf(e)) return;
    const box = { e, up, deep: up ? up.deep + 1 : 1, name: attr(e, 'name') ?? '', flags: flagsFor(e, up), doc: null, n: 0, shut: false, first: true, turn: 0, asked: 0, held: false, wait: 0, built: true, done: true, gone: false, win: null, view: null, world: null, refused: null };
    more(e).box = box; boxes.add(box); if (live) live.frame(box);
    setDoc(box, frameDoc(true, 'text/html', d.o$set, 'about:blank')); fillBlank(box.doc);
    if (up === null) nameFrames();
    if (box.name) nameBox(box);
    followBox(box, true);
  };
  const nameFrames = () => {
    let n = 0; for (const b of boxes) if (b.up === null) n++;
    for (; numbered < n; numbered++) { const i = numbered; define(W, i, { get: () => viewOf(framesIn(document)[i]) ?? undefined, enumerable: true, configurable: true }); }
    while (numbered > n) delete W[--numbered];
  };
  const nameBox = (box) => { if (box.up === null) { namesGiven.add(box.name); nameThe(box.name); } };
  const boxNamed = (d, k) => { for (const b of boxes) if (b.name === k && b.e.o$d === d) return framesIn(d).find((b) => b.name === k) ?? null; return null; };

  const frameDoc = (isHtml, kind, set, url) => { const d = makeDocument(isHtml, kind); d.o$set = set; d.o$url = url; d.o$ready = 'loading'; return d; };
  const fillBlank = (d) => { new Builder('', null, false, false, d, false, false).run(); d.o$quirks = true; d.o$ready = 'complete'; };
  /** Puts a document into the frame, instead of the one that was there. It knows its frame before anything is in it, because frames in it begin at once. */
  const setDoc = (box, d, head) => {
    const around_ = box.e.o$d, fresh = box.doc === null; if (head) for (const [t, r] of rulesIn(head)) addRules(d, t, r, true); else if (tally.policed) inheritRules(d, around_);
    if (box.doc !== null) { if (box.world || box.win) quit(box); if (box.world) endWorld(box); emptyDoc(box); if (box.n) say({ do: 'unframe', frame: box.n }); box.n = 0; }
    // The window stays with the first document that follows the empty one, with all that was set on it.
    if (box.win !== null && !box.first) box.win = null;
    box.doc = d; d.o$box = box; d.o$from = box.e.o$d.o$base(); box.wait = 0; box.shut = !!box.up?.shut || (box.flags !== null && !box.flags.has('allow-same-origin'));
    const at = box.e.o$d.o$url; d.o$referrer = /^https?:/.test(at) && d.o$url !== 'about:blank' ? plainUrl(at) : ''; if (live) live.went(box, d, fresh); touch();
  };
  /** The document is in no frame any more. Those in it end, and what the page knows of it is forgotten: one node or one window holds all of its world. */
  const emptyDoc = (box) => { for (const b of boxes) if (b.up === box) dropBox(b); box.doc.o$box = undefined; box.doc.o$left = true; tally.loosened += 64; if (tally.focus !== null && docOf(tally.focus) === box.doc) tally.focus = null; if (tally.focusIn === box.doc) tally.focusIn = null; if (tally.me === box.view) tally.me = null; };
  const dropBox = (box) => {
    if (!boxes.delete(box)) return;
    stopBox(box); if (box.world || box.win) quit(box); box.gone = true; if (live) live.gone(box); endWorld(box); emptyDoc(box); if (box.n) say({ do: 'unframe', frame: box.n }); box.n = 0; box.e.o$x.box = undefined;
    letLoad(box); if (box.up === null) { nameFrames(); if (box.name) forgetName(box.name); }
  };
  const stopBox = (box) => { box.turn++; if (queued.size) later(nextQueued); if (box.asked) { letGo(box.asked); box.asked = 0; } };

  /** What is around a frame does not have its `load` before the frame has. */
  const holdLoad = (box) => { if (box.held) return; box.held = true; if (box.up) box.up.wait++; else holding++; };
  const letLoad = (box) => {
    if (!box.held) return; box.held = false; const { up } = box; if (up === null) { holding--; later(tryLoad); return; }
    if (up.gone || up.wait === 0 || --up.wait > 0) return; const { doc } = up; later(() => { if (up.doc === doc) finishDoc(up); });
  };
  /** All of the document is there. */
  const finishDoc = (box) => {
    if (box.gone || box.wait > 0 || !box.built || box.done) return; const d = box.doc; box.done = true;
    if (d.o$ready !== 'complete') { d.o$ready = 'complete'; fire(d, 'readystatechange'); if (box.gone || box.doc !== d) return; }
    if (box.view && !box.shut) { fireAs(box.view, d, 'load'); if (box.gone || box.doc !== d) return; }
    fire(box.e, 'load'); if (live) live.state('load', d); if (box.done && !box.asked) letLoad(box);
  };
  /** Text becomes the document. */
  const quit = (box) => { fireAs(box.view, box.doc, 'pagehide', { persisted: false }, PageTransitionEvent); fireAs(box.view, box.doc, 'unload'); };
  const fillBox = (box, text, kind, set, url, n, head) => {
    const isHtml = !isXml(kind), d = frameDoc(isHtml, kind, set, url); setDoc(box, d, head); if (head) d.o$since = sinceOf(head); if (kind === 'text/html' && /content-security-policy/i.test(text)) native.tLoud('meta'); box.n = n; box.first = box.built = box.done = false; tally.loosened += text.length >>> 6;
    if (kind === 'text/html' && mayRun(box) && (firstCode || RUNS.test(text))) { const w = worldFor(box, false); if (w) { w.begin(text); return; } }
    if (kind === 'text/html') { const b = new Builder(text, null, false, false, d, false, true); d.o$quirks = b.quirks; b.run(); }
    else if (isHtml) { new Builder('<!DOCTYPE html><pre></pre>', null, false, false, d, false, false).run(); if (text) preInsert(makeText(d, text.replace(/\r\n?/g, '\n')), d.body.o$f, null); }
    else parseInto(d, text);
    flush(); if (box.gone || box.doc !== d) return;
    d.o$ready = 'interactive'; fire(d, 'readystatechange'); fire(d, 'DOMContentLoaded', { bubbles: true }); if (live) live.state('dom', d);
    box.built = true; later(() => { if (box.doc === d) finishDoc(box); });
  };
  /** Nothing of it may be seen here. Pages hear `load` all the same: whether something came is no secret of theirs. */
  const shutBox = (box, url) => { const d = frameDoc(true, 'text/html', 'UTF-8', url); setDoc(box, d); fillBlank(d); box.first = box.done = false; box.shut = box.built = true; finishDoc(box); };

  /** The encoding of a document: its first bytes, what the server says, what it says itself, and else that of what is around it. */
  const setIn = (b, kind, label, around) => {
    if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return 'utf-8'; if (b[0] === 0xfe && b[1] === 0xff) return 'utf-16be'; if (b[0] === 0xff && b[1] === 0xfe) return 'utf-16le';
    let set = native.encoding(label ?? ''); if (set) return set;
    if (isXml(kind)) { const e = native.encoding(/^\s*<\?xml[^>]*?\sencoding\s*=\s*["']([\w.:-]+)/.exec(binary(b.subarray(0, 1024)))?.[1] ?? ''); return !e || /^utf-16/.test(e) ? 'utf-8' : e; }
    if (kind === 'text/html' && (set = metaSet(b))) return set;
    around = lower(around); return /^utf-16/.test(around) ? 'utf-8' : around;
  };

  /** What the attributes of the element ask for. */
  const followBox = (box, first) => {
    const e = box.e; if (e.o$q === 'iframe' && hasAttr(e, 'srcdoc')) { goBox(box, 'about:srcdoc'); return; }
    const src = attr(e, 'src'), url = src ? join(src, e.o$d.o$base()) ?? 'about:blank' : 'about:blank';
    // A page in itself would never end.
    if (/^https?:/.test(url)) for (let d = e.o$d; ; d = d.o$box.e.o$d) { if (plainUrl(d.o$url) === plainUrl(url)) return; if (d.o$box === undefined) break; }
    if (first && /^about:blank($|[?#])/.test(url)) { box.doc.o$url = url; if (live) live.blank(box); fire(e, 'load'); return; }
    goBox(box, url);
  };
  /** The frame leads somewhere: by its own address, by a link or a form, or by a script. */
  const goBox = (box, url, post, how, text) => {
    if (box.gone) return; const d = box.doc, around = box.e.o$d.o$set;
    if (tally.policed) { const from = box.e.o$d; if (/^javascript:/i.test(url)) { if (refusesText(from, 'script-src-elem', url, null, true)) { later(() => fire(box.e, 'load')); return; } } else if (!/^about:/.test(url) && refuses(from, 'frame-src', url)) { stopBox(box); holdLoad(box); const { turn } = box; later(() => { if (box.turn === turn) shutBox(box, url); }); return; } }
    if (/^javascript:/i.test(url)) { const w = liven(box); if (w) { holdLoad(box); w.runUrl(url, () => { if (box.doc !== d || box.gone) return; fire(box.e, 'load'); letLoad(box); }); } return; }
    if (!post && how !== 'reload' && !box.asked && url.includes('#') && plainUrl(url) === plainUrl(d.o$url)) {
      const old = d.o$url; if (url === old) return; d.o$url = url; if (live) live.inside(d); touch(); later(() => { if (box.doc === d && box.view && !box.shut) fire(box.view, 'hashchange', { oldURL: old, newURL: url }, HashChangeEvent); }); return;
    }
    stopBox(box); holdLoad(box); const { turn } = box, inTurn = (f) => { later(() => { if (box.turn === turn) f(); }); };
    if (box.deep > DEEPEST) { say({ do: 'limit', kind: 'deep' }); log('warn', `a frame stays closed: more than ${DEEPEST} frames in each other`); inTurn(() => shutBox(box, url)); return; }
    if (/^about:srcdoc($|[?#])/.test(url)) { inTurn(() => { fillBox(box, text ?? attr(box.e, 'srcdoc') ?? '', 'text/html', around, url, 0); }); return; }
    if (/^about:blank($|[?#])/.test(url)) { inTurn(() => { fillBox(box, '', 'text/html', around, url, 0); }); return; }
    const near = /^blob:/.test(url) ? blobs.get(plainUrl(url)) : undefined;
    if (near !== undefined && !box.flags) { near.arrayBuffer().then((b) => { inTurn(() => { readBox(box, new Uint8Array(b), mimeOf(near.type) ?? { type: 'text/plain', charset: null }, url, 0); }); }); return; }
    // The keeper would say the same, and it is what decides: this only spares the way.
    if (!/^https?:/.test(url) || native.url(url)?.[10] !== location.origin || box.up?.shut || (post?.body?.byteLength ?? 0) > 33554432) { inTurn(() => shutBox(box, url)); return; }
    const ask = () => {
      if (box.turn !== turn) return; let over = box.up; while (over && !over.n) over = over.up;
      const id = box.asked = nextRequest();
      running.set(id, { begun: native.now(), url, brief: false, got: 0, done: (j, b) => {
        if (box.turn !== turn) { if (j.frame) say({ do: 'unframe', frame: j.frame }); return; } box.asked = 0;
        if (j.error !== undefined || j.closed || !j.frame) { shutBox(box, url); return; }
        const m = mimeOfAll((j.head ?? []).filter((h) => h[0] === 'content-type').map((h) => h[1]).join(',')) ?? { type: 'text/html', charset: null };
        staleCookies = true; readBox(box, new Uint8Array(b ?? 0), m, j.url.includes('#') || !url.includes('#') ? j.url : j.url + url.slice(url.indexOf('#')), j.frame, j.head ?? []);
      } });
      if (live) live.asks(box, url);
      say({ do: 'frame', id, in: over?.n ?? 0, url, method: post ? 'POST' : 'GET', kind: post?.kind, sandbox: box.flags ? [...box.flags].join(' ') : undefined }, post?.body);
    };
    // It is not what the page waits for then: a place may never come.
    if (!box.n && taken() >= MOST) { if (!queued.size) log('warn', `a page has at most ${MOST} frames with something in them: others wait`); queued.add(ask); letLoad(box); } else ask();
  };
  const readBox = (box, b, m, url, n, head) => { const set = setIn(b, m.type, m.charset, box.e.o$d.o$set); fillBox(box, textFrom(b, set), m.type, setName(set), url, n, head); };

  // ---- The window of a frame, as others see it
  //
  // Scripts keep it while the frame goes from one document to the next, so it is a stand-in. What it does not have itself, such as `Array`, it
  // takes from the page.

  const viewOf = (box) => box ? box.view ??= new Proxy({}, viewTraps(box)) : null;
  let givenNames = null;
  const isGiven = (k) => k in Object.prototype || (givenNames ??= new Set(Object.getOwnPropertyNames(W).filter((k) => !/^\d/.test(k)).slice(0, atBegin))).has(k);
  const winOf = (box) => {
    if (box.win !== null) return box.win;
    const w = box.win = Object.create(W), put = (k, get, set) => define(w, k, { get, set, enumerable: true, configurable: true }), at = bare(Location); define(at, 'o$box', { value: box });
    define(w, 'o$e', { value: null, writable: true, configurable: true });
    for (const k of ['window', 'self', 'frames']) put(k, () => viewOf(box));
    put('document', () => box.doc); put('location', () => at, (v) => { at.assign(v); }); put('parent', () => box.gone ? null : box.up ? viewOf(box.up) : W); put('top', () => box.gone ? null : W);
    put('frameElement', () => box.gone ? null : box.e); put('closed', () => box.gone); put('length', () => box.gone ? 0 : framesIn(box.doc).length); put('origin', () => location.origin);
    put('name', () => box.name, (v) => { box.name = str(v); }); put('status', () => box.status ?? '', (v) => { box.status = str(v); }); put('postMessage', () => (x, to, list) => { sendTo(box, x, to, list); });
    ['innerWidth', 'innerHeight'].forEach((k, i) => put(k, () => isMeasured(box.doc) ? windowSize(box.doc)[i] : i ? win.h : win.w));
    for (const [k, i] of [['scrollX', 0], ['pageXOffset', 0], ['scrollY', 1], ['pageYOffset', 1]]) put(k, () => { const e = rootOfScroll(box.doc); return e ? scrollOf(e)[i] : 0; });
    for (const k of ['scroll', 'scrollTo', 'scrollBy']) put(k, () => (...a) => { rootOfScroll(box.doc)?.[k](...a); });
    define(w, 'opener', { value: null, writable: true, enumerable: true, configurable: true });
    return w;
  };
  /** `postMessage` to a frame. One of another website is not there to hear it. */
  const sendTo = (box, x, to, list) => {
    const o = isObject(to) ? to : { targetOrigin: to, transfer: list }, where = o.targetOrigin ?? '/', m = pack(x, o.transfer);
    if (where !== '*' && where !== '/') { const u = native.url(str(where)); if (!u) fail('SyntaxError', `"${where}" is no address`); if (u[10] !== location.origin) return; }
    const source = tally.me ?? W; if (!box.shut) later(() => { if (!box.gone && !box.shut) (box.world?.deliver ?? deliver)(viewOf(box), m, { origin: location.origin, source }); });
  };
  /** What each window has of its own by the language: whoever asks for it wants the one of the frame. */
  const OWN = new Set('eval EvalError ReferenceError URIError Function Array Object String Number Boolean Symbol Promise Error TypeError RangeError SyntaxError RegExp Date Map Set WeakMap WeakSet ArrayBuffer Uint8Array Proxy Reflect JSON Math globalThis'.split(' '));
  const SHOWN_SHUT = new Set(['window', 'self', 'frames', 'parent', 'top', 'opener', 'closed', 'length', 'location', 'postMessage', 'focus', 'blur', 'close']);
  const viewTraps = (box) => {
    const no = (k) => fail('SecurityError', `a frame of another website does not show ${String(k)}`), odd = (k) => typeof k === 'symbol' || k.startsWith('o$');
    const find = (k) => {
      if (odd(k)) return undefined; if (/^(0|[1-9]\d*)$/.test(k)) return viewOf(framesIn(box.doc)[k]) ?? undefined;
      const b = boxNamed(box.doc, k); if (b) return viewOf(b); const e = byId(box.doc, k); return e ?? allElements(box.doc, (e) => attr(e, 'name') === k && is(e, 'embed', 'form', 'img', 'object'), withAttr('name'))[0];
    };
    return {
      get(_, k) {
        const w = winOf(box); if (own.call(w, k) && (!box.shut || odd(k) || SHOWN_SHUT.has(k))) return w[k];
        if (box.shut) return odd(k) || k === 'then' ? undefined : SHOWN_SHUT.has(k) ? () => {} : no(k);
        if (box.world !== null) return k in w ? w[k] : find(k);
        if ((OWN.has(k) || k === 'customElements' || (!odd(k) && /^[A-Z]/.test(k) && isGiven(k))) && liven(box)) return box.win[k];
        return odd(k) || isGiven(k) ? w[k] : find(k);
      },
      set(_, k, v) { if (box.shut && k !== 'location' && !odd(k)) no(k); return Reflect.set(winOf(box), k, v); },
      has(_, k) { return box.shut ? SHOWN_SHUT.has(k) : own.call(winOf(box), k) || (odd(k) ? k in W : (box.world !== null ? k in box.win : isGiven(k)) || find(k) !== undefined); },
      deleteProperty(_, k) { if (box.shut) no(k); return delete winOf(box)[k]; },
      defineProperty(_, k, d) { if (box.shut) no(k); define(winOf(box), k, { ...d, configurable: true }); return true; },
      getOwnPropertyDescriptor(_, k) {
        if (box.shut) return SHOWN_SHUT.has(k) || odd(k) ? undefined : no(k);
        const d = Object.getOwnPropertyDescriptor(winOf(box), k) ?? (!odd(k) && box.world === null && isGiven(k) ? Object.getOwnPropertyDescriptor(W, k) : undefined); if (d) { d.configurable = true; return d; }
        const v = find(k); return v === undefined ? undefined : { value: v, writable: true, configurable: true };
      },
      ownKeys() { return box.shut ? [] : Object.keys(framesIn(box.doc)).concat(Reflect.ownKeys(winOf(box)).filter((k) => !odd(k))); },
      getPrototypeOf() { return box.shut ? null : box.world !== null ? box.win.Window.prototype : Window.prototype; }, setPrototypeOf() { return false; }, preventExtensions() { return false; },
    };
  };
  const attrBox = (b, k, old, v) => {
    const e = b.e;
    if (k === 'name') { b.name = v ?? ''; if (b.name) nameBox(b); if (old && b.up === null) forgetName(old); } else if (k === 'sandbox') b.flags = flagsFor(e, b.up);
    else if (k === 'srcdoc' || (k === 'src' && v !== null && !(e.o$q === 'iframe' && hasAttr(e, 'srcdoc')))) followBox(b, false);
  };
  return { openBox, dropBox, attrBox, goBox, stopBox, holdLoad, finishDoc, framesIn, boxNamed, viewOf, winOf };
};

for (const C of [W.HTMLIFrameElement, W.HTMLFrameElement]) {
  define(C.prototype, 'contentDocument', { get() { const b = boxOf(this); return b && !b.shut ? b.doc : null; }, enumerable: true, configurable: true });
  define(C.prototype, 'contentWindow', { get() { const b = boxOf(this); return b && viewOf(b); }, enumerable: true, configurable: true });
  C.prototype.o$hook = {
    in(e) { NAMED.in(e); openBox(e); }, out(e, d) { const b = boxOf(e); if (b) dropBox(b); NAMED.out(e, d); },
    attr(e, k, old, v) { NAMED.attr(e, k, old); const b = boxOf(e); if (b) attrBox(b, k, old, v); },
  };
}
define(W.HTMLIFrameElement.prototype, 'getSVGDocument', { value() { const d = this.contentDocument; return d?.o$kind === 'image/svg+xml' ? d : null; }, writable: true, enumerable: true, configurable: true });
if (kin) ({ openBox, dropBox, attrBox, goBox, stopBox, holdLoad, finishDoc, framesIn, boxNamed, viewOf, winOf } = kin.frames);
