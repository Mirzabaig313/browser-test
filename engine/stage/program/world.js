'use strict';
// The smallest world for tests of the stage: tasks, events, files, pictures, and a document that only remembers.
const world = { frames: 0 };
const define = (o) => { for (const k of Object.keys(o)) Object.defineProperty(globalThis, k, { value: o[k], writable: true, configurable: true, enumerable: false }); };

// ---- console
const show = (x) => {
  if (typeof x === 'string') return x;
  if (x instanceof Error || x instanceof DOMException) return `${x.name}: ${x.message}\n${x.stack ?? ''}`;
  try { return x instanceof Event ? `Event ${x.type} at ${x.target?.src ?? x.target?.constructor?.name}` : typeof x === 'object' && x !== null ? JSON.stringify(x) ?? String(x) : String(x); } catch { return Object.prototype.toString.call(x); }
};
const console = {};
for (const level of ['log', 'info', 'warn', 'error', 'debug', 'trace']) console[level] = (...a) => native.log(level, a.map(show).join(' '));
for (const name of ['group', 'groupCollapsed', 'groupEnd', 'time', 'timeEnd', 'timeLog', 'table', 'count', 'assert', 'dir', 'clear']) console[name] = () => {};

// ---- events
const codes = { IndexSizeError: 1, NotSupportedError: 9, InvalidStateError: 11, SyntaxError: 12, InvalidAccessError: 15, SecurityError: 18, DataCloneError: 25 };
class DOMException extends Error { constructor(m = '', name = 'Error') { super(m); Object.defineProperty(this, 'name', { value: name }); Object.defineProperty(this, 'code', { value: codes[name] ?? 0 }); } }
for (const k in codes) { const n = k.replace(/Error$/, '').replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase() + '_ERR'; DOMException[n] = DOMException.prototype[n] = codes[k]; }
class Event {
  constructor(type, o = {}) { this.type = type; this.bubbles = !!o.bubbles; this.cancelable = !!o.cancelable; this.defaultPrevented = false; this.target = this.currentTarget = null; this.timeStamp = performance.now(); }
  preventDefault() { this.defaultPrevented = this.cancelable; }
  stopPropagation() { this._stop = true; }
  stopImmediatePropagation() { this._stop = this._now = true; }
  composedPath() { return []; }
}
class CustomEvent extends Event { constructor(t, o = {}) { super(t, o); this.detail = o.detail ?? null; } }
class ProgressEvent extends Event { constructor(t, o = {}) { super(t, o); this.lengthComputable = !!o.lengthComputable; this.loaded = o.loaded ?? 0; this.total = o.total ?? 0; } }
class MessageEvent extends Event { constructor(t, o = {}) { super(t, o); this.data = o.data ?? null; } }
class ErrorEvent extends Event { constructor(t, o = {}) { super(t, o); this.message = o.message ?? ''; this.error = o.error; } }
class EventTarget {
  #l = new Map();
  addEventListener(type, f, o) {
    if (!f) return;
    let list = this.#l.get(type);
    if (!list) this.#l.set(type, list = []);
    if (!list.some((x) => x.f === f)) list.push({ f, once: typeof o === 'object' && !!o?.once });
  }
  removeEventListener(type, f) { const list = this.#l.get(type); if (list) this.#l.set(type, list.filter((x) => x.f !== f)); }
  dispatchEvent(e) {
    e.target ??= this; e.currentTarget = this;
    const own = this['on' + e.type];
    if (typeof own === 'function') guard(() => own.call(this, e));
    for (const x of this.#l.get(e.type)?.slice() ?? []) {
      if (e._now) break;
      if (x.once) this.removeEventListener(e.type, x.f);
      guard(() => (typeof x.f === 'function' ? x.f.call(this, e) : x.f.handleEvent(e)));
    }
    if (e.bubbles && !e._stop && this.parentNode) this.parentNode.dispatchEvent(e);
    return !e.defaultPrevented;
  }
}
const guard = (f) => { try { return f(); } catch (e) { report(e); } };
const report = (e) => { native.log('uncaught', `${show(e)} (${e?.sourceURL ?? ''}:${e?.line ?? ''})`); };
class AbortSignal extends EventTarget {
  aborted = false; reason = undefined; onabort = null;
  throwIfAborted() { if (this.aborted) throw this.reason; }
  static any(list) { const c = new AbortController(); for (const s of list) { if (s.aborted) c.abort(s.reason); else s.addEventListener('abort', () => c.abort(s.reason)); } return c.signal; }
  static abort(r) { const c = new AbortController(); c.abort(r); return c.signal; }
}
class AbortController {
  signal = new AbortSignal();
  abort(r = new DOMException('aborted', 'AbortError')) { if (this.signal.aborted) return; this.signal.aborted = true; this.signal.reason = r; this.signal.dispatchEvent(new Event('abort')); }
}

// ---- tasks and time
const performance = { now: () => native.now(), timeOrigin: Date.now() - native.now(), mark() {}, measure() {}, clearMarks() {}, clearMeasures() {}, getEntriesByName: () => [] };
let timers = [], tasks = [], pictures = new Map(), last = 0;
const setTimeout = (f, ms = 0, ...a) => { timers.push({ id: ++last, at: native.now() + Math.max(0, +ms || 0), f, a, n: last }); return last; };
const setInterval = (f, ms = 0, ...a) => { const every = Math.max(1, +ms || 0); timers.push({ id: ++last, at: native.now() + every, every, f, a, n: last }); return last; };
const clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
const requestAnimationFrame = (f) => { pictures.set(++last, f); world.frames = pictures.size; return last; };
const cancelAnimationFrame = (id) => { pictures.delete(id); world.frames = pictures.size; };
const later = (f) => { tasks.push(f); };
/** Runs one task. -1: did something, -2: there is nothing to wait for, else the milliseconds until the next timer. */
world.task = () => {
  if (world.stage) receive();
  if (tasks.length) { guard(tasks.shift()); return -1; }
  if (!timers.length) return running.size ? 20 : -2;
  let t = timers[0];
  for (const x of timers) if (x.at < t.at || (x.at === t.at && x.n < t.n)) t = x;
  const wait = t.at - native.now();
  if (wait > 0) return wait;
  if (t.every) t.at = native.now() + t.every; else timers.splice(timers.indexOf(t), 1);
  guard(() => t.f(...t.a));
  return -1;
};
world.frame = () => {
  const now = performance.now(), list = pictures;
  pictures = new Map(); world.frames = 0;
  for (const f of list.values()) guard(() => f(now));
};

/** Threads with scripts of their own. The address may be that of a Blob, as many loaders have it. */
const running = new Map();
class Worker extends EventTarget {
  #id; onmessage = null; onerror = null; onmessageerror = null;
  constructor(u, o = {}) {
    super(); const at = new URL(u, document.baseURI).href, b = load(at);
    if (!b) { this.#id = 0; later(() => this.dispatchEvent(new ErrorEvent('error', { message: `cannot load ${at}` }))); return; }
    this.#id = workers.start(at.startsWith('blob:') ? url : at, new TextDecoder().decode(b), o.type === 'module' ? 1 : 0, o.name ?? ''); running.set(this.#id, this);
  }
  postMessage(x, o) { const p = world.stage.clone(x, Array.isArray(o) ? o : o?.transfer ?? []); if (this.#id) workers.send(this.#id, p); }
  terminate() { if (this.#id) { workers.end(this.#id); running.delete(this.#id); this.#id = 0; } }
}
/** What came from other threads becomes tasks. */
const receive = () => {
  const from = (id, to) => {
    for (let n = 0, m; n < 100 && (m = workers.next(id)) !== undefined; n++) {
      if (typeof m === 'string') { if (to.dispatchEvent(new ErrorEvent('error', { message: m, cancelable: true }))) report(new Error(m)); continue; }
      later(() => { let data; try { data = world.stage.unclone(m); } catch (e) { report(e); return; } const e = new MessageEvent('message', { data }); if (to === globalThis) guard(() => to.onmessage?.(e)); to.dispatchEvent(e); });
    }
  };
  for (const [id, w] of [...running]) from(id, w);
  if (worker !== null) from(0, globalThis);
};
const structuredClone = (x, o) => world.stage.unclone(world.stage.clone(x, o?.transfer ?? []));
class MessagePort extends EventTarget {
  onmessage = null;
  postMessage(data) { const to = this._other; later(() => to.dispatchEvent(new MessageEvent('message', { data }))); }
  start() {} close() {}
}
class MessageChannel { constructor() { this.port1 = new MessagePort(); this.port2 = new MessagePort(); this.port1._other = this.port2; this.port2._other = this.port1; } }

// ---- text, addresses, files
class TextDecoder { constructor(label = 'utf-8') { this.encoding = label.toLowerCase(); } decode(b) { return b === undefined ? '' : native.readText(b.byteLength ? b : new Uint8Array(0)).replace(/^\ufeff/, ''); } }
class TextEncoder { encoding = 'utf-8'; encode(s = '') { return new Uint8Array(native.toBytes(String(s))); } }
class URLSearchParams {
  #p = [];
  constructor(s = '') { for (const x of String(s).replace(/^\?/, '').split('&')) if (x) { const [k, v = ''] = x.split('='); this.#p.push([decodeURIComponent(k), decodeURIComponent(v)]); } }
  get(k) { return this.#p.find((x) => x[0] === k)?.[1] ?? null; }
  has(k) { return this.#p.some((x) => x[0] === k); }
  set(k, v) { this.#p = this.#p.filter((x) => x[0] !== k); this.#p.push([k, String(v)]); }
  toString() { return this.#p.map((x) => x.map(encodeURIComponent).join('=')).join('&'); }
  [Symbol.iterator]() { return this.#p[Symbol.iterator](); }
}
const blobs = new Map();
class URL {
  constructor(u, base) {
    u = String(u);
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) {
      if (base === undefined) throw new TypeError(`Invalid URL: ${u}`);
      const b = new URL(base);
      if (u.startsWith('//')) u = b.protocol + u;
      else if (u.startsWith('/')) u = `${b.protocol}//${b.host}${u}`;
      else if (u.startsWith('?')) u = `${b.protocol}//${b.host}${b.pathname}${u}`;
      else if (u.startsWith('#') || u === '') u = b.href.replace(/#.*/, '') + u;
      else u = `${b.protocol}//${b.host}${b.pathname.replace(/[^/]*$/, '')}${u}`;
    }
    const m = /^([a-z][a-z0-9+.-]*:)(?:\/\/([^/?#]*))?([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(u);
    [this.protocol, this.host, this.pathname, this.search, this.hash] = [m[1].toLowerCase(), m[2] ?? '', m[3], m[4] ?? '', m[5] ?? ''];
    this._slashes = m[2] !== undefined;
    if (this._slashes) {
      const out = [];
      for (const p of this.pathname.split('/').slice(1)) if (p === '..') out.pop(); else if (p !== '.') out.push(p);
      this.pathname = '/' + out.join('/');
    }
    this.hostname = this.host.replace(/:\d+$/, ''); this.port = /:(\d+)$/.exec(this.host)?.[1] ?? '';
    this.origin = this.protocol === 'file:' ? 'null' : `${this.protocol}//${this.host}`;
    this.searchParams = new URLSearchParams(this.search);
  }
  get href() { return `${this.protocol}${this._slashes ? '//' + this.host : ''}${this.pathname}${this.search}${this.hash}`; }
  toString() { return this.href; }
  toJSON() { return this.href; }
  static createObjectURL(b) { const u = `blob:stage/${++last}`; blobs.set(u, b); return u; }
  static revokeObjectURL(u) { blobs.delete(u); }
  static canParse(u, b) { try { new URL(u, b); return true; } catch { return false; } }
}
class Blob {
  constructor(parts = [], o = {}) {
    this.type = o.type ?? '';
    const list = parts.map((p) => p instanceof Blob ? p._bytes : typeof p === 'string' ? new TextEncoder().encode(p) : ArrayBuffer.isView(p) ? new Uint8Array(p.buffer, p.byteOffset, p.byteLength) : new Uint8Array(p));
    this.size = list.reduce((n, x) => n + x.length, 0);
    this._bytes = new Uint8Array(this.size);
    let at = 0;
    for (const x of list) { this._bytes.set(x, at); at += x.length; }
  }
  async arrayBuffer() { return this._bytes.slice().buffer; }
  async text() { return new TextDecoder().decode(this._bytes); }
  slice(a, b, type) { return new Blob([this._bytes.subarray(a, b)], { type }); }
}
class Headers {
  #h = new Map();
  constructor(o = {}) { for (const [k, v] of o instanceof Headers ? o : Object.entries(o)) this.set(k, v); }
  get(k) { return this.#h.get(k.toLowerCase()) ?? null; }
  set(k, v) { this.#h.set(k.toLowerCase(), String(v)); }
  has(k) { return this.#h.has(k.toLowerCase()); }
  append(k, v) { this.set(k, v); }
  [Symbol.iterator]() { return this.#h[Symbol.iterator](); }
}
class Request { constructor(u, o = {}) { this.url = new URL(u instanceof Request ? u.url : u, document.baseURI).href; this.headers = new Headers(o.headers); this.signal = o.signal; this.method = o.method ?? 'GET'; } }
class Response {
  constructor(b, o = {}) { this._b = b; this.status = o.status ?? 200; this.statusText = o.statusText ?? ''; this.ok = this.status < 300; this.url = o.url ?? ''; this.headers = new Headers(o.headers); }
  async arrayBuffer() { return this._b; }
  async text() { return new TextDecoder().decode(this._b); }
  async json() { return JSON.parse(await this.text()); }
  async blob() { return new Blob([this._b], { type: this.headers.get('content-type') ?? '' }); }
}
const load = (u) => {
  u = String(u);
  if (u.startsWith('blob:')) { const b = blobs.get(u); return b ? b._bytes.slice().buffer : null; }
  if (u.startsWith('data:')) { const [head, body] = [u.slice(5, u.indexOf(',')), u.slice(u.indexOf(',') + 1)]; return head.endsWith(';base64') ? Uint8Array.fromBase64(body).buffer : new TextEncoder().encode(decodeURIComponent(body)).buffer; }
  try { return native.readFile(new URL(u, document.baseURI).href); } catch { return null; }
};
const fetch = (r, o) => new Promise((yes, no) => {
  const q = new Request(r, o);
  later(() => { const b = load(q.url); if (b) yes(new Response(b, { url: q.url })); else if (/^file:/.test(q.url)) yes(new Response(new ArrayBuffer(0), { status: 404, statusText: 'Not Found', url: q.url })); else no(new TypeError(`cannot load ${q.url}`)); });
});

class XMLHttpRequest extends EventTarget {
  readyState = 0; status = 0; statusText = ''; responseType = ''; response = null; responseText = ''; onreadystatechange = null; onload = null; onerror = null; #u; #sync;
  open(_, u, wait = true) { this.#u = u; this.#sync = !wait; this.readyState = 1; }
  setRequestHeader() {} getResponseHeader() { return null; } getAllResponseHeaders() { return ''; } abort() {} overrideMimeType() {}
  send() {
    const go = () => {
      const b = load(this.#u), t = this.responseType; this.readyState = 4; this.status = b ? 200 : 404;
      if (b) { const text = () => new TextDecoder().decode(b); this.response = t === 'arraybuffer' ? b : t === 'blob' ? new Blob([b]) : t === 'json' ? JSON.parse(text()) : text(); if (t === '' || t === 'text') this.responseText = this.response; }
      this.dispatchEvent(new Event('readystatechange')); this.dispatchEvent(new ProgressEvent(b ? 'load' : 'error')); this.dispatchEvent(new ProgressEvent('loadend'));
    };
    if (this.#sync) go(); else later(go);
  }
}

// ---- a document that only remembers
class Node extends EventTarget {
  childNodes = []; parentNode = null; ownerDocument = null;
  get children() { return this.childNodes.filter((x) => x instanceof Element); }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get firstElementChild() { return this.children[0] ?? null; }
  get parentElement() { return this.parentNode; }
  get nextSibling() { const l = this.parentNode?.childNodes; return l?.[l.indexOf(this) + 1] ?? null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === document; }
  appendChild(n) { return this.insertBefore(n, null); }
  insertBefore(n, at) { n.remove(); const i = at ? this.childNodes.indexOf(at) : this.childNodes.length; this.childNodes.splice(i, 0, n); n.parentNode = this;
    // A script that a script puts into the page.
    if (n.localName === 'script' && !n._ran && !parsing && n.isConnected) { n._ran = true; const src = n.src; later(() => { const b = src && load(src); if (src && !b) return n.dispatchEvent(new Event('error')); runScript(src ? new TextDecoder().decode(b) : n.textContent, src ?? url); n.dispatchEvent(new Event('load')); }); }
    return n; }
  removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n; }
  replaceChild(n, old) { this.insertBefore(n, old); return this.removeChild(old); }
  append(...l) { for (const n of l) this.appendChild(n instanceof Node ? n : document.createTextNode(n)); }
  prepend(...l) { for (const n of l.reverse()) this.insertBefore(n instanceof Node ? n : document.createTextNode(n), this.firstChild); }
  replaceChildren(...l) { for (const n of this.childNodes.slice()) this.removeChild(n); this.append(...l); }
  remove() { this.parentNode?.removeChild(this); }
  cloneNode(deep = false) {
    if (this instanceof Text) return new Text(this.data);
    const n = make(this.localName);
    for (const { name, value } of this.attributes) n.setAttribute(name, value);
    Object.assign(n.style, this.style);
    if (deep) for (const c of this.childNodes) n.appendChild(c.cloneNode(true));
    return n;
  }
  contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
  get textContent() { return this.childNodes.map((x) => x.textContent).join(''); }
  set textContent(t) { this.replaceChildren(...(t === '' || t == null ? [] : [document.createTextNode(String(t))])); }
  getRootNode() { return document; }
}
class Text extends Node { constructor(t) { super(); this.data = String(t); } get textContent() { return this.data; } set textContent(t) { this.data = String(t); } }
class Style { setProperty(k, v) { this[k] = String(v); } getPropertyValue(k) { return this[k] ?? ''; } removeProperty(k) { delete this[k]; } }
const parts = (sel) => { const m = /^([a-z0-9-]+|\*)?((?:[#.][\w-]+|\[[^\]]+\]|:[\w-]+)*)$/i.exec(sel.trim()); return m && { tag: m[1] === '*' ? undefined : m[1]?.toLowerCase(), rest: m[2].match(/[#.][\w-]+|\[[^\]]+\]|:[\w-]+/g) ?? [] }; };
const states = { ':first-child': (e) => e.parentNode?.children[0] === e, ':last-child': (e) => e.parentNode?.children.at(-1) === e, ':scope': () => true };
const not = /:not\(([^)]*)\)/g;
const fits = (e, sel) => sel.split(',').some((s) => {
  for (const m of s.matchAll(not)) if (fits(e, m[1])) return false;
  const chain = s.replace(not, '').trim().split(/[\s>]+/), p = parts(chain.at(-1));
  if (!p || (p.tag && p.tag !== e.localName)) return false;
  if (!p.rest.every((r) => r[0] === '#' ? e.id === r.slice(1) : r[0] === '.' ? e.classList.contains(r.slice(1)) : r[0] === ':' ? !!states[r]?.(e) : (([, k, v]) => v === undefined ? e.hasAttribute(k) : e.getAttribute(k) === v)(/^\[([\w-]+)(?:="?([^"\]]*)"?)?\]$/.exec(r) ?? [0, '?', '?']))) return false;
  if (chain.length === 1) return true;
  for (let n = e.parentNode; n instanceof Element; n = n.parentNode) if (fits(n, chain.slice(0, -1).join(' '))) return true;
  return false;
});
class Element extends Node {
  style = new Style(); dataset = {}; #a = new Map(); clientLeft = 0; clientTop = 0; scrollTop = 0; scrollLeft = 0; value = ''; hidden = false; disabled = false; checked = false;
  constructor(name) { super(); this.localName = name; this.tagName = this.nodeName = name.toUpperCase(); this.ownerDocument = document; }
  get attributes() { return [...this.#a].map(([name, value]) => ({ name, value })); }
  setAttribute(k, v) { this.#a.set(k, String(v)); if (k === 'style') for (const [, n, x] of String(v).matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) this.style[n.replace(/-(.)/g, (_, c) => c.toUpperCase())] = x.trim(); if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-(.)/g, (_, c) => c.toUpperCase())] = String(v); }
  setAttributeNS(_, k, v) { this.setAttribute(k, v); }
  getAttribute(k) { return this.#a.get(k) ?? null; }
  hasAttribute(k) { return this.#a.has(k); }
  removeAttribute(k) { this.#a.delete(k); }
  toggleAttribute(k, on = !this.hasAttribute(k)) { if (on) this.setAttribute(k, ''); else this.removeAttribute(k); return on; }
  get id() { return this.getAttribute('id') ?? ''; } set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') ?? ''; } set className(v) { this.setAttribute('class', v); }
  get classList() {
    const e = this, l = () => e.className.split(/\s+/).filter(Boolean);
    return { add: (...n) => { e.className = [...new Set([...l(), ...n])].join(' '); }, remove: (...n) => { e.className = l().filter((x) => !n.includes(x)).join(' '); }, contains: (n) => l().includes(n),
      toggle: (n, on = !l().includes(n)) => { e.className = [...l().filter((x) => x !== n), ...(on ? [n] : [])].join(' '); return on; } };
  }
  get clientWidth() { return this.getBoundingClientRect().width; } get clientHeight() { return this.getBoundingClientRect().height; }
  get offsetWidth() { return this.clientWidth; } get offsetHeight() { return this.clientHeight; } get offsetParent() { return this.parentNode; } get offsetLeft() { return 0; } get offsetTop() { return 0; }
  get scrollHeight() { return this.clientHeight; } get scrollWidth() { return this.clientWidth; }
  // There is no layout: sizes are those of the style, else those of the window.
  getBoundingClientRect() { const n = (v, or) => /^[\d.]+(px)?$/.test(v ?? '') ? parseFloat(v) : or; const w = n(this.style.width, innerWidth), h = n(this.style.height, innerHeight); return { x: 0, y: 0, left: 0, top: 0, right: w, bottom: h, width: w, height: h }; }
  querySelectorAll(s) { const out = []; const walk = (e) => { for (const c of e.childNodes) if (c instanceof Element) { if (fits(c, s)) out.push(c); walk(c); } }; walk(this); return out; }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  getElementsByTagName(t) { return this.querySelectorAll(t); } getElementsByClassName(t) { return this.querySelectorAll('.' + t); }
  matches(s) { return fits(this, s); }
  closest(s) { for (let n = this; n instanceof Element; n = n.parentNode) if (fits(n, s)) return n; return null; }
  set innerHTML(h) { this.replaceChildren(); parse(String(h), this); } get innerHTML() { return this.textContent; }
  set innerText(t) { this.textContent = t; } get innerText() { return this.textContent; }
  insertAdjacentText(_, t) { this.appendChild(new Text(String(t))); } insertAdjacentHTML(_, h) { parse(String(h), this); } insertAdjacentElement(_, e) { this.appendChild(e); return e; }
  focus() {} blur() {} click() { this.dispatchEvent(new Event('click', { bubbles: true })); } scrollIntoView() {} setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; } animate() { return { cancel() {}, finished: Promise.resolve() }; }
}
class HTMLElement extends Element {
  get src() { const a = this.getAttribute('src'); return a ? new URL(a, document.baseURI).href : ''; } set src(v) { this.setAttribute('src', v); }
  get text() { return this.textContent; } set text(t) { this.textContent = t; }
  get type() { return this.getAttribute('type') ?? ''; } set type(v) { this.setAttribute('type', v); }
}
class HTMLImageElement extends HTMLElement {
  #src = ''; complete = true; naturalWidth = 0; naturalHeight = 0; #w = null; #h = null; crossOrigin = null; _picture = null;
  constructor(w, h) { super('img'); if (w) this.width = w; if (h) this.height = h; }
  get width() { return this.#w ?? this.naturalWidth; } set width(v) { this.#w = v >>> 0; } get height() { return this.#h ?? this.naturalHeight; } set height(v) { this.#h = v >>> 0; }
  get src() { return this.#src; }
  setAttribute(k, v) { super.setAttribute(k, v); if (k === 'src') this.src = v; } removeAttribute(k) { super.removeAttribute(k); if (k === 'src') { this.#src = ''; this._picture = null; this.complete = true; } }
  set src(u) {
    this.#src = new URL(String(u), document.baseURI).href; this.complete = false; this._picture = null; this._broken = false; if (String(u) === '') { this.#src = ''; this.complete = true; return; } const mine = this.#src;
    later(() => {
      if (this.#src !== mine) return; const b = load(u);
      try { if (!b) throw 0; this._picture = world.stage.read(b); this.naturalWidth = this._picture.width; this.naturalHeight = this._picture.height; } catch { this.complete = this._broken = true; this.dispatchEvent(new Event('error')); return; }
      this.complete = true; this.dispatchEvent(new Event('load'));
    });
  }
  async decode() { while (!this.complete) await new Promise((r) => later(r)); }
}
class HTMLCanvasElement extends HTMLElement {
  constructor() { super('canvas'); }
  // The attributes are the size: `resized` is told about every change, as host.rs wants.
  #side(k, or) { const m = /^\s*\+?(\d+)/.exec(this.getAttribute(k) ?? ''); return m && +m[1] <= 2147483647 ? +m[1] : or; }
  get width() { return this.#side('width', 300); } set width(v) { v = v >>> 0; this.setAttribute('width', v > 2147483647 ? 300 : v); }
  get height() { return this.#side('height', 150); } set height(v) { v = v >>> 0; this.setAttribute('height', v > 2147483647 ? 150 : v); }
  setAttribute(k, v) { super.setAttribute(k, v); if (k === 'width' || k === 'height') world.stage?.resized(this); }
  removeAttribute(k) { super.removeAttribute(k); if (k === 'width' || k === 'height') world.stage?.resized(this); }
  getBoundingClientRect() { const r = super.getBoundingClientRect(); return this.style.width ? r : { ...r, width: this.width, height: this.height, right: this.width, bottom: this.height }; }
}
const make = (name) => { name = name.toLowerCase(); return name === 'canvas' ? world.made = new HTMLCanvasElement() : name === 'img' ? new HTMLImageElement() : new HTMLElement(name); };
const Void = new Set(['br', 'img', 'input', 'link', 'meta', 'hr']);
/** Reads simple HTML: tags, attributes and text. */
let parsing = false;
const parse = (html, into) => {
  let at = into; parsing = true;
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<!doctype[^>]*>|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>|([^<]+)/gi)) {
    const name = (m[1] ?? m[5])?.toLowerCase();
    if (name) {
      if (/^(html|head|body)$/.test(name)) continue;
      const e = make(name);
      for (const a of (m[2] ?? m[6] ?? '').matchAll(/([^\s=\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) e.setAttribute(a[1].toLowerCase(), a[2] ?? a[3] ?? a[4] ?? '');
      at.appendChild(e);
      if (m[1]) e.appendChild(new Text(m[3])); else if (!Void.has(name) && !m[0].endsWith('/>')) at = e;
    } else if (m[4]) { for (let n = at; n && n !== into; n = n.parentNode) if (n.localName === m[4].toLowerCase()) { at = n.parentNode; break; } }
    else if (m[7]?.trim()) at.appendChild(new Text(m[7]));
  }
  parsing = false;
};
const innerWidth = width, innerHeight = height;
const document = new Node();
Object.assign(document, { hidden: false, visibilityState: 'visible', readyState: 'complete', baseURI: url, URL: url, title: '', cookie: '', fonts: { ready: Promise.resolve(), load: async () => [], add() {} }, pointerLockElement: null, fullscreenElement: null, activeElement: null, defaultView: globalThis });
document.createElement = make;
document.createElementNS = (_, name) => make(name);
document.createTextNode = (t) => new Text(t);
document.createDocumentFragment = () => new HTMLElement('fragment');
document.documentElement = new HTMLElement('html');
document.head = new HTMLElement('head'); document.body = new HTMLElement('body');
document.appendChild(document.documentElement); document.documentElement.append(document.head, document.body);
document.querySelector = (s) => document.documentElement.querySelector(s);
document.querySelectorAll = (s) => document.documentElement.querySelectorAll(s);
document.getElementById = (id) => { const find = (e) => { for (const c of e.childNodes) { if (c instanceof Element) { if (c.id === String(id)) return c; const x = find(c); if (x) return x; } } return null; }; return find(document.documentElement); };
document.getElementsByTagName = (t) => document.querySelectorAll(t);
document.hasFocus = () => true; document.exitPointerLock = () => {};

const events = new EventTarget();
const location = new URL(url);
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
const navigator = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Owl/0 Chrome/140.0.0.0', platform: 'MacIntel', language: 'en-US', languages: ['en-US'], hardwareConcurrency: 4, maxTouchPoints: 0, onLine: true, getGamepads: () => [] };
define({
  console, DOMException, Event, CustomEvent, ProgressEvent, MessageEvent, ErrorEvent, UIEvent: Event, MouseEvent: Event, PointerEvent: Event, KeyboardEvent: Event, WheelEvent: Event, EventTarget, AbortSignal, AbortController, performance,
  setTimeout, setInterval, clearTimeout, clearInterval: clearTimeout, requestAnimationFrame, cancelAnimationFrame, queueMicrotask: (f) => { Promise.resolve().then(() => guard(f)); },
  requestIdleCallback: (f) => setTimeout(() => f({ didTimeout: false, timeRemaining: () => 10 }), 1), cancelIdleCallback: clearTimeout,
  structuredClone, Worker, MessageChannel, MessagePort, TextDecoder, TextEncoder, URL, URLSearchParams, Blob, File: Blob, Headers, Request, Response, fetch, XMLHttpRequest,
  atob: (s) => String.fromCharCode(...Uint8Array.fromBase64(s)), btoa: (s) => Uint8Array.from(s, (c) => c.charCodeAt(0)).toBase64(),
  Node, Text, Element, HTMLElement, HTMLImageElement, Image: HTMLImageElement, HTMLCanvasElement, HTMLVideoElement: class extends HTMLElement {}, HTMLDivElement: HTMLElement, HTMLInputElement: HTMLElement,
  document, navigator, location, localStorage: store(), sessionStorage: store(), innerWidth, innerHeight, outerWidth: width, outerHeight: height, devicePixelRatio: 1, screen: { width, height, orientation: { type: 'landscape-primary' } }, scrollX: 0, scrollY: 0,
  ResizeObserver: Observer, MutationObserver: Observer, IntersectionObserver: Observer, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} }),
  getComputedStyle: (e) => new Proxy(e.style, { get: (t, k) => k === 'getPropertyValue' ? (n) => t[n] ?? '' : t[k] ?? '' }), crypto: { randomUUID: () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)), getRandomValues: (a) => { for (let i = 0; i < a.length; i++) a[i] = Math.random() * 4294967296; return a; } },
  addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events),
  scrollTo() {}, open() { return null; }, alert() {}, focus() {}, name: '', postMessage(data) { later(() => { const e = new Event('message'); e.data = data; e.source = globalThis; e.origin = 'null'; e.ports = []; globalThis.dispatchEvent(e); if (typeof globalThis.onmessage === 'function') globalThis.onmessage(e); }); }, history: { pushState() {}, replaceState() {} },
});
define({ window: globalThis, self: globalThis, top: globalThis, parent: globalThis, frames: globalThis });

let bodyLoad;
const runScript = (code, from) => { try { native.runScript(code, from); } catch (e) { report(e); globalThis.dispatchEvent(new ErrorEvent('error', { message: String(e), error: e })); } };
/** All scripts of the page have run: pages wait for this event. */
world.loaded = () => { later(() => { if (bodyLoad) runScript(bodyLoad, url); globalThis.dispatchEvent(new Event('load')); if (typeof globalThis.onload === 'function') guard(() => globalThis.onload(new Event('load'))); }); };
/** Takes the page apart. Gives the addresses of its modules, in order. */
world.open = (html) => {
  parse(html, document.body);
  bodyLoad = /<body[^>]*\sonload\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(html)?.slice(1).find(Boolean);
  // Elements with an id are global names, unless there is something else of that name.
  for (const e of document.querySelectorAll('*')) if (e.id && !(e.id in globalThis)) Object.defineProperty(globalThis, e.id, { get: () => document.getElementById(e.id), set(v) { Object.defineProperty(globalThis, e.id, { value: v, writable: true, configurable: true, enumerable: true }); }, configurable: true });
  // Of the styles only the fonts matter here.
  for (const s of document.querySelectorAll('style, link')) {
    const from = s.localName === 'link' && /stylesheet/.test(s.getAttribute('rel')) ? new URL(s.getAttribute('href'), url).href : url, b = s.localName === 'style' ? null : from === url ? null : load(from);
    for (const [, f] of (b ? new TextDecoder().decode(b) : s.textContent).matchAll(/@font-face\s*\{([^}]*)\}/g)) {
      const get = (k) => new RegExp(`(?:^|[;\\s])${k}\\s*:\\s*([^;]+)`).exec(f)?.[1].trim(), source = get('src')?.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (_, u) => `url("${new URL(u, from).href}")`);
      if (source) { const face = new FontFace(get('font-family'), source, { weight: get('font-weight') ?? 'normal', style: get('font-style') ?? 'normal' }); document.fonts.add(face); face.load().catch(() => {}); }
    }
  }
  const list = [];
  let n = 0;
  for (const s of document.querySelectorAll('script')) {
    const type = s.getAttribute('type') ?? '', src = s.getAttribute('src');
    if (type === 'importmap') { const map = JSON.parse(s.textContent).imports ?? {}; for (const k in map) map[k] = new URL(map[k], url).href; native.importMap(JSON.stringify(map)); }
    else if (type === 'module') { if (src) list.push(new URL(src, url).href); else { const name = `${url.replace(/[^/]*$/, '')}inline-${++n}.js`; native.inlineModule(name, s.textContent); list.push(name); } }
    else if (/^((text|application)\/(x-)?(java|ecma)script)?$/i.test(type)) { const code = src ? new TextDecoder().decode(load(src)) : s.textContent; runScript(code, src ? new URL(src, url).href : url); s._ran = true; }
  }
  return list;
};
world.watchModule = (p) => { p.then(() => {}, (e) => { report(e); globalThis.done ??= { error: String(e) }; }); };
world.rejected = (_, e) => report(e);
/** What the stage asks of a document: see host.rs. */
world.page = { later, report, picture: (e) => e instanceof HTMLImageElement || e instanceof HTMLVideoElement ? e._broken ? { broken: true } : e._picture ? { picture: e._picture, clean: !e._foreign } : null : undefined, bytes: (b) => b._bytes.slice().buffer, font: (e) => e.style?.font ?? null, direction: (e) => { for (let n = e; n?.getAttribute; n = n.parentNode) { const d = n.getAttribute('dir') ?? n.style.direction; if (d) return d; } return null; }, color: (e) => { for (let n = e; n?.style; n = n.parentNode) if (n.style.color) return n.style.color; return null; }, pack: (x) => x instanceof Blob ? ['Blob', [x._bytes, x.type]] : undefined, unpack: (k, [b, type]) => new Blob([b], { type }), load: async (u) => load(u) ?? Promise.reject(new TypeError(`cannot load ${u}`)) };
/** The canvas for the picture at the end: the largest one in the page, else the one that was made last. */
world.canvas = () => document.querySelectorAll('canvas').sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? world.made ?? null;
world.begin = (stage) => {
  world.stage = stage; document.fonts = stage.fonts; stage.install(); if (worker === null) return;
  // A worker has no document. What it has instead:
  for (const k of ['window', 'document', 'top', 'parent', 'frames', 'Node', 'Text', 'Element', 'HTMLElement', 'HTMLImageElement', 'Image', 'HTMLCanvasElement', 'HTMLVideoElement', 'HTMLDivElement', 'HTMLInputElement', 'localStorage', 'sessionStorage']) delete globalThis[k];
  define({ onmessage: null, onerror: null, name: worker, postMessage: (x, o) => { workers.send(0, stage.clone(x, Array.isArray(o) ? o : o?.transfer ?? [])); }, close: () => { workers.end(0); }, fonts: stage.fonts,
    importScripts: (...l) => { for (const u of l) { const at = new URL(u, url).href, b = load(at); if (!b) throw new DOMException(`cannot load ${at}`, 'NetworkError'); native.runScript(new TextDecoder().decode(b), at); } } });
};
