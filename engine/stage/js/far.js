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
const none = () => { throw new Error('a 2D canvas is not there on this system yet'); };
/** Not proved yet, so it is off: buffers and bind groups of WebGPU without waiting for each. */
const AHEAD = false;
const natives = () => {
  const n = { log: say, now: () => page.now(), most: () => 16, glSpec: () => SPEC };
  for (const name of list) if (name[0] !== '!') n[name] = far.state === 1 ? call[name].direct : call[name];
  n.asleep = (yes) => { far.asleep = !!yes; if (far.state === 1) call.asleep(yes); };
  // Pages make these by thousands. They get numbers that the card gave before, more at once each time, so nobody waits for each. What is wrong with
  // a group is an error of the open error scope then. Other things are waited for: a mistake in their description is thrown at once.
  if (AHEAD) {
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
  }
  n.pictureWatch = (id) => line.watch(1, 0, id); n.glWatch = (id) => line.watch(2, 0, id); n.watch = (v, id) => line.watch(3, v, id);
  for (const name of ['flatOpen', 'flatWatch', 'flatSize', 'flatRun', 'flatAsk', 'flatGet', 'flatPut', 'flatSnap', 'fontAdd']) n[name] = none;
  n.fontRemove = () => {}; n.fontCheck = () => 'null';
  // From one thread to another: the number of a parcel means the same in all of them.
  n.parcelPost = (p) => call['!post'](`[${p}]`); n.parcelGet = (n) => call['!take'](`[${n}]`); return n;
};
/** The numbers of what no script can reach any more, in threes: kind, device, number. */
const unused = () => { const b = new Uint32Array(line.unused()), l = []; for (let i = 0; i < b.length; i += 2) l.push(b[i + 1] >>> 16, b[i + 1] & 65535, b[i]); return l; };
const does = {
  make(p, limits) { page = p; far = { state: 0, why: '', asleep: false, limits: { graphics: 2 ** 31, seconds: 5, ...limits } }; object = scripts(natives(), page); object.far = far; return object; },
  more(p) { page = p; far = p.main.far; object = p.main; const o = scripts(natives(), p); o.far = far; object = o; return o; },
  turn() {
    if (far.state === 1) {
      const gone = unused(); if (gone.some((x, i) => i % 3 === 0 && x === 3)) object.flush();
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
