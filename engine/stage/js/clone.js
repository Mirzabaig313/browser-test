// ---- Copies of values, also for other threads. The value becomes a text of nested lists; bytes, pictures and canvases go beside it.
const errorKinds = { Error, EvalError, RangeError, ReferenceError, SyntaxError, TypeError, URIError };
const cannot = (what) => fail('DataCloneError', `${what} cannot be copied`);
const viewKinds = Object.fromEntries([Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, BigInt64Array, BigUint64Array, Float32Array, Float64Array, W.Float16Array, DataView].filter(Boolean).map((C) => [C.name, C]));
/** The number of a parcel with the copy. What is on the list `transfer` is moved: it cannot be used here any more. */
stage.clone = (value, transfer = []) => {
  const list = [...transfer], moved = new Map();
  for (const x of list) {
    if (moved.has(x)) fail('DataCloneError', 'something is on the list twice'); moved.set(x, true);
    if (x instanceof ArrayBuffer) { if (x.detached) fail('DataCloneError', 'the buffer was moved already'); }
    else if (x instanceof ImageBitmap) { if (!bitmapOf(x)) fail('DataCloneError', 'the ImageBitmap is closed'); }
    else if (x instanceof OffscreenCanvas) { const s = surfaceOf(x); if (s.gone || s.kind) fail(s.gone ? 'DataCloneError' : 'InvalidStateError', 'the canvas is in use'); }
    else cannot('this on the list of things to move');
  }
  const p = native.parcelOpen(), seen = new Map(); const buffers = []; let pictures = 0, canvases = 0;
  const put = (v) => {
    switch (typeof v) {
      case 'string': case 'boolean': return v;
      case 'number': return Number.isFinite(v) && !Object.is(v, -0) ? v : ['n', Object.is(v, -0) ? '-0' : String(v)];
      case 'undefined': return ['u']; case 'bigint': return ['b', String(v)];
      case 'symbol': case 'function': return cannot(`a ${typeof v}`);
    }
    if (v === null) return null; if (seen.has(v)) return ['r', seen.get(v)]; seen.set(v, seen.size);
    const entries = (o) => { const l = []; for (const k of Object.keys(o)) if (Object.hasOwn(o, k)) l.push(k, put(o[k])); return l; };
    if (Array.isArray(v)) { const n = v.length, keys = Object.keys(v); if (keys.length === n && (!n || keys[n - 1] === String(n - 1))) { const l = ['A']; for (let i = 0; i < n; i++) l.push(put(v[i])); return l; } const l = ['a', n]; for (const k of keys) l.push(k, put(v[k])); return l; }
    if (v instanceof ArrayBuffer) { if (v.detached) fail('DataCloneError', 'the buffer was moved'); return ['B', buffers.push(v) - 1]; }
    if (W.SharedArrayBuffer && v instanceof SharedArrayBuffer) return cannot('memory that is shared between threads');
    if (ArrayBuffer.isView(v)) { const C = v instanceof DataView ? 'DataView' : v[Symbol.toStringTag]; if (v.buffer.detached) fail('DataCloneError', 'the buffer was moved'); return ['V', C, put(v.buffer), v.byteOffset, C === 'DataView' ? v.byteLength : v.length]; }
    if (v instanceof Date) return ['d', +v || (Object.is(+v, NaN) ? 'NaN' : 0)]; if (v instanceof RegExp) return ['x', v.source, v.flags];
    if (v instanceof Boolean || v instanceof Number || v instanceof String || v instanceof BigInt) return ['O', put(v.valueOf())];
    if (v instanceof Map) return ['m', ...[...v].flat(1).map(put)]; if (v instanceof Set) return ['s', ...[...v].map(put)];
    if (v instanceof DOMException) return ['D', v.name, v.message];
    if (v instanceof Error) { const n = String(v.name); return ['e', Object.hasOwn(errorKinds, n) ? n : 'Error', String(v.message), String(v.stack ?? '')]; }
    if (v instanceof ImageData) return ['i', v.width, v.height, put(v.data)];
    if (v instanceof ImageBitmap) { const b = bitmapOf(v) || fail('DataCloneError', 'the ImageBitmap is closed'); native.parcelPicture(p, b.hold.id); return ['I', pictures++, b.clean, b.multiply]; }
    if (v instanceof OffscreenCanvas) { if (!moved.has(v)) return cannot('a canvas that is not moved'); const s = surfaceOf(v); s.mirror ??= native.mirrorOpen(); native.parcelMirror(p, s.mirror); return ['C', canvases++, v.width, v.height]; }
    // Classes of the document: it says how.
    const theirs = page.pack?.(v); if (theirs) return ['P', theirs[0], put(theirs[1])];
    if (isElement(v) || Object.prototype.toString.call(v) !== '[object Object]' && Object.getPrototypeOf(v)?.constructor !== Object && !/^\[object (Object|Arguments|Math|JSON)\]$/.test(Object.prototype.toString.call(v))) return cannot(`a ${v.constructor?.name ?? 'thing'}`);
    return ['o', ...entries(v)];
  };
  try { 
    const t = JSON.stringify([put(value)]); native.parcelText(p, t);
    // A buffer whose bytes were once given to native code can never be moved in JavaScriptCore, only copied. So Rust gets another one.
    for (const b of buffers) native.parcelBytes(p, moved.has(b) ? b.transfer() : b.slice());
  } catch (e) { native.parcelFree(p); throw e; }
  for (const x of list) { if (x instanceof ArrayBuffer) { if (!x.detached) x.transfer(0); } else if (x instanceof ImageBitmap) x.close(); else { const s = surfaceOf(x); s.gone = true; s.twin = null; } }
  return p;
};
/** The value in a parcel. The parcel is empty then. */
stage.unclone = (p) => {
  const all = [];
  const keep = (x) => { all.push(x); return x; }, set = (o, k, v) => { if (k === '__proto__') Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true }); else o[k] = v; };
  const get = (x) => {
    if (typeof x !== 'object' || x === null) return x; const [k, a, b, c, d] = x;
    switch (k) {
      case 'n': return a === '-0' ? -0 : +a; case 'u': return undefined; case 'b': return BigInt(a); case 'r': return all[a];
      case 'A': { const o = keep([]); for (let i = 1; i < x.length; i++) o.push(get(x[i])); return o; }
      case 'a': { const o = keep(new Array(a)); for (let i = 2; i < x.length; i += 2) set(o, x[i], get(x[i + 1])); return o; }
      case 'o': { const o = keep({}); for (let i = 1; i < x.length; i += 2) set(o, x[i], get(x[i + 1])); return o; }
      case 'B': return keep(native.parcelTakeBytes(p, a));
      // The view was counted before its buffer.
      case 'V': { const i = all.push(null) - 1, o = new viewKinds[a](get(b), c, d); all[i] = o; return o; }
      case 'd': return keep(new Date(a === 'NaN' ? NaN : a)); case 'x': return keep(new RegExp(a, b)); case 'O': return keep(Object(get(a)));
      case 'm': { const o = keep(new Map()); for (let i = 1; i < x.length; i += 2) o.set(get(x[i]), get(x[i + 1])); return o; }
      case 's': { const o = keep(new Set()); for (let i = 1; i < x.length; i++) o.add(get(x[i])); return o; }
      case 'D': return keep(new DOMException(b, a));
      case 'e': { const e = keep(new errorKinds[a](b)); Object.defineProperty(e, 'stack', { value: c, writable: true, configurable: true }); return e; }
      case 'i': { const i = all.push(null) - 1, o = new ImageData(get(c), a, b); all[i] = o; return o; }
      case 'I': return keep(new ImageBitmap(Ours, new Hold(native.parcelTakePicture(p, a)), b, c));
      case 'C': { const o = keep(new OffscreenCanvas(b, c)), s = surfaceOf(o); s.mirror = native.parcelTakeMirror(p, a); mirrored.push(s); return o; }
      case 'P': { const i = all.push(null) - 1, o = page.unpack(a, get(b)); all[i] = o; return o; }
    }
  };
  try { return get(JSON.parse(native.parcelReadText(p))[0]); } finally { native.parcelFree(p); }
};

// ---- For a program that copies values itself, as the page process does (`world/js/pack.js`): only pictures and canvases. `away` gives a list that
// can be written as text, or nothing when `x` is none of them; `here` makes the thing anew, once, in any thread. Moved ones are gone here.
stage.away = (x, moved) => {
  const bitmap = x instanceof ImageBitmap; if (!bitmap && !(x instanceof OffscreenCanvas)) return null;
  if (bitmap) { const b = bitmapOf(x) || fail('DataCloneError', 'the ImageBitmap is closed'), p = native.parcelOpen(); native.parcelPicture(p, b.hold.id); const n = native.parcelPost(p); if (moved) x.close(); return ['bitmap', n, b.clean, b.multiply]; }
  if (!moved) cannot('a canvas that is not moved'); const s = surfaceOf(x); if (s.gone || s.kind) fail(s.gone ? 'DataCloneError' : 'InvalidStateError', 'the canvas is in use');
  s.mirror ??= native.mirrorOpen(); const p = native.parcelOpen(); native.parcelMirror(p, s.mirror); s.gone = true; s.twin = null; if (s.shows) s.shows.twin = null; return ['canvas', native.parcelPost(p), x.width, x.height];
};
stage.here = ([k, n, a, b]) => {
  const p = native.parcelGet(n); let o;
  if (k === 'bitmap') o = new ImageBitmap(Ours, new Hold(native.parcelTakePicture(p, 0)), a, b); else { o = new OffscreenCanvas(a, b); const s = surfaceOf(o); s.mirror = native.parcelTakeMirror(p, 0); mirrored.push(s); }
  native.parcelFree(p); return o;
};
/** Does another thread show what is drawn here? */
stage.isMirrored = () => mirrored.length > 0;

// ---- A canvas of the document that is drawn somewhere else. Its picture is fetched only when somebody looks at it.
const mirrored = [];
stage.transfer = (e) => {
  const s = surfaceOf(e); if (s.kind || s.gone) fail('InvalidStateError', 'the canvas is in use');
  const o = new OffscreenCanvas(s.width, s.height), t = surfaceOf(o); s.gone = true; t.mirror = s.mirror = native.mirrorOpen(); s.twin = t; t.shows = s;
  s.is = { resized() {}, snap: () => s.twin && !t.gone ? t.snap() : native.mirrorAsk(s.mirror) || native.pictureOf(new Uint8Array(s.width * s.height * 4), 0, s.width * s.height * 4, s.width, s.height, 0) }; return o;
};
/** Somebody in another thread wants to see what we draw. */
const show = () => { for (const s of mirrored) if (native.mirrorWanted(s.mirror)) guard(() => native.mirrorPut(s.mirror, s.snap())); };
after.push(show); { const turn = stage.turn; stage.turn = () => { turn(); if (mirrored.length) show(); }; }
