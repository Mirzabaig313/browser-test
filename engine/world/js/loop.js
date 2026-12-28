// ---- What goes on: tasks, timers and pictures. `step` in `scripts.js` takes one of them at a time.

const tasks = host ? null : [];
/** Runs `f` after all that waits already, as a task of its own. */
const later = host || kin ? (f) => (host ?? kin).later(() => { try { f(); } catch (e) { report(e); } }) : (f) => { tasks.push(f); };
const timers = host ? null : [];
let lastTimer = 0, depth = 0;
const timerIds = new Map();
/** Timers in the order of their time. */
const placeTimer = host || kin ? (t) => (host ?? kin).placeTimer(t, runTimer) : (t) => { let a = 0, b = timers.length; while (a < b) { const m = (a + b) >> 1; if (timers[m].at <= t.at) a = m + 1; else b = m; } timers.splice(a, 0, t); };
const addTimer = (t) => { timerIds.set(t.id, t); placeTimer(t); };
const takeTimer = host || kin ? (host ?? kin).takeTimer : (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
const makeTimer = (f, ms, args, every) => {
  ms = Math.trunc(+ms); if (!(ms > 0)) ms = 0; if (ms > 2147483647) ms = 0;
  const deep = depth + 1; if (deep > 5 && ms < 4) ms = 4;
  if (typeof f !== 'function') { f = str(f); if (tally.policed && refusesEval(f)) return 0; }
  const t = { id: ++lastTimer, f, args, ms, every, at: now() + ms, deep };
  addTimer(t); return t.id;
};
const setTimeout = function setTimeout(f, ms = 0, ...a) { need(arguments, 1, 'setTimeout'); return makeTimer(f, ms, a, false); };
const setInterval = function setInterval(f, ms = 0, ...a) { need(arguments, 1, 'setInterval'); return makeTimer(f, ms, a, true); };
const clearTimeout = function clearTimeout(id) { const t = timerIds.get(+id); if (t) { timerIds.delete(t.id); takeTimer(t); } };
const clearInterval = function clearInterval(id) { clearTimeout(id); };
const runTimer = (t) => {
  if (t.world && !kin) { takeTimer(t); t.run(t); return; }
  takeTimer(t); depth = t.deep;
  try { if (typeof t.f === 'function') guard(t.f, G, ...t.args); else { try { native.run(t.f, location.href, 1, document.o$base()); } catch (e) { report(e); } } } finally { depth = 0; }
  if (t.every && timerIds.has(t.id)) { t.deep++; t.at = now() + Math.max(t.ms, t.deep > 5 ? 4 : 0); addTimer(t); } else timerIds.delete(t.id);
};
/** The next picture. Nothing is drawn, but pages do their work in it. */
let frames = new Map(), lastFrame = 0, frameAt = 0;
const FRAME = 1000 / 60;
const requestAnimationFrame = function requestAnimationFrame(f) { need(arguments, 1, 'requestAnimationFrame'); callable(f, 'the argument of requestAnimationFrame'); if (kin) return kin.addFrame((at) => guard(f, G, at)); if (!frames.size) frameAt = Math.max(now(), frameAt + FRAME); frames.set(++lastFrame, f); return lastFrame; };
const cancelAnimationFrame = function cancelAnimationFrame(id) { if (kin) kin.dropFrame(+id); else frames.delete(+id); };
/** What draws canvases, when a page uses one: see `draw.js`. Workers have none. */
let stage = null;
// A fault of the library is no reason to forget the functions: then the page would never draw again.
const runFrame = () => { const list = frames, at = now(); frames = new Map(); frameAt = at; const drawn = stage && owl.stage; if (drawn) { try { stage('before'); } catch (e) { log('error', `3D: ${e.message}`); } } for (const f of list.values()) later(() => guard(f, W, at)); if (drawn) later(() => stage('after')); };
const requestIdleCallback = function requestIdleCallback(f, o) { need(arguments, 1, 'requestIdleCallback'); callable(f, 'the argument of requestIdleCallback'); return makeTimer(() => { const end = now() + 45; f({ didTimeout: false, timeRemaining: () => Math.max(0, end - now()) }); }, 1, [], false); };
const cancelIdleCallback = function cancelIdleCallback(id) { clearTimeout(id); };
const queueMicrotask = function queueMicrotask(f) { need(arguments, 1, 'queueMicrotask'); callable(f, 'the argument of queueMicrotask'); then.call(settled, () => guard(f)); };

/** `Date` follows the clock of the page. */
{
  const D = function Date(...a) { if (!new.target) return new RealDate(realNow() + ahead_of()).toString(); return Reflect.construct(RealDate, a.length ? a : [realNow() + ahead_of()], new.target === D ? RealDate : new.target); };
  D.prototype = RealDate.prototype; define(D, 'length', { value: 7, configurable: true }); define(D, 'prototype', { writable: false });
  define(D, 'now', { value: function now() { return realNow() + Math.round(ahead_of()); }, writable: true, configurable: true }); for (const k of ['parse', 'UTC']) define(D, k, { value: RealDate[k], writable: true, configurable: true });
  define(RealDate.prototype, 'constructor', { value: D, writable: true, configurable: true }); define(W, 'Date', { value: D, writable: true, configurable: true });
}

// ---- WebAssembly. JavaScriptCore compiles on another thread and tells so through the run loop of the main one, which does not run here: the
// promises would never come. So it compiles at once.

if (typeof WebAssembly === 'object') {
  const { Module, Instance } = WebAssembly, streamed = async (r) => { r = await r; if (!(r instanceof Response)) throw new TypeError('no Response'); if (!r.ok) throw new TypeError(`the server answered ${r.status}`); if (lower(strip(r.headers.get('content-type') ?? '')) !== 'application/wasm') throw new TypeError('this is not sent as application/wasm'); return r.arrayBuffer(); };
  const bytes = (x) => { const b = isObject(x) ? bytesOf(x) : null; if (!b) throw new TypeError('WebAssembly needs bytes'); return b.slice(); };
  // A task of its own, so that the script that asks goes on first, as with a browser.
  const next = () => new Promise((y) => { later(y); });
  // A module that came with a message has the class of the world it was made in.
  const isModule_ = (x) => { if (!isObject(x)) return false; if (Module.prototype.isPrototypeOf(x)) return true; if (Object.prototype.toString.call(x) !== '[object WebAssembly.Module]') return false; try { Module.customSections(x, 'owl'); return true; } catch { return false; } };
  const may = () => { if (tally.policed && refusesEval('', true)) throw new WebAssembly.CompileError('the policy of the page refuses WebAssembly (Content-Security-Policy)'); };
  // JavaScriptCore of macOS has no shared memory while its compiler is off, which it is here. The page is told so, and not given a memory that only looks shared.
  const NOT_SHARED = 'shared memory of WebAssembly is not there on a Mac, because JavaScriptCore has it only together with its compiler (JIT), which is off';
  makeModule = (b) => {
    let m; try { m = new Module(b); } catch (e) { if (/shared memory is not enabled/.test(e?.message)) throw new WebAssembly.CompileError(NOT_SHARED); throw e; }
    codeOf.set(m, b); return m;
  };
  const Plain = WebAssembly.Memory, Memory = { Memory: function (x) {
    if (!new.target) throw new TypeError('WebAssembly.Memory needs new'); need(arguments, 1, 'WebAssembly.Memory');
    const m = Reflect.construct(Plain, [x], new.target); if (x.shared && m.buffer instanceof ArrayBuffer) throw new RangeError(NOT_SHARED); return m;
  } }.Memory;
  Memory.prototype = Plain.prototype; define(Plain.prototype, 'constructor', { value: Memory, writable: true, configurable: true }); define(WebAssembly, 'Memory', { value: Memory, writable: true, configurable: true });
  const Ours = { Module: function (x) { if (!new.target) throw new TypeError('WebAssembly.Module needs new'); need(arguments, 1, 'WebAssembly.Module'); may(); return makeModule(bytes(x)); } }.Module;
  for (const k of ['exports', 'imports', 'customSections']) define(Ours, k, Object.getOwnPropertyDescriptor(Module, k));
  Ours.prototype = Module.prototype; define(Module.prototype, 'constructor', { value: Ours, writable: true, configurable: true }); define(WebAssembly, 'Module', { value: Ours, writable: true, configurable: true });
  define(Ours, Symbol.hasInstance, { value: isModule_, configurable: true });
  const all = {
    async compile(x) { need(arguments, 1, 'compile'); may(); const b = bytes(x); await next(); return makeModule(b); },
    async instantiate(x, imports) { need(arguments, 1, 'instantiate'); if (isModule_(x)) { await next(); return new Instance(x, imports); } may(); const b = bytes(x); await next(); const module = makeModule(b); return { module, instance: new Instance(module, imports) }; },
    async compileStreaming(x) { need(arguments, 1, 'compileStreaming'); may(); return makeModule(new Uint8Array(await streamed(x))); },
    async instantiateStreaming(x, imports) { need(arguments, 1, 'instantiateStreaming'); may(); const module = makeModule(new Uint8Array(await streamed(x))); return { module, instance: new Instance(module, imports) }; },
  };
  for (const k of Object.keys(all)) define(WebAssembly, k, { value: all[k], writable: true, enumerable: true, configurable: true });
}
