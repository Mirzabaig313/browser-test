// ---- The canvas: which context it has, its size, and its picture as a file. A surface is ours; the element belongs to the document.
const surfaces = stage.surfaces = mainStage?.surfaces ?? new WeakMap(); // a value may hold its key here: both go together. One for all frames: they hand each other canvases
/** What each kind of context is made with: (surface, options) => { context, resized(), snap(), wipe? } or null. */
const makers = {};
class Surface {
  constructor(owner) { this.owner = owner; this.kind = null; this.is = null; this.clean = true; this.width = this.height = 0; this.gone = false; this.measure(); }
  measure() { this.width = this.owner.width; this.height = this.owner.height; }
  /** A number of a picture of it as it is now. */
  snap() { return this.is ? this.is.snap() : native.pictureOf(new Uint8Array(this.width * this.height * 4), 0, this.width * this.height * 4, this.width, this.height, 0); }
  get(kind, o) {
    if (this.gone) fail('InvalidStateError', 'the canvas was transferred');
    if (kind === 'experimental-webgl') kind = 'webgl';
    if (this.kind) return this.kind === kind ? this.is.context : null;
    if (!Object.hasOwn(makers, kind)) return null;
    const is = makers[kind](this, o ?? {}); if (!is) return null;
    this.kind = kind; this.is = is; return is.context;
  }
  resized() { this.measure(); this.is?.resized(); }
  /** The file, or null when there is nothing to save. */
  file(type, quality) {
    if (!this.width || !this.height) return null;
    if (!this.clean) fail('SecurityError', 'the canvas has points from another site');
    type = type === undefined ? 'image/png' : String(type).toLowerCase(); const jpeg = type === 'image/jpeg', id = this.snap();
    // What we cannot write becomes a PNG, as the standard says.
    try { return { type: jpeg ? type : 'image/png', bytes: native.pictureFile(id, jpeg ? (typeof quality === 'number' && quality >= 0 && quality <= 1 ? quality : 0.92) : -1) }; } finally { native.pictureFree(id); }
  }
}
const isCanvas = (x) => x instanceof OffscreenCanvas || !!W.HTMLCanvasElement && x instanceof W.HTMLCanvasElement;
/** The surface of a canvas, or null for anything else. */
const surfaceOf = (x) => { if (!isCanvas(x)) return null; let s = surfaces.get(x); if (!s) surfaces.set(x, s = new Surface(x)); return s; };

stage.canvas = (e, kind, o) => surfaceOf(e).get(String(kind), o);
stage.resized = (e) => { surfaces.get(e)?.resized(); };
stage.canvasData = (e, type, quality) => { const f = surfaceOf(e).file(type, quality); return f ? `data:${f.type};base64,${new Uint8Array(f.bytes).toBase64()}` : 'data:,'; };
stage.canvasBlob = (e, f, type, quality) => {
  if (typeof f !== 'function') throw new TypeError('a function is needed');
  const file = surfaceOf(e).file(type, quality); later(() => guard(() => f(file && new Blob([file.bytes], { type: file.type }))));
};
/** For a picture of the page: the number of a picture, or 0. */
stage.shot = (e) => { const s = surfaceOf(e); return !s || !s.width || !s.height ? 0 : s.is ? s.is.snap() : 0; };
/** The same as points, multiplied by their cover, or null. Also of a canvas with points from another site: for the painter of the engine only, never for a script. */
stage.points = (e, w, h) => {
  let id = stage.shot(e); if (!id) return null;
  try {
    let [width, height] = both(native.pictureSize(id));
    // `w` and `h`: it is shown as large as this, so more than twice as many points are of no use.
    if (width > 2 * w && height > 2 * h) { const small = native.pictureScale(id, Math.ceil(2 * w), Math.ceil(2 * h), 3); native.pictureFree(id); id = small; [width, height] = both(native.pictureSize(id)); }
    return { width, height, data: native.picturePoints(id, 1) };
  } finally { native.pictureFree(id); }
};

const side = (x) => { x = +x; if (!Number.isFinite(x) || x < 0 || x > Number.MAX_SAFE_INTEGER) throw new TypeError('the size is out of range'); return Math.trunc(x); };
class OffscreenCanvas extends EventTarget {
  #w; #h;
  constructor(w, h) { if (arguments.length < 2) throw new TypeError('2 arguments required'); super(); this.#w = side(w); this.#h = side(h); this.oncontextlost = this.oncontextrestored = null; }
  get width() { return this.#w; } set width(v) { this.#w = side(v); surfaces.get(this)?.resized(); }
  get height() { return this.#h; } set height(v) { this.#h = side(v); surfaces.get(this)?.resized(); }
  getContext(kind, o) {
    if (!arguments.length) throw new TypeError('1 argument required');
    if (!['2d', 'webgl', 'webgl2', 'webgpu', 'bitmaprenderer'].includes(kind)) throw new TypeError(`${String(kind)} is no kind of context`);
    return surfaceOf(this).get(kind, o);
  }
  transferToImageBitmap() {
    const s = surfaceOf(this); if (s.gone) fail('InvalidStateError', 'the canvas was transferred'); if (!s.is) fail('InvalidStateError', 'the canvas has no context');
    const b = new ImageBitmap(Ours, new Hold(s.snap()), s.clean); s.is.wipe?.(); return b;
  }
  async convertToBlob(o = {}) {
    const s = surfaceOf(this); if (s.gone) fail('InvalidStateError', 'the canvas was transferred');
    if (!s.width || !s.height) fail('IndexSizeError', 'the canvas has no points');
    const f = s.file(o.type, o.quality); return new Blob([f.bytes], { type: f.type });
  }
}

/** Shows an ImageBitmap as it is. */
class ImageBitmapRenderingContext {
  constructor(key, s) { ours(key); this.#s = s; }
  #s; _bitmap = null;
  get canvas() { return this.#s.owner; }
  transferFromImageBitmap(b) {
    if (b === null) { this._bitmap = null; return; }
    if (!(b instanceof ImageBitmap)) throw new TypeError('an ImageBitmap is needed');
    this._bitmap = bitmapOf(b) || fail('InvalidStateError', 'the ImageBitmap is closed'); this.#s.clean &&= this._bitmap.clean; b.close();
  }
}
makers.bitmaprenderer = (s) => {
  const context = new ImageBitmapRenderingContext(Ours, s);
  Object.defineProperty(context, '_bitmap', { enumerable: false });
  return { context, resized() { context._bitmap = null; }, snap() { const h = context._bitmap?.hold; return h ? native.pictureCut(h.id, 0, 0, h.width, h.height, 0, 0) : native.pictureOf(new Uint8Array(s.width * s.height * 4), 0, s.width * s.height * 4, s.width, s.height, 0); } };
};

/** For a document whose canvas can do nothing by itself. */
stage.install = () => {
  const P = W.HTMLCanvasElement.prototype, put = (name, f) => Object.defineProperty(P, name, { value: f, writable: true, configurable: true, enumerable: true });
  put('getContext', function getContext(kind, o) { if (!arguments.length) throw new TypeError('1 argument required'); return stage.canvas(this, kind, o); });
  put('toDataURL', function toDataURL(type, quality) { return stage.canvasData(this, type, quality); });
  put('toBlob', function toBlob(f, type, quality) { stage.canvasBlob(this, f, type, quality); });
  put('transferControlToOffscreen', function transferControlToOffscreen() { return stage.transfer(this); });
};
