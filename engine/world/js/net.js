// ---- The network: https://fetch.spec.whatwg.org/ and https://xhr.spec.whatwg.org/
//
// This process has none. It asks the keeper, who decides what goes out and what may come in.

let lastRequest = 0;
/** The number of the next request. Workers count along, so that an answer finds the one who asked. */
const nextRequest = host ? host.nextRequest : kin ? kin.nextRequest : () => { requests++; return ++lastRequest; };
/** Requests on their way: number to what is done with the answer, when it began, and whether the page has to wait for it. */
const running = host ? { get: host.running.get, delete: host.running.delete, set: (id, r) => host.running.set(id, { ...r, done: (j, b) => r.done(j, b && takeOver(b)) }) } : kin ? kin.running(me, (b) => takeOver(b)) : new Map();
/** Bytes from another world, as a buffer of this one. */
const takeOver = (b) => moveBuffer.call(b), moveBuffer = ArrayBuffer.prototype.transfer;
let requests = 0;
/** What the keeper has to know of who asks: a worker of a `data:` address belongs to no website, and this clock may be ahead. */
const marked = (o) => { if (host?.alone) o.alone = true; const n = Math.round(ahead_of()); if (n > 0) o.ahead = n; return o; };
/** Sends a request. `done(head, buffer)`: the head has `error` when nothing came. With `stream: true` the keeper may give the answer in pieces, each with `more`; the last call has none. */
const send = (o, body, done) => {
  const id = nextRequest();
  // Nobody can read the answer to `no-cors`, `keepalive` is for what may go out after the page, and some requests say that they only fetch ahead.
  running.set(id, { done, begun: native.now(), url: o.url, brief: o.mode === 'no-cors' || o.keep === true || o.low === true, got: 0, stream: o.stream === true }); if (!o.keep) delete o.keep; delete o.low;
  if (tally.policed && o.mode !== 'worker') running.set(id, { ...running.get(id), done: ledAway(o.mode === 'script' || o.for === 'script' ? 'script-src-elem' : 'connect-src', o.url, done) });
  // The keeper ends a page that says so much at once.
  marked(o);
  if (body?.byteLength > 33554432) { if (!host) say({ do: 'limit', kind: 'up' }); later(() => arrived({ id, error: 'more than 32 MB to send at once' })); return id; }
  // A worker is not where the page is, and a page may name another address of its own.
  const from = o.from ?? ((host || kin) && document.o$url); delete o.from; if (from && /^https?:/.test(from)) o.referrer = /@/.test(from) ? native.urlSet(native.urlSet(from, 'password', '')[0], 'username', '')[0] : from;
  if (host && !o.policy && document.o$policy) o.policy = document.o$policy;
  // Large files come in pieces, so that the keeper does not hold them.
  if (o.for === undefined || o.for === 'script') o.parts = true;
  say({ do: 'fetch', id, method: 'GET', head: [], mode: 'cors', credentials: 'same-origin', redirect: 'follow', ...o }, body ?? undefined);
  return id;
};
/** All pieces in one buffer. Each is given back as soon as it is copied. */
const joined = (pieces) => { let size = 0; for (const p of pieces) size += p.byteLength; const all = new Uint8Array(size); let at = 0; for (const p of pieces) { all.set(new Uint8Array(p), at); at += p.byteLength; moveBuffer.call(p, 0); } return all.buffer; };
const arrived = (j, buffer) => {
  if (j.cookies !== undefined) cookies = j.cookies;
  const r = running.get(j.id); if (!r) return; r.got += buffer?.byteLength ?? 0;
  if (r.stream === false && (j.more || r.pieces)) {
    if (!r.pieces) { r.head = j; r.pieces = []; } if (buffer?.byteLength) r.pieces.push(buffer); if (j.more) return;
    if (j.error === undefined) { buffer = joined(r.pieces); j = { ...r.head, more: undefined }; } else buffer = undefined; r.pieces = undefined;
  }
  if (!j.more) { running.delete(j.id); if (r.url) cameFrom(r, j); } r.done(j, buffer);
};
/** Ends a request that nobody waits for any more. */
const letGo = (id) => { if (running.delete(id)) say({ do: 'stop', id }); };
/** `window.stop()`: what scripts have asked for ends. */
const haltAll = () => { for (const [id, r] of [...running]) if (r.halts) { letGo(id); later(() => r.done({ error: 'the page was stopped', halted: true })); } };
let cookies = '';
/** `data:` and `blob:` are answered here. */
/** Kinds of addresses without a network that the policy of the page refuses, such as `worker blob:`. All others are held against it by the keeper. */
const refused = host ? host.refused : kin ? kin.refused : new Set();
const REFUSED = { error: 'the policy of the page refuses this address (Content-Security-Policy)' };
const nearby = (url, kind = 'connect', kept) => {
  if (tally.policed && (kind === 'connect' ? refuses(document, 'connect-src', url) : kind === 'style' || kind === 'image' ? refuses(document, kind === 'style' ? 'style-src-elem' : 'img-src', url, null, true) : false)) return REFUSED;
  if (refused.size && refused.has(`${kind} ${url.slice(0, 5)}`)) return REFUSED;
  if (url.startsWith('blob:')) { const b = kept ?? blobs.get(url.replace(/#.*$/, '')); return b ? { status: 200, url, head: [['content-type', b.type], ['content-length', String(b.size)]], body: new Uint8Array(b.o$b).buffer } : { error: 'this blob is gone' }; }
  if (url.startsWith('data:')) { const m = /^data:([^,]*),([^]*)$/.exec(url.replace(/#.*$/, '')); if (!m) return { error: 'this is no data' }; let type = strip(m[1]), b; const s = m[2].includes('%') ? percentBytes(m[2]) : utf8(m[2]); if (/;\s*base64$/i.test(type)) { type = type.replace(/;\s*base64$/i, ''); b = fromBase64(binary(s)); if (!b) return { error: 'this is no base64' }; } else b = s; if (type.startsWith(';')) type = 'text/plain' + type; return { status: 200, url, head: [['content-type', type || 'text/plain;charset=US-ASCII']], body: b.slice().buffer }; }
  return null;
};
const percentBytes = (s) => { const b = utf8(s), out = new Uint8Array(b.length); let n = 0; for (let i = 0; i < b.length; i++) { const h = b[i] === 37 ? parseInt(String.fromCharCode(b[i + 1], b[i + 2]), 16) : NaN; if (Number.isNaN(h) || !/^[0-9a-f]{2}$/i.test(String.fromCharCode(b[i + 1], b[i + 2]))) out[n++] = b[i]; else { out[n++] = h; i += 2; } } return out.slice(0, n); };

const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/, valueOf_ = (v) => { v = str(v); if (/[^\0-\xff]/.test(v)) throw new TypeError('a header has only letters up to 255'); return v.replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, ''); };
const FORBIDDEN = new Set('accept-charset accept-encoding access-control-request-headers access-control-request-method connection content-length cookie cookie2 date dnt expect host keep-alive origin referer set-cookie te trailer transfer-encoding upgrade via'.split(' '));
const isForbidden = (k, v = '') => { k = lower(k); return FORBIDDEN.has(k) || (/^x-(http-method|http-method-override|method-override)$/.test(k) && v.split(',').some((m) => /^(connect|trace|track)$/i.test(m.trim()))) || k.startsWith('proxy-') || k.startsWith('sec-'); };
/** What may be said to another website without asking it. */
const isHarmless = (k, v) => {
  if (v.length > 128) return false; const odd = /[\0-\x08\x0a-\x1f"():<>?@[\\\]{}\x7f]/;
  switch (k) { case 'accept': return !odd.test(v); case 'accept-language': case 'content-language': return !/[^0-9A-Za-z *,.;=-]/.test(v); case 'content-type': return !odd.test(v) && ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'].includes(mimeOf(v)?.type); }
  return false;
};
/** A kind such as `text/html; charset=x`: `{ type, charset }`. */
const mimeOf = (s) => {
  const m = /^[\t\n\r ]*([!#$%&'*+\-.^_`|~0-9A-Za-z]+\/[!#$%&'*+\-.^_`|~0-9A-Za-z]+)[\t\n\r ]*(?:;([^]*))?$/.exec(s); if (!m) return null;
  for (const p of (m[2] ?? '').matchAll(/[\t\n\r ]*([^;=]*)(?:=(?:"((?:[^"\\]|\\[^])*)"?[^;]*|([^;]*)))?(?:;|$)/g)) { if (!p[0]) break; const v = p[2] !== undefined ? p[2].replace(/\\([^])/g, '$1') : p[3]?.replace(/[\t\n\r ]+$/, ''); if (lower(p[1]) === 'charset' && v && (p[2] !== undefined || /^[\t -~\x80-\xff]*$/.test(v))) return { type: lower(m[1]), charset: v }; }
  return { type: lower(m[1]), charset: null };
};
/** The same as the standard writes it: small letters where they do not count, no gaps, each name once. `set`: with this charset instead of its own. */
const mimeText = (s, set) => {
  const m = /^[\t\n\r ]*([!#$%&'*+\-.^_`|~0-9A-Za-z]+\/[!#$%&'*+\-.^_`|~0-9A-Za-z]+)[\t\n\r ]*(?:;([^]*))?$/.exec(s ?? ''); if (!m) return ''; const all = new Map();
  for (const p of (m[2] ?? '').matchAll(/[\t\n\r ]*([^;=]*)(?:=(?:"((?:[^"\\]|\\[^])*)"?[^;]*|([^;]*)))?(?:;|$)/g)) {
    if (!p[0]) break; const k = lower(p[1]), v = p[2] !== undefined ? p[2].replace(/\\([^])/g, '$1') : p[3]?.replace(/[\t\n\r ]+$/, '');
    if (TOKEN.test(k) && v !== undefined && (v || p[2] !== undefined) && /^[\t -~\x80-\xff]*$/.test(v) && !all.has(k)) all.set(k, v);
  }
  if (set) all.set('charset', set); let out = lower(m[1]); for (const [k, v] of all) out += `;${k}=${TOKEN.test(v) ? v : `"${v.replace(/["\\]/g, '\\$&')}"`}`; return out;
};
/** Of several `Content-Type` the last one that is a kind. */
const lastMime = (s) => { let out = ''; for (const p of s?.match(/(?:"(?:[^"\\]|\\[^])*"?|[^,"])+/g) ?? []) { const m = mimeOf(p); if (m && m.type !== '*/*') out = mimeText(p, m.charset === null && out && mimeOf(out).type === m.type ? mimeOf(out).charset : undefined); } return out; };
/** The kind that several `Content-Type` say together. */
const mimeOfAll = (s) => { let out = null; for (const p of s?.match(/(?:"(?:[^"\\]|\\[^])*"?|[^,"])+/g) ?? []) { const m = mimeOf(p); if (!m || m.type === '*/*') continue; if (out && out.type === m.type) m.charset ??= out.charset; out = m; } return out; };
const SAFE = new Set(['accept', 'accept-language', 'content-language', 'content-type', 'range']);
const nameOf_ = (k) => { k = str(k); if (/[^\0-\xff]/.test(k)) throw new TypeError('the name of a header has only letters up to 255'); return k; };
/** Asks without any trace in a Proxy. */
let isHeaders;
/** Entries are `[small letters, value, as it was written]`. */
class Headers {
  #own; static { isHeaders = (x) => #own in x; }
  constructor(init = undefined) { this.o$l = []; this.o$g = ''; if (init !== undefined) { if (!isObject(init)) throw new TypeError('no headers'); this.o$fill(init); } }
  o$fill(init) { if (!isObject(init)) throw new TypeError('no headers'); for (const [k, v, n] of isHeaders(init) && init[Symbol.iterator] === Headers.prototype.entries ? init.o$l : pairsFrom(init, 'Headers', nameOf_, valueOf_)) this.append(n ?? k, v); }
  /** As they go out: one line for each name, written as the first one was. How long each of the harmless ones is counts, so they stay apart. */
  o$out() { const all = new Map(); for (const [k, v, n] of this.o$l) { const e = SAFE.has(k) ? null : all.get(k); if (e) e[1] += ', ' + v; else all.set(SAFE.has(k) ? all.size : k, [n ?? k, v]); } return [...all.values()]; }
  o$may(k, v) {
    if (!TOKEN.test(k)) throw new TypeError(`"${k}" is no name of a header`); if (v !== undefined && /[\0\r\n]/.test(v)) throw new TypeError('this cannot be in a header'); if (this.o$g === 'fixed') throw new TypeError('these headers cannot be changed');
    if (this.o$g === 'request' && isForbidden(k, v)) return false;  if (this.o$g === 'response' && /^set-cookie2?$/i.test(k)) return false; return true;
  }
  append(k, v) { need(arguments, 2, 'append'); k = str(k); v = valueOf_(v); if (!this.o$may(k, v)) return; const l = lower(k), old = this.o$l.find((e) => e[0] === l); if (this.o$g === 'blind' && !isHarmless(l, old ? this.o$l.filter((e) => e[0] === l).map((e) => e[1]).join(', ') + ', ' + v : v)) return; this.o$l.push([l, v, old?.[2] ?? k]); }
  delete(k) { need(arguments, 1, 'delete'); k = str(k); if (this.o$may(k)) this.o$l = this.o$l.filter((e) => e[0] !== lower(k)); }
  get(k) { need(arguments, 1, 'get'); k = str(k); if (!TOKEN.test(k)) throw new TypeError(`"${k}" is no name of a header`); const l = this.o$l.filter((e) => e[0] === lower(k)); return l.length ? l.map((e) => e[1]).join(', ') : null; }
  has(k) { need(arguments, 1, 'has'); k = str(k); if (!TOKEN.test(k)) throw new TypeError(`"${k}" is no name of a header`); return this.o$l.some((e) => e[0] === lower(k)); }
  set(k, v) { need(arguments, 2, 'set'); k = str(k); v = valueOf_(v); if (!this.o$may(k, v)) return; const n = k; k = lower(k); if (this.o$g === 'blind' && !isHarmless(k, v)) return; const i = this.o$l.findIndex((e) => e[0] === k); if (i < 0) this.o$l.push([k, v, n]); else { this.o$l[i] = [k, v, this.o$l[i][2]]; this.o$l = this.o$l.filter((e, j) => j <= i || e[0] !== k); } }
  getSetCookie() { return this.o$l.filter((e) => e[0] === 'set-cookie').map((e) => e[1]); }
  o$sorted() { const out = new Map(); for (const [k, v] of this.o$l) if (k === 'set-cookie') out.set(k + '\0' + out.size, [k, v]); else out.set(k, [k, out.has(k) ? out.get(k)[1] + ', ' + v : v]); return [...out.values()].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0); }
}
pairs(Headers, (h) => h.o$sorted());
/** Bytes and their kind of what can be sent. */
const bodyFrom = (x) => {
  if (x instanceof ReadableStream) { if (x.locked || x.o$used) throw new TypeError('this stream was read'); return { stream: x, type: null }; }
  if (x instanceof Blob) return { bytes: x.o$b, type: x.type || null };
  const b = isObject(x) ? bytesOf(x) : null; if (isObject(x) && (x[Symbol.toStringTag] === 'SharedArrayBuffer' || (ArrayBuffer.isView(x) && x.buffer[Symbol.toStringTag] === 'SharedArrayBuffer'))) throw new TypeError('shared memory cannot be sent'); if (b) return { bytes: b.slice(), type: null };
  if (x instanceof FormData) { const m = multipart(x); return { bytes: m.body, type: `multipart/form-data; boundary=${m.mark}` }; }
  if (x instanceof URLSearchParams) return { bytes: utf8(x.toString()), type: 'application/x-www-form-urlencoded;charset=UTF-8' };
  return { bytes: utf8(usv(x)), type: 'text/plain;charset=UTF-8' };
};
const gather = async (s) => { const r = s.getReader(), all = []; for (;;) { const x = await readOne(r); if (x.done) break; if (!(x.value instanceof Uint8Array)) throw new TypeError('a body has only bytes'); all.push(x.value); } return { __proto__: null, b: new Blob(all).o$b }; };
/** After `abort` nothing more can be read of what `fetch` gave. */
const going = (x) => { const b = x.o$b; if (b?.from?.aborted && !x.bodyUsed && !b.stream?.locked) throw b.from.reason; };
/** What requests and answers have in common. */
const body = {
  get body() { const b = this.o$b; if (!b) return null; if (!b.stream) { b.stream = b.from?.aborted && !b.used ? new ReadableStream({ start(c) { c.error(b.from.reason); } }) : streamOf(b.bytes); if (b.used) { b.stream.getReader(); b.stream.o$used = true; } } return b.stream; },
  get bodyUsed() { const b = this.o$b; return !!b && (b.used || !!b.stream?.o$used); },
  async arrayBuffer() { going(this); return (await readBody(this)).b.slice().buffer; }, async bytes() { going(this); return (await readBody(this)).b.slice(); }, async text() { going(this); return textFrom((await readBody(this)).b); }, async json() { going(this); return parseJson(textFrom((await readBody(this)).b)); },
  textStream() { const b = this.o$b; if (!b) return textOfStream(streamOf(new Uint8Array(0))); if (this.bodyUsed || b.stream?.locked) throw new TypeError('this body was read already'); return textOfStream(this.body); },
  async blob() { going(this); const b = new Blob([(await readBody(this)).b]); b.o$t = lastMime(this.headers.get('content-type')); return b; },
  async formData() { going(this); const t = this.headers.get('content-type') ?? '', { b } = await readBody(this); if (/^application\/x-www-form-urlencoded/i.test(t)) { const d = new FormData(); d.o$list = parseQuery(b.byteLength ? native.decode(b, 'utf-8', false, true, 0, false) : ''); return d; } const m = /^multipart\/form-data.*boundary="?([^";]+)/i.exec(t), d = m && readMultipart(b, m[1]); if (!d) throw new TypeError('this is no form'); return d; },
};
const readBody = async (x) => { const b = x.o$b, box = (b) => ({ __proto__: null, b }); if (!b) return box(new Uint8Array(0)); if (x.bodyUsed || b.stream?.locked) throw new TypeError('this body was read already'); b.used = true; if (b.stream) { if (b.bytes) { b.stream.getReader(); b.stream.o$used = true; return box(b.bytes); } return gather(b.stream); } return box(b.bytes); };
const copyBody = (x) => { const b = x.o$b; if (!b) return null; if (x.bodyUsed || b.stream?.locked) throw new TypeError('this body was read already'); if (b.bytes) return { bytes: b.bytes, from: b.from }; const [p, q] = teeStream(b.stream, true); b.stream = p; return { stream: q }; };

class Request {
  constructor(x, o = undefined) {
    need(arguments, 1, 'Request'); if (o !== undefined && o !== null && !isObject(o)) throw new TypeError('the options are no object'); o = o ?? {}; const from = x instanceof Request ? x : null; let url;
    if (from) url = from.o$url; else { url = join(usv(x), document.o$base()); if (!url) throw new TypeError(`"${x}" is no address`); const u = native.url(url); if (u[2] || u[3]) throw new TypeError('an address with a name and a password is not opened'); }
    const one = (k, usual, all) => { const v = o[k] === undefined ? from?.['o$' + k] ?? usual : str(o[k]); if (all && !all.includes(v)) throw new TypeError(`${k} cannot be "${v}"`); this['o$' + k] = v; };
    if (o.window !== undefined && o.window !== null) throw new TypeError('window can only be null');
    this.o$url = url; if (/^blob:/i.test(url)) this.o$blob = from ? from.o$blob : blobs.get(url.replace(/#.*$/, '')); if (o.duplex !== undefined && str(o.duplex) !== 'half') throw new TypeError('duplex can only be "half"'); one('method', 'GET'); if (!TOKEN.test(this.o$method) || /^(connect|trace|track)$/i.test(this.o$method)) throw new TypeError(`the method ${this.o$method} is not allowed`); if (/^(delete|get|head|options|post|put)$/i.test(this.o$method)) this.o$method = upper(this.o$method);
    if (o.mode === 'navigate') throw new TypeError('mode cannot be "navigate"');
    one('mode', 'cors', ['cors', 'no-cors', 'same-origin', 'navigate']); one('credentials', 'same-origin', ['omit', 'same-origin', 'include']); one('cache', 'default', ['default', 'no-store', 'reload', 'no-cache', 'force-cache', 'only-if-cached']); one('redirect', 'follow', ['follow', 'error', 'manual']); one('referrerPolicy', '', ['', 'no-referrer', 'no-referrer-when-downgrade', 'same-origin', 'origin', 'strict-origin', 'origin-when-cross-origin', 'strict-origin-when-cross-origin', 'unsafe-url']); one('integrity', ''); one('priority', 'auto', ['high', 'low', 'auto']);
    if (this.o$cache === 'only-if-cached' && this.o$mode !== 'same-origin') throw new TypeError('only-if-cached needs same-origin'); if (this.o$mode === 'no-cors' && !['GET', 'HEAD', 'POST'].includes(this.o$method)) throw new TypeError(`${this.o$method} cannot be sent without CORS`);
    const r = o.referrer; this.o$referrer = r === undefined ? from?.o$referrer ?? 'about:client' : r === '' ? '' : (() => { const u = join(usv(r), document.o$base()); if (!u) throw new TypeError('the referrer is no address'); return u === 'about:client' || new URL(u).origin !== location.origin ? 'about:client' : u; })();
    this.o$keep = !!(o.keepalive ?? from?.o$keep); const s = o.signal === undefined ? from?.o$signal : o.signal; if (s !== undefined && s !== null && !(s instanceof AbortSignal)) throw new TypeError('signal is no AbortSignal'); this.o$signal = s ? AbortSignal.any([s]) : makeSignal();
    const h = this.o$h = new Headers(); h.o$g = this.o$mode === 'no-cors' ? 'blind' : 'request'; if (o.headers !== undefined) h.o$fill(o.headers); else if (from) h.o$fill(from.o$h);
    if (o.body !== undefined && o.body !== null) { if (this.o$method === 'GET' || this.o$method === 'HEAD') throw new TypeError(`${this.o$method} has no body`); this.o$b = bodyFrom(o.body); if (this.o$b.stream && o.duplex !== 'half') throw new TypeError('a stream needs duplex: "half"'); if (this.o$b.type && !h.has('content-type')) h.append('Content-Type', this.o$b.type); }
    else if (from?.o$b && (o.body === undefined || o.body === null)) { if (this.o$method === 'GET' || this.o$method === 'HEAD') throw new TypeError(`${this.o$method} has no body`); if (from.bodyUsed || from.o$b.stream?.locked) throw new TypeError('this body was read already'); this.o$b = from.o$b.bytes ? { bytes: from.o$b.bytes } : { stream: from.o$b.stream.pipeThrough(new TransformStream()) }; from.o$b.used = true; } else this.o$b = null;
  }
  get url() { return this.o$url; } get headers() { return this.o$h; } get destination() { return ''; } get referrer() { return this.o$referrer; } get keepalive() { return this.o$keep; } get signal() { return this.o$signal; } get duplex() { return 'half'; } get isHistoryNavigation() { return false; } get isReloadNavigation() { return false; }
  clone() { const b = copyBody(this), r = bare(Request); Object.assign(r, this); r.o$h = new Headers(); r.o$h.o$g = this.o$h.o$g; r.o$h.o$l = this.o$h.o$l.map((e) => [...e]); r.o$signal = AbortSignal.any([this.o$signal]); r.o$b = b; return r; }
}
for (const k of ['method', 'mode', 'credentials', 'cache', 'redirect', 'referrerPolicy', 'integrity']) define(Request.prototype, k, { get() { return this['o$' + k]; }, enumerable: true, configurable: true });
class Response {
  constructor(x = null, o = undefined) {
    const s = o?.status === undefined ? 200 : u32(o.status) & 0xffff; if (s < 200 || s > 599) throw new RangeError(`${s} is no status`); const t = o?.statusText === undefined ? '' : str(o.statusText); if (/[^\t -~\x80-\xff]/.test(t)) throw new TypeError('statusText has letters that cannot be sent');
    this.o$s = s; this.o$st = t; this.o$type = 'default'; this.o$url = ''; this.o$r = false; const h = this.o$h = new Headers(); h.o$g = 'response'; if (o?.headers !== undefined) h.o$fill(o.headers);
    if (x === null || x === undefined) this.o$b = null; else { if ([101, 204, 205, 304].includes(s)) throw new TypeError(`an answer ${s} has no body`); this.o$b = bodyFrom(x); if (this.o$b.type && !h.has('content-type')) h.append('Content-Type', this.o$b.type); }
  }
  static error() { return madeResponse({ status: 0, head: [], type: 'error' }, null); }
  static redirect(u, s = 302) { need(arguments, 1, 'redirect'); const url = join(usv(u), document.o$base()); if (!url) throw new TypeError('no address'); if (![301, 302, 303, 307, 308].includes(s)) throw new RangeError(`${s} leads nowhere`); const r = new Response(null, { status: s }); r.o$h.append('Location', url); r.o$h.o$g = 'fixed'; return r; }
  static json(x, o = undefined) { need(arguments, 1, 'json'); const t = stringify(x); if (t === undefined) throw new TypeError('this has no JSON'); const r = new Response(t, o); if (!(o?.headers && new Headers(o.headers).has('content-type'))) r.o$h.set('Content-Type', 'application/json'); return r; }
  get type() { return this.o$type; } get url() { return this.o$url; } get redirected() { return this.o$r; } get status() { return this.o$s; } get ok() { return this.o$s >= 200 && this.o$s < 300; } get statusText() { return this.o$st; } get headers() { return this.o$h; }
  clone() { const b = copyBody(this), r = bare(Response); Object.assign(r, { o$s: this.o$s, o$st: this.o$st, o$type: this.o$type, o$url: this.o$url, o$r: this.o$r, o$b: b }); r.o$h = new Headers(this.o$h); r.o$h.o$g = this.o$h.o$g; return r; }
}
mix(Request, body); mix(Response, body); branded(Headers, 'o$l'); expose(Headers); expose(Request); expose(Response);
const REASONS = { 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 206: 'Partial Content', 301: 'Moved Permanently', 302: 'Found', 303: 'See Other', 304: 'Not Modified', 307: 'Temporary Redirect', 308: 'Permanent Redirect', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict', 410: 'Gone', 422: 'Unprocessable Entity', 429: 'Too Many Requests', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout' };
const madeResponse = (j, buffer) => {
  const r = bare(Response); r.o$s = j.status; r.o$st = j.reason ?? REASONS[j.status] ?? ''; r.o$type = j.type ?? 'basic'; r.o$url = r.o$type === 'opaque' || r.o$type === 'error' ? '' : (j.url ?? '').replace(/#.*$/, ''); r.o$r = !!j.redirected; r.o$h = new Headers(); for (const [k, v] of j.head ?? []) r.o$h.o$l.push([lower(k), v]); r.o$h.o$g = 'fixed';
  r.o$b = buffer && ![204, 205, 304].includes(j.status) && !/^opaque/.test(r.o$type) ? { bytes: new Uint8Array(buffer) } : null; return r;
};
/** Bytes of requests that may outlive the page. The standard allows 64 KB. */
let keeping = 0;
const fetch = function fetch(x, o = undefined) {
  let r; try { need(arguments, 1, 'fetch'); r = new Request(x, o); } catch (e) { return Promise.reject(e); }
  const p = promiseParts(), s = r.o$signal; if (s.aborted) return Promise.reject(s.reason);
  let over = false, id = 0, flow = null; s.o$then(() => { if (over && !flow) return; over = true; if (id) letGo(id); p.no(s.reason); if (flow) { const c = flow; flow = null; c.error(s.reason); } });
  const lost = (why) => { over = true; p.no(new TypeError(live ? 'Failed to fetch' : `Failed to fetch: ${why}`)); };
  const done = (j, b) => {
    // The rest of an answer that comes in pieces.
    if (flow) { const c = flow; if (j.error !== undefined) { flow = null; c.error(new TypeError(`network error: ${j.error}`)); return; } if (b?.byteLength) c.enqueue(new Uint8Array(b)); if (!j.more) { flow = null; c.close(); } return; }
    if (over) return; if (j.error !== undefined) { log('network', `${r.o$url}: ${j.error}`); lost(j.error); return; }
    if (r.o$integrity && j.type !== 'opaque' && !isWhole(r.o$integrity, b ?? new ArrayBuffer(0))) { lost('this is not the file that was meant'); return; }
    over = true; const a = madeResponse(j, r.o$method === 'HEAD' ? null : b);
    if (j.more && a.o$b) a.o$b = { stream: new ReadableStream({ start(c) { flow = c; if (b?.byteLength) c.enqueue(new Uint8Array(b)); }, cancel() { flow = null; letGo(id); } }) };
    if (a.o$b) a.o$b.from = s;
    p.yes(a);
  };
  if (/^blob:/i.test(r.o$url) && r.o$method !== 'GET') return Promise.reject(new TypeError('Failed to fetch: this can only be read'));
  const near = nearby(r.o$url, 'connect', r.o$blob); if (near) { const a = r.o$blob ? partOf(near, r.o$h.get('range')) : near; later(() => done({ type: 'basic', ...a }, a.body)); return p.promise; }
  if (r.o$mode === 'no-cors' && r.o$redirect !== 'follow' && native.url(r.o$url)?.[10] !== location.origin) return Promise.reject(new TypeError('Failed to fetch: without CORS redirects have to be followed'));
  if (r.o$keep && r.o$b?.bytes) { const n = r.o$b.bytes.byteLength; if (keeping + n > 65536) return Promise.reject(new TypeError('Failed to fetch: more than 64 KB with keepalive')); keeping += n; const end = () => { keeping -= n; }; then.call(p.promise, end, end); }
  const go = (bytes) => { if (!over) { id = send({ url: r.o$url, keep: r.o$keep, low: r.o$priority === 'low' || onlyAhead(r.o$h), method: r.o$method, head: r.o$h.o$out(), from: r.o$referrer && r.o$referrer !== 'about:client' ? r.o$referrer : undefined, mode: r.o$mode, credentials: r.o$credentials, redirect: r.o$redirect, cache: r.o$cache, policy: r.o$referrer === '' ? 'no-referrer' : r.o$referrerPolicy, stream: !r.o$integrity && r.o$method !== 'HEAD' }, bytes, done); running.get(id).halts = true; } };
  if (r.o$b?.stream && !r.o$b.bytes) { if (r.o$keep) return Promise.reject(new TypeError('Failed to fetch: a stream cannot outlive the page')); then.call(gather(r.o$b.stream), (x) => go(x.b), (e) => { over = true; p.no(e); }); } else go(r.o$b?.bytes);
  return p.promise;
};
/** Does a request say of itself that it fetches a page before anybody wants it? Programs do that for the links that can be seen. */
const onlyAhead = (h) => { for (const [k, v] of h.o$out()) if (/^(sec-|x-)?purpose$/i.test(k) ? /prefetch/i.test(v) : /-prefetch$/i.test(k)) return true; return false; };
/** The part of a blob that `Range` asks for. */
const partOf = (a, range) => {
  if (range === null || a.error) return a; const m = /^bytes[\t ]*=[\t ]*(\d*)[\t ]*-[\t ]*(\d*)$/.exec(range), size = a.body.byteLength; if (!m || (m[1] === '' && m[2] === '')) return { error: 'this is no range' };
  let from = m[1] === '' ? size - +m[2] : +m[1], to = m[1] === '' || m[2] === '' ? size - 1 : +m[2]; if (m[1] === '' && from < 0) from = 0; if (from > to || from >= size) return { error: 'there is nothing in this range' }; to = Math.min(to, size - 1);
  return { ...a, status: 206, head: [a.head[0], ['content-length', String(to - from + 1)], ['content-range', `bytes ${from}-${to}/${size}`]], body: a.body.slice(from, to + 1) };
};
const bare_ = (s) => s.replace(/=+$/, '');
/** Is this the file that `integrity` names? Without a hash that is known, yes, as the standard says. */
const isWhole = (meta, buffer) => { const all = [...meta.matchAll(/(sha256|sha384|sha512)-([A-Za-z0-9+/=_-]+)/g)]; if (!all.length) return true; const best = all.map((m) => m[1]).sort().at(-1); const b = toBase64(new Uint8Array(native.digest(best.replace('sha', 'SHA-'), new Uint8Array(buffer)))); return all.some((m) => m[1] === best && bare_(m[2].replace(/-/g, '+').replace(/_/g, '/')) === bare_(b)); };

// ---- XMLHttpRequest

class XMLHttpRequestEventTarget extends EventTarget { constructor() { illegal(); } }
handlers(XMLHttpRequestEventTarget.prototype, ['loadstart', 'progress', 'abort', 'error', 'load', 'timeout', 'loadend']);
/** What a page says about its own encoding, in its first kilobyte or before its body begins. What only looks like an element, as in a comment or a script, does not count. */
const metaSet = (b) => {
  let over = false;
  for (const m of binary(b.subarray(0, 16384)).matchAll(/<!--[^]*?(?:-->|$)|<!\[CDATA\[[^]*?(?:\]\]>|$)|<(script|style|title|textarea|xmp|iframe|noembed|noframes)\b[^]*?(?:<\/\1|$)|<(\/?[a-z][^\s>\/]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)) {
    if (over && m.index >= 1024) break; if (m[2] === undefined) continue; const t = lower(m[2]); if (t !== 'meta') { if (!/^(html|head|base|link|\/(script|style|title))$/.test(t)) over = true; continue; }
    const a = { __proto__: null }; for (const [, k, x, y, z] of m[3].matchAll(/([^\s=\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g)) a[lower(k)] ??= (x ?? y ?? z ?? '').replace(/&#(\d{1,5});/g, (_, n) => String.fromCharCode(n));
    const e = native.encoding(a.charset ?? (lower(a['http-equiv'] ?? '') === 'content-type' ? /charset\s*=\s*["']?\s*([^\s"';]+)/i.exec(a.content ?? '')?.[1] : undefined) ?? '');
    if (e) return /^utf-16/.test(e) ? 'utf-8' : e === 'x-user-defined' ? 'windows-1252' : e;
  }
  return '';
};
const isXml = (t) => /^(text|application)\/xml$|\+xml$/.test(t);
class XMLHttpRequestUpload extends XMLHttpRequestEventTarget {}
class XMLHttpRequest extends XMLHttpRequestEventTarget {
  constructor() { const x = Object.create(new.target.prototype); Object.assign(x, { o$e: null, o$s: 0, o$n: 0, o$kind: '', o$time: 0, o$with: false, o$j: null, o$b: null, o$out: undefined, o$failed: false, o$mime: null, o$h: null, o$list: null }); x.o$up = bare(XMLHttpRequestUpload); x.o$up.o$e = null; return x; }
  get readyState() { return this.o$s; } get upload() { return this.o$up; }
  get timeout() { return this.o$time; } set timeout(v) { if (!host && this.o$s > 0 && this.o$async === false) fail('InvalidAccessError', 'a request that is waited for has no timeout'); this.o$time = u32(v); this.o$clock(); }
  /** The time counts from the sending, also when it is set later. */
  o$clock() { clearTimeout(this.o$timer); if (!this.o$sent || !this.o$async || !this.o$time) return; const n = this.o$n; const late = () => { if (n === this.o$n && this.o$sent) this.o$end('timeout'); };
    // The page itself may have been busy: what has come by then is looked at first.
    this.o$timer = setTimeout(() => { this.o$timer = setTimeout(late, 0); }, Math.max(0, this.o$time - (now() - this.o$begun))); }
  get withCredentials() { return this.o$with; } set withCredentials(v) { if (this.o$s > 1 || this.o$sent) fail('InvalidStateError', 'the request was sent'); this.o$with = !!v; }
  get responseType() { return this.o$kind; } set responseType(v) { v = str(v); if (!['', 'text', 'json', 'blob', 'arraybuffer', 'document'].includes(v) || (host && v === 'document')) return; if (this.o$s >= 3) fail('InvalidStateError', 'the answer is here already'); if (!host && this.o$s > 0 && this.o$async === false) fail('InvalidAccessError', 'a request that is waited for has no responseType'); this.o$kind = v; }
  open(method, url, async = true, user = null, password = null) {
    need(arguments, 2, 'open'); method = str(method); url = usv(url); if (user !== null) user = usv(user); if (password !== null) password = usv(password); if (!TOKEN.test(method)) fail('SyntaxError', `"${method}" is no method`); if (/^(connect|trace|track)$/i.test(method)) fail('SecurityError', `the method ${method} is not allowed`); if (/^(delete|get|head|options|post|put)$/i.test(method)) method = upper(method);
    let u = join(host ? url : inPage(url, document.o$set), document.o$base()); if (!u) fail('SyntaxError', `"${url}" is no address`); if (arguments.length < 3) async = true; if (!async && !host && (this.o$time || this.o$kind)) fail('InvalidAccessError', 'a request that is waited for has no timeout and no responseType');
    if (user !== null || password !== null) { if (user !== null) u = native.urlSet(u, 'username', user)[0]; if (password !== null) u = native.urlSet(u, 'password', password)[0]; }
    if (this.o$id) { letGo(this.o$id); this.o$id = 0; } this.o$n++; this.o$blob = /^blob:/i.test(u) ? blobs.get(u.replace(/#.*$/, '')) : undefined; Object.assign(this, { o$upDone: true, o$method: method, o$url: u, o$async: !!async, o$h: new Headers(), o$j: null, o$b: null, o$out: undefined, o$list: null, o$failed: false, o$sent: false }); this.o$h.o$g = 'request'; if (this.o$s !== 1) { this.o$s = 1; fire(this, 'readystatechange'); }
  }
  setRequestHeader(k, v) { need(arguments, 2, 'setRequestHeader'); k = str(k); if (/[^\0-\xff]/.test(k)) throw new TypeError('a header has only letters up to 255'); v = valueOf_(v); if (this.o$s !== 1 || this.o$sent) fail('InvalidStateError', 'the request is not open'); if (!TOKEN.test(k) || /[\0\r\n]/.test(v)) fail('SyntaxError', 'this is no header'); if (isForbidden(k, v)) return; const old = this.o$h.get(k); if (old === null) this.o$h.set(k, v); else this.o$h.o$l.find((e) => e[0] === lower(k))[1] += `, ${v}`; }
  overrideMimeType(m) { need(arguments, 1, 'overrideMimeType'); if (this.o$s >= 3) fail('InvalidStateError', 'the answer is here already'); m = str(m); this.o$mime = mimeOf(m) ? m : 'application/octet-stream'; }
  send(x = null) {
    // What is given becomes text before anything else is looked at.
    if (x !== null && x !== undefined && !(x instanceof Document) && !(x instanceof Blob) && !(isObject(x) && (bytesOf(x) || x[Symbol.toStringTag] === 'SharedArrayBuffer')) && !(x instanceof FormData) && !(x instanceof URLSearchParams)) x = usv(x);
    if (this.o$s !== 1 || this.o$sent) fail('InvalidStateError', 'the request is not open'); let b = null; if (isObject(x) && !(x instanceof Document)) bodyFrom(x); if (this.o$method === 'GET' || this.o$method === 'HEAD') x = null;
    if (x !== null && x !== undefined) { b = x instanceof Document ? { bytes: utf8(x.o$html ? inside(x) : xmlOf(x, null, new Map([['xml', XML]]))), type: `${x.o$html ? 'text/html' : 'application/xml'};charset=UTF-8` } : bodyFrom(x); const t = this.o$h.get('content-type'); if (t === null) { if (b.type) this.o$h.set('Content-Type', b.type); } else if (typeof x === 'string' || x instanceof Document || x instanceof URLSearchParams) { const m = mimeOf(t); if (m?.charset && lower(m.charset) !== 'utf-8') this.o$h.set('Content-Type', mimeText(t, 'UTF-8')); } }
    this.o$sent = true; const n = this.o$n, o = { url: this.o$url, method: this.o$method, head: this.o$h.o$out(), mode: 'cors', credentials: this.o$with ? 'include' : 'same-origin', listens: !!(b && this.o$async && this.o$up.o$e?.size) || undefined }, near = this.o$blob === undefined ? nearby(this.o$url) : this.o$method !== 'GET' ? { error: 'this can only be read' } : partOf(nearby(this.o$url, 'connect', this.o$blob), this.o$h.get('range')), size = b?.bytes?.byteLength ?? 0;
    if (!this.o$async) {
      const begun = now();
      const [j, body_] = near ? [near, near.body] : (() => { const id = nextRequest(); const [h, bytes] = askNow(marked({ do: 'fetch', id, redirect: 'follow', limit: this.o$time || undefined, ...o }), id, b?.bytes); const j = parseJson(h); if (j.cookies !== undefined) { if (host) host.cookies(j.cookies); else cookies = j.cookies; } return [j, bytes]; })();
      if (j.error !== undefined) { this.o$s = 4; this.o$failed = true; this.o$sent = false; if (this.o$time && now() - begun >= this.o$time) fail('TimeoutError', 'the answer did not come in time'); fail('NetworkError', j.error); } this.o$j = j; this.o$b = new Uint8Array(body_ ?? 0); this.o$s = 4; this.o$sent = false; const e = { lengthComputable: true, loaded: this.o$b.length, total: this.o$b.length }; fire(this, 'readystatechange'); fire(this, 'load', e, ProgressEvent); fire(this, 'loadend', e, ProgressEvent); return;
    }
    const wants = b && this.o$up.o$e?.size; this.o$upDone = !b; this.o$listens = !!wants; this.o$begun = now(); this.o$clock(); fire(this, 'loadstart', {}, ProgressEvent); if (wants) fire(this.o$up, 'loadstart', { lengthComputable: true, total: size }, ProgressEvent); if (n !== this.o$n || !this.o$sent) return;
    // An answer that takes long comes in pieces. What is there is told not more often than every 50 ms.
    let e = null, all = 0, told = -1, toldAt = 0;
    const tell = (last) => {
      if (all === told || (!last && told >= 0 && now() - toldAt < 50)) return true; told = all; toldAt = now(); e.loaded = all; const s = all ? 3 : 2;
      if (all) { this.o$s = 3; this.o$out = undefined; fire(this, 'readystatechange'); if (n !== this.o$n || this.o$s !== 3) return false; }
      fire(this, 'progress', e, ProgressEvent); return n === this.o$n && this.o$s === s;
    };
    const done = (j, bytes) => {
      if (n !== this.o$n || !this.o$sent) return; if (j.error !== undefined) { log('network', `${this.o$url}: ${j.error}`); this.o$end(j.halted ? 'abort' : 'error'); return; }
      if (!e) {
        this.o$upDone = true; if (wants) { const e = { lengthComputable: true, loaded: size, total: size }; for (const k of ['progress', 'load', 'loadend']) fire(this.o$up, k, e, ProgressEvent); }
        const long = j.head.find((h) => h[0] === 'content-length'), known = +long?.[1] > 0 && !j.head.some((h) => h[0] === 'content-encoding'); e = { lengthComputable: known, loaded: 0, total: known ? +long[1] || 0 : 0 };
        this.o$j = j; this.o$list = []; this.o$s = 2; fire(this, 'readystatechange'); if (n !== this.o$n || this.o$s !== 2) return;
      }
      if (bytes?.byteLength && this.o$method !== 'HEAD') { this.o$list.push(bytes); all += bytes.byteLength; }
      if (j.more) { if (all) tell(false); return; }
      if (e.lengthComputable) e.total = all; if (!tell(true)) return;
      const l = this.o$list; this.o$b = new Uint8Array(l.length > 1 ? joined(l) : l[0] ?? 0); this.o$list = null; this.o$out = undefined;
      this.o$s = 4; this.o$sent = false; fire(this, 'readystatechange'); if (n !== this.o$n) return; fire(this, 'load', e, ProgressEvent); if (n === this.o$n) fire(this, 'loadend', e, ProgressEvent);
    };
    if (near) later(() => done({ ...near }, near.body)); else { this.o$id = send({ ...o, stream: true }, b?.bytes, done); running.get(this.o$id).halts = true; }
  }
  /** These go on also when one of them opens it anew, as the standard says. */
  o$end(how) { if (this.o$id) { letGo(this.o$id); this.o$id = 0; } this.o$s = 4; this.o$sent = false; this.o$failed = true; this.o$j = this.o$b = this.o$list = null; this.o$out = undefined; fire(this, 'readystatechange'); if (!this.o$upDone) { this.o$upDone = true; if (this.o$listens) { fire(this.o$up, how, {}, ProgressEvent); fire(this.o$up, 'loadend', {}, ProgressEvent); } } fire(this, how, {}, ProgressEvent); fire(this, 'loadend', {}, ProgressEvent); }
  abort() { if ((this.o$s === 1 && this.o$sent) || this.o$s === 2 || this.o$s === 3) this.o$end('abort'); if (this.o$s === 4) { this.o$s = 0; this.o$j = this.o$b = null; } }
  get status() { return this.o$j?.status ?? 0; } get statusText() { return this.o$j ? this.o$j.reason ?? REASONS[this.status] ?? '' : ''; } get responseURL() { return (this.o$j?.url ?? '').replace(/#.*$/, ''); }
  getResponseHeader(k) { need(arguments, 1, 'getResponseHeader'); k = lower(str(k)); const l = (this.o$j?.head ?? []).filter((h) => lower(h[0]) === k); return l.length ? l.map((h) => h[1]).join(', ') : null; }
  getAllResponseHeaders() { const h = new Headers(); h.o$l = (this.o$j?.head ?? []).map(([k, v]) => [lower(k), v]); return h.o$sorted().map((e) => [upper(e[0]), e]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0).map((e) => e[1]).map(([k, v]) => `${k}: ${v}\r\n`).join(''); }
  /** The kind of the answer. One that cannot be read counts as XML. */
  o$kindOf() { return (this.o$mime !== null ? mimeOf(this.o$mime) : mimeOfAll(this.getResponseHeader('content-type'))) ?? { type: 'text/xml', charset: null }; }
  o$text() {
    const b = this.o$s === 3 ? this.o$some() : this.o$b; if (!b) return ''; const m = this.o$kindOf(); let set = native.encoding(m.charset ?? (this.o$mime !== null ? mimeOfAll(this.getResponseHeader('content-type'))?.charset : null) ?? '');
    if (!set && this.o$kind !== 'text' && isXml(m.type)) set = native.encoding(/^\s*<\?xml[^>]*?\sencoding\s*=\s*["']([\w.:-]+)/.exec(binary(b.subarray(0, 1024)))?.[1] ?? '');
    if (!set && this.o$kind === 'document' && m.type === 'text/html') set = metaSet(b);
    this.o$set = set || 'utf-8'; return textBy(b, set || 'utf-8');
  }
  /** What is there while more comes, without the beginning of a letter at its end. */
  o$some() {
    const l = this.o$list; if (!l?.length) return null; if (l.length > 1) l.splice(0, l.length, joined(l)); const b = new Uint8Array(l[0]); let n = b.length;
    while (n > 0 && b.length - n < 3 && (b[n - 1] & 0xc0) === 0x80) n--; const need = n > 0 ? b[n - 1] >= 0xf0 ? 4 : b[n - 1] >= 0xe0 ? 3 : b[n - 1] >= 0xc0 ? 2 : 1 : 1; return need > b.length - n + 1 ? b.subarray(0, n - 1) : b;
  }
  get responseText() { if (this.o$kind !== '' && this.o$kind !== 'text') fail('InvalidStateError', 'the answer is no text'); if (this.o$s < 3) return ''; return this.o$out ??= this.o$text(); }
  get responseXML() { if (this.o$kind !== '' && this.o$kind !== 'document') fail('InvalidStateError', 'the answer is no document'); if (this.o$s !== 4 || !this.o$b) return null; if (this.o$xml && this.o$xml[0] === this.o$b) return this.o$xml[1]; const t = this.o$kindOf().type, isHtml = t === 'text/html'; let d = null; if (isHtml ? this.o$kind === 'document' : isXml(t)) { d = parseDocument(this.o$text(), isHtml ? t : 'application/xml'); d.o$set = setName(this.o$set); if (!isHtml && d.documentElement?.o$q === 'parsererror') d = null; else { d.o$url = this.responseURL; const t = RealDate.parse(this.getResponseHeader('last-modified') ?? ''); if (t === t) d.o$since = t; } } this.o$xml = [this.o$b, d]; return d; }
  get response() {
    if (this.o$kind === '' || this.o$kind === 'text') return this.responseText; if (this.o$s !== 4 || !this.o$b) return null; if (this.o$kind === 'document') return this.responseXML; if (this.o$out !== undefined) return this.o$out;
    switch (this.o$kind) { case 'arraybuffer': return this.o$out = this.o$b.slice().buffer; case 'blob': { const b = new Blob([this.o$b]); b.o$t = (this.o$mime !== null ? mimeText(this.o$mime) : lastMime(this.getResponseHeader('content-type'))) || 'text/xml'; return this.o$out = b; } case 'json': try { return this.o$out = parseJson(textFrom(this.o$b)); } catch { return this.o$out = null; } }
    return null;
  }
}
constants(XMLHttpRequest, { UNSENT: 0, OPENED: 1, HEADERS_RECEIVED: 2, LOADING: 3, DONE: 4 }); handlers(XMLHttpRequest.prototype, ['readystatechange']);
expose(XMLHttpRequestEventTarget); expose(XMLHttpRequestUpload); expose(XMLHttpRequest); branded(XMLHttpRequestEventTarget, 'o$e'); branded(XMLHttpRequest, 'o$up');

// ---- Lines that stay open: https://html.spec.whatwg.org/multipage/server-sent-events.html and https://websockets.spec.whatwg.org/

/** A new line is waited for only shortly: many never say anything. */
const freshLine = (id) => { const r = running.get(id); if (r) { r.begun = native.now(); r.line = true; } };
class EventSource extends EventTarget {
  constructor(url, o) { need(arguments, 1, 'EventSource'); const u = join(usv(url), document.o$base()); if (!u) fail('SyntaxError', `"${url}" is no address`); super(); Object.assign(this, { o$url: u, o$with: !!o?.withCredentials, o$s: 0, o$last: '', o$wait: 4000, o$tries: 0, o$id: 0 }); this.o$open(); }
  get url() { return this.o$url; } get withCredentials() { return this.o$with; } get readyState() { return this.o$s; }
  close() { this.o$s = 2; if (this.o$id) { letGo(this.o$id); this.o$id = 0; } }
  o$open() {
    const head = [['Accept', 'text/event-stream']]; if (this.o$last) head.push(['Last-Event-ID', String.fromCharCode(...utf8(this.o$last))]);
    let begun = false, last = this.o$last, text = '', data = [], type = '', first = true; let origin = ''; const d = new TextDecoder();
    const line = (l) => {
      if (l === '') { const t = type, all = data; type = ''; data = []; this.o$last = last; const id = last; if (all.length) later(() => { if (this.o$s !== 2) dispatch(this, trust(new MessageEvent(t || 'message', { data: all.join('\n'), origin, lastEventId: id }))); }); return; }
      const i = l.indexOf(':'), k = i < 0 ? l : l.slice(0, i), v = i < 0 ? '' : l.slice(i + (l[i + 1] === ' ' ? 2 : 1));
      if (k === 'data') data.push(v); else if (k === 'event') type = v; else if (k === 'id' && !v.includes('\0')) last = v; else if (k === 'retry' && /^\d+$/.test(v)) this.o$wait = Math.min(+v, 3600000);
    };
    const read = (b, over) => {
      text += d.decode(b, { stream: !over }); let at = 0;
      for (;;) { const m = /\r\n|\n|\r/g; m.lastIndex = at; const x = m.exec(text); if (!x || (x[0] === '\r' && x.index === text.length - 1 && !over)) break; line(text.slice(at, x.index)); at = x.index + x[0].length; }
      text = text.slice(at); if (text.length + data.reduce((n, x) => n + x.length, 0) > 16e6) { this.close(); fire(this, 'error'); }
    };
    if (tally.policed && refuses(document, 'connect-src', this.o$url)) { later(() => { if (this.o$s === 2) return; this.close(); fire(this, 'error'); }); return; }
    this.o$id = send({ url: this.o$url, head, mode: 'cors', credentials: this.o$with ? 'include' : 'same-origin', cache: 'no-store', stream: true }, null, (j, b) => {
      if (this.o$s === 2) return;
      if (!begun && j.error === undefined) {
        const kind = (j.head ?? []).find((h) => h[0] === 'content-type')?.[1] ?? '';
        if (j.status !== 200 || !/^text\/event-stream\s*(;|$)/i.test(kind)) { this.close(); log('network', `${this.o$url} is no stream of events (${j.status} ${kind})`); fire(this, 'error'); return; }
        begun = true; this.o$tries = 0; origin = new URL(j.url).origin; freshLine(this.o$id); later(() => { if (this.o$s === 2) return; this.o$s = 1; fire(this, 'open'); });
      }
      if (b?.byteLength && begun) read(new Uint8Array(b), !j.more);
      if (j.more || this.o$s === 2) return;
      // Another try would end in the same way.
      if (!begun && /not opened|refused|no address/.test(j.error)) { this.close(); log('network', `${this.o$url}: ${j.error}`); fire(this, 'error'); return; }
      // It ended, so it is opened again after a while, which is longer than a finished page is waited for.
      this.o$id = 0; later(() => { if (this.o$s === 2) return; this.o$s = 0; fire(this, 'error'); if (this.o$s !== 2) setTimeout(() => { if (this.o$s === 0 && !this.o$id) this.o$open(); }, begun ? this.o$wait : Math.min(4000 * 2 ** this.o$tries++, 3600000)); });
    });
  }
}
constants(EventSource, { CONNECTING: 0, OPEN: 1, CLOSED: 2 }); handlers(EventSource.prototype, ['open', 'message', 'error']); expose(EventSource);

class WebSocket extends EventTarget {
  constructor(url, protocols = []) {
    need(arguments, 1, 'WebSocket'); let u = join(usv(url), document.o$base()); if (!u) fail('SyntaxError', `"${url}" is no address`); u = u.replace(/^http/, 'ws'); if (!/^wss?:/.test(u)) fail('SyntaxError', `"${url}" is no address of a WebSocket`); if (u.includes('#')) fail('SyntaxError', 'the address of a WebSocket has no #');
    const list = isObject(protocols) && !protocols[Symbol.iterator] ? protocols.protocols ?? [] : protocols, all = isObject(list) ? [...list].map(str) : [str(list)]; if (all.some((p) => !TOKEN.test(p)) || new Set(all.map(lower)).size !== all.length) fail('SyntaxError', 'these are no names of protocols');
    super(); const id = nextRequest(); Object.assign(this, { o$url: u, o$s: 0, o$id: id, o$kind: 'blob', o$waits: 0, o$name: '' });
    if (tally.policed && refuses(document, 'connect-src', u)) { later(() => this.o$hear({ socket: 'closed', clean: false, code: 1006, reason: '' })); return; }
    running.set(id, { url: u, begun: native.now(), got: 0, done: (j, b) => this.o$hear(j, b) }); say({ do: 'socket', id, url: u, protocols: all });
  }
  get url() { return this.o$url; } get readyState() { return this.o$s; } get bufferedAmount() { return this.o$waits; } get protocol() { return this.o$name; } get extensions() { return ''; }
  get binaryType() { return this.o$kind; } set binaryType(v) { v = str(v); if (v === 'blob' || v === 'arraybuffer') this.o$kind = v; }
  o$hear(j, b) {
    switch (j.socket) {
      case 'open': if (this.o$s !== 0) return; this.o$s = 1; this.o$name = j.protocol; freshLine(this.o$id); fire(this, 'open'); return;
      case 'sent': this.o$waits = Math.max(0, this.o$waits - j.size); return;
      case 'text': case 'bytes': { if (this.o$s !== 1) return; const u = new Uint8Array(b ?? 0); dispatch(this, trust(new MessageEvent('message', { origin: new URL(this.o$url).origin, data: j.socket === 'text' ? textFrom(u) : this.o$kind === 'blob' ? new Blob([u]) : u.slice().buffer }))); return; }
      case 'closed': if (j.error) log('network', `${this.o$url}: ${j.error}`); if (this.o$s === 3) return; this.o$s = 3; if (!j.clean) fire(this, 'error'); fire(this, 'close', { wasClean: j.clean, code: j.code, reason: j.reason }, CloseEvent);
    }
  }
  send(x) {
    need(arguments, 1, 'send'); if (this.o$s === 0) fail('InvalidStateError', 'the WebSocket is not open yet'); const text = !(x instanceof Blob) && !(isObject(x) && bytesOf(x)), b = x instanceof Blob ? x.o$b : text ? utf8(usv(x)) : bytesOf(x);
    this.o$waits += b.byteLength; if (this.o$s !== 1) return; if (this.o$waits > 16e6) { this.o$s = 2; say({ do: 'hang', id: this.o$id, end: true }); return; } freshLine(this.o$id); say({ do: 'say', id: this.o$id, text }, b);
  }
  close(code, reason) {
    if (code !== undefined) { code = Math.max(0, Math.min(65535, Math.round(+code) || 0)); if (code !== 1000 && !(code >= 3000 && code <= 4999)) fail('InvalidAccessError', `${code} is no code to close with`); }
    if (reason !== undefined && utf8(reason = usv(reason)).length > 123) fail('SyntaxError', 'this reason is too long'); if (this.o$s >= 2) return;
    if (this.o$s === 0) { this.o$s = 2; say({ do: 'hang', id: this.o$id, end: true }); return; } this.o$s = 2; say({ do: 'hang', id: this.o$id, code: code ?? (reason !== undefined ? 1000 : undefined), reason: reason ?? '' });
  }
}
constants(WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 }); handlers(WebSocket.prototype, ['open', 'message', 'error', 'close']); expose(WebSocket);

// ---- What modules in a page and in a worker have in common

/** A module of data has its kind behind its address, as `rewrite` in `scan.blood` writes it, and a number when it failed before. */
const KIND = /[#&]owl:(js|json|css|text)(\.\d+)?$/, withKind = (url, kind) => (kind ? `${url}${url.includes('#') ? '&' : '#'}owl:${kind}` : url);
/** The loader only has texts for errors, so the first letter says what it is: 1 it cannot be read, 2 it did not come, 3 a name leads nowhere. */
const lostWhy = (e) => { if (!(e instanceof Error) || e.constructor !== Error) return e; const n = e.message.charCodeAt(0); if (!(n >= 1 && n <= 3)) return e; const x = new (n === 1 ? SyntaxError : TypeError)(e.message.slice(1)); x.o$gone = n === 2; return x; };
/** Modules on their way. One that failed may be asked for again: the loader forgets it, as the standard says. */
const coming = new Set();
const failedBefore = new Map(), moduleData = new Map(); let lastModule = 0;
define(W, '__owl_data', { value: (id) => { const x = moduleData.get(id); moduleData.delete(id); return x; } });
/** A failed module is asked for again the next time, under an address of its own because the loader keeps what it had. */
const again = (url) => { const n = failedBefore.get(url); return n ? `${KIND.test(url) ? url : withKind(url, 'js')}.${n}` : url; };
const lostModule = (url, n, why) => { const m = KIND.exec(url), k = !m ? url : m[1] === 'js' ? url.replace(KIND, '') : m[2] ? url.slice(0, -m[2].length) : url; failedBefore.set(k, (failedBefore.get(k) ?? 0) + 1); native.deliver(url, null, String.fromCharCode(n) + why); };
/** While the loader gets a module it asks for those that it takes in: they are asked for in the name of that module, with the policy and the nonce of its script. */
let asking = null;
const askingFor = (marks, from, f) => { const old = asking; asking = { nonce: marks?.nonce ?? '', policy: marks?.policy, free: true, from }; try { return f(); } finally { asking = old; } };
/** Gives the loader what came for `url`. `sheet` makes a style sheet; a worker has none. */
const deliverModule = (url, type, bytes, sheet) => {
  const kind = KIND.exec(url)?.[1], at = url.replace(KIND, ''), lost = (n, why) => lostModule(url, n, why);
  const t = lower(type ?? '').split(';')[0].trim(), text = () => (bytes ? native.decode(new Uint8Array(bytes), 'utf-8', false, false, 0, false) : ''), give = (x) => { const id = ++lastModule; moduleData.set(id, x); native.deliver(url, `export default __owl_data(${id});`, at); };
  if (!kind || kind === 'js') { if (JS.has(t)) native.deliver(url, new Uint8Array(bytes ?? 0), at, 'utf-8'); else lost(2, `${at} is no script but ${t || 'of no kind'}`); return; }
  if (kind === 'text') { give(text()); return; }
  if (kind === 'json' ? !/^(application|text)\/json$|^[\w!#$&^.+-]+\/[\w!#$&^.+-]+\+json$/.test(t) : t !== 'text/css' || !sheet) { lost(2, `${at} is not ${kind} but ${t || 'of no kind'}`); return; }
  let x; try { x = kind === 'json' ? parseJson(text()) : sheet(text(), at); } catch (e) { lost(1, `${at}: ${e.message}`); return; } give(x);
};
/** What a request for a module of data says that it takes. */
const acceptOf = (url) => { const kind = KIND.exec(url)?.[1]; return kind && kind !== 'js' ? [['Accept', `${kind === 'json' ? 'application/json' : kind === 'css' ? 'text/css' : 'text/plain'},*/*;q=0.5`]] : undefined; };
const wantedKind = (o) => {
  if (o === undefined) return ''; if (!isObject(o)) throw new TypeError('the options of an import are no object'); const w = o.with; if (w === undefined) return ''; if (!isObject(w)) throw new TypeError('`with` of an import is no object');
  let kind = ''; const all = Object.keys(w).map((k) => [k, w[k]]); for (const [, v] of all) if (typeof v !== 'string') throw new TypeError('`with` of an import takes only texts');
  for (const [k, v] of all) { if (k !== 'type') throw new TypeError(`an import has no attribute ${k}`); if (!/^(json|css|text)$/.test(v) || (v === 'css' && host)) throw new TypeError(`there are no modules of the type ${v}`); kind = v; } return kind;
};
const metas = new Map(), found = new Map();
define(W, '__owl_import', { value: (base, name, options) => {
  const p = promiseParts();
  try {
    name = str(name); const kind = wantedKind(options); let url; try { url = withKind(native.resolve(name, base), kind); } catch (e) { throw new TypeError(e.message); }
    url = again(url); const id = ++lastModule; found.set(id, p);
    // An attribute such as `onclick` does not inherit the nonce of a script: who can write attributes could load any script otherwise.
    const nonce = host || /#owl-handler$/.test(base) ? '' : lastNonce, from = base.replace(/#.*/s, '');
    then.call(askingFor({ nonce }, from, () => native.module(`import * as m from ${stringify(url)}; __owl_have(${id}, m);`, `owl:import-${id}`, base)), undefined, (e) => { found.delete(id); p.no(lostWhy(e)); });
  } catch (e) { p.no(e); } return p.promise;
} });
// `import(` in code that a script makes with `Function` and its kin: names of an import map are known there too. A direct `eval` has to stay the real one.
for (const f of [function () {}, function* () {}, async () => {}, async function* () {}]) {
  const p = Object.getPrototypeOf(f), C = p.constructor, { name } = C, F = { [name]: function (...a) {
    if (a.length) { let b = str(a.pop()); if (/\bimport\s*\(/.test(b)) b = native.source(utf8(b), 'utf-8', host ? location.href : document.baseURI); a = [...a.map(str), b]; }
    return Reflect.construct(C, a, new.target === undefined || new.target === F ? C : new.target); } }[name];
  define(F, 'prototype', { value: p, writable: false }); define(F, 'length', { value: 1, configurable: true }); define(p, 'constructor', { value: F, writable: name === 'Function', configurable: true });
  if (name === 'Function') define(W, 'Function', { value: F, writable: true, configurable: true });
}
define(W, '__owl_have', { value: (id, m) => { const p = found.get(id); found.delete(id); if (p) p.yes(m); } });
define(W, '__owl_meta', { value: (url) => { url = url.replace(/#owl-script-\d+$/, ''); let m = metas.get(url); if (!m) { m = Object.create(null); m.url = url; const resolve = (s) => { try { return native.resolve(str(s), url); } catch (e) { throw new TypeError(e.message); } }; m.resolve = resolve; metas.set(url, m); } return m; } });
