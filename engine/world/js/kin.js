// ---- Worlds of frames that have scripts
//
// Such a frame gets a second context with all of this code, so that it has a window, classes and an `Array` of its own. The tree is one for all:
// a node that both sides hold is the same object, with the class of the document it was made for. Whatever a node does runs in the world of
// its class. Tasks, timers and requests of all worlds stand in the one queue of the page, and count against its limits. All of them are of
// one website, so there is no border between them. A page without such frames has only the names below.

/** Is there anything in this text that would run? */
const RUNS = /<script|\bon[a-z]+\s*=|javascript:/i;
const mayRun = (b) => !b.shut && !b.gone && (b.flags === null || b.flags.has('allow-scripts'));
/** The world of a frame whose document is there already. `null`: scripts may not run in it. */
const liven = (b) => b.world ?? (mayRun(b) ? worldFor(b, true) : null);
/** Makes a world, or gives null when that did not work. `late`: the document has something in it. */
let worldFor = (b, late) => { worldFor = withWorlds(); return worldFor(b, late); };
let endWorld = () => {};

/** Our classes by name, without those of the language. */
const classesNow = () => {
  const all = Object.create(null), text = Function.prototype.toString;
  for (const k of Object.getOwnPropertyNames(W)) { const d = Object.getOwnPropertyDescriptor(W, k), C = d.value; if (typeof C === 'function' && own.call(C, 'prototype') && isObject(C.prototype) && own.call(C.prototype, Symbol.toStringTag) && !/\[native code\]/.test(text.call(C))) all[k] = C; }
  return all;
};
/** What a world gives to the others. */
const shownWorld = (w) => { Object.assign(w, { gaugeIs(g) { gauge = g; }, tellView, tellSize() { fire(W, 'resize'); }, W, G, see, makeObject, customRegistry, compiled, classes: classesNow(), deliver, prepare, writeOut, tryLoad, goesOn, runFirst, runHere, runLive, bindLive, firstLive, guard, crossClasses }); for (const k in w.classes) clan.names.set(w.classes[k].prototype, k); };
/** A node or an event of another world is one here, too: our own code asks with `instanceof`. */
const crossClasses = () => {
  const plain = Function.prototype[Symbol.hasInstance], { classes } = kin ? me : clan.main;
  for (const k in classes) { const C = classes[k]; if (!own.call(C, Symbol.hasInstance)) define(C, Symbol.hasInstance, { value(x) { if (plain.call(this, x)) return true; if (this !== C || !isObject(x)) return false; for (let p = Object.getPrototypeOf(x); p !== null; p = Object.getPrototypeOf(p)) if (clan.names.get(p) === k) return true; return false; }, configurable: true }); }
};

const withWorlds = () => {
  const main = { doc: document }; clan = { main, all: [main], names: new WeakMap() }; shownWorld(main); crossClasses(); let serial = 0;
  const idle = (w) => { for (let i = timers.length; i--;) if (timers[i].world === w) timers.splice(i, 1); for (const [id, r] of running) if (r.world === w) letGo(id); for (const [id, f] of frames) if (f.world === w) frames.delete(id); };
  endWorld = (b) => {
    const { world: w } = b; if (!w) return; b.world = null; w.over = true; w.doc.o$view = false; clan.all.splice(clan.all.indexOf(w), 1); idle(w);
    // At once: a script that makes many frames one after the other would hold them all until it is over. Only when the frame's own code runs
    // right now, or it has canvases, that waits.
    // Its nodes would hold it: they have its classes.
    if (!w.hasStage()) { const root = rootAt(numberOf(w.doc)); if (root !== 1 && !asleep.has(root)) toSleep(root); if (w.end()) return; }
    later(() => { idle(w); try { w.endStage(); } catch (e) { log('error', `3D: ${e.message}`); } w.end(); });
  };
  /** The number of the frame at the keeper: that of the next one around it that has any, when its document came from the page. */
  const numberFor = (b) => { while (b && !b.n) b = b.up; return b?.n ?? 0; };
  return (b, late) => {
    const { doc } = b, view = viewOf(b), mine = ++serial; let w = null, ports = 0;
    const shared = {
      tally, policies, clan, live, view, box: b, doc, objects, asleep, laterPlaces, blobs, channels, ends, cross, startWorker, joinShared, agentName, origin0, refused: b.refused ?? refused, top: W, boxes, frames: { openBox, dropBox, attrBox, goBox, stopBox, holdLoad, finishDoc, framesIn, boxNamed, viewOf, winOf },
      local: [localData, localStorage], session: [sessionData, sessionStorage], withCard: owl.withCard, line: owl.line, memory: owl.memory, no3d: owl.no3d, stage: loadStage, isLate, needs3d, startCard, askAgent, noCard: () => { noCard(); },
      room: () => room, skew: () => skew, number: () => numberFor(b), hasCrew: () => crewed, endNumber: () => `f${mine}.${++ports}`, nextRequest,
      later(f) { tasks.push(() => { if (w !== null && w.over) return; tally.me = view; f(); }); },
      placeTimer(t, run) { if (w?.over) return; t.run = (t) => { tally.me = view; run(t); }; t.world = w; placeTimer(t); }, takeTimer,
      addFrame(f) { const g = (at) => { if (!w.over) f(at); }; g.world = w; return requestAnimationFrame(g); }, dropFrame: cancelAnimationFrame,
      say(me, o, bytes) { if (!me.over) say({ ...o, in: numberFor(b) }, bytes); },
      log: (level, text) => { log(level, text); },
      running: (me, take) => ({ get: (id) => running.get(id), delete: (id) => running.delete(id), set(id, r) { if (!me.over) running.set(id, { ...r, world: me, done: (j, x) => r.done(j, x && take(x)) }); } }),
      /**
       * All of the document is there, and what it waited for. The `load` event of the frame is one of the page around it, and so are the promises
       * that go on after it. Otherwise their functions would hold this world, and each frame that they make the one before.
       */
      loaded() { b.built = true; b.done = false; finishDoc(b); tally.me = b.up ? viewOf(b.up) : null; },
      gauge: () => gauge, layNow, movedOnes, hand, win,
      goTop: goTo, newWindow, give(x) { w = x; },
    };
    try { native.frame(shared); } catch (e) { log('error', `a frame has no scripts: ${e.message}`); return null; }
    w.doc = doc; clan.all.push(w); b.world = w;
    // What others have put on the window of the empty document stays when the first one comes.
    const old = b.win; b.win = w.W; if (old !== null) { for (const k of Reflect.ownKeys(old)) if (typeof k === 'string' && !k.startsWith('o$') && !(k in w.W)) define(w.W, k, { ...Object.getOwnPropertyDescriptor(old, k), configurable: true }); w.W.o$e = old.o$e; }
    if (late) { dress(doc); w.resume(); } if (live) w.firstLive(); else if (firstCode) w.runFirst(firstCode); return w;
  };
};
/** A node that comes into the document of another world gets the class of that one, as its hooks have to run there. One that a page made itself keeps its own. */
const dressFor = (n, doc) => { const p = Object.getPrototypeOf(n), k = clan.names.get(p); if (k === undefined) return; const C = worldOf(doc).classes[k]; if (C !== undefined && C.prototype !== p) setProto(n, C.prototype); };
/** Nodes that were made before the world was there get its classes. */
const dress = (doc) => {
  const go = (top) => { for (let i = numberOf(top); i > 0; i = afterAt(i, top.o$i)) { const n = objects[i]; if (n === undefined) continue; dressFor(n, doc); if (n.o$x?.shadow) go(n.o$x.shadow); } };
  go(doc);
};

if (kin) {
  Object.assign(owl, { withCard: kin.withCard, line: kin.line, memory: kin.memory, no3d: kin.no3d });
  define(W, 'globalThis', { value: G, writable: true, configurable: true });
  const { box: b } = kin, put = (k, get, set = (v) => { define(W, k, { value: v, writable: true, enumerable: true, configurable: true }); }) => define(W, k, { get, set: set ?? undefined, enumerable: true, configurable: true });
  put('parent', () => b.gone ? null : b.up ? kin.frames.viewOf(b.up) : kin.top); put('frameElement', () => b.gone ? null : b.e, null); put('closed', () => b.gone, null); put('name', () => b.name, (v) => { b.name = str(v); });
  W.origin = location.origin; put('isSecureContext', () => kin.top.isSecureContext, null);
}
