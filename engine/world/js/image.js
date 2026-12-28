// ---- ImageData in a worker: only points in memory, so it needs no stage. In a page the class of the stage is used, see `stage/js/pictures.js`.

class ImageData {
  constructor(a, b, c, d) {
    need(arguments, 2, 'ImageData'); let w, h, data, o;
    if (isObject(a)) {
      if (!ArrayBuffer.isView(a) || viewName.call(a) !== 'Uint8ClampedArray') throw new TypeError('the data must be a Uint8ClampedArray');
      w = b >>> 0; data = a; o = d; if (!a.length || a.length % 4) fail('InvalidStateError', 'the length of the data is not a multiple of 4');
      if (!w || a.length / 4 % w) fail('IndexSizeError', 'the length of the data does not fit the width');
      h = a.length / 4 / w; if (c !== undefined && c >>> 0 !== h) fail('IndexSizeError', 'the height does not fit the data');
    } else {
      w = a >>> 0; h = b >>> 0; o = c; if (!w || !h) fail('IndexSizeError', 'the size is zero'); if (w * h > 1 << 28) throw new RangeError('out of memory');
      data = new Uint8ClampedArray(w * h * 4);
    }
    this.#w = w; this.#h = h; this.#space = o?.colorSpace ?? 'srgb'; define(this, 'data', { value: data, enumerable: true });
  }
  #w; #h; #space;
  get width() { return this.#w; } get height() { return this.#h; } get colorSpace() { return this.#space; }
}
expose(ImageData);
