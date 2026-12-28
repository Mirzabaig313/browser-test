// ---- 3D that nobody has looked at yet. The driver of the graphics card takes 80 to 100 MB from the first thing it does, and who only reads
// the text of a page needs no picture. So work for the card waits in a list, until a script or the host wants something that only the card
// can answer: the points of a picture, a buffer, an error. Then all of it is done in the same order. What scripts are told until then is
// true: ANGLE makes shaders, buffers and textures without the driver, and wgpu checks everything on a device that has no card behind it.

/** Whether work may wait here. */
const holds = page.hold === true && !closed;
/** More than this is not kept, in bytes: then it is drawn. */
const HELD = 24 << 20;
/** The same for commands alone. An animation of thousands of things would fill all of it, and of no use. */
const HELD_WORDS = 2 << 20, COMMANDS = /^(glRun|encode|writes|writeBuffer|submit)$/;
/** So much goes to the card at once when what waited is drawn. */
const PIECE = 8 << 20;
/** The driver is at work, so nothing waits any more. */
let looked = !holds || !!mainStage?.looked(); if (!looked && !mainStage) native.asleep(1);
stage.looked = () => looked;
class Waiting {
  constructor() { this.l = []; this.bytes = this.words = 0; }
  add(f, a, bytes = 0, more) { this.l.push({ f, a, bytes, ...more }); this.bytes += bytes + 100; if (COMMANDS.test(f)) this.words += bytes + 100; if (this.bytes > HELD || this.words > HELD_WORDS) look('there is too much of it to wait'); }
}
/** By the number of the context, and of the device. */
const heldGL = new Map(), heldGPU = new Map();
/** Does all that waited, in all frames: there is one driver. */
const look = (why) => { if (looked) return; native.asleep(0); for (const s of stages()) s.drawHeld(why); };
stage.drawHeld = (why) => {
  if (looked) return; looked = true;
  for (const q of heldGL.values()) forgetOld(q, tidyGL); for (const q of heldGPU.values()) forgetOld(q, tidyGPU);
  const all = [...heldGL.values(), ...heldGPU.values()], count = all.reduce((n, q) => n + q.l.length, 0), bytes = all.reduce((n, q) => n + q.bytes, 0);
  if (count || !mainStage) native.log('info', `3D is drawn now, because ${why}: ${count} pieces of work, ${Math.round(bytes / 1024)} KB`);
  // All at once would need memory for all of it at once.
  let sent = 0; const next = (w) => {
    sent += w.bytes; if (w.hold) { sent += w.hold.width * w.hold.height * 4; native.pictureRest(w.hold.id); }
    // Twice, as `pace` stays one piece behind: bytes for textures lie in memory a second time until the card has taken them.
    if (sent > PIECE || w.f === 'submit' || w.f === 'glShown' || w.cuts?.length || w.solid) { sent = 0; native.pace(); native.pace(); }
  };
  for (const [v, q] of heldGPU) { try { native.deviceReal(v); for (let i = 0; i < q.l.length; i++) { const w = q.l[i]; q.l[i] = null; const r = w.r !== undefined && native.again ? native.again(w.f, w.a, w.r) : native[w.f](...w.a); if (w.r !== undefined && r !== w.r) throw new Error('the card counts otherwise'); next(w); } native.againEnd?.(v); } catch (e) { native.log('warn', `WebGPU: ${e.message}`); stage.lost(v, e.message); } }
  for (const q of heldGL.values()) for (let i = 0; i < q.l.length; i++) { const w = q.l[i]; q.l[i] = null; try { native[w.f](...w.a); next(w); } catch (e) { native.log('warn', `WebGL: ${e.message}`); } }
  heldGL.clear(); heldGPU.clear(); lookedAt = turn;
};
/** What was wrong comes again from the real device, and pages have heard it already. */
const said = new Set(); let lookedAt = -9;
const wasSaid = (v, text) => { const k = v + text; if (heldGPU.has(v)) { said.add(k); return false; } return turn <= lookedAt + 1 && said.has(k); };
/** A copy, as a script may change its bytes at once. */
const kept = (b, from = 0, n = b.byteLength - from) => new Uint8Array(ArrayBuffer.isView(b) ? b.buffer : b, (b.byteOffset ?? 0) + from, n).slice();

// ---- WebGL. Everything goes to ANGLE at once until the page draws for the first time: only that wakes the driver.
/** Questions about shaders and programs, and about what never changes. They are asked at once: these things do not wait. */
const askedAtOnce = new Set('make shader program request source shaderLog programLog translated shaderValue programValue block samples precision string active blockName place attributePlace outputPlace blockIndex bindAttribute uniformIndices varyings uniforms'.split(' '));
/** Numbers of fences that wait here. ANGLE's own start at 1. */
let fences = 1e9;
/** A fence says that the card has done all before it. As nobody can see whether it has, it says yes: a page that waits for it would wait for ever. */
const fenceSays = (what, id, n) => what === 'fenceWait' ? GLN.ALREADY_SIGNALED : what === 'fenceDelete' ? 0 : ({ [GLN.OBJECT_TYPE]: GLN.SYNC_FENCE, [GLN.SYNC_STATUS]: GLN.SIGNALED, [GLN.SYNC_CONDITION]: GLN.SYNC_GPU_COMMANDS_COMPLETE })[n] ?? 0;
const isFixed = (what, n) => /^(ints|longs|floats|flags)$/.test(what) && (fixedNumbers ??= new Set([0x84FF, 0x9631, ...Object.keys(GLN).filter((k) => /^(MAX|MIN)_|^(ALIASED|SUBPIXEL|COMPRESSED_TEXTURE_FORMATS|UNIFORM_BUFFER_OFFSET)/.test(k) && !/^(MIN|MAX)$/.test(k)).map((k) => GLN[k])])).has(n);
let fixedNumbers, canvasNumbers;
/** Questions about the canvas itself, which has no memory on the card yet: what was written down for pages without the card. */
const ofCanvas = (x, what, a, b) => {
  if (looked) return;
  if (what === 'ints') { canvasNumbers ??= new Set('RED_BITS GREEN_BITS BLUE_BITS ALPHA_BITS DEPTH_BITS STENCIL_BITS SAMPLES SAMPLE_BUFFERS IMPLEMENTATION_COLOR_READ_FORMAT IMPLEMENTATION_COLOR_READ_TYPE'.split(' ').map((k) => GLN[k])); if (!canvasNumbers.has(a)) return; }
  else if (what !== 'status' && what !== 'attachment') return;
  const reads = what === 'ints' ? a === GLN.IMPLEMENTATION_COLOR_READ_FORMAT || a === GLN.IMPLEMENTATION_COLOR_READ_TYPE : a === GLN.READ_FRAMEBUFFER;
  if ((reads ? x._reads : x._target) === null) return closedGL.find({ o: { ...x._o, version: x._version }, size: [0, 0], faults: new Set() }, what, a, b);
};
const holdingGL = {
  glOpen(o, w, h) { const c = native.glOpen(o, w, h); heldGL.delete(c); return c; },
  /** The page draws: from here on everything waits. */
  glDraws(c) { if (!looked && !heldGL.has(c)) heldGL.set(c, new Waiting()); },
  /** `cuts`: where words that draw into the canvas begin and end. `solid`: it draws elsewhere too. `keeps`: it reads the canvas. */
  glRun(c, u, n, cuts, solid, keeps) { const q = heldGL.get(c); if (q) { if (keeps) q.keeps = true; q.add('glRun', [c, u.slice(0, n), n], n * 4, { cuts, solid }); } else native.glRun(c, u, n); },
  /** For making programs, which draws nothing. */
  glNow(c, u, n, again) { if (again && heldGL.has(c)) look('a program is linked again'); native.glRun(c, u, n); },
  glUpload(c, name, b, from, n, ...a) { const q = heldGL.get(c); if (!q) return native.glUpload(c, name, b, from, n, ...a); if (b) q.add('glUpload', [c, name, kept(b, from, n), 0, n, ...a], n); else q.add('glUpload', [c, name, b, from, n, ...a]); },
  glPicture(c, name, hold, ...a) { const q = heldGL.get(c); if (q) q.add('glPicture', [c, name, hold.id, ...a], 0, { hold }); else { native.glPicture(c, name, hold.id, ...a); handed(hold); } },
  glSize(c, w, h) {
    const q = heldGL.get(c); if (!q) return native.glSize(c, w, h);
    // A very large one may become smaller than the page asked for: ANGLE has to say.
    if (w * h > 1 << 23 || w > 16384 || h > 16384) { look('the canvas gets very large'); return native.glSize(c, w, h); }
    q.add('glSize', [c, w, h]); q.size = Math.max(1, w) * 65536 + Math.max(1, h);
  },
  glRealSize(c) { return heldGL.get(c)?.size ?? native.glRealSize(c); },
  glWipe(c) { const q = heldGL.get(c); if (q) q.add('glWipe', [c]); else native.glWipe(c); },
  glShown(c) { const q = heldGL.get(c); if (q) { q.add('glShown', [c]); if (heldGL.has(c)) whole(q, tidyGL); } else native.glShown(c); },
  glAsk(c, what, a, b, d, e, f, text) {
    if (a >= 1e9 && what.startsWith('fence')) return JSON.stringify(fenceSays(what, a, b));
    const q = heldGL.get(c); if (q && what === 'delete') { q.add('glAsk', [c, what, a, b, d, e, f, text]); return '0'; }
    if (q && !askedAtOnce.has(what) && !isFixed(what, a)) look(`the page asks for ${what} ${a}`);
    return native.glAsk(c, what, a, b, d, e, f, text);
  },
  glNumber(c, what, a, b, d, e, f) {
    if (a >= 1e9 && what.startsWith('fence')) return fenceSays(what, a, b);
    const q = heldGL.get(c); if (q && what === 'fence') return ++fences;
    if (q && !askedAtOnce.has(what)) look(`the page asks for ${what} ${a}`);
    return native.glNumber(c, what, a, b, d, e, f);
  },
};
/** The rest needs the card, or another size: a canvas that has drawn is seldom resized. */
const seeing = (o) => { for (const k of Object.getOwnPropertyNames(native)) o[k] ??= /^gl(Watch|Close)$/.test(k) ? native[k] : (...a) => { look(`the page calls ${k}`); return native[k](...a); }; return o; };

// ---- WebGPU. The device without a card gives the same numbers to things as the real one will.
/** Which argument is bytes, or a list of words with its length after it. */
const recorded = { make: [], makeBuffer: [], unmap: [], destroy: [], pushScope: [], popScope: [], submit: [], encode: [1, 'words'], bundle: [2, 'words'], writes: [1, 'words'], writeBuffer: [3, 'part'], writeTexture: [2, 'all'], fillMap: [3, 'all'] };
const holdingGPU = {
  device(o) { const v = native.device(o, looked ? 0 : 1); if (!looked) heldGPU.set(v, new Waiting()); return v; },
  copyImage(v, hold, j) { native.copyImage(v, hold.id, j); const q = heldGPU.get(v); if (q) q.add('copyImage', [v, hold.id, j], 0, { hold }); else handed(hold); },
  /** Nobody can see whether it is done, so it is. */
  workDone(v, t) { if (looked) native.workDone(v, t); else later(() => stage.done(t, 1)); },
  viewRight: native.viewRight, shaderMessages: native.shaderMessages, readMap: native.readMap, watch: native.watch,
};
for (const [f, [at, how]] of Object.entries(recorded)) holdingGPU[f] = (...a) => {
  const q = heldGPU.get(a[0]); if (!q) return native[f](...a);
  const r = native[f](...a); let bytes = 0;
  if (how === 'words') { a[at] = a[at].slice(0, a[at + 1]); bytes = a[at + 1] * 4; } else if (how === 'part') { a[at] = kept(a[at], a[at + 1], a[at + 2]); a[at + 1] = 0; bytes = a[at + 2]; } else if (how) { a[at] = kept(a[at]); bytes = a[at].length; }
  if (f === 'make' || f === 'makeBuffer' || f === 'bundle') learn(q, f, a, r);
  q.add(f, a, bytes, typeof r === 'number' ? { r } : null); return r;
};
if (holds) after.push(() => { for (const [v, q] of heldGPU) { flush(v); if (heldGPU.has(v)) whole(q, tidyGPU); } });
/** What webgpu.js calls. */
const gpu = holds ? seeing(holdingGPU) : { __proto__: native, copyImage: (v, hold, j) => { native.copyImage(v, hold.id, j); handed(hold); } };
/** What webgl.js calls. Without the card, functions that closed.js does not have ask for it. */
const card = closed ? new Proxy(closedGL, { get: (o, k) => o[k] ?? ((c) => { closedGL.use(c); }) }) : holds ? seeing(holdingGL) : { __proto__: native, glPicture: (c, name, hold, ...a) => { native.glPicture(c, name, hold.id, ...a); handed(hold); } };
