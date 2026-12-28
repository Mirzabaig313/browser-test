// ---- What all parts need. `native`: the functions of Rust. `page`: what the document gives, see host.rs. Pages see neither.
const stage = {}, W = globalThis;
const { Event, EventTarget, DOMException, Blob } = W;
page ??= {};
const define = (o) => { for (const k of Object.keys(o)) Object.defineProperty(W, k, { value: o[k], writable: true, configurable: true, enumerable: false }); };
/** Makes the methods of a class visible in `for in`, as those of web interfaces are, and gives it its name. */
const visible = (...all) => {
  for (const C of all) {
    for (const P of [C.prototype, C]) for (const k of Object.getOwnPropertyNames(P)) {
      if (/^(constructor|length|name|prototype|_.*)$/.test(k)) continue;
      const d = Object.getOwnPropertyDescriptor(P, k);
      if (d.configurable && !d.enumerable) { d.enumerable = true; Object.defineProperty(P, k, d); }
    }
    if (!Object.hasOwn(C.prototype, Symbol.toStringTag)) Object.defineProperty(C.prototype, Symbol.toStringTag, { value: C.name, configurable: true });
  }
};
/** A field of ours. Scripts that list the properties of an object should not find it, as they find none in a browser. */
const { defineProperty } = Object, field = { __proto__: null, value: undefined, writable: true, configurable: true, enumerable: false };
const keep = (o, k, v) => { field.value = v; defineProperty(o, k, field); field.value = undefined; };
/** Objects that only tell something: the prototype reads what was given to `tell`. Not for what is read often. */
const told = Symbol('told'), tells = (C, ...names) => { for (const k of names) defineProperty(C.prototype, k, { get() { return this[told]?.[k]; }, enumerable: true, configurable: true }); };
const tell = (o, values) => { keep(o, told, values); return o; };
/** `label`, as many things have it. */
const labelled = (...all) => { for (const C of all) defineProperty(C.prototype, 'label', { get() { return this._label ?? ''; }, set(v) { keep(this, '_label', String(v)); }, enumerable: true, configurable: true }); };
const later = page.later ?? ((f) => { setTimeout(f, 0); });
const report = page.report ?? ((e) => { native.log('uncaught', `${e?.name ?? 'Error'}: ${e?.message ?? String(e)}`); });
const guard = (f) => { try { return f(); } catch (e) { report(e); } };
const fail = (name, text) => { throw new DOMException(text, name); };
/** Only the scripts of the stage make some objects. */
const Ours = Symbol('stage');
const ours = (key) => { if (key !== Ours) throw new TypeError('Illegal constructor'); };

/** In a frame with scripts of its own: the stage of the page. Both use one device, one set of numbers and the same limits, see frames.js. */
const mainStage = page.main ?? null;
/** The stages of all frames, for that of the page only. */
const frames = mainStage ? null : new Set();
/** All stages, that of the page first. */
const stages = () => mainStage ? mainStage.all() : [stage, ...frames];
stage.all = stages;

/** Counts the tasks: some answers may change only between two of them. */
let turn = 0;
stage.turn = () => { turn++; };
/** Numbers for all frames together: Rust tells only the number. */
const serials = stage.serials = mainStage?.serials ?? { last: 0, fonts: 0 };
const waits = new Map();
/** A promise for work of the graphics card. */
const token = (start) => new Promise((yes, no) => { const id = ++serials.last; start(id); waits.set(id, { yes, no }); });
stage.done = (id, ok) => { const w = waits.get(id); waits.delete(id); if (ok) w?.yes(); else w?.no(new DOMException('the work failed', 'OperationError')); };

/** Functions to call before and after each picture. */
const before = [], after = [];
stage.beforePicture = () => { for (const f of before) f(); };
stage.afterPicture = () => { for (const f of after) f(); };

/** A growing list of words for Rust. Used lists are kept: most pages need a few. */
const spare = [];
class List {
  constructor() { this.n = 0; const b = spare.pop() ?? new ArrayBuffer(4096); this.u = new Uint32Array(b); this.f = new Float32Array(b); }
  room(k) { if (this.n + k > this.u.length) { const b = new ArrayBuffer(Math.max(this.u.byteLength * 2, (this.n + k) * 4)); const u = new Uint32Array(b); u.set(this.u); this.u = u; this.f = new Float32Array(b); } }
  add(...a) { this.room(a.length); for (let i = 0; i < a.length; i++) this.u[this.n++] = a[i]; }
  floats(...a) { this.room(a.length); for (let i = 0; i < a.length; i++) this.f[this.n++] = a[i]; }
  end() { if (spare.length < 8 && this.u.byteLength < 4 << 20) spare.push(this.u.buffer); this.u = null; }
}
