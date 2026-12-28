// ---- The page's side when the card is in a process of its own (src/far.rs). `line`: functions of `page/card.blood`. `scripts`: all other files of this
// folder as one function. This gives what src/border.rs gives where the card is in the same process: `stage(what, ...)`.
//
// The process is started when something is first wanted of it, so a page that only looks what there is, or draws nothing, has none. What gives no
// answer is not waited for: what was wrong with it comes with the next turn.

/** What is called there, in the order of the numbers that both sides use. `quiet`: nobody waits. `part`: which values are bytes and their borders, see `PARTS` in card.blood. */
const list = [];
const quiet = 'makeAt makeBufferAt bundleAt unreserve encode submit writes writeBuffer writeTexture copyImage fillMap unmap map workDone pushScope destroy deviceEnd asleep glRun glSize glWipe glShown glUpload glPicture glClose pictureFree pictureRest parcelPicture parcelMirror parcelFree mirrorPut !limits !settle !rest'.split(' ');
const waited = 'pictureRead pictureSize pictureOf pictureCut pictureScale picturePoints pictureFile colors adapter device deviceReal reserve make makeBuffer bundle viewRight readMap popScope shaderMessages gpuPicture glOpen pace glRealSize glAsk glNumber glReadBuffer glRead glSnap parcelOpen parcelTakePicture parcelTakeMirror mirrorOpen mirrorWanted mirrorAsk !before !turn !post !take'.split(' ');
const part = { encode: 1, writes: 1, glRun: 1, bundle: 2, bundleAt: 8, writeBuffer: 3, pictureOf: 4, glUpload: 5, glReadBuffer: 6, glRead: 7 };
// The 2D canvas of macOS lies there too.
if (line.flat) { quiet.push(...'flatSize flatRun flatPut flatFree fontRemove'.split(' ')); waited.push(...'flatOpen flatAsk flatGet flatSnap fontAdd fontCheck'.split(' ')); part.flatRun = 1; }
for (const name of [...quiet, ...waited]) list.push(name);
const call = {};
/** One for all frames of a page. `state`: 0 not started, 1 it runs, 2 there is none (any more). */
let far, page, object = null;
const say = (level, text) => { page.log(level, text); };
const lost = (why) => { if (far.state === 2) return; far.state = 2; far.why = why; say('error', `3D: ${why}`); for (const s of object?.all() ?? []) s.loseAll(why); };
const start = () => {
  if (far.state) return far.state === 1;
  if (!page.start?.() || !line.open()) { far.state = 2; far.why = 'there is no graphics card for this page'; return false; }
  far.state = 1; for (const name of list) line.name(name);
  call['!limits'](JSON.stringify([far.limits.graphics, far.limits.seconds])); if (far.asleep) call.asleep(1); return true;
};
/** What a function gives when the card is not there: what lets the scripts go on. Everything is lost already then, and they know it. */
const without = {
  flatOpen: () => 0, flatAsk: () => '{}', flatGet: (id, x, y, w, h) => new ArrayBuffer(w * h * 4), flatSnap: () => 0, fontAdd: () => {}, fontCheck: () => 'null',
  glAsk: () => '[]', glNumber: () => 0, glRealSize: () => 65537, make: () => 0, makeBuffer: () => 0, bundle: () => 0, viewRight: () => 0, popScope: () => 'null', shaderMessages: () => '[]',
  readMap: (v, b, from, n) => new ArrayBuffer(n), pictureSize: () => 65537, pictureOf: () => 0, pictureCut: () => 0, pictureScale: () => 0, gpuPicture: () => 0, glSnap: () => 0, parcelOpen: () => 0, parcelTakePicture: () => 0, parcelTakeMirror: () => 0, mirrorOpen: () => 0, mirrorWanted: () => 0, mirrorAsk: () => 0, picturePoints: () => new ArrayBuffer(4),
};
const instead = (name, a) => { if (quiet.includes(name) || name[0] === '!' || name.startsWith('glRead') || name === 'pace') return undefined; const f = without[name]; if (f) return f(...a); throw new Error(far.why); };
/** The line has broken in the middle of a call: `card.blood` asks here what to give. */
line.onGone((i, ...a) => { lost(line.why() || 'the process of the graphics card has ended'); return instead(list[i], a); });
list.forEach((name, i) => {
  const f = line.call(i + 1, quiet.includes(name) ? 1 : 0, part[name] ?? 0);
  // `asleep` alone does not need it.
  call[name] = (...a) => far.state === 1 || (name !== 'asleep' && !quiet.includes(name) && start()) ? f(...a) : instead(name, a);
  call[name].direct = f;
});
/** The 2D canvas and all pictures are in the process of the page (`page/flat.blood`) and need no card. What the card is to have of a picture is sent there. */
let flat;
/** Bytes that were only on their way: their memory goes now, not when they are collected. */
const drop = (b) => { b.transfer?.(0); };
const send = (id) => { const s = flat.pictureSize(id), k = flat.pictureKind(id), b = flat.picturePoints(id, k & 1), far = call.pictureOf(b, 0, b.byteLength, Math.floor(s / 65536), s % 65536, k & 1, k & 2 ? 1 : 0); drop(b); return far; };
// A scene can read and send all its pictures at once, and three.js keeps each of them for ever. Their points can be read again from their files, so they go when there are many.
let gone = [], goneBytes = 0;
const rests = (id) => { const s = flat.pictureSize(id); gone.push(id); goneBytes += Math.floor(s / 65536) * (s % 65536) * 4; if (goneBytes > 32e6) { for (const i of gone) flat.pictureRest(i); gone = []; goneBytes = 0; } };
const lent = (name, at) => (...a) => { const id = a[at], far = a[at] = send(id); try { return call[name](...a); } finally { call.pictureFree(far); if (name !== 'parcelPicture') rests(id); } };
const fetched = (name) => (...a) => { const far = call[name](...a); if (!far) return 0; const s = call.pictureSize(far), b = call.picturePoints(far, 1); call.pictureFree(far); const id = flat.pictureOf(b, 0, b.byteLength, Math.floor(s / 65536), s % 65536, 1, 0); drop(b); return id; };
const none = () => { throw new Error('a 2D canvas is not there on this system yet'); };
const natives = () => {
  const n = { log: say, now: () => page.now(), most: () => 16, glSpec: () => SPEC };
  for (const name of list) if (name[0] !== '!') n[name] = far.state === 1 ? call[name].direct : call[name];
  n.asleep = (yes) => { far.asleep = !!yes; if (far.state === 1) call.asleep(yes); };
  // Pages make these by thousands. They get numbers that the card gave before, more at once each time, so nobody waits for each. What is wrong with
  // a group is an error of the open error scope then. Other things are waited for: a mistake in their description is thrown at once.
  const numbers = new Map(), number = (v) => {
    let q = numbers.get(v); if (!q) numbers.set(v, q = { l: [], n: 8 });
    if (!q.l.length) { q.n = Math.min(q.n * 2, 512); q.l = call.reserve(v, q.n).split(',').map(Number).reverse(); }
    return q.l.pop();
  };
  const { make, makeBuffer, deviceEnd } = n;
  n.make = (v, kind, j) => { if (kind !== 'group' || far.state !== 1) return make(v, kind, j); const id = number(v); call.makeAt(v, id, 0, kind, j); return id; };
  n.makeBuffer = (v, size, usage, mapped) => { if (mapped || !Number.isSafeInteger(size) || size < 0 || far.state !== 1) return makeBuffer(v, size, usage, mapped); const id = number(v); call.makeBufferAt(v, id, 0, size, usage, 0); return id; };
  n.deviceEnd = (v) => { numbers.delete(v); deviceEnd(v); };
  // Things that were made on a device that only checked are made again under their numbers, see held.js.
  n.again = (f, [v, ...a], id) => { call[f + 'At'](v, id, 1, ...a); return id; };
  n.againEnd = (v) => { numbers.delete(v); call.unreserve(v); };
  n.pictureWatch = (id) => line.watch(1, 0, id); n.glWatch = (id) => line.watch(2, 0, id); n.watch = (v, id) => line.watch(3, v, id);
  // Canvases that nobody has any more are only found by a collection, and the engine sees few reasons for one: to it a canvas is a small object.
  let opened = 0; const room = (w, h) => { opened += w * h * 4; if (opened > 100e6) { opened = 0; page.collect?.(); keep(sweep()); } };
  // On a Mac the canvas is in the process of the card, when there is one.
  if (line.flat) { n.flatWatch = (id) => line.watch(0, 0, id); n.flatRoom = room; }
  else if (flat ??= page.flat?.()) {
    for (const name of Object.keys(flat)) n[name] = flat[name];
    n.flatOpen = (w, h, bits) => { room(w, h); return flat.flatOpen(w, h, bits); }; n.flatSize = (id, w, h) => { room(w, h); flat.flatSize(id, w, h); };
    // Pictures count as well, until they are given back.
    for (const name of ['flatSnap', 'pictureCut', 'pictureOf']) n[name] = (...a) => { const id = flat[name](...a), s = flat.pictureSize(id); room(Math.floor(s / 65536), s % 65536); return id; };
    n.pictureFree = (id) => { const s = flat.pictureSize(id); opened = Math.max(0, opened - Math.floor(s / 65536) * (s % 65536) * 4); flat.pictureFree(id); };
    n.flatWatch = (id) => line.watch(0, 0, id); n.flatRoom = () => 0; n.pictureRead = (b) => { const id = flat.pictureRead(b); rests(id); return id; }; n.copyImage = lent('copyImage', 1); n.glPicture = lent('glPicture', 2); n.parcelPicture = lent('parcelPicture', 1);
    for (const name of ['gpuPicture', 'glSnap', 'parcelTakePicture', 'mirrorAsk']) n[name] = fetched(name);
    n.mirrorPut = (m, id) => { call.mirrorPut(m, send(id)); flat.pictureFree(id); };
  } else {
    for (const name of ['flatOpen', 'flatWatch', 'flatSize', 'flatRun', 'flatAsk', 'flatGet', 'flatPut', 'flatSnap', 'fontAdd']) n[name] = none;
    n.fontRemove = () => {}; n.fontCheck = () => 'null';
  }
  // From one thread to another: the number of a parcel means the same in all of them.
  n.parcelPost = (p) => call['!post'](`[${p}]`); n.parcelGet = (n) => call['!take'](`[${n}]`); return n;
};
/** The numbers of what no script can reach any more, in threes: kind, device, number. */
const unused = () => { const b = new Uint32Array(line.unused()), l = []; for (let i = 0; i < b.length; i += 2) l.push(b[i + 1] >>> 16, b[i + 1] & 65535, b[i]); return l; };
/** Lets go of canvases and pictures that nobody has any more; what is left is for the card. */
let kept = [];
const keep = (l) => { kept = l; };
const sweep = () => {
  const l = [...kept, ...unused()], rest = []; kept = []; if (!flat && !line.flat) return l;
  for (let i = 0; i < l.length; i += 3) if (l[i] === 0) (flat ?? call).flatFree(l[i + 2]); else if (flat && l[i] === 1) flat.pictureFree(l[i + 2]); else rest.push(l[i], l[i + 1], l[i + 2]);
  return rest;
};
const does = {
  make(p, limits) { page = p; far = { state: 0, why: '', asleep: false, limits: { graphics: 2 ** 31, seconds: 5, ...limits } }; object = scripts(natives(), page); object.far = far; return object; },
  more(p) { page = p; far = p.main.far; object = p.main; const o = scripts(natives(), p); o.far = far; object = o; return o; },
  turn() {
    const gone = sweep();
    if (far.state === 1) {
      if (gone.some((x, i) => i % 3 === 0 && x === 3)) object.flush();
      const t = call['!turn'](JSON.stringify(gone));
      if (t) {
        const [waits, news, faults] = JSON.parse(t); for (const [what, ...a] of news) object[what](...a);
        for (const [name, v, text, token] of faults) if (token) object.done(token, 0); else if (/^(gl|picture)/.test(name)) say('warn', `WebGL: ${text}`); else object.fault(v, /memory/.test(text) ? 'GPUOutOfMemoryError' : 'GPUInternalError', text);
        object.turn(); return waits ? 0.2 : 0;
      }
    }
    object.turn(); return 0;
  },
  before() { if (far.state === 1) call['!before']('[]'); object.beforePicture(); },
  after() { object.afterPicture(); if (far.state === 1) call['!settle']('[]'); },
  rest() { page.collect?.(); object.flush(); does.turn(); if (far.state === 1) { call['!rest']('[]'); line.tell(); } },
  end() { object = null; },
};
return (what, ...a) => { const f = does[what]; if (!f) throw new Error(`the stage cannot ${what}`); return f(...a); };
