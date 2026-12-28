// ---- Pictures: files that were read, ImageBitmap, ImageData, and what may be drawn or put into a texture.
const both = (x) => [Math.floor(x / 65536), x % 65536];
/** A picture in Rust. The number is free again when nobody has this object any more. */
/** `brief`: it was only made to be handed on, so `handed` gives it back at once: a page that shows a canvas in 3D makes one for each picture. */
const handed = (hold) => { if (hold.brief) native.pictureFree?.(hold.id); };
class Hold { constructor(id) { this.id = id; this.watch = native.pictureWatch(id); [this.width, this.height] = both(native.pictureSize(id)); } }
stage.read = (bytes) => { try { return new Hold(native.pictureRead(bytes)); } catch (e) { fail('EncodingError', e.message); } };

class ImageData {
  constructor(a, b, c, d) {
    if (arguments.length < 2) throw new TypeError('2 arguments required');
    const list = typeof a === 'object' && a !== null;
    if (list) {
      if (!ArrayBuffer.isView(a) || a[Symbol.toStringTag] !== 'Uint8ClampedArray') throw new TypeError('the data must be a Uint8ClampedArray');
      const w = b >>> 0; if (!a.length || a.length % 4) fail('InvalidStateError', 'the length of the data is not a multiple of 4');
      if (!w || a.length / 4 % w) fail('IndexSizeError', 'the length of the data does not fit the width');
      const h = a.length / 4 / w; if (c !== undefined && c >>> 0 !== h) fail('IndexSizeError', 'the height does not fit the data');
      this._set(w, h, a, d);
    } else {
      const w = a >>> 0, h = b >>> 0; if (!w || !h) fail('IndexSizeError', 'the size is zero');
      if (w * h > 1 << 28) throw new RangeError('out of memory');
      this._set(w, h, new Uint8ClampedArray(w * h * 4), c);
    }
  }
  _set(w, h, data, o) { this.#w = w; this.#h = h; Object.defineProperty(this, 'data', { value: data, enumerable: true }); this.#space = o?.colorSpace ?? 'srgb'; }
  #w; #h; #space;
  get width() { return this.#w; } get height() { return this.#h; } get colorSpace() { return this.#space; } get pixelFormat() { return 'rgba-unorm8'; }
}

/** Elements have their picture from the document. */
const elementPicture = (x) => { const p = page.picture?.(x); if (p === undefined) throw new TypeError('this element has no picture'); if (p?.broken) fail('InvalidStateError', 'the picture could not be read'); return p?.picture ? { hold: p.picture, clean: p.clean !== false } : null; };
let bitmapOf;
class ImageBitmap {
  constructor(key, hold, clean = true, multiply = false) { ours(key); this.#hold = hold; this.#clean = clean; this.#multiply = multiply; }
  #hold; #clean; #multiply;
  get width() { return this.#hold?.width ?? 0; } get height() { return this.#hold?.height ?? 0; }
  close() { this.#hold = null; }
  static { bitmapOf = (x) => x.#hold && { hold: x.#hold, clean: x.#clean, bitmap: true, multiply: x.#multiply }; }
}
/** For the other frames. `undefined`: it is none of ours; `null`: it was closed. */
stage.bitmap = (x) => x instanceof ImageBitmap ? bitmapOf(x) : undefined;
/** Whether something is an element of the document that has a picture. */
const isElement = (x) => !!W.Element && x instanceof W.Element;
/**
 * What a picture is drawn from: `{ hold, clean }`, or null when there is nothing to see yet. Throws when it is nothing that could be drawn.
 * `other`: ImageData is allowed too, as for textures.
 */
const sourceOf = (x, other = false) => {
  if (x instanceof ImageBitmap) return bitmapOf(x) || fail('InvalidStateError', 'the ImageBitmap is closed');
  const s = surfaceOf(x);
  if (s) { if (s.gone && !s.is) fail('InvalidStateError', 'the canvas was transferred'); if (!s.width || !s.height) fail('InvalidStateError', 'the canvas has no points'); return { hold: new Hold(s.snap()), clean: s.clean, canvas: true, own: true }; }
  if (other && (x instanceof ImageData || (x && typeof x === 'object' && x.data?.buffer && x.width && x.height))) return { hold: new Hold(native.pictureOf(x.data, 0, x.data.byteLength, x.width, x.height, 0, x.colorSpace === 'display-p3' ? 1 : 0)), clean: true, own: true };
  if (isElement(x)) return elementPicture(x);
  // Of another frame: only that one knows its classes.
  for (const s of stages()) if (s !== stage) { const b = s.bitmap(x); if (b !== undefined) return b || fail('InvalidStateError', 'the ImageBitmap is closed'); }
  throw new TypeError('this cannot be drawn');
};

const bytesOf = page.bytes ?? ((b) => b.arrayBuffer());
const createImageBitmap = async (source, ...a) => {
  const cut = a.length >= 4 ? a.slice(0, 4).map((x) => Math.trunc(+x)) : null, o = (cut ? a[4] : a[0]) ?? {};
  if (cut && (!cut[2] || !cut[3])) throw new RangeError('the part has no points');
  if ((o.resizeWidth !== undefined && !(o.resizeWidth >>> 0)) || (o.resizeHeight !== undefined && !(o.resizeHeight >>> 0))) fail('InvalidStateError', 'the new size is zero');
  let s;
  if (source instanceof Blob) { const b = await bytesOf(source); try { s = { hold: stage.read(b), clean: true }; } catch { fail('InvalidStateError', 'this file is no picture that can be read'); } }
  else s = sourceOf(source, true) ?? fail('InvalidStateError', 'the picture is not loaded');
  let hold = s.hold; const flip = o.imageOrientation === 'flipY', multiply = o.premultiplyAlpha === 'premultiply';
  if (cut) {
    // Negative sizes go to the other side. What lies outside of the picture is empty.
    let [x, y, w, h] = cut; if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; }
    if (x || y || w !== hold.width || h !== hold.height) {
      const inside = x >= 0 && y >= 0 && x + w <= hold.width && y + h <= hold.height;
      if (inside) hold = new Hold(native.pictureCut(hold.id, x, y, w, h, 0, 0));
      else { const c = new OffscreenCanvas(w, h), g = c.getContext('2d'); g.drawImage(new ImageBitmap(Ours, hold), -x, -y); hold = new Hold(surfaceOf(c).snap()); }
    }
  }
  if (o.resizeWidth !== undefined || o.resizeHeight !== undefined) {
    const w = o.resizeWidth !== undefined ? o.resizeWidth >>> 0 : Math.ceil(hold.width * (o.resizeHeight >>> 0) / hold.height), h = o.resizeHeight !== undefined ? o.resizeHeight >>> 0 : Math.ceil(hold.height * (o.resizeWidth >>> 0) / hold.width);
    if (w !== hold.width || h !== hold.height) hold = new Hold(native.pictureScale(hold.id, w, h, { pixelated: 0, low: 1, medium: 2, high: 3 }[o.resizeQuality] ?? 1));
  }
  // Turned at once; whether it is multiplied matters only to a texture, which gets it as it is.
  if (flip) hold = new Hold(native.pictureCut(hold.id, 0, 0, hold.width, hold.height, 1, 0));
  return new ImageBitmap(Ours, hold, s.clean, multiply);
};
