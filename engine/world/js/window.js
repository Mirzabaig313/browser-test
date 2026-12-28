// ---- Where the page is

/** The page leads elsewhere. It does nothing more. */
let leaving = false;
const placeOf = () => native.url(document.o$url);
/** The document whose place a `Location` is: that of the page, or of a frame. */
const placed = (l) => { const b = l.o$box; if (b === undefined) return document; if (b.shut) fail('SecurityError', 'a frame of another website does not show where it is'); return b.doc; };
const lead = (l, u, how) => { if (l.o$box === undefined) goTo(u, undefined, how); else goBox(l.o$box, u, undefined, how); };
const setPlace = (url) => { document.o$url = url; touch(); if (live) live.inside(document); if (!kin) say({ do: 'place', url }); };
/** Follows an address: inside of the page, a script, or away. */
const goTo = (url, post, how) => {
  if (kin) { goBox(kin.box, url, post, how); return; }
  if (leaving) return;
  if (/^javascript:/i.test(url)) { if (win.plain) return; if (tally.policed && refusesText(document, 'script-src-elem', url, null, true)) return; later(() => { let code = url.slice(11); try { code = decodeURIComponent(code); } catch { /* As it is. */ } try { native.run(code, location.href, 1, document.o$base()); } catch (e) { report(e); } }); return; }
  const old = document.o$url, plain = (u) => u.replace(/#.*$/, '');
  if (!post && how !== 'reload' && url.includes('#') && plain(url) === plain(old)) {
    if (url !== old || how === 'replace') { if (how === 'replace') places[spot] = { url, state: null }; else { places.length = ++spot; places.push({ url, state: null }); } setPlace(url); later(() => { fire(W, 'popstate', { state: null }, PopStateEvent); if (url !== old) fire(W, 'hashchange', { oldURL: old, newURL: url }, HashChangeEvent); }); }
    return;
  }
  if (!/^https?:/i.test(url)) { log('info', `the engine does not open ${url.slice(0, 100)}`); return; }
  fire(W, 'beforeunload', { cancelable: true }, W.BeforeUnloadEvent); fireAs(W, document, 'pagehide', { persisted: false }, PageTransitionEvent); fireAs(W, document, 'unload'); saveStores();
  leaving = true; say({ do: 'move', url, kind: post?.kind }, post?.body);
};
/** A link with `download`: what is there is kept as a file, and the page stays. False: it is a place to go to, as for every address of another website. */
const keepFile = (d, url, name) => {
  const near = /^(blob|data):/i.test(url); if (!near && (!/^https?:/i.test(url) || native.url(url)?.[10] !== native.url(d.o$base())?.[10] || native.url(url)?.[10] !== location.origin)) return false;
  if (d.o$box?.flags && !d.o$box.flags.has('allow-downloads')) { log('warn', `a frame may not have files kept: ${url.slice(0, 100)}`); return true; }
  if (!near) { say({ do: 'file', url, name }); return true; }
  const j = nearby(url, 'file'); if (!j || j.error !== undefined) { log('warn', `the file ${name || 'without a name'} could not be kept: ${j?.error ?? 'nothing is there'}`); return true; }
  if (j.body.byteLength > 3e7) { log('warn', `the file ${name || 'without a name'} is too large to be kept: over 30 MB`); return true; }
  say({ do: 'file', url: url.slice(0, 200), name, type: j.head.find((h) => lower(h[0]) === 'content-type')?.[1] ?? '' }, new Uint8Array(j.body)); return true;
};
/** A window of its own, which the keeper opens as a tab. As in a browser, only what a person did leads to one: here the agent, once for each time it acts. */
const newWindow = (url) => {
  if (live && /^about:blank$/i.test(url)) { live.window(url); return; }
  if (/^javascript:/i.test(url) && tally.policed && refusesText(document, 'script-src-elem', url, null, true)) return;
  if (!/^https?:/i.test(url)) { log('info', `the engine does not open ${url.slice(0, 100)}`); return; }
  if (live) { live.window(url); return; }
  if (!mayOpen()) { log('warn', `the page wanted to open a window by itself, which is not done: ${url.slice(0, 200)}`); return; }
  say({ do: 'move', url, new: true });
};
class Location {
  constructor() { illegal(); }
  get href() { return placed(this).o$url; } set href(v) { this.assign(v); }
  get origin() { const d = placed(this); return native.url(d === document ? d.o$url : d.o$base())?.[10] ?? 'null'; } get ancestorOrigins() { return []; }
  assign(v) { need(arguments, 1, 'assign'); const u = join(usv(v), document.o$base()); if (!u) fail('SyntaxError', `"${v}" is no address`); lead(this, u); }
  replace(v) { need(arguments, 1, 'replace'); const u = join(usv(v), document.o$base()); if (!u) fail('SyntaxError', `"${v}" is no address`); lead(this, u, 'replace'); }
  reload() { lead(this, placed(this).o$url.replace(/#.*$/, ''), 'reload'); }
  toString() { return placed(this).o$url; }
}
['protocol', 'username', 'password', 'host', 'hostname', 'port', 'pathname', 'search', 'hash'].forEach((k, i) => { if (k !== 'username' && k !== 'password') define(Location.prototype, k, { get() { return native.url(placed(this).o$url)?.[i + 1] ?? ''; }, set(v) { v = str(v); const old = placed(this).o$url, u = native.urlSet(old, k, v)[0]; if (k === 'hash' && u === old) return; lead(this, u); }, enumerable: true, configurable: true }); });
expose(Location);
const location = bare(Location); if (kin) define(location, 'o$box', { value: kin.box });

const places = [{ url: '', state: null }]; let spot = 0;
class History {
  constructor() { illegal(); }
  get length() { return places.length; } get state() { return places[spot].state; } get scrollRestoration() { return this.o$r ?? 'auto'; } set scrollRestoration(v) { if (v === 'auto' || v === 'manual') this.o$r = v; }
  o$put(state, url, add) {
    let u = document.o$url; if (url !== undefined && url !== null && str(url) !== '') { u = join(usv(url), document.o$base()); const a = u && native.url(u), b = placeOf(); if (!a || a[10] !== b[10] || a[1] !== b[1] || (a[10] === 'null' && a[7] !== b[7])) fail('SecurityError', `the page cannot call itself ${url}`); }
    const s = cloneOf(state, new Map()); if (add) { places.length = ++spot; places.push({ url: u, state: s }); } else places[spot] = { url: u, state: s }; if (u !== document.o$url) setPlace(u);
  }
  pushState(s, _, url) { need(arguments, 2, 'pushState'); this.o$put(s, url, true); } replaceState(s, _, url) { need(arguments, 2, 'replaceState'); this.o$put(s, url, false); }
  go(n = 0) { n = Math.trunc(+n) || 0; if (n === 0) { location.reload(); return; } later(() => { const to = spot + n; if (!places[to]) return; const old = document.o$url; spot = to; const { url, state } = places[to]; if (url !== old) setPlace(url); fire(G, 'popstate', { state }, PopStateEvent); if (url !== old && url.replace(/#.*$/, '') === old.replace(/#.*$/, '')) fire(G, 'hashchange', { oldURL: old, newURL: url }, HashChangeEvent); }); }
  back() { this.go(-1); } forward() { this.go(1); }
}
expose(History);
const history = bare(History);

// ---- What the page may keep

class Storage {
  constructor() { illegal(); }
  get length() { return this.o$m.size; } key(i) { need(arguments, 1, 'key'); return [...this.o$m.keys()][u32(i)] ?? null; } getItem(k) { need(arguments, 1, 'getItem'); return this.o$m.get(str(k)) ?? null; }
  setItem(k, v) { need(arguments, 2, 'setItem'); k = str(k); v = str(v); const old = this.o$m.get(k); if (old === v) return; const size = this.o$size + v.length - (old?.length ?? -k.length); if (size > 5000000) fail('QuotaExceededError', 'at most 5 million letters'); this.o$size = size; this.o$m.set(k, v); storeChanged = true; }
  removeItem(k) { need(arguments, 1, 'removeItem'); k = str(k); const old = this.o$m.get(k); if (old === undefined) return; this.o$size -= k.length + old.length; this.o$m.delete(k); storeChanged = true; } clear() { if (this.o$m.size) storeChanged = true; this.o$m.clear(); this.o$size = 0; }
}
expose(Storage);
let storeChanged = false;
const makeStore = () => { const s = bare(Storage); s.o$m = new Map(); s.o$size = 0; return [s, new Proxy(s, {
  get: (t, k) => typeof k !== 'string' || k in t ? (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) : t.o$m.get(k), set: (t, k, v) => { if (typeof k === 'string') t.setItem(k, v); return true; }, has: (t, k) => k in t || t.o$m.has(k), deleteProperty: (t, k) => { if (typeof k === 'string') t.removeItem(k); return true; },
  ownKeys: (t) => [...t.o$m.keys()], getOwnPropertyDescriptor: (t, k) => typeof k === 'string' && t.o$m.has(k) ? { value: t.o$m.get(k), writable: true, enumerable: true, configurable: true } : undefined, defineProperty: (t, k, d) => { t.setItem(k, d.value); return true; },
})]; };
const [localData, localStorage] = kin ? kin.local : makeStore(), [sessionData, sessionStorage] = kin ? kin.session : makeStore();
const saveStores = () => { if (storeChanged) { storeChanged = false; say({ do: 'store', data: stringify({ l: [...localData.o$m], s: [...sessionData.o$m] }) }); } };
const loadStores = (s) => { if (!s) return; const d = parseJson(s); for (const [to, from] of [[localData, d.l], [sessionData, d.s]]) for (const [k, v] of from) { to.o$m.set(k, v); to.o$size += k.length + v.length; } };

// ---- Who this is. Honest: a page that asks is told, and what is not there is missing.

/** Is there a network? When did a script outside last ask as if by hand? */
let onLine = true, handAt = -Infinity;
class UserActivation { constructor() { illegal(); } get isActive() { return handAt > native.now() - 5000 || acted && native.now() - actedAt < 5000; } get hasBeenActive() { return acted || handAt > 0; } }
expose(UserActivation);
/** Nobody is there who could allow something. */
class PermissionStatus extends EventTarget { constructor() { illegal(); } get name() { return this.o$n; } get state() { return 'denied'; } }
expose(PermissionStatus); handlers(PermissionStatus.prototype, ['change']);
class Permissions {
  constructor() { illegal(); }
  query(d) { if (!isObject(d) || d.name === undefined) return Promise.reject(new TypeError("Failed to execute 'query' on 'Permissions': a name is needed")); const p = bare(PermissionStatus); p.o$e = null; p.o$n = str(d.name); return Promise.resolve(p); }
}
expose(Permissions);
class Navigator {
  constructor() { illegal(); }
  get userAgent() { return agentName; } get appCodeName() { return 'Mozilla'; } get appName() { return 'Netscape'; } get appVersion() { return agentName; } get product() { return 'Gecko'; } get productSub() { return '20030107'; } get vendor() { return ''; } get vendorSub() { return ''; } get platform() { return ''; }
  get language() { return languages[0]; } get languages() { return languages; } get onLine() { return onLine; } get cookieEnabled() { return true; } get hardwareConcurrency() { return 1; } get maxTouchPoints() { return win.touch ? 5 : 0; } get webdriver() { return true; } get pdfViewerEnabled() { return false; } get doNotTrack() { return null; } get plugins() { return none; } get mimeTypes() { return none; }
  javaEnabled() { return false; }
  get permissions() { return this.o$may ??= bare(Permissions); }
  get userActivation() { return this.o$active ??= Object.create(UserActivation.prototype); }
  // No gamepad is there, and none can come.
  getGamepads() { return []; }
  sendBeacon(url, data) { need(arguments, 1, 'sendBeacon'); const u = join(usv(url), document.o$base()); if (!u || !/^https?:/.test(u)) throw new TypeError(`"${url}" is no address`); const b = data === undefined || data === null ? null : bodyFrom(data); const id = send({ url: u, method: 'POST', mode: 'no-cors', keep: true, credentials: 'include', head: b?.type ? [['content-type', b.type]] : [] }, b?.bytes, () => {}); running.get(id).aside = true; return true; }
}
let agentName = kin ? kin.agentName : ''; let languages = Object.freeze(['en']); const none = Object.freeze([]);
expose(Navigator);
const navigator = bare(Navigator);
/** The page is read in this language: what formats for people takes it when a script names none. */
const speak = (l) => {
  languages = Object.freeze([l]); const has = (a, i) => { const b = [...a]; if (b[i] === undefined) b[i] = l; return b; }, put = (o, k, value) => define(o, k, { value, writable: true, enumerable: false, configurable: true });
  for (const k of ['Collator', 'DateTimeFormat', 'DisplayNames', 'DurationFormat', 'ListFormat', 'NumberFormat', 'PluralRules', 'RelativeTimeFormat', 'Segmenter']) {
    const C = Intl[k]; if (!C) continue; const P = new Proxy(C, { construct: (t, a, n) => Reflect.construct(t, has(a, 0), n === P ? t : n), apply: (t, that, a) => Reflect.apply(t, that, has(a, 0)) }); put(Intl, k, P); put(C.prototype, 'constructor', P);
  }
  for (const [o, i, names] of [[Date.prototype, 0, ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString']], [Number.prototype, 0, ['toLocaleString']], [BigInt.prototype, 0, ['toLocaleString']], [String.prototype, 0, ['toLocaleUpperCase', 'toLocaleLowerCase']], [String.prototype, 1, ['localeCompare']]]) {
    for (const k of names) { const f = o[k]; put(o, k, { [k](...a) { return Reflect.apply(f, this, has(a, i)); } }[k]); }
  }
};
if (kin && win.language) speak(win.language);
const screen = bare(expose(class Screen { constructor() { illegal(); } get width() { return win.w0; } get height() { return win.h0; } get availWidth() { return win.w0; } get availHeight() { return win.h0; } get availTop() { return 0; } get availLeft() { return 0; } get colorDepth() { return 24; } get pixelDepth() { return 24; } get orientation() { return { type: win.h0 > win.w0 ? 'portrait-primary' : 'landscape-primary', angle: 0, addEventListener() {}, removeEventListener() {} }; } }, 'Screen'));

// ---- What can be seen. Without a layout, all that is not hidden counts as in sight, so that pages load what they would load when read.

// Links are the exception: nothing comes into a link when it is seen, but pages fetch what lies behind it if it is on the same website. So only such links count that are
// likely on the first screen: those before the first 2000 letters of the text are over. A short text takes as much room as 40 letters.

const seeing = new Set();
let lookedAt = -1;
let firstLinks = null, firstAt = -1;
const isFarLink = (e) => {
  if (!is(e, 'a', 'area')) return false;
  if (firstAt !== tally.version) {
    firstAt = tally.version; firstLinks = new Set(); let letters = 0;
    for (let n = document.body; n && letters < 2000;) {
      if (n.o$t === 3) { const l = n.o$s.trim().length; if (l) letters += Math.max(l, 40); } else if (is(n, 'a', 'area')) firstLinks.add(n);
      n = n.o$t === 1 && (is(n, 'script', 'style', 'template', 'svg') || (is(n, 'noscript') && !win.plain)) ? past(n, document) : after(n, document);
    }
  }
  return !firstLinks.has(e) && rootOf(e) === document && (join(attr(e, 'href') ?? '', document.o$base()) ?? '').startsWith(location.origin + '/');
};
class IntersectionObserver {
  constructor(f, o) { need(arguments, 1, 'IntersectionObserver'); this.o$f = callable(f, 'the first argument'); const t = [o?.threshold ?? 0].flat().map(Number); if (t.some((x) => !(x >= 0 && x <= 1))) throw new RangeError('threshold lies between 0 and 1'); this.o$t = t.sort((a, b) => a - b); this.o$m = str(o?.rootMargin ?? '0px 0px 0px 0px'); this.o$root = o?.root ?? null; this.o$on = new Map(); this.o$list = []; }
  get root() { return this.o$root; } get rootMargin() { return this.o$m; } get thresholds() { return this.o$t; }
  observe(e) { if (!(e instanceof Element)) throw new TypeError('no Element'); if (this.o$on.has(e)) return; this.o$on.set(e, null); seeing.add(this); lookedAt = -1; } unobserve(e) { this.o$on.delete(e); if (!this.o$on.size) seeing.delete(this); } disconnect() { this.o$on.clear(); this.o$list = []; seeing.delete(this); } takeRecords() { const l = this.o$list; this.o$list = []; return l; }
  /** For a script that uses the page as a browser an element is seen when it is, not when a reader might want what is in it. */
  o$see() {
    const top = this.o$root instanceof Element ? frameOf(this.o$root) : new DOMRect(0, 0, ...windowSize(document)), m = this.o$m.trim().split(/\s+/).map((x, i) => { const n = parseFloat(x) || 0; return x.endsWith('%') ? n * (i % 2 ? top.width : top.height) / 100 : n; }), [a, b = a, c = a, d = b] = m;
    const root = new DOMRect(top.x - d, top.y - a, top.width + b + d, top.height + a + c);
    for (const [e, old] of this.o$on) {
      const r = frameOf(e); let [x0, y0, x1, y1] = [r.left, r.top, r.right, r.bottom], here = e.o$c && isLaid(e);
      const cut = (q) => { x0 = Math.max(x0, q.left); y0 = Math.max(y0, q.top); x1 = Math.min(x1, q.right); y1 = Math.min(y1, q.bottom); };
      for (let p = holderOf(e); here && p && p.o$t === 1 && p !== this.o$root && p !== document.documentElement && p !== document.body; p = holderOf(p)) if ((styleNow(p, 'overflow-x') || 'visible') !== 'visible' || (styleNow(p, 'overflow-y') || 'visible') !== 'visible') cut(frameOf(p));
      cut(root); here &&= x1 >= x0 && y1 >= y0; const all = r.width * r.height, part = !here ? 0 : all > 0 ? Math.min(1, (x1 - x0) * (y1 - y0) / all) : 1, step = here ? 1 + this.o$t.filter((t) => t > 0 && part >= t).length : 0, on = here && (this.o$t[0] === 0 || part >= this.o$t[0]);
      const said = on ? step : 0; if (old === said) continue; this.o$on.set(e, said); const x = bare(IntersectionObserverEntry);
      x.o$r = { time: now(), target: e, isIntersecting: on, isVisible: false, intersectionRatio: part, boundingClientRect: r, intersectionRect: here ? new DOMRect(x0, y0, x1 - x0, y1 - y0) : new DOMRect(), rootBounds: root }; this.o$list.push(x);
    }
  }
  o$look() { if (document.o$live !== undefined && isMeasured()) { this.o$see(); return; } for (const [e, old] of this.o$on) { const [w, h] = box(e), far = isFarLink(e), on = w > 0 && h > 0 && !far; if (old === on) continue; this.o$on.set(e, on); const r = new DOMRect(0, far ? 2 * win.h : 0, w, h), x = bare(IntersectionObserverEntry); x.o$r = { time: now(), target: e, isIntersecting: on, isVisible: false, intersectionRatio: on ? 1 : 0, boundingClientRect: r, intersectionRect: on ? r : new DOMRect(), rootBounds: this.o$root ? null : new DOMRect(0, 0, win.w, win.h) }; this.o$list.push(x); } }
}
class ResizeObserver {
  constructor(f) { need(arguments, 1, 'ResizeObserver'); this.o$f = callable(f, 'the first argument'); this.o$on = new Map(); this.o$list = []; }
  observe(e) { if (!(e instanceof Element)) throw new TypeError('no Element'); this.o$on.set(e, '0x0'); seeing.add(this); lookedAt = -1; } unobserve(e) { this.o$on.delete(e); if (!this.o$on.size) seeing.delete(this); } disconnect() { this.o$on.clear(); this.o$list = []; seeing.delete(this); } takeRecords() { return []; }
  o$look() { for (const [e, old] of this.o$on) { const [w, h] = seenBox(e), k = `${w}x${h}`; if (k === old) continue; this.o$on.set(e, k); const x = bare(ResizeObserverEntry); x.o$r = resized(e); this.o$list.push(x); } }
}
class IntersectionObserverEntry { constructor() { illegal(); } } class ResizeObserverEntry { constructor() { illegal(); } }
for (const [C, all] of [[IntersectionObserverEntry, 'time target isIntersecting isVisible intersectionRatio boundingClientRect intersectionRect rootBounds'], [ResizeObserverEntry, 'target contentRect borderBoxSize contentBoxSize devicePixelContentBoxSize']]) { for (const k of all.split(' ')) define(C.prototype, k, { get() { return this.o$r[k]; }, enumerable: true, configurable: true }); expose(C); }
expose(IntersectionObserver); expose(ResizeObserver);
/** Tells the observers what changed since the last time. */
const lookAround = () => { if (!seeing.size || (lookedAt === tally.version && lookedStyle === tally.style)) return false; lookedAt = tally.version; lookedStyle = tally.style; let any = false; for (const o of [...seeing]) { o.o$look(); if (o.o$list.length) { any = true; const l = o.o$list; o.o$list = []; later(() => guard(o.o$f, o, l, o)); } } return any; };
let lookedStyle = -1;

// ---- The window

const document = kin ? kin.doc : makeDocument(true, 'text/html'); document.o$view = true;
if (kin) { setProto(document, (document.o$html ? HTMLDocument : XMLDocument).prototype); document.o$kin = me; define(W, 'o$kin', { value: me }); }
class Window extends EventTarget { constructor() { illegal(); } }
/**
 * Elements with an id are also names in scripts. The prototype of the global object is that of all objects, and JavaScriptCore lets nobody
 * change this, so each name lies on the window itself, made when its first element comes and gone when a script takes the name.
 */
const usedNames = new Set();
const namedInWindow = (k) => { const f = numbered > 0 && boxNamed(document, k); if (f) return viewOf(f); const e = byId(document, k); return e ?? allElements(document, (e) => attr(e, 'name') === k && is(e, 'embed', 'form', 'img', 'object'), withAttr('name'))[0]; };
nameThe = (k) => { if (k === '' || k in W) return; usedNames.add(k); define(W, k, { get: () => namedInWindow(k), set(v) { usedNames.delete(k); define(W, k, { value: v, writable: true, enumerable: true, configurable: true }); }, configurable: true }); };
forgetName = (k) => { if (usedNames.has(k) && !(namesGiven.has(k) && namedInWindow(k))) { usedNames.delete(k); const d = Object.getOwnPropertyDescriptor(W, k); if (d?.get) delete W[k]; } };
expose(Window);
for (const C of [Window, EventTarget]) define(C, Symbol.hasInstance, { value(x) { return (this === C && (x === W || x === G || (clan !== null && clan.all.some((w) => w.G === x)))) || Function.prototype[Symbol.hasInstance].call(this, x); } });
define(W, 'constructor', { value: Window, writable: true, configurable: true });
for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) define(W, k, { value: EventTarget.prototype[k], writable: true, enumerable: true, configurable: true });
define(W, 'o$e', { value: null, writable: true });
handlers(W, [...HANDLERS, ...OF_WINDOW]);
/** Pages ask for `ontouchstart` to find out whether there is a finger. */
const haveTouch = () => { if (!('ontouchstart' in W)) for (const P of [W, Document.prototype, HTMLElement.prototype, W.SVGElement.prototype]) handlers(P, ['touchstart', 'touchmove', 'touchend', 'touchcancel']); };
if (kin && win.touch) haveTouch();
const fixed = (k, v) => define(W, k, { value: v, enumerable: true, configurable: k !== 'window' && k !== 'document' });
fixed('window', G); fixed('document', document);
define(W, 'location', { get: () => location, set: (v) => location.assign(v), enumerable: true });
define(W, 'top', { get: kin ? () => kin.box.gone ? null : kin.top : () => W, enumerable: true }); define(W, 'event', { get: () => current, set(v) { define(W, 'event', { value: v, writable: true, configurable: true }); }, enumerable: true, configurable: true });
/** Things that pages may write over. */
const loose = (all) => { for (const k of Object.keys(all)) define(W, k, { value: all[k], writable: true, enumerable: true, configurable: true }); };
/** What only the browser says: `var history = []` changes nothing, as in all browsers. */
const told_ = (all) => { for (const k of Object.keys(all)) define(W, k, { get: () => all[k], set: undefined, enumerable: true, configurable: true }); };
/** The part of the page that is seen. Nobody makes it larger with two fingers. */
class VisualViewport extends EventTarget {
  constructor() { illegal(); }
  get offsetLeft() { return 0; } get offsetTop() { return 0; } get pageLeft() { return W.scrollX; } get pageTop() { return W.scrollY; } get width() { return document.documentElement?.clientWidth || W.innerWidth; } get height() { return document.documentElement?.clientHeight || W.innerHeight; } get scale() { return 1; }
}
expose(VisualViewport); handlers(VisualViewport.prototype, ['resize', 'scroll', 'scrollend']);
const visualViewport = bare(VisualViewport); visualViewport.o$e = null;
/** Nobody would see a note, so none may be shown. */
class Notification extends EventTarget {
  constructor(title) { super(); need(arguments, 1, 'Notification'); this.title = str(title); later(() => fire(this, 'error')); }
  static get permission() { return 'denied'; } static get maxActions() { return 0; } static requestPermission(f) { if (typeof f === 'function') later(() => f('denied')); return Promise.resolve('denied'); }
  close() {}
}
expose(Notification); handlers(Notification.prototype, ['click', 'show', 'error', 'close']);
told_({ visualViewport, frameElement: null, closed: false, history, navigator, crypto, localStorage, sessionStorage, customElements: customRegistry, isSecureContext: false, crossOriginIsolated: false, originAgentCluster: false });
/** These two turn everything into text, also what `var name = 5` gives them. */
for (const k of ['name', 'status']) { let text = ''; define(W, k, { get: () => text, set(v) { text = str(v); }, enumerable: true, configurable: true }); }
loose({
  self: G, frames: G, parent: W, opener: null, screen, performance, CSS, matchMedia, getComputedStyle, clientInformation: navigator, origin: '',
 screenX: 0, screenY: 0, screenLeft: 0, screenTop: 0,
  setTimeout, setInterval, clearTimeout, clearInterval, requestAnimationFrame, cancelAnimationFrame, requestIdleCallback, cancelIdleCallback, queueMicrotask, structuredClone, fetch, atob, btoa, reportError(e) { need(arguments, 1, 'reportError'); report(e); },
  // Nobody is asked, and no second window opens.
  scroll(...a) { rootOfScroll()?.scrollTo(...a); }, scrollTo(...a) { rootOfScroll()?.scrollTo(...a); }, scrollBy(...a) { rootOfScroll()?.scrollBy(...a); }, focus() {}, blur() {}, stop() { haltAll(); }, close() {}, print() {}, moveTo() {}, moveBy() {}, resizeTo() {}, resizeBy() {}, captureEvents() {}, releaseEvents() {},
  alert(s) { askAgent('alert', s === undefined ? '' : str(s)); }, confirm(s) { const a = askAgent('confirm', s === undefined ? '' : str(s)); return a !== null && lower(strip(a)) !== 'no'; }, prompt(s, usual) { return askAgent('prompt', s === undefined ? '' : str(s), usual === undefined ? '' : str(usual)); }, find() { return false; }, getSelection() { return selection; },
  open(url, name) { const to = numbered > 0 && name !== undefined ? targetOf(document, str(name)) : null; if (url === undefined || str(url) === '') { if (to) return viewOf(to); if (live) newWindow('about:blank'); return null; } const u = join(usv(url), document.o$base()); if (!u) fail('SyntaxError', `"${url}" is no address`); if (to) { goBox(to, u); return viewOf(to); } later(() => leadTo(document, name === undefined ? '_blank' : str(name) || '_blank', u, undefined, undefined, true)); return null; },
  postMessage(x, to, list) { need(arguments, 1, 'postMessage'); const o = isObject(to) ? to : { targetOrigin: to, transfer: list }, where = o.targetOrigin ?? '/'; const m = pack(x, o.transfer); if (where !== '*' && where !== '/') { const u = native.url(str(where)); if (!u) fail('SyntaxError', `"${where}" is no address`); if (u[10] !== location.origin) return; } const source = tally.me ?? (kin ? kin.top : W); later(() => deliver(G, m, { origin: location.origin, source })); },
});
for (const [k, i] of [['scrollX', 0], ['pageXOffset', 0], ['scrollY', 1], ['pageYOffset', 1]]) define(W, k, { get: () => { const e = rootOfScroll(); return e ? scrollOf(e)[i] : 0; }, set(v) { define(W, k, { value: v, writable: true, enumerable: true, configurable: true }); }, enumerable: true, configurable: true });
/** The window of a frame is as large as the frame. */
for (const [k, f] of Object.entries({ innerWidth: () => kin && isMeasured() ? windowSize(document)[0] : win.w, innerHeight: () => kin && isMeasured() ? windowSize(document)[1] : win.h, outerWidth: () => win.w0, outerHeight: () => win.h0, devicePixelRatio: () => win.scale })) define(W, k, { get: f, set(v) { define(W, k, { value: v, writable: true, enumerable: true, configurable: true }); }, enumerable: true, configurable: true });
for (const k of ['locationbar', 'menubar', 'personalbar', 'scrollbars', 'statusbar', 'toolbar']) loose({ [k]: { visible: false } });
/** What a frame came with may have changed the cookies of the page. */
let staleCookies = false;
const askCookies = (d, set) => {
  let b = d.o$box; while (b && !b.n) b = b.up;
  const id = kin ? kin.nextRequest() : ++lastRequest, [h] = native.ask(stringify({ do: 'cookie', id, set, in: b?.n ?? 0 }), id), all = parseJson(h).cookies; if (b) { staleCookies = true; return all ?? ''; }
  staleCookies = false; return cookies = all ?? cookies;
};
Object.defineProperties(Document.prototype, Object.fromEntries(Object.entries({
  cookie: { get() { return this.o$view ? staleCookies || kin ? askCookies(this, '') : cookies : this.o$box === undefined ? '' : askCookies(this, ''); }, set(v) { if (hasWindow(this)) askCookies(this, usv(v)); } },
  location: { get() { return this.o$view ? location : this.o$box === undefined ? null : winOf(this.o$box).location; }, set(v) { this.location?.assign(v); } }, referrer: { get() { return this.o$referrer ?? ''; } }, domain: { get() { return location.hostname; }, set() {} },
}).map(([k, d]) => [k, { ...d, enumerable: true, configurable: true }])));
define(W, Symbol.toStringTag, { value: 'Window', configurable: true });
