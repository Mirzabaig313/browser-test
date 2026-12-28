// ---- Data: addresses, bytes, texts, forms, streams

const bytesOf = (x) => x instanceof ArrayBuffer || x instanceof SharedArrayBuffer_ ? new Uint8Array(x.detached ? 0 : x) : ArrayBuffer.isView(x) ? x.buffer.detached ? new Uint8Array(0) : new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : null;
const SharedArrayBuffer_ = W.SharedArrayBuffer ?? class {};
// Shared memory is there for modules of WebAssembly that ask for it, used by one thread. Its class is for pages apart from all others, which we do not have yet.
delete W.SharedArrayBuffer;
const utf8 = (s) => new Uint8Array(native.encode(s));
const textFrom = (b, label = 'utf-8') => b.byteLength ? native.decode(b, label, false, false, 0, false) : '';
/** Text whose first bytes say more about its encoding than `label` does. */
const textBy = (b, label) => textFrom(b, b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 'utf-8' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : label);
/** The query of an address in the encoding of the page, which the standard asks for in links, forms and XMLHttpRequest. Letters that the encoding does not have become `&#N;`. */
const inPage = (s, set) => {
  set = lower(set ?? 'utf-8'); const odd = set === 'iso-2022-jp' ? /[\x0e\x0f\x1b\x80-\uffff]/ : /[\x80-\uffff]/; if (!odd.test(s)) return s; if (set.startsWith('utf-') || set === 'replacement') return s;
  const h = s.indexOf('#'), end = h < 0 ? s.length : h, q = s.indexOf('?'); if (q < 0 || q > end || !/^(?:https?|file|ftp):|^(?![a-z][a-z0-9+.-]*:)/i.test(strip(s))) return s;
  // What the encoding does not have comes back as `&#N;`. No `#` was there before: the query ends at it.
  const run = (t) => {
    let out = ''; for (const x of new Uint8Array(native.encodeAs(t, set))) out += x <= 32 || x > 126 || x === 34 || x === 35 || x === 39 || x === 60 || x === 62 ? '%' + (x < 16 ? '0' : '') + x.toString(16).toUpperCase() : String.fromCharCode(x);
    return out.replace(/&(%23\d+);/g, '%26$1%3B');
  };
  // This encoding has states, so everything after the first such letter is written in one go.
  return s.slice(0, q) + s.slice(q, end).replace(set === 'iso-2022-jp' ? /[\x0e\x0f\x1b\x80-\uffff][^]*$/ : /[^\0-\x7f]+/g, run) + s.slice(end);
};

// ---- Addresses

const escapeQuery = (s) => /^[\w*.-]*$/.test(s) ? s : encodeURIComponent(s.toWellFormed()).replace(/%20/g, '+').replace(/[!'()~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const encodeQuery = (list) => list.map(([k, v]) => escapeQuery(k) + '=' + escapeQuery(v)).join('&');
const unescapeQuery = (s) => {
  s = s.replace(/\+/g, ' ');
  if (!s.includes('%')) return s;
  try { return decodeURIComponent(s); } catch {
    const b = utf8(s), out = []; const hex = (c) => c >= 48 && c <= 57 ? c - 48 : (c |= 32) >= 97 && c <= 102 ? c - 87 : -1;
    for (let i = 0; i < b.length; i++) { const x = b[i] === 37 && i + 2 < b.length ? hex(b[i + 1]) : -1, y = x < 0 ? -1 : hex(b[i + 2]); if (y >= 0) { out.push(x * 16 + y); i += 2; } else out.push(b[i]); }
    return native.decode(new Uint8Array(out), 'utf-8', false, true, 0, false);
  }
};
const parseQuery = (s) => { const out = []; for (const p of s.split('&')) if (p) { const i = p.indexOf('='); out.push(i < 0 ? [unescapeQuery(p), ''] : [unescapeQuery(p.slice(0, i)), unescapeQuery(p.slice(i + 1))]); } return out; };
/** Lists of pairs that can be walked through while they change. */
const pairs = (C, list) => {
  const kind = `${C.name} Iterator`, proto = Object.create(Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]())));
  define(proto, 'next', { value() { const l = list(this.o$on); if (this.o$i >= l.length) return { value: undefined, done: true }; const e = l[this.o$i++]; return { value: this.o$how === 0 ? e[0] : this.o$how === 1 ? e[1] : [e[0], e[1]], done: false }; }, writable: true, enumerable: true, configurable: true });
  define(proto, Symbol.toStringTag, { value: kind, configurable: true });
  ['keys', 'values', 'entries'].forEach((k, how) => define(C.prototype, k, { value: { [k]() { const i = Object.create(proto); i.o$on = this; i.o$i = 0; i.o$how = how; return i; } }[k], writable: true, enumerable: true, configurable: true }));
  define(C.prototype, Symbol.iterator, { value: C.prototype.entries, writable: true, configurable: true });
  define(C.prototype, 'forEach', { value: function forEach(f, that = undefined) { callable(f, 'the argument of forEach'); for (let i = 0; i < list(this).length; i++) { const e = list(this)[i]; f.call(that, e[1], e[0], this); } }, writable: true, enumerable: true, configurable: true });
};
/** `key` and `value` make of each what the interface takes, one after the other as the standard says: a Proxy can see the order. */
const pairsFrom = (init, what, key = usv, value = usv) => {
  const it = init[Symbol.iterator];
  if (it !== undefined && it !== null) return [...{ [Symbol.iterator]: () => it.call(init) }].map((p) => { if (!isObject(p)) throw new TypeError(`${what} needs pairs`); const l = [...p]; if (l.length !== 2) throw new TypeError(`${what} needs pairs`); return [key(l[0]), value(l[1])]; });
  const out = []; for (const k of Reflect.ownKeys(init)) if (Object.getOwnPropertyDescriptor(init, k)?.enumerable) { if (typeof k === 'symbol') throw new TypeError('a symbol is no name'); const n = key(k); out.push([n, value(init[k])]); } return out;
};
class URLSearchParams {
  constructor(init = '') {
    this.o$url = null;
    if (isObject(init)) { const l = pairsFrom(init, 'URLSearchParams'); this.o$list = init[Symbol.iterator] ? l : [...new Map(l)]; }
    else { init = usv(init); this.o$list = parseQuery(init[0] === '?' ? init.slice(1) : init); }
  }
  o$tell() { if (this.o$url) this.o$url.o$p = native.urlSet(this.o$url.o$p[0], 'search', this.toString()); }
  get size() { return this.o$list.length; }
  append(k, v) { need(arguments, 2, 'append'); this.o$list.push([usv(k), usv(v)]); this.o$tell(); }
  delete(k, v = undefined) { need(arguments, 1, 'delete'); k = usv(k); if (v !== undefined) v = usv(v); this.o$list = this.o$list.filter((e) => e[0] !== k || (v !== undefined && e[1] !== v)); this.o$tell(); }
  get(k) { need(arguments, 1, 'get'); k = usv(k); return this.o$list.find((e) => e[0] === k)?.[1] ?? null; }
  getAll(k) { need(arguments, 1, 'getAll'); k = usv(k); return this.o$list.filter((e) => e[0] === k).map((e) => e[1]); }
  has(k, v = undefined) { need(arguments, 1, 'has'); k = usv(k); if (v !== undefined) v = usv(v); return this.o$list.some((e) => e[0] === k && (v === undefined || e[1] === v)); }
  set(k, v) { need(arguments, 2, 'set'); k = usv(k); v = usv(v); const i = this.o$list.findIndex((e) => e[0] === k); if (i < 0) this.o$list.push([k, v]); else { this.o$list[i][1] = v; this.o$list = this.o$list.filter((e, j) => j <= i || e[0] !== k); } this.o$tell(); }
  sort() { this.o$list.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0); this.o$tell(); }
  toString() { return encodeQuery(this.o$list); }
}
pairs(URLSearchParams, (p) => p.o$list);
class URL {
  constructor(s, base = undefined) { need(arguments, 1, 'URL'); s = usv(s); const p = base === undefined ? native.url(s) : native.url(s, usv(base)); if (!p) throw new TypeError(`"${s}" is no valid URL`); this.o$p = p; this.o$q = null; }
  static canParse(s, base = undefined) { need(arguments, 1, 'canParse'); return (base === undefined ? native.url(usv(s)) : native.url(usv(s), usv(base))) !== null; }
  static parse(s, base = undefined) { need(arguments, 1, 'parse'); const p = base === undefined ? native.url(usv(s)) : native.url(usv(s), usv(base)); if (!p) return null; const u = bare(URL); u.o$p = p; u.o$q = null; return u; }
  static createObjectURL(b) { need(arguments, 1, 'createObjectURL'); if (!(b instanceof Blob)) throw new TypeError('no Blob'); const u = `blob:${location.origin}/${crypto.randomUUID()}`; blobs.set(u, b); return u; }
  static revokeObjectURL(u) { blobs.delete(str(u)); }
  get href() { return this.o$p[0]; } set href(v) { v = usv(v); const p = native.url(v); if (!p) throw new TypeError(`"${v}" is no valid URL`); this.o$p = p; this.o$again(); }
  get origin() { return this.o$p[10]; }
  get searchParams() { if (!this.o$q) { this.o$q = new URLSearchParams(this.o$p[8]); this.o$q.o$url = this; } return this.o$q; }
  o$again() { if (this.o$q) { const s = this.o$p[8]; this.o$q.o$list = parseQuery(s.slice(1)); } }
  toString() { return this.o$p[0]; }
  toJSON() { return this.o$p[0]; }
}
['protocol', 'username', 'password', 'host', 'hostname', 'port', 'pathname', 'search', 'hash'].forEach((k, i) => define(URL.prototype, k, { get() { return this.o$p[i + 1]; }, set(v) { this.o$p = native.urlSet(this.o$p[0], k, usv(v)); if (k === 'search') this.o$again(); }, enumerable: true, configurable: true }));
define(URL.prototype, 'searchParams', { enumerable: true });
expose(URL); expose(URLSearchParams); branded(URL, 'o$p'); branded(URLSearchParams, 'o$list'); if (!host) define(W, 'webkitURL', { value: URL, writable: true, configurable: true });
/** Blobs that have an address. */
const blobs = host ? host.blobs : kin ? kin.blobs : new Map();

// ---- Texts and bytes

class TextEncoder {
  constructor() { this.o$te = 1; }
  get encoding() { return 'utf-8'; }
  encode(s = '') { return utf8(str(s)); }
  encodeInto(s, to) { need(arguments, 2, 'encodeInto'); s = str(s); if (!(to instanceof Uint8Array)) throw new TypeError('no Uint8Array'); let read = 0, written = 0; const all = s.length * 3 <= to.length; if (all) { const b = utf8(s); to.set(b); return { read: s.length, written: b.length }; } for (const c of s) { const b = utf8(c); if (written + b.length > to.length) break; to.set(b, written); written += b.length; read += c.length; } return { read, written }; }
}
class TextDecoder {
  constructor(label = 'utf-8', o) { label = str(label); const n = native.encoding(label); if (!n || n === 'replacement') throw new RangeError(`the encoding "${label}" is not known`); this.o$n = n; this.o$fatal = !!o?.fatal; this.o$bom = !!o?.ignoreBOM; this.o$id = 0; }
  get encoding() { return this.o$n; } get fatal() { return this.o$fatal; } get ignoreBOM() { return this.o$bom; }
  decode(x = undefined, o = undefined) {
    let b = null; if (x !== undefined) { b = bytesOf(x); if (!b) throw new TypeError('no bytes'); }
    const more = !!o?.stream; let r;
    try { r = native.decode(b, this.o$n, this.o$fatal, this.o$bom, this.o$id, more); } catch (e) { this.o$id = 0; throw new TypeError(e.message); }
    if (more) { this.o$id = r[0]; return r[1]; } this.o$id = 0; return r;
  }
}
expose(TextEncoder); expose(TextDecoder); branded(TextEncoder, 'o$te'); branded(TextDecoder, 'o$n');
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const toBase64 = (b) => { const out = []; let s = ''; for (let i = 0; i < b.length; i += 3) { const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0); s += B64[n >> 18] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '='); if (s.length > 8000) { out.push(s); s = ''; } } out.push(s); return out.join(''); };
const fromBase64 = (s) => {
  s = s.replace(/[\t\n\f\r ]+/g, ''); if (s.length % 4 === 0) s = s.replace(/==?$/, ''); if (s.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(s)) return null;
  const out = new Uint8Array(Math.floor(s.length * 3 / 4)); let n = 0, bits = 0, j = 0;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); n = (n << 6) | (c >= 97 ? c - 71 : c >= 65 ? c - 65 : c >= 48 ? c + 4 : c === 43 ? 62 : 63); bits += 6; if (bits >= 8) { bits -= 8; out[j++] = (n >> bits) & 255; n &= (1 << bits) - 1; } }
  return out;
};
const btoa = function btoa(s) { need(arguments, 1, 'btoa'); s = str(s); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c > 255) fail('InvalidCharacterError', 'btoa takes only letters up to 255'); b[i] = c; } return toBase64(b); };
const binary = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
const atob = function atob(s) { need(arguments, 1, 'atob'); const b = fromBase64(str(s)); if (!b) fail('InvalidCharacterError', 'this is no base64'); return binary(b); };

class Blob {
  constructor(parts = undefined, o = undefined) {
    const list = [];
    if (parts !== undefined) { const it = isObject(parts) ? parts[Symbol.iterator] : null; if (typeof it !== 'function') throw new TypeError('Blob needs a list'); for (const p of { [Symbol.iterator]: () => it.call(parts) }) list.push(p instanceof Blob || bytesOf(p) ? p : usv(p)); }
    if (o !== undefined && o !== null && !isObject(o)) throw new TypeError('the options are no object');
    const lines = o?.endings === undefined ? 'transparent' : str(o.endings); if (lines !== 'transparent' && lines !== 'native') throw new TypeError(`"${lines}" is no kind of endings`);
    const all = list.map((p) => p instanceof Blob ? p.o$b : typeof p !== 'string' ? bytesOf(p) : utf8(lines === 'native' ? p.replace(/\r\n?/g, '\n') : p));
    const b = new Uint8Array(all.reduce((n, p) => n + p.byteLength, 0)); let i = 0; for (const p of all) { b.set(p, i); i += p.byteLength; }
    this.o$b = b; const t = str(o?.type ?? ''); this.o$t = /[^ -~]/.test(t) ? '' : lower(t);
  }
  get size() { return this.o$b.byteLength; }
  get type() { return this.o$t; }
  slice(a = 0, b = this.size, type = '') { const r = bare(Blob), whole = (x) => { x = +x; const n = Math.floor(x), d = x - n; return Number.isNaN(x) ? 0 : d < .5 || (d === .5 && n % 2 === 0) ? n : n + 1; }; r.o$b = this.o$b.slice(whole(a), whole(b)); type = str(type); r.o$t = /[^ -~]/.test(type) ? '' : lower(type); return r; }
  async text() { return textFrom(this.o$b); }
  async arrayBuffer() { return this.o$b.slice().buffer; }
  async bytes() { return this.o$b.slice(); }
  stream() { return streamOf(this.o$b); }
  textStream() { return textOfStream(this.stream()); }
}
class File extends Blob {
  constructor(parts, name, o = undefined) { need(arguments, 2, 'File'); super(parts, o); this.o$n = usv(name); this.o$m = o?.lastModified === undefined ? Date.now() : Math.trunc(+o.lastModified) || 0; }
  get name() { return this.o$n; } get lastModified() { return this.o$m; } get webkitRelativePath() { return ''; }
}
class FileList { constructor() { illegal(); } get length() { return this.o$l.length; } item(i) { need(arguments, 1, 'item'); return this.o$l[u32(i)] ?? null; } }
define(FileList.prototype, Symbol.iterator, { value: Array.prototype.values, writable: true, configurable: true });
const fileList = (l) => { const f = bare(FileList); f.o$l = l; l.forEach((x, i) => { f[i] = x; }); return f; };
class FileReader extends EventTarget {
  constructor() { super(); this.o$s = 0; this.o$r = this.o$x = null; this.o$n = 0; }
  get readyState() { return this.o$s; } get result() { return this.o$r; } get error() { return this.o$x; }
  o$go(b, how) {
    if (!(b instanceof Blob)) throw new TypeError('no Blob'); if (this.o$s === 1) fail('InvalidStateError', 'something is read already');
    this.o$s = 1; this.o$r = this.o$x = null; const n = ++this.o$n, on = { lengthComputable: true, loaded: b.size, total: b.size };
    later(() => { if (n !== this.o$n) return; fire(this, 'loadstart', { ...on, loaded: 0 }, ProgressEvent); const steps = [() => { if (b.size) fire(this, 'progress', on, ProgressEvent); }, () => { this.o$r = how(b.o$b); this.o$s = 2; fire(this, 'load', on, ProgressEvent); }, () => fire(this, 'loadend', on, ProgressEvent)]; const next = () => { if (n !== this.o$n) return; steps.shift()(); if (steps.length) later(next); }; later(next); });
  }
  readAsText(b, label = undefined) { this.o$go(b, (x) => textBy(x, native.encoding(str(label ?? '')) || native.encoding(/charset=([^;]+)/.exec(b?.type ?? '')?.[1] ?? '') || 'utf-8')); }
  readAsArrayBuffer(b) { this.o$go(b, (x) => x.slice().buffer); }
  readAsDataURL(b) { this.o$go(b, (x) => `data:${b.type || 'application/octet-stream'};base64,${toBase64(x)}`); }
  readAsBinaryString(b) { this.o$go(b, binary); }
  abort() { if (this.o$s !== 1) { this.o$r = null; return; } const n = ++this.o$n; this.o$s = 2; this.o$r = null; this.o$x = new DOMException('the reading was given up', 'AbortError'); fire(this, 'abort', {}, ProgressEvent); if (n === this.o$n) fire(this, 'loadend', {}, ProgressEvent); }
}
constants(FileReader, { EMPTY: 0, LOADING: 1, DONE: 2 });
handlers(FileReader.prototype, ['loadstart', 'progress', 'load', 'abort', 'error', 'loadend']);

/** What is dragged or pasted. Scripts make one to put files into a field, or to try what they do with a drop. */
class DataTransferItem {
  constructor() { illegal(); }
  get kind() { return typeof this.o$v === 'string' ? 'string' : 'file'; } get type() { return this.o$t; }
  getAsString(f) { need(arguments, 1, 'getAsString'); if (f !== null) callable(f, 'the argument of getAsString'); if (f && this.o$in && this.kind === 'string') { const s = this.o$v; later(() => guard(f, undefined, s)); } }
  getAsFile() { return this.o$in && this.kind === 'file' ? this.o$v : null; }
}
class DataTransferItemList {
  constructor() { illegal(); }
  get length() { return this.o$l.length; }
  add(x, type = undefined) {
    need(arguments, 1, 'add'); if (x instanceof File) return this.o$put(x, lower(x.type)); need(arguments, 2, 'add'); x = str(x); type = lower(str(type));
    if (this.o$l.some((i) => i.kind === 'string' && i.o$t === type)) fail('NotSupportedError', `there is text of the kind "${type}" already`); return this.o$put(x, type);
  }
  remove(i) { need(arguments, 1, 'remove'); this.o$out(this.o$l[u32(i)]); }
  clear() { for (const x of [...this.o$l]) this.o$out(x); }
  o$put(v, type) { const x = bare(DataTransferItem); x.o$v = v; x.o$t = type; x.o$in = true; this.o$l.push(x); this.o$number(); return x; }
  o$out(x) { if (!x) return; x.o$in = false; this.o$l.splice(this.o$l.indexOf(x), 1); this.o$number(); }
  /** The numbers as properties, as far as there are items. */
  o$number() { const n = this.o$l.length; for (let i = 0; i < n; i++) define(this, i, { value: this.o$l[i], enumerable: true, configurable: true }); for (let i = n; own.call(this, i); i++) delete this[i]; }
}
define(DataTransferItemList.prototype, Symbol.iterator, { value: Array.prototype.values, writable: true, configurable: true });
const kindOfData = (k) => { k = lower(str(k)); return k === 'text' ? 'text/plain' : k === 'url' ? 'text/uri-list' : k; };
class DataTransfer {
  constructor() { this.o$items = bare(DataTransferItemList); this.o$items.o$l = []; this.o$drop = this.o$may = 'none'; this.o$files = null; }
  get dropEffect() { return this.o$drop; } set dropEffect(v) { v = str(v); if (['none', 'copy', 'link', 'move'].includes(v)) this.o$drop = v; }
  get effectAllowed() { return this.o$may; } set effectAllowed(v) { v = str(v); if (['none', 'copy', 'copyLink', 'copyMove', 'link', 'linkMove', 'move', 'all', 'uninitialized'].includes(v)) this.o$may = v; }
  get items() { return this.o$items; }
  get types() { const l = this.o$items.o$l, out = l.filter((x) => x.kind === 'string').map((x) => x.o$t); if (out.length < l.length) out.push('Files'); return Object.freeze(out); }
  get files() { const l = this.o$items.o$l.filter((x) => x.kind === 'file').map((x) => x.o$v), old = this.o$files; return old && old.length === l.length && l.every((f, i) => f === old.o$l[i]) ? old : this.o$files = fileList(l); }
  o$find(k) { return this.o$items.o$l.find((x) => x.kind === 'string' && x.o$t === k); }
  getData(k) { need(arguments, 1, 'getData'); const url = lower(str(k)) === 'url', s = this.o$find(kindOfData(k))?.o$v ?? ''; return url ? s.split(/\r?\n/).find((x) => x && x[0] !== '#') ?? '' : s; }
  setData(k, v) { need(arguments, 2, 'setData'); k = kindOfData(k); v = str(v); this.o$items.o$out(this.o$find(k)); this.o$items.o$put(v, k); }
  clearData(k = undefined) { if (k !== undefined) { this.o$items.o$out(this.o$find(kindOfData(k))); return; } for (const x of [...this.o$items.o$l]) if (x.kind === 'string') this.o$items.o$out(x); }
  setDragImage() { need(arguments, 3, 'setDragImage'); }
}
for (const C of [Blob, File, FileList, FileReader]) expose(C); if (!host) for (const C of [DataTransferItem, DataTransferItemList, DataTransfer]) expose(C); branded(Blob, 'o$b'); branded(File, 'o$n'); branded(FileReader, 'o$n'); branded(FileList, 'o$l');

class FormData {
  constructor(f = undefined, b = null) {
    this.o$list = [];
    if (f === undefined) return;
    if (!(f instanceof HTMLElement) || !is(f, 'form')) throw new TypeError('no form');
    if (b !== null) { if (!(b instanceof HTMLElement) || !isSubmit(b)) throw new TypeError('this does not send a form'); if (formOf(b) !== f) fail('NotFoundError', 'this button belongs to another form'); }
    const d = entriesOf(f, b); if (!d) fail('InvalidStateError', 'this form is being read already'); this.o$list = d.o$list.slice();
  }
  o$one(k, v, name) { if (v instanceof Blob) return [usv(k), v instanceof File && name === undefined ? v : new File([v], name ?? 'blob', { type: v.type, lastModified: v.lastModified })]; if (name !== undefined) throw new TypeError('only a file has a name'); return [usv(k), usv(v)]; }
  append(k, v, n = undefined) { need(arguments, 2, 'append'); this.o$list.push(this.o$one(k, v, n)); }
  delete(k) { need(arguments, 1, 'delete'); k = usv(k); this.o$list = this.o$list.filter((e) => e[0] !== k); }
  get(k) { need(arguments, 1, 'get'); k = usv(k); return this.o$list.find((e) => e[0] === k)?.[1] ?? null; }
  getAll(k) { need(arguments, 1, 'getAll'); k = usv(k); return this.o$list.filter((e) => e[0] === k).map((e) => e[1]); }
  has(k) { need(arguments, 1, 'has'); k = usv(k); return this.o$list.some((e) => e[0] === k); }
  set(k, v, n = undefined) { need(arguments, 2, 'set'); const e = this.o$one(k, v, n), i = this.o$list.findIndex((x) => x[0] === e[0]); if (i < 0) this.o$list.push(e); else { this.o$list[i] = e; this.o$list = this.o$list.filter((x, j) => j <= i || x[0] !== e[0]); } }
}
pairs(FormData, (d) => d.o$list);
expose(FormData); branded(FormData, 'o$list');
const lines = (s) => s.replace(/\r\n?|\n/g, '\r\n');
const multipart = (d, set = 'UTF-8') => {
  const mark = '----owlFormBoundary' + randomHex(12), q = (s) => s.replace(/\r/g, '%0D').replace(/\n/g, '%0A').replace(/"/g, '%22'), out = [];
  for (const [k, v] of d.o$list) { if (typeof v === 'string') out.push(`--${mark}\r\nContent-Disposition: form-data; name="${q(lines(k))}"\r\n\r\n${v.replace(/\r\n?|\n/g, '\r\n')}\r\n`); else out.push(`--${mark}\r\nContent-Disposition: form-data; name="${q(lines(k))}"; filename="${q(v.name)}"\r\nContent-Type: ${v.type || 'application/octet-stream'}\r\n\r\n`, v, '\r\n'); }
  out.push(`--${mark}--\r\n`); return { mark, body: new Blob(set === 'UTF-8' ? out : out.map((x) => typeof x === 'string' ? native.encodeAs(x, set) : x)).o$b };
};
const readMultipart = (b, mark) => {
  // One letter for each byte: so places in the text are places in the bytes.
  const s = binary(b), d = new FormData(), sep = '--' + mark; let i = s.indexOf(sep); if (i < 0) return null;
  for (;;) {
    i += sep.length; if (s.startsWith('--', i)) return i + 2 === s.length || s.startsWith('\r\n', i + 2) ? d : null; while (s[i] === ' ' || s[i] === '\t') i++; if (!s.startsWith('\r\n', i)) return null; i += 2;
    const e = s.indexOf('\r\n\r\n', i); if (e < 0) return null; const head = textFrom(b.subarray(i, e)); const to = s.indexOf('\r\n' + sep, e + 2); if (to < 0) return null;
    const un = (x) => x.replace(/%0A/g, '\n').replace(/%0D/g, '\r').replace(/%22/g, '"'), name = /content-disposition:[^\r\n]*[; ]name="([^"]*)"/i.exec(head); if (!name) return null; const file = /filename="([^"]*)"/i.exec(head), body = b.subarray(e + 4, Math.max(e + 4, to));
    d.o$list.push([un(name[1]), file ? new File([body], un(file[1]), { type: strip(/content-type:([^\r\n]*)/i.exec(head)?.[1] ?? 'text/plain') }) : body.byteLength ? native.decode(body, 'utf-8', false, true, 0, false) : '']);
    i = to + 2;
  }
};

// ---- Random numbers and hashes. Keys and ciphers are not there, so `subtle` has only `digest`.

class Crypto {
  constructor() { illegal(); }
  getRandomValues(a) { need(arguments, 1, 'getRandomValues'); if (!ArrayBuffer.isView(a) || a instanceof Float32Array || a instanceof Float64Array || a instanceof DataView) fail('TypeMismatchError', 'this is no array of whole numbers'); if (a.byteLength > 65536) fail('QuotaExceededError', 'at most 65536 bytes at once'); bytesOf(a).set(new Uint8Array(native.random(a.byteLength))); return a; }
  randomUUID() { const b = new Uint8Array(native.random(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const h = hex(b); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; }
  get subtle() { return subtle; }
}
const hex = (b) => { let s = ''; for (const x of b) s += (x < 16 ? '0' : '') + x.toString(16); return s; };
const randomHex = (n) => hex(new Uint8Array(native.random(n)));
class SubtleCrypto { constructor() { illegal(); } async digest(name, data) { need(arguments, 2, 'digest'); name = upper(str(isObject(name) ? name.name : name)); const b = bytesOf(data); if (!b) throw new TypeError('no bytes'); if (!['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'].includes(name)) fail('NotSupportedError', `the hash ${name} is not known`); return native.digest(name, b.slice()); } }
expose(Crypto); expose(SubtleCrypto);
const subtle = bare(SubtleCrypto), crypto = bare(Crypto);

// ---- Copies of data and messages are in `pack.js`


// ---- Streams: https://streams.spec.whatwg.org/. The usual kind, and streams of bytes with readers that bring their own memory (`byob`).

const promiseParts = () => { let yes, no; const promise = new Promise((y, n) => { yes = y; no = n; }); return { promise, yes, no }; };
const quiet = (p) => { then.call(p, undefined, () => {}); return p; };
const sizing = (s) => { const h = s?.highWaterMark === undefined ? undefined : +s.highWaterMark; if (h !== undefined && (Number.isNaN(h) || h < 0)) throw new RangeError('highWaterMark is no size'); return [h, s?.size === undefined ? () => 1 : callable(s.size, 'size')]; };
class ReadableStream {
  constructor(source = {}, strategy) {
    if (source === null || !isObject(source)) throw new TypeError('the source is no object');
    if (source.type !== undefined && str(source.type) !== 'bytes') throw new TypeError(`there is no source of the kind ${source.type}`);
    const [h, size] = sizing(strategy), bytes = source.type !== undefined; if (bytes && strategy?.size !== undefined) throw new RangeError('a stream of bytes has no other size'); const auto = bytes ? source.autoAllocateChunkSize : undefined; if (auto !== undefined && !(+auto >= 1)) throw new TypeError('autoAllocateChunkSize is no size'); this.o$s = 'readable'; this.o$reader = null; this.o$err = undefined; this.o$used = false;
    const c = bare(source.type === undefined ? ReadableStreamDefaultController : ReadableByteStreamController); Object.assign(c, { o$on: this, o$q: [], o$n: 0, o$h: h ?? (source.type === undefined ? 1 : 0), o$size: source.type === undefined ? size : (b) => b.byteLength, o$ready: false, o$pulling: false, o$again: false, o$end: false, o$source: source, o$bytes: bytes, o$into: [], o$req: null, o$auto: auto === undefined ? 0 : Math.trunc(+auto) });
    for (const k of ['start', 'pull', 'cancel']) if (source[k] !== undefined) callable(source[k], k);
    this.o$c = c;
    const r = source.start?.(c);
    then.call(Promise.resolve(r), () => { c.o$ready = true; pull(c); }, (e) => breakStream(this, e));
  }
  static from(x) { const it = x?.[Symbol.asyncIterator]?.() ?? x?.[Symbol.iterator]?.(); if (!it) throw new TypeError('nothing to go through'); return new ReadableStream({ async pull(c) { const r = await it.next(); if (r.done) c.close(); else c.enqueue(await r.value); }, async cancel(e) { await it.return?.(e); } }, { highWaterMark: 0 }); }
  get locked() { return this.o$reader !== null; }
  cancel(why) { return this.locked ? Promise.reject(new TypeError('somebody reads this stream')) : cancelStream(this, why); }
  getReader(o) { if (o?.mode !== undefined) { if (str(o.mode) !== 'byob') throw new TypeError(`there is no way of reading "${o.mode}"`); return new ReadableStreamBYOBReader(this); } return new ReadableStreamDefaultReader(this); }
  pipeThrough(t, o) { if (!isObject(t) || !(t.readable instanceof ReadableStream) || !(t.writable instanceof WritableStream)) throw new TypeError('no pair of streams'); if (this.locked || t.writable.locked) throw new TypeError('somebody uses this stream'); quiet(this.pipeTo(t.writable, o)); return t.readable; }
  pipeTo(to, o = {}) { if (to instanceof WritableStream && !this.locked && !to.locked) this.o$used = true; return this.o$pipe(to, o); }
  async o$pipe(to, o) {
    if (!(to instanceof WritableStream)) throw new TypeError('no WritableStream'); if (this.locked || to.locked) throw new TypeError('somebody uses this stream');
    const r = this.getReader(), w = to.getWriter(), { signal, preventClose, preventAbort, preventCancel } = o ?? {};
    const stop = promiseParts(); quiet(stop.promise); if (signal) { if (signal.aborted) stop.no([signal.reason]); else signal.o$then(() => stop.no([signal.reason])); }
    try {
      for (;;) {
        await Promise.race([w.ready.catch(() => {}), stop.promise]);
        if (to.o$s !== 'writable') { const e = to.o$s === 'errored' ? to.o$err : new TypeError('this stream is closed'); if (!preventCancel) await r.cancel(e).catch(() => {}); throw e; }
        let x; try { x = await Promise.race([readOne(r), stop.promise]); } catch (e) { if (Array.isArray(e) && signal?.aborted) throw e; if (!preventAbort) await w.abort(e).catch(() => {}); throw e; }
        if (x.done) break; quiet(w.write(x.value));
      }
      if (!preventClose) await w.close(); else await to.o$last;
    } catch (e) { if (Array.isArray(e) && signal?.aborted) { if (!preventAbort) await w.abort(e[0]).catch(() => {}); if (!preventCancel) await r.cancel(e[0]).catch(() => {}); throw e[0]; } throw e; } finally { r.releaseLock(); w.releaseLock(); }
  }
  tee() { return teeStream(this, false); }
  values(o) { const r = this.getReader(), keep = !!o?.preventCancel; let last = Promise.resolve(); const it = Object.create(AsyncIteratorProto); it.next = () => last = last.then(async () => { if (it.over) return { value: undefined, done: true }; try { const x = await r.read(); if (x.done) { it.over = true; r.releaseLock(); } return x; } catch (e) { it.over = true; r.releaseLock(); throw e; } }); it.return = (v) => last = last.then(async () => { if (!it.over) { it.over = true; const p = keep ? null : cancelStream(r.o$on, v); r.releaseLock(); await p; } return { value: v, done: true }; }); return it; }
}
/** One reading without a promise that looks for `then` in what came: a page can put one on every object. */
const readOne = (r) => new Promise((yes, no) => r.o$read({ yes: ({ value, done }) => yes({ __proto__: null, value, done }), no }));
/** Two streams of one. `copy`: the second gets its own data, for bodies. */
const teeStream = (s, copy) => {
  const r = s.getReader(), bytes = s.o$c.o$bytes, out = [], gone = [false, false], why = [], over = promiseParts(); let reading = false, again = false;
  const more = () => {
    if (reading) { again = true; return; } reading = true;
    r.o$read({ yes: ({ done, value }) => {
      reading = false; if (done) { out.forEach((s, i) => { if (!gone[i] && s.o$s === 'readable') try { s.o$c.close(); if (s.o$c.o$into.length) s.o$c.byobRequest.respond(0); } catch { /* It is closed. */ } }); over.yes(); return; }
      try { const second = gone[1] ? null : bytes ? value.slice() : copy ? structuredClone(value) : value; if (!gone[0]) out[0].o$c.enqueue(value); if (!gone[1]) out[1].o$c.enqueue(second); } catch (e) { for (const s of out) breakStream(s, e); over.yes(cancelStream(s, e)); return; }
      if (again) { again = false; more(); }
    }, no: () => {} });
  };
  for (const i of [0, 1]) out.push(new ReadableStream({ type: bytes ? 'bytes' : undefined, pull: more, cancel(e) { gone[i] = true; why[i] = e; if (gone[0] && gone[1]) over.yes(cancelStream(s, why)); return over.promise; } }));
  then.call(r.closed, undefined, (e) => { for (const s of out) breakStream(s, e); over.yes(); });
  return out;
};
const textOfStream = (s) => s.pipeThrough(new TextDecoderStream());
const AsyncIteratorProto = Object.getPrototypeOf(Object.getPrototypeOf(async function* () {}.prototype));
define(ReadableStream.prototype, Symbol.asyncIterator, { value: ReadableStream.prototype.values, writable: true, configurable: true });
const pull = (c) => {
  const s = c.o$on; if (!c.o$ready || c.o$end || s.o$s !== 'readable' || !(s.o$reader?.o$wants.length || c.o$h - c.o$n > 0)) return; if (c.o$pulling) { c.o$again = true; return; }
  c.o$pulling = true; let r; try { r = c.o$source.pull?.(c); } catch (e) { breakStream(s, e); return; }
  then.call(Promise.resolve(r), () => { c.o$pulling = false; if (c.o$again) { c.o$again = false; pull(c); } }, (e) => breakStream(s, e));
};
const finishStream = (s) => {
  if (s.o$s !== 'readable') return; s.o$s = 'closed'; const r = s.o$reader; if (!r) return;
  // Who brought memory gets it back when the source has answered.
  if (!(r instanceof ReadableStreamBYOBReader)) for (const w of r.o$wants.splice(0)) w.yes({ value: undefined, done: true }); r.o$end.yes();
};
const breakStream = (s, e) => { if (s.o$s !== 'readable') return; s.o$s = 'errored'; s.o$err = e; const c = s.o$c; c.o$q = []; c.o$n = 0; c.o$into = []; forgetRequest(c); const r = s.o$reader; if (r) { for (const w of r.o$wants.splice(0)) w.no(e); r.o$end.no(e); } };
const cancelStream = (s, why) => {
  s.o$used = true; if (s.o$s === 'closed') return Promise.resolve(); if (s.o$s === 'errored') return Promise.reject(s.o$err);
  const c = s.o$c; c.o$q = []; c.o$n = 0; c.o$into = []; forgetRequest(c); finishStream(s); if (s.o$reader) for (const w of s.o$reader.o$wants.splice(0)) w.yes({ value: undefined, done: true });
  try { return then.call(Promise.resolve(c.o$source.cancel?.(why)), () => undefined); } catch (e) { return Promise.reject(e); }
};
class ReadableStreamDefaultController {
  constructor() { illegal(); }
  get desiredSize() { const s = this.o$on.o$s; return s === 'errored' ? null : s === 'closed' ? 0 : this.o$h - this.o$n; }
  close() { if (this.o$end || this.o$on.o$s !== 'readable') throw new TypeError('this stream is closed already'); this.o$end = true; if (!this.o$q.length) finishStream(this.o$on); }
  enqueue(x) {
    const s = this.o$on; if (this.o$end || s.o$s !== 'readable') throw new TypeError('this stream is closed'); 
    const w = s.o$reader?.o$wants.shift(); if (w) w.yes({ value: x, done: false }); else { let n; try { n = +this.o$size.call(undefined, x); if (!(n >= 0) || n === Infinity) throw new RangeError('no size'); } catch (e) { breakStream(s, e); throw e; } this.o$q.push([x, n]); this.o$n += n; } pull(this);
  }
  error(e) { breakStream(this.o$on, e); }
}
const forgetRequest = (c) => { if (c.o$req) { c.o$req.o$c = null; c.o$req.o$v = null; c.o$req = null; } };
/** Moves bytes that wait into the memory that a reader brought. Is it enough? */
const fillFrom = (c, d) => {
  while (c.o$q.length && d.filled < d.length) { const e = c.o$q[0], n = Math.min(e.byteLength, d.length - d.filled); new Uint8Array(d.buffer, d.offset + d.filled, n).set(e.subarray(0, n)); d.filled += n; c.o$n -= n; if (n === e.byteLength) c.o$q.shift(); else c.o$q[0] = e.subarray(n); }
  return d.filled >= d.min;
};
/** Gives a filled piece of memory to who waits for it. What does not make a whole element goes back into the queue. */
const giveInto = (c, d, done = false) => {
  const rest = d.filled % d.size; if (rest) { c.o$q.unshift(new Uint8Array(d.buffer.slice(d.offset + d.filled - rest, d.offset + d.filled))); c.o$n += rest; d.filled -= rest; }
  c.o$on.o$reader?.o$wants.shift()?.yes({ value: new d.C(d.buffer.transfer(), d.offset, d.filled / d.size), done });
};
const serve = (c) => { while (c.o$into.length && c.o$q.length) { if (!fillFrom(c, c.o$into[0])) return; giveInto(c, c.o$into.shift()); } if (c.o$end && !c.o$q.length) finishStream(c.o$on); };
class ReadableByteStreamController {
  constructor() { illegal(); }
  get byobRequest() { const d = this.o$into[0]; if (!this.o$req && d) { const r = this.o$req = bare(ReadableStreamBYOBRequest); r.o$c = this; r.o$v = new Uint8Array(d.buffer, d.offset + d.filled, d.length - d.filled); } return this.o$req; }
  get desiredSize() { const s = this.o$on.o$s; return s === 'errored' ? null : s === 'closed' ? 0 : this.o$h - this.o$n; }
  close() { const s = this.o$on; if (this.o$end || s.o$s !== 'readable') throw new TypeError('this stream is closed already'); this.o$end = true; if (this.o$q.length) return; const d = this.o$into[0]; if (d && d.filled % d.size) { const e = new TypeError('the stream ended in the middle of an element'); breakStream(s, e); throw e; } finishStream(s); }
  enqueue(x) {
    const s = this.o$on; if (!ArrayBuffer.isView(x)) throw new TypeError('no bytes'); if (!x.byteLength || x.buffer.detached) throw new TypeError('these are no bytes any more'); if (this.o$end || s.o$s !== 'readable') throw new TypeError('this stream is closed');
    const at = x.byteOffset, n = x.byteLength, b = new Uint8Array(x.buffer.transfer(), at, n), d = this.o$into[0]; if (d) { forgetRequest(this); d.buffer = d.buffer.transfer(); }
    if (s.o$reader instanceof ReadableStreamDefaultReader && s.o$reader.o$wants.length && !this.o$q.length) { if (d) this.o$into.shift(); s.o$reader.o$wants.shift().yes({ value: b, done: false }); } else { this.o$q.push(b); this.o$n += n; serve(this); }
    pull(this);
  }
  error(e) { breakStream(this.o$on, e); }
}
class ReadableStreamBYOBRequest {
  constructor() { illegal(); }
  get view() { return this.o$v; }
  respond(n) { need(arguments, 1, 'respond'); if (!this.o$c) throw new TypeError('this was answered already'); if (this.o$v.buffer.detached) throw new TypeError('this memory was given away'); this.o$put(+n || 0, null); }
  respondWithNewView(v) { need(arguments, 1, 'respondWithNewView'); if (!ArrayBuffer.isView(v)) throw new TypeError('no view'); if (!this.o$c) throw new TypeError('this was answered already'); if (v.buffer.detached) throw new TypeError('this memory was given away'); const d = this.o$c.o$into[0]; if (v.byteOffset !== d.offset + d.filled || v.buffer.byteLength !== d.buffer.byteLength) throw new RangeError('this is another piece of memory'); this.o$put(v.byteLength, v.buffer); }
  o$put(n, buffer) {
    const c = this.o$c, s = c.o$on, d = c.o$into[0]; if (s.o$s === 'closed') { if (n) throw new TypeError('this stream is closed'); } else { if (!n) throw new TypeError('nothing was written'); if (d.filled + n > d.length) throw new RangeError('more than there is room for'); }
    forgetRequest(c); d.buffer = (buffer ?? d.buffer).transfer(); d.filled += n;
    if (s.o$s === 'closed') { while (c.o$into.length) giveInto(c, c.o$into.shift(), true); return; }
    if (d.filled >= d.min) { c.o$into.shift(); giveInto(c, d); serve(c); } pull(c);
  }
}
/** What readers have in common. */
const joinReader = (r, s) => { if (!(s instanceof ReadableStream)) throw new TypeError('no ReadableStream'); if (s.locked) throw new TypeError('somebody reads this stream already'); s.o$reader = r; r.o$on = s; r.o$wants = []; r.o$end = promiseParts(); quiet(r.o$end.promise); if (s.o$s === 'closed') r.o$end.yes(); else if (s.o$s === 'errored') r.o$end.no(s.o$err); };
const leaveReader = (r) => { const s = r.o$on; if (!s) return; const e = new TypeError('this reader was let go'); if (s.o$s === 'readable') r.o$end.no(e); else { r.o$end = promiseParts(); r.o$end.no(e); quiet(r.o$end.promise); } s.o$reader = null; r.o$on = null; if (s.o$c.o$into.length) { s.o$c.o$into.length = 1; s.o$c.o$into[0].min = s.o$c.o$into[0].size = 1; s.o$c.o$into[0].C = Uint8Array; } for (const w of r.o$wants.splice(0)) w.no(e); };
class ReadableStreamBYOBReader {
  constructor(s) { if (s instanceof ReadableStream && !s.locked && !s.o$c.o$bytes) throw new TypeError('this is no stream of bytes'); joinReader(this, s); }
  get closed() { return this.o$end.promise; }
  async read(view, o = {}) {
    if (!ArrayBuffer.isView(view)) throw new TypeError('no view'); if (!view.byteLength || view.buffer.detached) throw new TypeError('there is no room in this'); const size = view.BYTES_PER_ELEMENT ?? 1, min = o?.min === undefined ? 1 : Math.trunc(+o.min);
    if (!(min > 0)) throw new TypeError('min is no number of elements'); if (min * size > view.byteLength) throw new RangeError('min is more than there is room for'); const s = this.o$on; if (!s) throw new TypeError('this reader was let go'); s.o$used = true;
    const c = s.o$c, C = view.constructor, offset = view.byteOffset, length = view.byteLength, d = { buffer: view.buffer.transfer(), offset, length, filled: 0, min: min * size, size, C };
    if (s.o$s === 'errored') throw s.o$err; if (s.o$s === 'closed') return { value: new C(d.buffer, offset, 0), done: true }; const w = promiseParts();
    if (!c.o$into.length && c.o$n && fillFrom(c, d)) { this.o$wants.unshift(w); giveInto(c, d); if (c.o$end && !c.o$q.length) finishStream(s); else pull(c); return w.promise; }
    if (c.o$end) { const e = new TypeError('the stream ended in the middle of an element'); breakStream(s, e); throw e; }
    c.o$into.push(d); this.o$wants.push(w); pull(c); return w.promise;
  }
  cancel(why) { return this.o$on ? cancelStream(this.o$on, why) : Promise.reject(new TypeError('this reader was let go')); }
  releaseLock() { leaveReader(this); }
}
class ReadableStreamDefaultReader {
  constructor(s) { joinReader(this, s); }
  get closed() { return this.o$end.promise; }
  read() { if (!this.o$on) return Promise.reject(new TypeError('this reader was let go')); const w = promiseParts(); this.o$read(w); return w.promise; }
  /** `w.yes` and `w.no` are called with what comes, maybe at once. */
  o$read(w) {
    const s = this.o$on, c = s.o$c; s.o$used = true;
    if (s.o$s === 'errored') { w.no(s.o$err); return; } if (s.o$s === 'closed') { w.yes({ value: undefined, done: true }); return; }
    if (c.o$q.length) { let x; if (c.o$bytes) { x = c.o$q.shift(); c.o$n -= x.byteLength; } else { let n; [x, n] = c.o$q.shift(); c.o$n = c.o$q.length ? c.o$n - n : 0; } if (c.o$end && !c.o$q.length) finishStream(s); else pull(c); w.yes({ value: x, done: false }); return; }
    if (c.o$auto && !c.o$into.length) c.o$into.push({ buffer: new ArrayBuffer(c.o$auto), offset: 0, length: c.o$auto, filled: 0, min: 1, size: 1, C: Uint8Array });
    this.o$wants.push(w); pull(c);
  }
  cancel(why) { return this.o$on ? cancelStream(this.o$on, why) : Promise.reject(new TypeError('this reader was let go')); }
  releaseLock() { leaveReader(this); }
}
class WritableStream {
  constructor(sink = {}, strategy) {
    if (sink?.type !== undefined) throw new RangeError('this kind is not known'); const [h, size] = sizing(strategy); sink ??= {};
    this.o$s = 'writable'; this.o$err = undefined; this.o$writer = null; this.o$sink = sink; this.o$h = h ?? 1; this.o$size = size; this.o$n = 0; this.o$closing = false; this.o$room = promiseParts(); this.o$end = promiseParts(); quiet(this.o$end.promise); quiet(this.o$room.promise); if (this.o$h > 0) this.o$room.yes();
    const c = this.o$c = bare(WritableStreamDefaultController); c.o$on = this; c.o$stop = new AbortController();
    this.o$last = then.call(Promise.resolve(sink.start?.(c)), undefined, (e) => breakSink(this, e));
  }
  get locked() { return this.o$writer !== null; }
  abort(why) { return this.locked ? Promise.reject(new TypeError('somebody writes to this stream')) : abortSink(this, why); }
  close() { return this.locked ? Promise.reject(new TypeError('somebody writes to this stream')) : closeSink(this); }
  getWriter() { return new WritableStreamDefaultWriter(this); }
}
const breakSink = (s, e) => { if (s.o$s !== 'writable') return; s.o$s = 'errored'; s.o$err = e; s.o$room.no(e); s.o$room = promiseParts(); quiet(s.o$room.promise); s.o$room.no(e); s.o$end.no(e); };
const writeSink = (s, x) => {
  if (s.o$s === 'errored') return Promise.reject(s.o$err); if (s.o$s === 'closed' || s.o$closing) return Promise.reject(new TypeError('this stream is closed'));
  let n; try { n = +s.o$size.call(undefined, x); } catch (e) { breakSink(s, e); return Promise.reject(e); }
  const full = s.o$h - s.o$n <= 0; s.o$n += n; if (!full && s.o$h - s.o$n <= 0) { s.o$room = promiseParts(); quiet(s.o$room.promise); }
  const p = s.o$last = s.o$last.then(async () => { if (s.o$s === 'errored') throw s.o$err; try { await s.o$sink.write?.(x, s.o$c); } catch (e) { breakSink(s, e); throw e; } finally { s.o$n -= n; if (s.o$s === 'writable' && s.o$h - s.o$n > 0) s.o$room.yes(); } });
  s.o$last = quiet(p).catch(() => {}); return p;
};
const closeSink = (s) => {
  if (s.o$s !== 'writable' || s.o$closing) return Promise.reject(s.o$s === 'errored' ? s.o$err : new TypeError('this stream is closed already')); s.o$closing = true; s.o$room.yes();
  const p = s.o$last.then(async () => { if (s.o$s === 'errored') throw s.o$err; try { await s.o$sink.close?.(); s.o$s = 'closed'; s.o$end.yes(); } catch (e) { breakSink(s, e); throw e; } }); s.o$last = quiet(p).catch(() => {}); return p;
};
const abortSink = (s, why) => { if (s.o$s !== 'writable') return Promise.resolve(); breakSink(s, why); giveUp(s.o$c.o$stop.o$signal, why === undefined ? new DOMException('This operation was aborted', 'AbortError') : why); return s.o$last.then(async () => { await s.o$sink.abort?.(why); }); };
class WritableStreamDefaultController { constructor() { illegal(); } get signal() { return this.o$stop.signal; } error(e) { breakSink(this.o$on, e); } }
class WritableStreamDefaultWriter {
  constructor(s) { if (!(s instanceof WritableStream)) throw new TypeError('no WritableStream'); if (s.locked) throw new TypeError('somebody writes to this stream already'); s.o$writer = this; this.o$on = s; }
  o$get() { if (!this.o$on) throw new TypeError('this writer was let go'); return this.o$on; }
  get closed() { return this.o$on ? this.o$on.o$end.promise : Promise.reject(new TypeError('this writer was let go')); } get ready() { return this.o$on ? this.o$on.o$room.promise : Promise.reject(new TypeError('this writer was let go')); }
  get desiredSize() { const s = this.o$get(); return s.o$s === 'errored' ? null : s.o$s === 'closed' ? 0 : s.o$h - s.o$n; }
  async write(x) { return writeSink(this.o$get(), x); } async close() { return closeSink(this.o$get()); } async abort(e) { return abortSink(this.o$get(), e); }
  releaseLock() { if (this.o$on) { this.o$on.o$writer = null; this.o$on = null; } }
}
class TransformStream {
  constructor(t = {}, a, b) {
    t ??= {}; const c = bare(TransformStreamDefaultController), [h] = sizing(b); let rc, room = promiseParts();
    this.o$r = new ReadableStream({ start: (x) => { rc = x; }, pull: () => { room.yes(); room = promiseParts(); }, cancel: async (e) => { await t.cancel?.(e); breakSink(this.o$w, e); } }, { highWaterMark: h ?? 0, size: b?.size });
    c.o$rc = rc; c.o$end = () => { breakSink(this.o$w, new TypeError('this stream was ended')); }; c.o$break = (e) => { breakStream(this.o$r, e); breakSink(this.o$w, e); };
    let ready; this.o$w = new WritableStream({ start: () => ready = Promise.resolve(t.start?.(c)), write: async (x) => { while (rc.desiredSize <= 0 && !this.o$r.o$reader?.o$wants.length && this.o$r.o$s === 'readable') await room.promise; try { if (t.transform) await t.transform(x, c); else c.enqueue(x); } catch (e) { breakStream(this.o$r, e); throw e; } }, close: async () => { try { await t.flush?.(c); if (this.o$r.o$s === 'readable' && !rc.o$end) rc.close(); } catch (e) { breakStream(this.o$r, e); throw e; } }, abort: async (e) => { await t.cancel?.(e); breakStream(this.o$r, e); } }, a);
    void ready;
  }
  get readable() { return this.o$r; } get writable() { return this.o$w; }
}
class TransformStreamDefaultController { constructor() { illegal(); } get desiredSize() { return this.o$rc.desiredSize; } enqueue(x) { this.o$rc.enqueue(x); } error(e) { this.o$break(e); } terminate() { if (!this.o$rc.o$end) this.o$rc.close(); this.o$end(); } }
class CountQueuingStrategy { constructor(o) { this.o$h = +o.highWaterMark; } get highWaterMark() { return this.o$h; } get size() { return countSize; } }
class ByteLengthQueuingStrategy { constructor(o) { this.o$h = +o.highWaterMark; } get highWaterMark() { return this.o$h; } get size() { return byteSize; } }
const countSize = function size() { return 1; }, byteSize = function size(x) { return x.byteLength; };
class TextDecoderStream { constructor(label = undefined, o = undefined) { const d = new TextDecoder(label, o); this.o$d = d; this.o$t = new TransformStream({ transform(x, c) { if (!isObject(x) || !bytesOf(x)) throw new TypeError('no bytes'); const s = d.decode(x, { stream: true }); if (s) c.enqueue(s); }, flush(c) { const s = d.decode(); if (s) c.enqueue(s); } }); } get readable() { return this.o$t.readable; } get writable() { return this.o$t.writable; } get encoding() { return this.o$d.encoding; } get fatal() { return this.o$d.fatal; } get ignoreBOM() { return this.o$d.ignoreBOM; } }
class TextEncoderStream { constructor() { let half = ''; this.o$t = new TransformStream({ transform(x, c) { x = half + str(x); half = ''; if (/[\ud800-\udbff]$/.test(x)) { half = x.slice(-1); x = x.slice(0, -1); } if (x) c.enqueue(utf8(x)); }, flush(c) { if (half) c.enqueue(utf8('\ufffd')); } }); } get encoding() { return 'utf-8'; } get readable() { return this.o$t.readable; } get writable() { return this.o$t.writable; } }
for (const C of [ReadableStream, ReadableStreamDefaultController, ReadableByteStreamController, ReadableStreamBYOBRequest, ReadableStreamBYOBReader, ReadableStreamDefaultReader, WritableStream, WritableStreamDefaultController, WritableStreamDefaultWriter, TransformStream, TransformStreamDefaultController, CountQueuingStrategy, ByteLengthQueuingStrategy, TextDecoderStream, TextEncoderStream]) expose(C); branded(TextDecoderStream, 'o$t'); branded(TextEncoderStream, 'o$t');
const streamOf = (b) => new ReadableStream({ type: 'bytes', start(c) { if (b.byteLength) c.enqueue(b.slice()); c.close(); } });
