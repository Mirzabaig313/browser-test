// ---- Copies of data: https://html.spec.whatwg.org/multipage/structured-data.html
//
// In two halves, so that the second one can run in another world: `pack` makes a list that has nothing of the world it came from but bytes,
// texts and numbers, and `unpack` makes the values anew with the classes of its own world. `[3]` stands for the fourth thing of the list.

const tagOf = Object.prototype.toString, viewName = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), Symbol.toStringTag).get, sizeOfMap = Object.getOwnPropertyDescriptor(Map.prototype, 'size').get, sizeOfSet = Object.getOwnPropertyDescriptor(Set.prototype, 'size').get, getTime = RealDate.prototype.getTime;
const VIEWS = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array, DataView, ...(W.Float16Array ? { Float16Array: W.Float16Array } : {}) }, ERRORS = { EvalError, RangeError, ReferenceError, SyntaxError, TypeError, URIError };
/** Is `x` really of this kind, also when it comes from another world? The name alone can be a lie. */
const really = (get, x) => { try { get.call(x); return true; } catch { return false; } };
/** Is it a picture or a canvas that can go to another thread? Only where another process draws: see `../stage/js/clone.js`. */
const drawn = (x) => !!owl.line && !!owl.stage && ((W.ImageBitmap && x instanceof W.ImageBitmap) || (W.OffscreenCanvas && x instanceof W.OffscreenCanvas));
/** `data` for messages. `list`: what is given away and not copied. `away`: `wire` copies the bytes at once, so they need no copy here. */
const pack = (x, list, away) => {
  if (!isObject(x) && list === undefined) { if (typeof x === 'symbol') fail('DataCloneError', 'a symbol cannot be copied'); return { data: x, all: [], ports: [] }; }
  const seen = new Map(), all = [], given = list === null || list === undefined ? [] : [...list], add = (x, cell) => { seen.set(x, all.length); all.push(cell); return cell; };
  for (const t of given) {
    if (seen.has(t)) fail('DataCloneError', 'the same thing is given twice');
    if (t instanceof ArrayBuffer) { if (t.detached) fail('DataCloneError', 'this buffer was given away'); } else if (t instanceof MessagePort) { if (!t.o$p) fail('DataCloneError', 'this port was given away'); } else if (!(t instanceof ReadableStream || t instanceof WritableStream || t instanceof TransformStream || drawn(t))) fail('DataCloneError', 'this cannot be given away');
    add(t, null);
  }
  const fields = (x) => { const out = []; for (const k of Object.keys(x)) out.push(k, put(x[k])); return out; };
  const put = (x) => {
    if (!isObject(x)) { if (typeof x === 'symbol') fail('DataCloneError', 'a symbol cannot be copied'); return x; }
    const old = seen.get(x); if (old !== undefined) return [old];
    if (typeof x === 'function') fail('DataCloneError', `a function (${x.name}) cannot be copied`);
    const at = [all.length];
    if (Array.isArray(x)) { const c = add(x, ['list', x.length, null]); c[2] = fields(x); return at; }
    if (ArrayBuffer.isView(x)) { const n = viewName.call(x) ?? 'DataView', c = add(x, ['view', n, null, x.byteOffset, n === 'DataView' ? x.byteLength : x.length]); c[2] = put(x.buffer); return at; }
    const tag = tagOf.call(x).slice(8, -1);
    if (x instanceof RealDate || (tag === 'Date' && really(getTime, x))) { add(x, ['date', getTime.call(x)]); return at; }
    if (x instanceof RegExp || tag === 'RegExp') { add(x, ['pattern', str(x.source), str(x.flags)]); return at; }
    if (x instanceof Map || (tag === 'Map' && really(sizeOfMap, x))) { const c = add(x, ['map']); for (const [k, v] of [...x]) c.push(put(k), put(v)); return at; }
    if (x instanceof Set || (tag === 'Set' && really(sizeOfSet, x))) { const c = add(x, ['set']); for (const v of [...x]) c.push(put(v)); return at; }
    if (x instanceof ArrayBuffer || tag === 'ArrayBuffer') { if (x.detached) fail('DataCloneError', 'this buffer was given away'); add(x, ['bytes', away ? x : x.slice(0)]); return at; }
    if (x instanceof Boolean || x instanceof Number || x instanceof String || x instanceof BigInt) { add(x, ['box', x.valueOf()]); return at; }
    if (x instanceof DOMException) { add(x, ['exception', x.message, x.name]); return at; }
    if (x instanceof Error || tag === 'Error') { const m = Object.getOwnPropertyDescriptor(x, 'message'), n = x.name, c = add(x, ['error', own.call(ERRORS, str(n)) ? str(n) : 'Error', m && 'value' in m ? str(m.value) : undefined, str(x.stack ?? ''), own.call(x, 'cause'), undefined]); if (c[4]) c[5] = put(x.cause); return at; }
    if (x instanceof File) { add(x, ['file', x.o$b, x.o$t, x.o$n, x.o$m]); return at; }
    if (x instanceof Blob) { add(x, ['blob', x.o$b, x.o$t]); return at; }
    if (x instanceof FileList) { const c = add(x, ['files']); for (const f of x.o$l) c.push(put(f)); return at; }
    if (x instanceof DOMRectReadOnly) { add(x, ['rect', x.constructor.name, x.x, x.y, x.width, x.height]); return at; }
    // The code of a module does not change, so all in this thread may have the same one.
    if (typeof WebAssembly === 'object' && x instanceof WebAssembly.Module) { add(x, ['same', x]); return at; }
    if (tag === 'ImageData' && typeof ImageData === 'function' && x instanceof ImageData) { const c = add(x, ['image', null, x.width, x.colorSpace]); c[1] = put(x.data); return at; }
    // A picture is copied where it lies.
    if (drawn(x)) { add(x, loadStage().away(x, false)); return at; }
    if (tag === 'SharedArrayBuffer' || tag === 'WebAssembly.Memory') fail('DataCloneError', 'shared memory is only for one thread here');
    if (x instanceof MessagePort || x instanceof Node || x instanceof EventTarget || x instanceof Event || own.call(x, 'o$e') || x instanceof WeakMap || x instanceof WeakSet || x instanceof WeakRef || x instanceof Promise || tag === 'Generator' || Object.keys(x).some((k) => k.startsWith('o$'))) fail('DataCloneError', `${tag} cannot be copied`);
    const c = add(x, ['object', null]); c[1] = fields(x); return at;
  };
  const data = put(x), ports = [];
  // The bytes move after all else worked. A getter may have given one of them away meanwhile.
  for (const t of given) if (t instanceof ArrayBuffer && t.detached) fail('DataCloneError', 'this buffer was given away');
  for (const t of given) { const i = seen.get(t); if (t instanceof ArrayBuffer) all[i] = ['bytes', t.transfer(), true]; else if (t instanceof MessagePort) { all[i] = ['port', leavePort(t)]; ports.push(i); } else all[i] = drawn(t) ? loadStage().away(t, true) : ['same', t]; }
  return { data, all, ports };
};
/** `[data, ports]`. `again`: the list is unpacked more than once, so its bytes are copied. */
const unpack = (m, again) => {
  const { all, data } = m, made = new Array(all.length);
  const fill = (y, f) => { for (let i = 0; i < f.length; i += 2) define(y, f[i], { value: get(f[i + 1]), writable: true, enumerable: true, configurable: true }); return y; };
  const get = (v) => {
    if (!isObject(v)) return v; const i = v[0]; if (i < 0) return i === -1 ? undefined : i === -2 ? v[1] === '-0' ? -0 : +v[1] : BigInt(v[1]); if (made[i] !== undefined) return made[i]; const c = all[i];
    switch (c[0]) {
      case 'list': { const y = made[i] = new Array(c[1]); return fill(y, c[2]); }
      case 'object': return fill(made[i] = {}, c[1]);
      case 'view': { const b = get(c[2]); return made[i] = new VIEWS[c[1]](b, c[3], c[4]); }
      case 'date': return made[i] = new RealDate(get(c[1]));
      case 'pattern': return made[i] = new RegExp(c[1], c[2]);
      case 'map': { const y = made[i] = new Map(); for (let k = 1; k < c.length; k += 2) y.set(get(c[k]), get(c[k + 1])); return y; }
      case 'set': { const y = made[i] = new Set(); for (let k = 1; k < c.length; k++) y.add(get(c[k])); return y; }
      case 'bytes': return made[i] = again ? new Uint8Array(new Uint8Array(c[1])).buffer : moveBuffer.call(c[1]);
      case 'box': return made[i] = Object(get(c[1]));
      case 'exception': return made[i] = new DOMException(c[1], c[2]);
      case 'error': { const e = made[i] = new (ERRORS[c[1]] ?? Error)(get(c[2])); define(e, 'stack', { value: c[3], writable: true, configurable: true }); if (c[4]) define(e, 'cause', { value: get(c[5]), writable: true, configurable: true }); return e; }
      // Nobody changes the bytes of a Blob, so they are there once.
      case 'file': { const y = made[i] = bare(File); y.o$b = sameBytes(c[1]); y.o$t = c[2]; y.o$n = c[3]; y.o$m = c[4]; return y; }
      case 'blob': { const y = made[i] = bare(Blob); y.o$b = sameBytes(c[1]); y.o$t = c[2]; return y; }
      case 'files': { const l = []; for (let k = 1; k < c.length; k++) l.push(get(c[k])); return made[i] = fileList(l); }
      case 'rect': { const C = W[c[1]] ?? DOMRectReadOnly; return made[i] = new C(get(c[2]), get(c[3]), get(c[4]), get(c[5])); }
      case 'image': return made[i] = new ImageData(get(c[1]), c[2], { colorSpace: c[3] });
      case 'bitmap': case 'canvas': return made[i] = loadStage()?.here(c) ?? null;
      case 'port': return made[i] = takePort(c[1]);
      default: return made[i] = c[1];
    }
  };
  const ports = []; for (let i = 0; i < m.ports.length; i++) ports.push(get([m.ports[i]])); return [get(data), ports];
};
const sameBytes = (b) => b instanceof Uint8Array ? b : new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
/** A copy for the same world. */
const cloneOf = (x) => isObject(x) || typeof x === 'symbol' ? unpack(pack(x))[0] : x;
const structuredClone = function structuredClone(x, o) { need(arguments, 1, 'structuredClone'); return unpack(pack(x, o?.transfer))[0]; };

// ---- To another thread
//
// There nothing of a world can go along but a text and bytes. `wire` makes them of what `pack` made, `unwire` the other way round.

/** The bytes of a module of WebAssembly: there is no other way to give it to another thread. `makeModule` is in `loop.js`. */
const codeOf = new WeakMap(); let makeModule = null;
/** Does this page have workers, or had some? */
let crewed = false;
/** Sends a letter to the page, or within the page to where letters are sorted. */
const cross = host ? host.post : kin ? kin.cross : (head, body, bytes) => hub(null, head, body, bytes);
/** Ends of ports in this world whose other end is in another one, by number. */
const ends = kin ? kin.ends : new Map(); let lastEnd = 0; const endNumber = kin ? kin.endNumber : () => `${host ? host.number : 0}.${++lastEnd}`;
/** What JSON has no way to write. */
const odd = (x) => x === undefined ? [-1] : typeof x === 'number' ? (x - x !== 0 ? [-2, String(x)] : x === 0 && 1 / x < 0 ? [-2, '-0'] : x) : typeof x === 'bigint' ? [-3, String(x)] : x;
const oddIn = (l) => { for (let i = 0; i < l.length; i++) { const x = l[i], y = Array.isArray(x) ? x : odd(x); if (y !== x) l[i] = y; } return l; };
/** Frees bytes that nobody will look at again, without waiting for the garbage collector. */
const letBytesGo = (b) => { moveBuffer.call(b, 0); };
const wire = (m) => {
  const parts = [], ids = [], waiting = []; let n = 0; const part = (b) => { b = ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new Uint8Array(b); parts.push(b); n += b.length; return [n - b.length, b.length]; };
  const away = (end) => {
    const o = end.other; if (!o.far) { o.id = endNumber(); end.id = endNumber(); if (!o.shut) { ends.set(o.id, o); cross({ crew: 'open', id: o.id }); } o.other = { far: true, id: end.id }; end.other = { far: true, id: o.id }; } else ends.delete(end.id);
    ids.push(end.id); waiting.push([end.id, end.came.splice(0)]); return [end.id, end.other.id, end.shut];
  };
  const all = m.all.map((c) => {
    switch (c[0]) {
      case 'bytes': return ['bytes', ...part(c[1])];
      case 'blob': case 'file': return [c[0], ...part(c[1]), ...c.slice(2)];
      case 'port': return ['port', ...away(c[1])];
      case 'list': case 'object': { const k = c.length - (c[0] === 'list' ? 1 : 1), y = c.slice(); y[k] = oddIn(c[k].slice()); return y; }
      case 'same': { const b = codeOf.get(c[1]); if (b) return ['code', ...part(b)]; return streamAway(c[1], away); }
      default: return oddIn(c.slice());
    }
  });
  const spent = m.all.flatMap((c) => c[0] === 'bytes' && c[2] ? [c[1]] : []); let bytes = parts[0]; if (parts.length > 1) { bytes = new Uint8Array(n); let at = 0; for (const p of parts) { bytes.set(p, at); at += p.length; } spent.push(bytes.buffer); }
  return { spent, body: stringify([odd(m.data), all, m.ports]), bytes, ids, waiting };
};
/** `to(head, body, bytes)`. What a port has not read yet goes after it. */
const sendOver = (to, head, m) => { const w = wire(m); to(w.ids.length ? { ...head, ports: w.ids } : head, w.body, w.bytes); for (const b of w.spent) letBytesGo(b); for (const [id, came] of w.waiting) for (const x of came) sendOver(cross, { crew: 'back', id }, x); };
const unwire = (body, bytes) => {
  const [data, all, ports] = parseJson(body), part = (at, n) => at === 0 && n === bytes.byteLength ? bytes : bytes.slice(at, at + n);
  const end = (c, i) => { const e = { id: c[i], other: { far: true, id: c[i + 1] }, came: [], port: null, shut: c[i + 2] }; if (!e.shut) { ends.set(e.id, e); cross({ crew: 'have', id: e.id }); } return e; };
  const out = { data, ports, all: all.map((c) => {
    switch (c[0]) {
      case 'bytes': return ['bytes', part(c[1], c[2])];
      case 'blob': case 'file': return [c[0], new Uint8Array(part(c[1], c[2])), ...c.slice(3)];
      case 'port': return ['port', end(c, 1)];
      case 'code': return ['same', makeModule(new Uint8Array(part(c[1], c[2])))];
      case 'stream': return ['same', streamHere(c[1], c.slice(2).map((x) => takePort(end(x, 0))))];
      default: return c;
    }
  }) };
  if (all.some((c) => c[0] === 'bytes' || c[0] === 'blob' || c[0] === 'file' || c[0] === 'code') && !out.all.some((c) => c[1] === bytes || c[1]?.buffer === bytes)) letBytesGo(bytes);
  return out;
};
/** A message for an end of a port that is here, or was. */
const hearPort = (j, body, bytes) => { const e = ends.get(j.id); if (!e) { cross({ ...j, crew: 'back' }, body, bytes); return; } e.came.push(unwire(body, bytes)); e.port?.o$new(); };

/** A stream goes to another world as a port: one side asks for a piece, the other one sends it. */
const streamAway = (s, away) => {
  const reads = (s) => { const [a, b] = twoEnds(), p = takePort(a), r = s.getReader(), tell = (x) => { try { p.postMessage(x); } catch (e) { r.cancel(e); p.postMessage({ bad: new TypeError('this piece cannot be copied') }); } }; p.onmessage = (e) => { if (e.data.end) { r.cancel(e.data.why).catch(() => {}); return; } r.read().then((x) => tell(x.done ? { done: true } : { piece: x.value }), (bad) => tell({ bad })); }; return away(b); };
  const writes = (s) => { const [a, b] = twoEnds(), p = takePort(a), w = s.getWriter(); p.onmessage = (e) => { const d = e.data; (d.done ? w.close() : d.end ? w.abort(d.why) : w.write(d.piece)).then(() => p.postMessage({}), (bad) => { try { p.postMessage({ bad }); } catch { p.postMessage({ bad: new TypeError('the stream failed') }); } }); }; return away(b); };
  return s instanceof ReadableStream ? ['stream', 'r', reads(s)] : s instanceof WritableStream ? ['stream', 'w', writes(s)] : ['stream', 't', reads(s.readable), writes(s.writable)];
};
const streamHere = (kind, ports) => {
  const asks = (p) => { let y, n; p.onmessage = (e) => { if ('bad' in e.data) n(e.data.bad); else y(e.data); }; return (x) => new Promise((a, b) => { y = a; n = b; p.postMessage(x); }); };
  const reads = (p) => { const ask = asks(p); return new ReadableStream({ async pull(c) { const x = await ask({}); if (x.done) { c.close(); p.close(); } else c.enqueue(x.piece); }, cancel(why) { try { p.postMessage({ end: true, why }); } catch { p.postMessage({ end: true }); } } }, { highWaterMark: 0 }); };
  const writes = (p) => { const ask = asks(p); return new WritableStream({ write: (piece) => ask({ piece }), close: () => ask({ done: true }), abort: (why) => ask({ end: true, why }) }); };
  return kind === 'r' ? reads(ports[0]) : kind === 'w' ? writes(ports[0]) : { __proto__: TransformStream.prototype, o$r: reads(ports[0]), o$w: writes(ports[1]) };
};

// ---- Messages

/** What `transfer` says, as a list or in options. */
const givenIn = (o) => o === undefined || o === null ? undefined : !isObject(o) ? (() => { throw new TypeError('the options are no object'); })() : typeof o[Symbol.iterator] === 'function' ? o : o.transfer;
/** Unpacks a message and fires its event. What cannot be made anew here is told as `messageerror`. */
const deliver = (to, m, more, again) => { let d; try { d = unpack(m, again); } catch { fire(to, 'messageerror', more, MessageEvent); return; } fire(to, 'message', { ...more, data: d[0], ports: Object.freeze(d[1]) }, MessageEvent); };

// A port has an end that belongs to no world: `{ other, came, port }`. When the port is given away, only the end goes along, with the
// messages that still wait there.
class MessagePort extends EventTarget {
  constructor() { illegal(); }
  postMessage(x, o) {
    need(arguments, 1, 'postMessage'); const list = givenIn(o), end = this.o$p, l = list === undefined ? undefined : [...list]; if (l?.includes(this)) fail('DataCloneError', 'a port cannot be sent through itself');
    const to = end?.other, m = pack(x, l, to?.far); if (!to || end.shut || to.shut) return;
    if (to.far) { sendOver(cross, { crew: 'port', id: to.id }, m); return; } to.came.push(m); to.port?.o$new();
  }
  o$new() { if (this.o$open) later(() => this.o$next()); }
  o$next() { const e = this.o$p; if (!e || e.shut) return; const m = e.came.shift(); if (m) deliver(this, m); }
  start() { if (this.o$open || !this.o$p) return; this.o$open = true; for (let i = this.o$p.came.length; i > 0; i--) this.o$new(); }
  close() { const e = this.o$p; if (e) { e.shut = true; e.came.length = 0; if (e.id && ends.delete(e.id)) cross({ crew: 'shut', id: e.id }); } }
}
const takePort = (end) => { const p = bare(MessagePort); p.o$e = null; p.o$open = false; p.o$p = end; end.port = p; return p; };
const leavePort = (p) => { const end = p.o$p; p.o$p = null; end.port = null; return end; };
const twoEnds = () => { const a = { other: null, came: [], port: null, shut: false }, b = { other: a, came: [], port: null, shut: false }; a.other = b; return [a, b]; };
handlers(MessagePort.prototype, ['message', 'messageerror']);
{ const d = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage'), set = d.set; d.set = function (f) { set.call(this, f); this.start(); }; define(MessagePort.prototype, 'onmessage', d); }
class MessageChannel { constructor() { const [a, b] = twoEnds(); this.o$a = takePort(a); this.o$b = takePort(b); } get port1() { return this.o$a; } get port2() { return this.o$b; } }
/** Name to those who listen in this world. */
const channels = host ? host.channels : kin ? kin.channels : new Map();
class BroadcastChannel extends EventTarget {
  constructor(name) { super(); need(arguments, 1, 'BroadcastChannel'); this.o$n = str(name); this.o$home = host; let l = channels.get(this.o$n); if (!l) { channels.set(this.o$n, l = new Set()); if (host) cross({ crew: 'listen', name: this.o$n, on: true }); } l.add(this); }
  get name() { return this.o$n; }
  postMessage(x) { need(arguments, 1, 'postMessage'); if (!channels.get(this.o$n)?.has(this)) fail('InvalidStateError', 'this channel is closed'); const m = pack(x); for (const c of channels.get(this.o$n)) if (c !== this) c.o$hear(m); if (host ? !host.alone : kin ? kin.hasCrew() : crewed) sendOver(cross, { crew: 'channel', name: this.o$n }, m); }
  o$hear(m) { later(() => { if (channels.get(this.o$n)?.has(this)) deliver(this, m, { origin: location.origin }, true); }); }
  close() { const l = channels.get(this.o$n); l?.delete(this); if (l?.size === 0 && channels.delete(this.o$n) && host) cross({ crew: 'listen', name: this.o$n, on: false }); }
}
const hearChannel = (name, m) => { for (const c of channels.get(name) ?? []) c.o$hear(m); };
handlers(BroadcastChannel.prototype, ['message', 'messageerror']);
expose(MessagePort); expose(MessageChannel); expose(BroadcastChannel);
