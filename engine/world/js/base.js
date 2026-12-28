// ---- What all other parts need.
//
// Names that begin with `o$` belong to us. They are plain properties and not private fields, because JavaScriptCore reads those fastest
// without its compiler, and pages use every other kind of name on our objects.
const W = globalThis, own = Object.prototype.hasOwnProperty, define = Object.defineProperty, setProto = Object.setPrototypeOf;
/** `host`: in the world of a worker what the page gives it, see `crew.js`. The page itself has none. */
/** `kin`: in the world of a frame what its page shares with it, see `kin.js`. All worlds of a page have one tree, and these are its numbers. */
const tally = kin ? kin.tally : {
  policed: false,
  // The object in `style` writes the attribute now.
  ours: false,
  /** The element with the focus, in any of the documents, and the document that keys go to when there is none; null: the page. */
  focus: null, focusIn: null,
  /** Counts every change of the document. What is made from it, such as lists, is made anew when this is another number. */
  version: 0,
  /** The same, but not for attributes and texts: enough for lists of elements by their name. */
  shape: 0,
  /** When the document changed last, in real ms. */
  changed: 0,
  /** Nodes of the page whose attributes or text the sizes don't know yet, while the page is laid out: gauge.js. */
  dirty: null,
  /** Counts the changes of style sheets. */
  style: 0,
  /** Nodes that were made or taken out since the last look. */
  loosened: 0,
  /** Something for custom elements to be told, after the change is done. */
  waiting: [],
  /** Scripts and the like that came into the document and have to begin when all of the change is done. */
  inserted: [],
  /** Is there any definition of a custom element? Before that no element has to be looked at. */
  someCustom: false,
  /** Has any node a registry that is not that of its window? Is one of the custom elements a field? Is a node on its way to another place? */
  registries: false, someForms: false, moving: false,
  /** Places where a `MutationObserver` listens. */
  watchers: 0,
  /** Shadow roots in this process. Without any, the way of an event is only a walk up. */
  shadows: 0,
  someRanges: false, rangeRefs: [], iterators: [],
  /** A list and a `WeakRef` of the page, for all that the worlds of frames share. One that such a world made itself would hold its classes, and with them all of it,
   * for as long as the page lives: 3 MB for each frame. */
  row: () => [], weak: (x) => new WeakRef(x),
  /** With frames that have scripts: the window whose script runs now, or null for the page. */
  me: null,
};
/** The worlds of a page that has frames with scripts, and null as long as there is only one. */
let clan = kin ? kin.clan : null;
/** Only for a script that uses the page over a long time: see `live.js`. */
let live = kin ? kin.live : null;
/** What scripts have as their window: the global object, and in a frame what stands for it, because others keep that from one document to the next. */
const G = kin ? kin.view : W, windowFrom = (x) => x === undefined || x === null || x === W ? G : x;
/** In a frame: this world, for the others. */
const me = kin ? { over: false } : null;
const ahead_of = host ? host.skew : kin ? kin.skew : () => skew;
const now = () => Math.round(native.now() * 10) / 10 + ahead_of();
/** When this world began, on the clock of the page. */
const born = host || kin ? now() : 0;
const RealDate = Date, realNow = Date.now, json = JSON.stringify, parseJson = JSON.parse;
/** Old libraries give lists and objects a `toJSON`, which would change what we say to others. */
const stringify = (x) => {
  if ([].toJSON === undefined) return json(x); const old = [Array.prototype, Object.prototype].map((p) => [p, Object.getOwnPropertyDescriptor(p, 'toJSON')]);
  for (const [p] of old) delete p.toJSON; try { return json(x); } finally { for (const [p, d] of old) if (d) define(p, 'toJSON', d); }
};
/** How far the clock of the page was moved on, in ms: a page that only waits for a timer does not have to wait. */
let skew = 0;
const say = kin ? (o, bytes) => kin.say(me, o, bytes) : (o, bytes) => native.send(stringify(o), bytes);
/** The same, and waits for the answer. */
const askNow = (o, id, bytes) => native.ask(stringify(kin ? { ...o, in: kin.number() } : o), id, bytes);
/** Milliseconds since 1970 at the beginning of the page. */
let origin0 = kin ? kin.origin0 : realNow() - native.now();

/** A text as web interfaces take it. A symbol throws. */
const str = (x) => typeof x === 'string' ? x : `${x}`;
/** The same without halves of a character. */
const usv = (x) => str(x).toWellFormed();
const lower = (s) => /[A-Z]/.test(s) ? s.replace(/[A-Z]+/g, (x) => x.toLowerCase()) : s;
const upper = (s) => s.replace(/[a-z]+/g, (x) => x.toUpperCase());
const need = (a, n, what) => { if (a.length < n) throw new TypeError(`${what} needs ${n} argument${n > 1 ? 's' : ''}, but only ${a.length} came`); };
const isObject = (x) => x !== null && (typeof x === 'object' || typeof x === 'function');
const callable = (f, what) => { if (typeof f !== 'function') throw new TypeError(`${what} is not a function`); return f; };
const u32 = (x) => x >>> 0;
const words = (s) => { const out = []; for (const w of s.split(/[\t\n\f\r ]+/)) if (w && !out.includes(w)) out.push(w); return out; };
const strip = (s) => s.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '');

const CODES = { IndexSizeError: 1, HierarchyRequestError: 3, WrongDocumentError: 4, InvalidCharacterError: 5, NoModificationAllowedError: 7, NotFoundError: 8, NotSupportedError: 9, InUseAttributeError: 10, InvalidStateError: 11, SyntaxError: 12, InvalidModificationError: 13, NamespaceError: 14, InvalidAccessError: 15, TypeMismatchError: 17, SecurityError: 18, NetworkError: 19, AbortError: 20, URLMismatchError: 21, QuotaExceededError: 22, TimeoutError: 23, InvalidNodeTypeError: 24, DataCloneError: 25 };
class DOMException {
  constructor(message = '', name = 'Error') {
    this.o$m = str(message); this.o$k = str(name);
    // The place, as with other errors.
    const e = new Error(this.o$m); define(this, 'stack', { value: e.stack, writable: true, configurable: true });
  }
  get name() { return this.o$k; }
  get message() { return this.o$m; }
  get code() { return CODES[this.o$k] ?? 0; }
}
setProto(DOMException.prototype, Error.prototype);
{
  const all = { INDEX_SIZE_ERR: 1, DOMSTRING_SIZE_ERR: 2, HIERARCHY_REQUEST_ERR: 3, WRONG_DOCUMENT_ERR: 4, INVALID_CHARACTER_ERR: 5, NO_DATA_ALLOWED_ERR: 6, NO_MODIFICATION_ALLOWED_ERR: 7, NOT_FOUND_ERR: 8, NOT_SUPPORTED_ERR: 9, INUSE_ATTRIBUTE_ERR: 10, INVALID_STATE_ERR: 11, SYNTAX_ERR: 12, INVALID_MODIFICATION_ERR: 13, NAMESPACE_ERR: 14, INVALID_ACCESS_ERR: 15, VALIDATION_ERR: 16, TYPE_MISMATCH_ERR: 17, SECURITY_ERR: 18, NETWORK_ERR: 19, ABORT_ERR: 20, URL_MISMATCH_ERR: 21, QUOTA_EXCEEDED_ERR: 22, TIMEOUT_ERR: 23, INVALID_NODE_TYPE_ERR: 24, DATA_CLONE_ERR: 25 };
  for (const k of Object.keys(all)) { const d = { value: all[k], enumerable: true }; define(DOMException, k, d); define(DOMException.prototype, k, d); }
}
const fail = (name, message) => { throw new DOMException(message, name); };

/** Makes a class visible to pages, as web interfaces are: their members can be listed, the name is in `Object.prototype.toString`. */
const expose = (C, name = C.name, visible = true) => {
  const p = C.prototype;
  const show = (o, not) => { for (const k of Object.getOwnPropertyNames(o)) { if (not.includes(k) || k.startsWith('o$')) continue; const d = Object.getOwnPropertyDescriptor(o, k); if (d.configurable && !d.enumerable) { d.enumerable = true; define(o, k, d); } } };
  if (!native.show(p, C)) { show(p, ['constructor']); show(C, ['length', 'name', 'prototype']); }
  if (!own.call(p, Symbol.toStringTag)) define(p, Symbol.toStringTag, { value: name, configurable: true });
  if (visible) define(W, name, { value: C, writable: true, configurable: true });
  return C;
};
/** Members of these classes work only on their own objects, which have `field`: as in browsers, all else is a TypeError. */
const branded = (C, field) => {
  const p = C.prototype, sure = (x) => { if (!(x instanceof C) || !(field in x)) throw new TypeError('Illegal invocation'); };
  for (const k of Reflect.ownKeys(p)) {
    if (k === 'constructor' || typeof k === 'symbol' || k.startsWith('o$')) continue;
    const d = Object.getOwnPropertyDescriptor(p, k), { get, set, value } = d; if (!d.configurable) continue;
    if (get) d.get = Object.getOwnPropertyDescriptor({ get [k]() { sure(this); return get.call(this); } }, k).get; if (set) d.set = Object.getOwnPropertyDescriptor({ set [k](v) { sure(this); set.call(this, v); } }, k).set;
    if (typeof value === 'function') { const later = value.constructor !== Function, f = { [k](...a) { if (later) try { sure(this); } catch (e) { return Promise.reject(e); } else sure(this); return value.apply(this, a); } }[k]; define(f, 'length', { value: value.length, configurable: true }); if (p[Symbol.iterator] === value) define(p, Symbol.iterator, { value: f, writable: true, configurable: true }); d.value = f; }
    define(p, k, d);
  }
};
/** Numbers with names on a class and on its objects. */
const constants = (C, all) => { for (const k of Object.keys(all)) { const d = { value: all[k], enumerable: true }; define(C, k, d); define(C.prototype, k, d); } };
const illegal = () => { throw new TypeError('Illegal constructor'); };
/** An object of a class that pages cannot make themselves. */
const bare = (C) => Object.create(C.prototype);
expose(DOMException);

// ---- Console and errors

const show = (x, deep = 0) => {
  if (typeof x === 'string') return deep ? stringify(x) : x;
  if (typeof x === 'function') return `function ${x.name}`;
  if (typeof x === 'symbol' || typeof x === 'bigint') return String(x);
  if (!isObject(x)) return String(x);
  try {
    if (x instanceof Error || x instanceof DOMException) return `${x.name}: ${x.message}${x.sourceURL ? ` (${x.sourceURL}:${x.line})` : ''}`;
    if (x instanceof Node) return x.nodeType === 1 ? `<${x.localName}>` : x.nodeName;
    if (deep > 2) return Array.isArray(x) ? '[\u2026]' : '{\u2026}';
    if (Array.isArray(x)) return `[${x.slice(0, 50).map((y) => show(y, deep + 1)).join(', ')}${x.length > 50 ? ', \u2026' : ''}]`;
    return `{${Object.keys(x).slice(0, 30).map((k) => `${k}: ${show(x[k], deep + 1)}`).join(', ')}}`;
  } catch { return Object.prototype.toString.call(x); }
};
/** The last errors, for whoever asks why a page does not work. */
const faults = [];
const log = host ? host.log : kin ? kin.log : (level, text) => { if (level === 'uncaught' && faults.length < 50) faults.push(text.slice(0, 500)); say({ do: 'log', level, text: text.slice(0, 4000) }); };
{
  const c = {}, counts = new Map(), times = new Map();
  for (const level of ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir', 'dirxml', 'table', 'group', 'groupCollapsed']) c[level] = { [level](...a) { if (live) live.console(level, a, document.o$live); else if (a.length) log(level, a.map((x) => show(x)).join(' ')); } }[level];
  c.groupEnd = function () { if (live) live.console('endGroup', ['console.groupEnd'], document.o$live); }; c.clear = function () { if (live) live.console('clear', ['console.clear'], document.o$live); };
  c.assert = (ok, ...a) => { if (ok) return; if (live) live.console('assert', a.length ? a : ['console.assert'], document.o$live); else log('error', 'Assertion failed: ' + a.map((x) => show(x)).join(' ')); };
  c.count = (k = 'default') => { counts.set(k, (counts.get(k) ?? 0) + 1); const s = `${k}: ${counts.get(k)}`; if (live) live.console('count', [s], document.o$live); else log('count', s); };
  c.countReset = (k = 'default') => { counts.delete(k); };
  c.time = (k = 'default') => { times.set(k, now()); };
  c.timeLog = c.timeEnd = (k = 'default') => { if (!times.has(k)) return; const s = `${k}: ${now() - times.get(k)} ms`; if (live) live.console('timeEnd', [s], document.o$live); else log('time', s); };
  c.timeStamp = c.profile = c.profileEnd = function () {};
  define(c, Symbol.toStringTag, { value: 'console', configurable: true });
  define(W, 'console', { value: c, writable: true, configurable: true });
}

const settled = Promise.resolve(), then = Promise.prototype.then;
/** Runs `f` when the script that runs now is over, before anything else. */
const soon = (f) => { then.call(settled, () => { try { f(); } catch (e) { report(e); } }); };
let reporting = false;
/** An error that nobody caught: the page is told, and life goes on. */
const report = (e) => {
  let message = 'Script error.';
  try { message = isObject(e) && 'message' in e ? `${e.name}: ${e.message}` : String(e); } catch { /* Not even its text can be had. */ }
  if (!reporting) {
    reporting = true;
    try {
      const x = new ErrorEvent('error', { message, filename: e?.sourceURL ?? '', lineno: e?.line ?? 0, colno: e?.column ?? 0, error: e, cancelable: true });
      trust(x); if (!dispatch(G, x)) return;
    } finally { reporting = false; }
  }
  if (host) { host.fault({ message, filename: String(e?.sourceURL ?? ''), lineno: +e?.line || 0, colno: +e?.column || 0 }); return; }
  if (live) live.fault(e, document.o$live);
  log('uncaught', message + (e?.sourceURL ? ` (${e.sourceURL}:${e.line})` : '') + (e?.stack ? '\n' + String(e.stack).split('\n').slice(0, 6).join('\n') : ''));
};
/** Calls something of the page. What it throws must not stop what is going on here. */
const guard = (f, that, ...a) => {
  if (clan === null) { try { return f.apply(that, a); } catch (e) { report(e); return; } }
  const old = tally.me; tally.me = G; try { return f.apply(that, a); } catch (e) { report(e); } finally { tally.me = old; }
};
/** A page can replace functions of the language by ones that fail, and then our own code fails as well. `from`: the global object of a clean
 * context. Only what is not of the language any more is put back, and nothing here may use what could be broken. */
owl.heal = (from) => {
  const { Reflect: R, Object: O, Function: F, RegExp: P } = from, text = F.prototype.toString, native_ = new P('\\[native code\\]'), test = P.prototype.test;
  const isOurs = (f) => R.apply(test, native_, [R.apply(text, f, [])]);
  const back = (mine, clean) => {
    if (!mine || !clean) return; const keys = R.ownKeys(clean);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i], d = R.getOwnPropertyDescriptor(clean, k), now = R.getOwnPropertyDescriptor(mine, k); if (k === 'prototype' || k === 'constructor') continue;
      if (typeof (d.value ?? d.get) === 'function' && (!now || typeof (now.value ?? now.get) !== 'function' || !isOurs(now.value ?? now.get))) R.defineProperty(mine, k, d);
    }
  };
  const names = R.ownKeys(OURS);
  for (let i = 0; i < names.length; i++) { const k = names[i], clean = from[k], mine = OURS[k]; if (mine !== clean) { back(mine, clean); back(mine.prototype, clean.prototype); } }
  back(O.getPrototypeOf(OURS.Uint8Array), O.getPrototypeOf(from.Uint8Array)); back(O.getPrototypeOf(OURS.Uint8Array.prototype), O.getPrototypeOf(from.Uint8Array.prototype));
};
/** The page can also write other things over the names. */
const OURS = { Object, Function, Array, String, Number, Boolean, Symbol, BigInt, Promise, RegExp, Map, Set, WeakMap, WeakSet, WeakRef, Error, JSON, Math, Reflect, ArrayBuffer, DataView, Uint8Array };
