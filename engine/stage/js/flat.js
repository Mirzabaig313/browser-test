// ---- 2D: what is set lives here, what is painted is written down as words for flat.rs and sent when somebody looks.
const DEG = Math.PI / 180;
/** Matrices are [a, b, c, d, e, f]. */
const product = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const inverse = (m) => { const d = m[0] * m[3] - m[1] * m[2]; if (!d || !Number.isFinite(d)) return null; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
const finite = (...a) => { for (const x of a) if (!Number.isFinite(x)) return false; return true; };
const need = (a, n) => { if (a.length < n) throw new TypeError(`${n} arguments required`); };
/** Numbers of WebIDL that must be finite. */
const strict = (...a) => a.map((x) => { x = +x; if (!Number.isFinite(x)) throw new TypeError('a number is not finite'); return x; });

if (!W.DOMPoint) {
  class DOMPoint { constructor(x = 0, y = 0, z = 0, w = 1) { this.x = +x; this.y = +y; this.z = +z; this.w = +w; } static fromPoint(p = {}) { return new DOMPoint(p.x, p.y, p.z, p.w); } matrixTransform(m) { return new W.DOMMatrix(matrixOf(m)).transformPoint(this); } }
  visible(DOMPoint); define({ DOMPoint, DOMPointReadOnly: DOMPoint });
}
if (!W.DOMMatrix) {
  // For documents without one: only flat matrices.
  const P = ['a', 'b', 'c', 'd', 'e', 'f'];
  class DOMMatrix {
    constructor(init) {
      let l = [1, 0, 0, 1, 0, 0];
      if (typeof init === 'string') { const m = /^\s*(?:none|matrix\(([^)]*)\))\s*$/.exec(init); if (init.trim() && !m) fail('SyntaxError', 'this is no matrix'); if (m?.[1]) l = m[1].split(',').map(Number); }
      else if (init !== undefined) { l = Array.from(init, Number); if (l.length === 16) l = [0, 1, 4, 5, 12, 13].map((i) => l[i]); else if (l.length !== 6) throw new TypeError('6 or 16 numbers are needed'); }
      P.forEach((k, i) => { this[k] = l[i]; });
    }
    static fromMatrix(o = {}) { return new DOMMatrix(matrixOf(o)); } static fromFloat32Array(a) { return new DOMMatrix(a); } static fromFloat64Array(a) { return new DOMMatrix(a); }
    get is2D() { return true; } get isIdentity() { return String(matrixOf(this)) === '1,0,0,1,0,0'; }
    #set(m) { P.forEach((k, i) => { this[k] = m[i]; }); return this; }
    multiplySelf(o) { return this.#set(product(matrixOf(this), matrixOf(o))); } preMultiplySelf(o) { return this.#set(product(matrixOf(o), matrixOf(this))); }
    translateSelf(x = 0, y = 0) { return this.#set(product(matrixOf(this), [1, 0, 0, 1, +x, +y])); }
    scaleSelf(x = 1, y = x) { return this.#set(product(matrixOf(this), [+x, 0, 0, +y, 0, 0])); }
    rotateSelf(a = 0) { a *= DEG; return this.#set(product(matrixOf(this), [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0])); }
    skewXSelf(a = 0) { return this.#set(product(matrixOf(this), [1, 0, Math.tan(a * DEG), 1, 0, 0])); } skewYSelf(a = 0) { return this.#set(product(matrixOf(this), [1, Math.tan(a * DEG), 0, 1, 0, 0])); }
    invertSelf() { return this.#set(inverse(matrixOf(this)) ?? P.map(() => NaN)); }
    transformPoint(p = {}) { const [a, b, c, d, e, f] = matrixOf(this), x = p.x ?? 0, y = p.y ?? 0; return new W.DOMPoint(a * x + c * y + e, b * x + d * y + f, p.z ?? 0, p.w ?? 1); }
    toFloat32Array() { return new Float32Array(this.#all()); } toFloat64Array() { return new Float64Array(this.#all()); }
    #all() { return [this.a, this.b, 0, 0, this.c, this.d, 0, 0, 0, 0, 1, 0, this.e, this.f, 0, 1]; }
    toString() { return `matrix(${matrixOf(this).join(', ')})`; }
  }
  for (const k of ['multiply', 'translate', 'scale', 'rotate', 'skewX', 'skewY', 'invert']) Object.defineProperty(DOMMatrix.prototype, k === 'invert' ? 'inverse' : k, { value(...a) { return new DOMMatrix(matrixOf(this))[k + 'Self'](...a); }, writable: true, configurable: true });
  P.forEach((k, i) => { const n = ['m11', 'm12', 'm21', 'm22', 'm41', 'm42'][i]; Object.defineProperty(DOMMatrix.prototype, n, { get() { return this[k]; }, set(v) { this[k] = v; }, configurable: true }); });
  visible(DOMMatrix); define({ DOMMatrix, DOMMatrixReadOnly: DOMMatrix });
}
/** The six numbers of a DOMMatrix, or of an object that looks like one. */
const matrixOf = (o) => {
  if (o === undefined || o === null) return [1, 0, 0, 1, 0, 0]; if (typeof o !== 'object') throw new TypeError('a matrix is needed');
  const one = (k, n, or) => { const a = o[k], b = o[n]; if (a !== undefined && b !== undefined && !Object.is(+a, +b) && +a !== +b) throw new TypeError(`${k} and ${n} differ`); return +(a ?? b ?? or); };
  return [one('a', 'm11', 1), one('b', 'm12', 0), one('c', 'm21', 0), one('d', 'm22', 1), one('e', 'm41', 0), one('f', 'm42', 0)];
};

/** A path as words: 0 begins, 1 line, 2 and 3 curves, 4 closes. With a matrix the points are those of the canvas. */
class Track {
  l = new List(); x = 0; y = 0; #sx = 0; #sy = 0; #open = false;
  get empty() { return !this.#open; }
  clear() { this.l.n = 0; this.#open = false; }
  #at(m, x, y) { return m ? [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] : [x, y]; }
  move(m, x, y) { const p = this.#at(m, x, y); this.l.room(3); this.l.u[this.l.n++] = 0; this.l.f[this.l.n++] = p[0]; this.l.f[this.l.n++] = p[1]; [this.x, this.y] = p; [this.#sx, this.#sy] = p; this.#open = true; }
  line(m, x, y) { if (!this.#open) return this.move(m, x, y); const p = this.#at(m, x, y); this.l.room(3); this.l.u[this.l.n++] = 1; this.l.f[this.l.n++] = p[0]; this.l.f[this.l.n++] = p[1]; [this.x, this.y] = p; }
  quad(m, a, b, x, y) { if (!this.#open) this.move(m, a, b); const c = this.#at(m, a, b), p = this.#at(m, x, y); this.l.add(2); this.l.floats(...c, ...p); [this.x, this.y] = p; }
  cubic(m, a, b, c, d, x, y) { if (!this.#open) this.move(m, a, b); const p = this.#at(m, x, y); this.l.add(3); this.l.floats(...this.#at(m, a, b), ...this.#at(m, c, d), ...p); [this.x, this.y] = p; }
  close() { if (!this.#open) return; this.l.add(4); this.x = this.#sx; this.y = this.#sy; }
  rect(m, x, y, w, h) { this.move(m, x, y); this.line(m, x + w, y); this.line(m, x + w, y + h); this.line(m, x, y + h); this.close(); }
  ellipse(m, x, y, rx, ry, turn, from, to, back) {
    const all = 2 * Math.PI; let sweep = back ? from - to : to - from;
    // The standard counts more than one turn as one turn; the other way round it is what is left of a turn.
    if (sweep >= all) sweep = all; else if (sweep < 0) sweep = all - (-sweep % all);
    if (Math.abs(from) > 1e5) from %= all;
    if (back) sweep = -sweep;
    const c = Math.cos(turn), s = Math.sin(turn), own = [rx * c, rx * s, -ry * s, ry * c, x, y];
    const at = (a, b) => [own[0] * a + own[2] * b + own[4], own[1] * a + own[3] * b + own[5]];
    this.line(m, ...at(Math.cos(from), Math.sin(from))); if (!sweep) return;
    const n = Math.ceil(Math.abs(sweep) / (Math.PI / 4) - 1e-9), d = sweep / n, k = 4 / 3 * Math.tan(d / 4);
    for (let i = 0; i < n; i++) {
      const a = from + d * i, b = i === n - 1 ? from + sweep : a + d, [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
      this.cubic(m, ...at(ca - k * sa, sa + k * ca), ...at(cb + k * sb, sb - k * cb), ...at(cb, sb));
    }
  }
  arcTo(m, x1, y1, x2, y2, r) {
    if (!this.#open) return this.move(m, x1, y1); let x0 = this.x, y0 = this.y;
    if (m) { const i = inverse(m); if (!i) return; [x0, y0] = this.#at(i, x0, y0); }
    const ax = x0 - x1, ay = y0 - y1, bx = x2 - x1, by = y2 - y1, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by), cross = ax * by - ay * bx;
    if (!r || !la || !lb || Math.abs(cross) < 1e-9 * la * lb) return this.line(m, x1, y1);
    const angle = Math.acos(Math.min(1, Math.max(-1, (ax * bx + ay * by) / (la * lb)))), d = r / Math.tan(angle / 2), h = r / Math.sin(angle / 2);
    const mx = ax / la + bx / lb, my = ay / la + by / lb, lm = Math.hypot(mx, my), cx = x1 + mx / lm * h, cy = y1 + my / lm * h;
    const sx = x1 + ax / la * d, sy = y1 + ay / la * d, ex = x1 + bx / lb * d, ey = y1 + by / lb * d;
    this.ellipse(m, cx, cy, r, r, 0, Math.atan2(sy - cy, sx - cx), Math.atan2(ey - cy, ex - cx), cross > 0);
  }
  rounded(m, x, y, w, h, radii) {
    const one = (r) => { let a, b; if (typeof r === 'object' && r !== null) { a = +(r.x ?? 0); b = +(r.y ?? 0); } else a = b = +r; if (finite(a, b) && (a < 0 || b < 0)) throw new RangeError('a radius is negative'); return [a, b]; };
    if (!finite(x, y, w, h)) return; const list = (typeof radii === 'object' && radii !== null && Symbol.iterator in radii ? [...radii] : [radii ?? 0]); if (!list.length || list.length > 4) throw new RangeError('1 to 4 radii are needed');
    const r = list.map(one); if (!finite(x, y, w, h, ...r.flat())) return;
    let [tl, tr, br, bl] = r.length === 1 ? [r[0], r[0], r[0], r[0]] : r.length === 2 ? [r[0], r[1], r[0], r[1]] : r.length === 3 ? [r[0], r[1], r[2], r[1]] : r;
    // A negative side turns the rectangle over, and with it the order of the corners.
    if (w < 0) { [tl, tr, br, bl] = [tr, tl, bl, br]; } if (h < 0) { [tl, tr, br, bl] = [bl, br, tr, tl]; }
    const [X, Y, Wd, H] = [w < 0 ? x + w : x, h < 0 ? y + h : y, Math.abs(w), Math.abs(h)], turned = (w < 0) !== (h < 0);
    const k = Math.min(1, Wd / (tl[0] + tr[0]), H / (tr[1] + br[1]), Wd / (br[0] + bl[0]), H / (bl[1] + tl[1])); if (k < 1) [tl, tr, br, bl] = [tl, tr, br, bl].map((c) => [c[0] * k, c[1] * k]);
    const q = 0.5522847498, R = X + Wd, B = Y + H;
    if (!turned) {
      this.move(m, X + tl[0], Y); this.line(m, R - tr[0], Y); this.cubic(m, R - tr[0] * (1 - q), Y, R, Y + tr[1] * (1 - q), R, Y + tr[1]); this.line(m, R, B - br[1]); this.cubic(m, R, B - br[1] * (1 - q), R - br[0] * (1 - q), B, R - br[0], B);
      this.line(m, X + bl[0], B); this.cubic(m, X + bl[0] * (1 - q), B, X, B - bl[1] * (1 - q), X, B - bl[1]); this.line(m, X, Y + tl[1]); this.cubic(m, X, Y + tl[1] * (1 - q), X + tl[0] * (1 - q), Y, X + tl[0], Y);
    } else {
      this.move(m, X + tl[0], Y); this.cubic(m, X + tl[0] * (1 - q), Y, X, Y + tl[1] * (1 - q), X, Y + tl[1]); this.line(m, X, B - bl[1]); this.cubic(m, X, B - bl[1] * (1 - q), X + bl[0] * (1 - q), B, X + bl[0], B); this.line(m, R - br[0], B);
      this.cubic(m, R - br[0] * (1 - q), B, R, B - br[1] * (1 - q), R, B - br[1]); this.line(m, R, Y + tr[1]); this.cubic(m, R, Y + tr[1] * (1 - q), R - tr[0] * (1 - q), Y, R - tr[0], Y); this.line(m, X + tl[0], Y);
    }
    this.close(); this.move(m, x, y);
  }
  /** Adds another path, moved by a matrix. */
  join(t, m) {
    const { u, f, n } = t.l; const P = (i) => [f[i], f[i + 1]];
    for (let i = 0; i < n;) { const k = u[i++]; if (k === 0) this.move(m, ...P(i)); else if (k === 1) this.line(m, ...P(i)); else if (k === 2) this.quad(m, ...P(i), ...P(i + 2)); else if (k === 3) this.cubic(m, ...P(i), ...P(i + 2), ...P(i + 4)); else this.close(); i += [2, 2, 4, 6, 0][k]; }
  }
  /** The path of an SVG: `M 0 0 h 10 z`. What comes after a mistake is left out. */
  svg(d) {
    const at = /[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/y, flag = /[\s,]*([01])/y; let i = 0, x = 0, y = 0, sx = 0, sy = 0, cx, cy, last = '';
    const num = (r = at) => { r.lastIndex = i; const m = r.exec(d); if (!m) return NaN; i = r.lastIndex; return +m[1]; };
    let c = null;
    for (;;) {
      const s = /[\s,]*/y; s.lastIndex = i; s.exec(d); if (s.lastIndex >= d.length) return;
      if (/[a-z]/i.test(d[s.lastIndex])) { c = d[s.lastIndex]; i = s.lastIndex + 1; } else if (c === null || /z/i.test(c)) return; else if (c === 'm') c = 'l'; else if (c === 'M') c = 'L';
      const C = c.toUpperCase(), r = c !== C; if (!last && C !== 'M') return; const n = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[C]; if (n === undefined) return;
      const a = []; for (let k = 0; k < n; k++) a.push(num(C === 'A' && (k === 3 || k === 4) ? flag : at)); if (a.some(Number.isNaN)) return;
      if (r) { if (C === 'H') a[0] += x; else if (C === 'V') a[0] += y; else if (C === 'A') { a[5] += x; a[6] += y; } else for (let k = 0; k < n; k++) a[k] += k % 2 ? y : x; }
      if (C === 'M') { this.move(null, ...a); [sx, sy] = [x, y] = a; }
      else if (C === 'Z') { this.close(); x = sx; y = sy; }
      else {
        if (C === 'L') this.line(null, ...a); else if (C === 'H') { a.push(y); this.line(null, ...a); } else if (C === 'V') { a.unshift(x); this.line(null, ...a); }
        else if (C === 'C') { this.cubic(null, ...a); cx = a[2]; cy = a[3]; }
        else if (C === 'S') { const f = /[CS]/i.test(last); this.cubic(null, f ? 2 * x - cx : x, f ? 2 * y - cy : y, ...a); cx = a[0]; cy = a[1]; }
        else if (C === 'Q') { this.quad(null, ...a); cx = a[0]; cy = a[1]; }
        else if (C === 'T') { const f = /[QT]/i.test(last); cx = f ? 2 * x - cx : x; cy = f ? 2 * y - cy : y; this.quad(null, cx, cy, ...a); }
        else this.#bow(x, y, ...a);
        x = a[a.length - 2]; y = a[a.length - 1];
      }
      last = c;
    }
  }
  /** An arc of SVG, from its two ends. */
  #bow(x0, y0, rx, ry, turn, large, sweep, x, y) {
    rx = Math.abs(rx); ry = Math.abs(ry); if (x0 === x && y0 === y) return; if (!rx || !ry) return this.line(null, x, y);
    turn *= DEG; const c = Math.cos(turn), s = Math.sin(turn), dx = (x0 - x) / 2, dy = (y0 - y) / 2, u = c * dx + s * dy, v = -s * dx + c * dy;
    const big = (u / rx) ** 2 + (v / ry) ** 2; if (big > 1) { rx *= Math.sqrt(big); ry *= Math.sqrt(big); }
    const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * v * v - ry * ry * u * u) / (rx * rx * v * v + ry * ry * u * u))), a = k * rx * v / ry, b = -k * ry * u / rx;
    this.ellipse(null, c * a - s * b + (x0 + x) / 2, s * a + c * b + (y0 + y) / 2, rx, ry, turn, Math.atan2((v - b) / ry, (u - a) / rx), Math.atan2((-v - b) / ry, (-u - a) / rx), !sweep);
    this.x = x; this.y = y;
  }
}

/** The methods that Path2D and the context share. `_track`: the path, `_place`: the matrix, or null. */
const pathMethods = {
  closePath() { this._track.close(); },
  moveTo(x, y) { need(arguments, 2); x = +x; y = +y; if (finite(x, y)) this._track.move(this._place, x, y); },
  lineTo(x, y) { need(arguments, 2); x = +x; y = +y; if (finite(x, y)) this._track.line(this._place, x, y); },
  quadraticCurveTo(a, b, x, y) { need(arguments, 4); a = +a; b = +b; x = +x; y = +y; if (finite(a, b, x, y)) this._track.quad(this._place, a, b, x, y); },
  bezierCurveTo(a, b, c, d, x, y) { need(arguments, 6); const l = [+a, +b, +c, +d, +x, +y]; if (finite(...l)) this._track.cubic(this._place, ...l); },
  arcTo(a, b, c, d, r) { need(arguments, 5); const l = [+a, +b, +c, +d, +r]; if (!finite(...l)) return; if (l[4] < 0) fail('IndexSizeError', 'the radius is negative'); this._track.arcTo(this._place, ...l); },
  rect(x, y, w, h) { need(arguments, 4); const l = [+x, +y, +w, +h]; if (finite(...l)) this._track.rect(this._place, ...l); },
  roundRect(x, y, w, h, r) { need(arguments, 4); this._track.rounded(this._place, +x, +y, +w, +h, r); },
  arc(x, y, r, from, to, back = false) { need(arguments, 5); const l = [+x, +y, +r, +from, +to]; if (!finite(...l)) return; if (l[2] < 0) fail('IndexSizeError', 'the radius is negative'); this._track.ellipse(this._place, l[0], l[1], l[2], l[2], 0, l[3], l[4], !!back); },
  ellipse(x, y, a, b, turn, from, to, back = false) { need(arguments, 7); const l = [+x, +y, +a, +b, +turn, +from, +to]; if (!finite(...l)) return; if (l[2] < 0 || l[3] < 0) fail('IndexSizeError', 'a radius is negative'); this._track.ellipse(this._place, ...l, !!back); },
};
const share = (C) => { for (const k in pathMethods) Object.defineProperty(C.prototype, k, { value: pathMethods[k], writable: true, configurable: true, enumerable: true }); };
class Path2D {
  constructor(p) { const o = (k, v) => Object.defineProperty(this, k, { value: v }); o('_track', new Track()); o('_place', null); if (p instanceof Path2D) this._track.join(p._track, null); else if (p !== undefined) this._track.svg(String(p)); }
  addPath(p, m) { if (!(p instanceof Path2D)) throw new TypeError('a Path2D is needed'); const n = matrixOf(m); if (finite(...n)) { const t = p === this ? new Path2D(p)._track : p._track; this._track.join(t, n); } }
}
share(Path2D);

class CanvasGradient {
  #write; #stops = [];
  constructor(key, write) { ours(key); this.#write = write; }
  addColorStop(at, color) {
    need(arguments, 2); at = +at; if (!Number.isFinite(at)) throw new TypeError('the place is no number'); if (at < 0 || at > 1) fail('IndexSizeError', 'the place is not between 0 and 1');
    const c = /^\s*currentcolor\s*$/i.test(color) ? black : readColor(String(color)); if (!c) fail('SyntaxError', 'this is no colour');
    let i = this.#stops.length; while (i && this.#stops[i - 1][0] > at) i--; this.#stops.splice(i, 0, [at, ...c]); this._age++;
  }
  _age = 0;
  _put(l) { this.#write(l); l.add(this.#stops.length); for (const s of this.#stops) l.floats(...s); }
}
class CanvasPattern {
  #hold; #repeat; #m = [1, 0, 0, 1, 0, 0]; _age = 0;
  constructor(key, hold, repeat, clean) { ours(key); this.#hold = hold; this.#repeat = repeat; this._clean = clean; }
  setTransform(m) { const n = matrixOf(m); if (finite(...n)) { this.#m = n; this._age++; } }
  _put(l, smooth) { l.add(4, this.#hold.id, this.#repeat, smooth); l.floats(...this.#m); }
}
class TextMetrics {
  constructor(key, l) {
    ours(key);
    this.#l = l;
  }
  #l; static {
    ['width', 'actualBoundingBoxLeft', 'actualBoundingBoxRight', 'fontBoundingBoxAscent', 'fontBoundingBoxDescent', 'actualBoundingBoxAscent', 'actualBoundingBoxDescent', 'emHeightAscent', 'emHeightDescent', 'hangingBaseline', 'alphabeticBaseline', 'ideographicBaseline'].forEach((k, i) => Object.defineProperty(this.prototype, k, { get() { return this.#l[i] + 0; }, configurable: true, enumerable: true }));
  }
}

const blends = { 'source-over': 0, multiply: 1, screen: 2, overlay: 3, darken: 4, lighten: 5, 'color-dodge': 6, 'color-burn': 7, 'soft-light': 8, 'hard-light': 9, difference: 10, exclusion: 11, hue: 12, saturation: 13, color: 14, luminosity: 15, clear: 16, copy: 17, 'source-in': 18, 'source-out': 19, 'source-atop': 20, 'destination-over': 21, 'destination-in': 22, 'destination-out': 23, 'destination-atop': 24, xor: 25, lighter: 27 };
const qualities = { low: 1, medium: 2, high: 3 }, caps = ['butt', 'round', 'square'], joins = ['miter', 'round', 'bevel'];
const bases = { top: 0, hanging: 1, middle: 2, alphabetic: 3, ideographic: 4, bottom: 5 };
const black = (() => { const c = [0, 0, 0, 1]; c.space = 'rgb'; return c; })();
const fresh = () => ({
  m: [1, 0, 0, 1, 0, 0], fill: black, stroke: black, alpha: 1, blend: 'source-over', smooth: true, quality: 'low', width: 1, cap: 'butt', join: 'miter', miter: 10, dash: [], from: 0,
  shadow: [0, 0, 0, 0], dx: 0, dy: 0, blur: 0, font: '10px sans-serif', align: 'start', base: 'alphabetic', direction: 'inherit', letter: '0px', word: '0px', kern: 'auto', letterSize: 0, wordSize: 0, size: 10, caps: 'normal', stretch: 'normal', shaping: 'auto',
});
/** What Rust knows of all that; it begins with the same. */
const known = () => ({ m: '1,0,0,1,0,0', alpha: 1, blend: 0, shadow: '', line: '1,0,0,10,0,', fill: black, stroke: black, fillAge: 0, strokeAge: 0, fillSmooth: 0, strokeSmooth: 0, font: '' });
const knownFonts = new Map();
/** Before a canvas gets this size. Those that nobody has any more are only found by a collection, and the engine sees few reasons for one: to it a canvas is a
 * small object. The page collects, as its elements must be let go of before. far.js does all of it at once where the card has a process of its own. */
const room = (w, h) => { if (native.flatRoom(w, h)) { page.collect?.(); native.flatRest(); } };
/** All 2D contexts with something that was not sent. */
const unsent = new Set();
after.push(() => { for (const c of [...unsent]) guard(() => c._send()); });

class FlatContext {
  #s; #o; #l = new List(); #texts = []; #holds = []; #z = fresh(); #k = known(); #kept = []; #id; #watch;
  constructor(key, s, o) {
    ours(key); this.#s = s; this.#o = { alpha: o.alpha !== false, colorSpace: o.colorSpace === 'display-p3' ? 'display-p3' : 'srgb', colorType: 'unorm8', desynchronized: false, willReadFrequently: !!o.willReadFrequently };
    room(s.width, s.height); this.#id = native.flatOpen(s.width, s.height, (this.#o.alpha ? 1 : 0) | (this.#o.colorSpace === 'srgb' ? 0 : 2)); this.#watch = native.flatWatch(this.#id);
    Object.defineProperty(this, '_track', { value: new Track() });
  }
  get canvas() { return this.#s.owner; }
  get _place() { return this.#z.m; }
  getContextAttributes() { return { ...this.#o }; }
  isContextLost() { return false; }
  /** Sends everything. */
  _send() {
    unsent.delete(this); const l = this.#l; if (!l.n) return; const n = l.n, texts = this.#texts; l.n = 0; this.#texts = [];
    try { native.flatRun(this.#id, l.u, n, texts.length ? JSON.stringify(texts) : ''); } finally { for (const h of this.#holds) handed(h); this.#holds = []; }
  }
  _resized() { this.#l.n = 0; this.#texts = []; this.#holds = []; this.#forget(); room(this.#s.width, this.#s.height); native.flatSize(this.#id, this.#s.width, this.#s.height); }
  _snap() { this._send(); return native.flatSnap(this.#id); }
  #forget() { this.#z = fresh(); this.#k = known(); this.#kept = []; this._track.clear(); }
  reset() { this.#l.add(17); this.#later(); this.#forget(); this.#s.clean = true; }
  #later() { if (this.#l.n > 1 << 20) this._send(); else unsent.add(this); }
  get #there() { return this.#s.width > 0 && this.#s.height > 0; }

  // ---- What was changed since the last time
  #sync() {
    const z = this.#z, k = this.#k, l = this.#l; let m = z.m.join();
    if (k.m !== m) { k.m = m; l.add(1); l.floats(...z.m); }
    if (k.alpha !== z.alpha) { k.alpha = z.alpha; l.add(8); l.floats(z.alpha); }
    const b = blends[z.blend]; if (k.blend !== b) { k.blend = b; l.add(9, b); }
    // Core Graphics takes twice the spread of the standard.
    const s = z.shadow[3] && (z.dx || z.dy || z.blur) ? [...z.shadow, z.dx, z.dy, z.blur] : null, t = s ? s.join() : ''; if (k.shadow !== t) { k.shadow = t; l.add(10); l.floats(...(s ?? [0, 0, 0, 0, 0, 0, 0])); }
  }
  #line() { const z = this.#z, t = [z.width, caps.indexOf(z.cap), joins.indexOf(z.join), z.miter, z.from, z.dash].join(), l = this.#l; if (this.#k.line === t) return; this.#k.line = t; l.add(11); l.floats(z.width); l.add(caps.indexOf(z.cap), joins.indexOf(z.join)); l.floats(z.miter, z.from); l.add(z.dash.length); l.floats(...z.dash); }
  #paint(stroke) {
    const n = stroke ? 'stroke' : 'fill', p = this.#z[n], k = this.#k, l = this.#l, smooth = p instanceof CanvasPattern ? this.#smooth() : 0;
    if (k[n] === p && k[n + 'Age'] === (p._age ?? 0) && k[n + 'Smooth'] === smooth) return; k[n] = p; k[n + 'Age'] = p._age ?? 0; k[n + 'Smooth'] = smooth;
    l.add(12, stroke ? 1 : 0); if (Array.isArray(p)) { l.add(0); l.floats(p[0], p[1], p[2], p[3]); } else p._put(l, smooth);
  }
  #smooth() { return this.#z.smooth ? qualities[this.#z.quality] : 0; }
  #letters() {
    const z = this.#z, right = this.#right() ? 1 : 0, kern = z.kern === 'none' ? 0 : 1; let font = z.font; if (z.caps !== 'normal' && !/small-caps [^"]*px /.test(font)) font = `small-caps ${font}`; if (z.stretch !== 'normal' && !/(condensed|expanded) [^"]*px /.test(font)) font = `${z.stretch} ${font}`;
    const t = [font, z.letterSize, z.wordSize, right, kern].join('|'); if (this.#k.font === t) return; this.#k.font = t;
    this.#l.add(16, this.#text(font)); this.#l.floats(z.letterSize, z.wordSize); this.#l.add(right, kern);
  }
  #text(s) { return this.#texts.push(s) - 1; }
  #path(op, a, own, track) { const l = this.#l, n = track.l.n; l.add(op, a, own ? 1 : 0, n); l.room(n); l.u.set(track.l.u.subarray(0, n), l.n); l.n += n; }

  // ---- State
  save() { if (!this.#there) { this.#kept.push([this.#z, this.#k]); this.#z = this.#copy(); return; } this.#l.add(6); this.#kept.push([this.#z, this.#k]); this.#z = this.#copy(); this.#k = { ...this.#k }; this.#later(); }
  #copy() { return { ...this.#z, m: [...this.#z.m], dash: [...this.#z.dash] }; }
  restore() { const s = this.#kept.pop(); if (!s) return; if (this.#there) { this.#l.add(7); this.#later(); } [this.#z, this.#k] = s; }
  get globalAlpha() { return this.#z.alpha; } set globalAlpha(v) { v = +v; if (v >= 0 && v <= 1) this.#z.alpha = v; }
  get globalCompositeOperation() { return this.#z.blend; } set globalCompositeOperation(v) { v = String(v); if (Object.hasOwn(blends, v)) this.#z.blend = v; }
  get imageSmoothingEnabled() { return this.#z.smooth; } set imageSmoothingEnabled(v) { this.#z.smooth = !!v; }
  get imageSmoothingQuality() { return this.#z.quality; } set imageSmoothingQuality(v) { v = String(v); if (Object.hasOwn(qualities, v)) this.#z.quality = v; }
  get lineWidth() { return this.#z.width; } set lineWidth(v) { v = +v; if (v > 0 && Number.isFinite(v)) this.#z.width = v; }
  get lineCap() { return this.#z.cap; } set lineCap(v) { v = String(v); if (caps.includes(v)) this.#z.cap = v; }
  get lineJoin() { return this.#z.join; } set lineJoin(v) { v = String(v); if (joins.includes(v)) this.#z.join = v; }
  get miterLimit() { return this.#z.miter; } set miterLimit(v) { v = +v; if (v > 0 && Number.isFinite(v)) this.#z.miter = v; }
  get lineDashOffset() { return this.#z.from; } set lineDashOffset(v) { v = +v; if (Number.isFinite(v)) this.#z.from = v; }
  setLineDash(l) { need(arguments, 1); if (typeof l !== 'object' || l === null || !(Symbol.iterator in l)) throw new TypeError('a list is needed'); l = [...l].map(Number); if (l.some((x) => !Number.isFinite(x) || x < 0)) return; this.#z.dash = l.length % 2 ? [...l, ...l] : l; }
  getLineDash() { return [...this.#z.dash]; }
  get shadowBlur() { return this.#z.blur; } set shadowBlur(v) { v = +v; if (v >= 0 && Number.isFinite(v)) this.#z.blur = v; }
  get shadowOffsetX() { return this.#z.dx; } set shadowOffsetX(v) { v = +v; if (Number.isFinite(v)) this.#z.dx = v; }
  get shadowOffsetY() { return this.#z.dy; } set shadowOffsetY(v) { v = +v; if (Number.isFinite(v)) this.#z.dy = v; }
  get shadowColor() { return showColor(this.#z.shadow); } set shadowColor(v) { const c = this.#color(v); if (c) this.#z.shadow = c; }
  #color(v) { v = String(v); if (/^\s*currentcolor\s*$/i.test(v)) return readColor(String(page.color?.(this.#s.owner) ?? '')) ?? black; return readColor(v); }
  #style(v, k) { if (v instanceof CanvasGradient) this.#z[k] = v; else if (v instanceof CanvasPattern) { this.#z[k] = v; if (!v._clean) this.#s.clean = false; } else { const c = this.#color(v); if (c) this.#z[k] = c; } }
  get fillStyle() { const p = this.#z.fill; return Array.isArray(p) ? showColor(p) : p; } set fillStyle(v) { this.#style(v, 'fill'); }
  get strokeStyle() { const p = this.#z.stroke; return Array.isArray(p) ? showColor(p) : p; } set strokeStyle(v) { this.#style(v, 'stroke'); }

  // ---- Matrix
  #turn(n) { if (finite(...n)) this.#z.m = product(this.#z.m, n); }
  scale(x, y) { need(arguments, 2); this.#turn([+x, 0, 0, +y, 0, 0]); }
  rotate(a) { need(arguments, 1); a = +a; this.#turn([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); }
  translate(x, y) { need(arguments, 2); this.#turn([1, 0, 0, 1, +x, +y]); }
  transform(a, b, c, d, e, f) { need(arguments, 6); this.#turn([+a, +b, +c, +d, +e, +f]); }
  setTransform(a, ...r) { let n; if (arguments.length < 2) n = matrixOf(a); else { need(arguments, 6); n = [a, ...r].slice(0, 6).map(Number); } if (finite(...n)) this.#z.m = n; }
  resetTransform() { this.#z.m = [1, 0, 0, 1, 0, 0]; }
  getTransform() { return new W.DOMMatrix(this.#z.m); }

  // ---- Paints
  createLinearGradient(...a) { need(a, 4); const p = strict(...a.slice(0, 4)); return new CanvasGradient(Ours, (l) => { l.add(1); l.floats(...p); }); }
  createRadialGradient(...a) { need(a, 6); const p = strict(...a.slice(0, 6)); if (p[2] < 0 || p[5] < 0) fail('IndexSizeError', 'a radius is negative'); return new CanvasGradient(Ours, (l) => { l.add(2); l.floats(...p); }); }
  createConicGradient(...a) { need(a, 3); const [angle, x, y] = strict(...a.slice(0, 3)); return new CanvasGradient(Ours, (l) => { l.add(3); l.floats(x, y, angle); }); }
  createPattern(image, repeat) {
    need(arguments, 2); const r = { '': 3, repeat: 3, 'repeat-x': 1, 'repeat-y': 2, 'no-repeat': 0 }[repeat === null ? '' : String(repeat)]; if (r === undefined) fail('SyntaxError', 'this is no way to repeat');
    const s = sourceOf(image); return s ? new CanvasPattern(Ours, s.hold, r, s.clean) : null;
  }

  // ---- Shapes
  beginPath() { this._track.clear(); }
  #shape(a, rules) { const own = a[0] instanceof Path2D, r = own ? a[1] : a[0]; if (!own && a.length > 1 && rules) throw new TypeError('a Path2D is needed'); if (rules && r !== undefined && r !== 'nonzero' && r !== 'evenodd') throw new TypeError('this is no rule for filling'); return [own ? a[0]._track : this._track, own, r === 'evenodd' ? 1 : 0]; }
  fill(...a) { const [t, own, even] = this.#shape(a, true); if (!this.#there || t.empty && this.#z.blend !== 'copy') return; this.#sync(); this.#paint(false); this.#path(2, even, own, t); this.#later(); }
  stroke(...a) { if (a.length && !(a[0] instanceof Path2D)) throw new TypeError('a Path2D is needed'); const [t, own] = this.#shape(a, false); if (!this.#there || t.empty) return; this.#sync(); this.#line(); this.#paint(true); this.#path(3, 0, own, t); this.#later(); }
  clip(...a) { const [t, own, even] = this.#shape(a, true); if (!this.#there) return; this.#sync(); this.#path(5, even, own, t); this.#later(); }
  #hit(kind, track, own, x, y) { x = +x; y = +y; if (!finite(x, y) || !inverse(this.#z.m)) return false; this.#sync(); if (kind === 2) this.#line(); const l = this.#l, n = track.l.n; l.add(4, kind, own ? 1 : 0); l.floats(x, y); l.add(n); l.room(n); l.u.set(track.l.u.subarray(0, n), l.n); l.n += n; this._send(); return JSON.parse(native.flatAsk(this.#id, 'hit', '[]')); }
  isPointInPath(...a) { const own = a[0] instanceof Path2D ? a.shift() : null; need(a, 2); if (a[2] !== undefined && a[2] !== 'nonzero' && a[2] !== 'evenodd') throw new TypeError('this is no rule for filling'); return this.#hit(a[2] === 'evenodd' ? 1 : 0, own?._track ?? this._track, own, a[0], a[1]); }
  isPointInStroke(...a) { const own = a[0] instanceof Path2D ? a.shift() : null; need(a, 2); return this.#hit(2, own?._track ?? this._track, own, a[0], a[1]); }
  #rect(kind, a) { need(a, 4); const [x, y, w, h] = [+a[0], +a[1], +a[2], +a[3]]; if (!finite(x, y, w, h) || !this.#there || (kind === 1 ? !w && !h : !w || !h)) return; this.#sync(); if (kind === 1) this.#line(); if (kind < 2) this.#paint(kind === 1); const l = this.#l; l.add(14, kind); l.floats(x, y, w, h); this.#later(); }
  fillRect(...a) { this.#rect(0, a); } strokeRect(...a) { this.#rect(1, a); } clearRect(...a) { this.#rect(2, a); }

  // ---- Pictures
  drawImage(image, ...a) {
    if (a.length !== 2 && a.length !== 4 && a.length !== 8) throw new TypeError('3, 5 or 9 arguments are needed'); const s = sourceOf(image); if (!s) return;
    const n = a.map(Number); if (!finite(...n)) return; const w = image instanceof ImageBitmap || s.canvas ? s.hold.width : s.hold.width, h = s.hold.height;
    let [sx, sy, sw, sh, dx, dy, dw, dh] = n.length === 8 ? n : [0, 0, w, h, n[0], n[1], n[2] ?? w, n[3] ?? h];
    if (!sw || !sh || !dw || !dh) return;
    if (sw < 0) { sx += sw; sw = -sw; } if (sh < 0) { sy += sh; sh = -sh; } if (dw < 0) { dx += dw; dw = -dw; } if (dh < 0) { dy += dh; dh = -dh; }
    if (!s.clean) this.#s.clean = false; if (!this.#there) return; this.#sync(); const l = this.#l; l.add(13, s.hold.id, this.#smooth()); l.floats(sx, sy, sw, sh, dx, dy, dw, dh); this.#holds.push(s.hold); if (s.own) s.hold.brief = true; if (s.canvas) this._send(); else this.#later();
  }
  createImageData(w, h, o) { this.#s; if (w instanceof ImageData && arguments.length === 1) return new ImageData(w.width, w.height, { colorSpace: w.colorSpace }); need(arguments, 2); [w, h] = strict(w, h).map((x) => Math.trunc(x) | 0); if (!w || !h) fail('IndexSizeError', 'the size is zero'); return new ImageData(Math.abs(w), Math.abs(h), { colorSpace: o?.colorSpace ?? this.#o.colorSpace }); }
  getImageData(x, y, w, h, o) {
    need(arguments, 4); [x, y, w, h] = strict(x, y, w, h).map((n) => { n = Math.trunc(n); if (Math.abs(n) > 2147483647) throw new TypeError('a number is out of range'); return n; }); if (!w || !h) fail('IndexSizeError', 'the size is zero');
    if (!this.#s.clean) fail('SecurityError', 'the canvas has points from another site'); const space = o?.colorSpace ?? this.#o.colorSpace; if (space !== 'srgb' && space !== 'display-p3') throw new TypeError(`${space} is no space of colours`);
    if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; } if (w * h > 1 << 28) throw new RangeError('out of memory'); this._send(); const got = native.flatGet(this.#id, x, y, w, h); return new ImageData(new Uint8ClampedArray(space === this.#o.colorSpace ? got : native.colors(new Uint8Array(got), space === 'srgb' ? 0 : 1)), w, h, { colorSpace: space });
  }
  putImageData(d, x, y, ...r) {
    if (!(d instanceof ImageData)) throw new TypeError('ImageData is needed'); if (arguments.length !== 3 && arguments.length < 7) throw new TypeError('3 or 7 arguments are needed'); const [dx, dy, a = 0, b = 0, w = d.width, h = d.height] = strict(x, y, ...r.slice(0, 4)).map((n) => Math.max(-2147483648, Math.min(2147483647, Math.trunc(n))));
    if (!d.data.byteLength) fail('InvalidStateError', 'the points are gone'); if (!this.#there) return; this._send(); const [px, pw] = w < 0 ? [a + w, -w] : [a, w], [py, ph] = h < 0 ? [b + h, -h] : [b, h]; native.flatPut(this.#id, d.colorSpace === this.#o.colorSpace ? d.data : new Uint8Array(native.colors(d.data, this.#o.colorSpace === 'srgb' ? 0 : 1)), d.width, d.height, dx, dy, px, py, pw, ph);
  }

  // ---- Text
  get font() { return this.#z.font; }
  set font(v) {
    v = String(v); let f = knownFonts.get(v); const relative = /\d(em|ex|ch|%)|larger|smaller/i.test(v);
    if (f === undefined) { f = JSON.parse(native.fontCheck(v, relative ? this.#own() : 10)); if (!relative) { if (knownFonts.size > 1000) knownFonts.clear(); knownFonts.set(v, f); } }
    if (f) { this.#z.font = f.text; this.#z.size = f.size; this.#space('letter', this.#z.letter); this.#space('word', this.#z.word); }
  }
  /** The size of letters where the canvas is. */
  #own() { const f = page.font?.(this.#s.owner); return f ? JSON.parse(native.fontCheck(String(f), 16))?.size ?? 10 : 10; }
  #space(k, v) { const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|pt|pc|in|cm|mm|q|em|rem|ex|ch)\s*$/i.exec(v); if (!m) return; const u = m[2].toLowerCase(); this.#z[k + 'Size'] = +m[1] * ({ px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 9.6 / 2.54, q: 2.4 / 2.54, em: this.#z.size, rem: 16, ex: this.#z.size / 2, ch: this.#z.size / 2 }[u]); this.#z[k] = +m[1] + u; }
  get letterSpacing() { return this.#z.letter; } set letterSpacing(v) { this.#space('letter', String(v)); }
  get wordSpacing() { return this.#z.word; } set wordSpacing(v) { this.#space('word', String(v)); }
  get fontKerning() { return this.#z.kern; } set fontKerning(v) { if (['auto', 'normal', 'none'].includes(v)) this.#z.kern = v; }
  // Of the kinds of capitals only the small ones are made; the others are not taken.
  get fontVariantCaps() { return this.#z.caps; } set fontVariantCaps(v) { if (v === 'normal' || v === 'small-caps') this.#z.caps = v; }
  get fontStretch() { return this.#z.stretch; } set fontStretch(v) { if (/^((ultra-|extra-|semi-)?(condensed|expanded)|normal)$/.test(v)) this.#z.stretch = v; }
  get textRendering() { return this.#z.shaping; } set textRendering(v) { if (['auto', 'optimizeSpeed', 'optimizeLegibility', 'geometricPrecision'].includes(v)) this.#z.shaping = v; }
  get textAlign() { return this.#z.align; } set textAlign(v) { if (['start', 'end', 'left', 'right', 'center'].includes(v)) this.#z.align = v; }
  get textBaseline() { return this.#z.base; } set textBaseline(v) { if (Object.hasOwn(bases, v)) this.#z.base = v; }
  get direction() { return this.#z.direction; } set direction(v) { if (['ltr', 'rtl', 'inherit'].includes(v)) this.#z.direction = v; }
  /** Whether text runs from right to left. */
  #right() { const d = this.#z.direction; return (d === 'inherit' ? page.direction?.(this.#s.owner) : d) === 'rtl'; }
  #side() { const a = this.#z.align, right = this.#right(); return a === 'center' ? 2 : a === 'right' || a === (right ? 'start' : 'end') ? 1 : 0; }
  #write(stroke, a) {
    need(a, 3); const s = String(a[0]).replace(/[\t\n\f\r\v]/g, ' '), x = +a[1], y = +a[2], most = a[3] === undefined ? -1 : +a[3]; if (!finite(x, y, most) || (a[3] !== undefined && most <= 0) || !s || !this.#there) return;
    this.#sync(); if (stroke) this.#line(); this.#paint(stroke); this.#letters(); const l = this.#l; l.add(15, stroke ? 1 : 0, this.#text(s)); l.floats(x, y, most); l.add(this.#side(), bases[this.#z.base]); this.#later();
  }
  fillText(...a) { this.#write(false, a); } strokeText(...a) { this.#write(true, a); }
  measureText(s) { need(arguments, 1); this.#letters(); this._send(); return new TextMetrics(Ours, JSON.parse(native.flatAsk(this.#id, 'measure', JSON.stringify([String(s).replace(/[\t\n\f\r\v]/g, ' '), this.#side(), bases[this.#z.base]])))); }
}
class CanvasRenderingContext2D extends FlatContext {}
class OffscreenCanvasRenderingContext2D extends FlatContext {}
for (const C of [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D]) {
  // The standard knows no class above these two.
  Object.setPrototypeOf(C.prototype, Object.prototype); Object.setPrototypeOf(C, FlatContext);
  for (const k of Object.getOwnPropertyNames(FlatContext.prototype)) if (k !== 'constructor') { const d = Object.getOwnPropertyDescriptor(FlatContext.prototype, k); if (k[0] !== '_') d.enumerable = true; Object.defineProperty(C.prototype, k, d); }
  share(C); visible(C);
}
makers['2d'] = (s, o) => {
  let x; try { x = new (s.owner instanceof OffscreenCanvas ? OffscreenCanvasRenderingContext2D : CanvasRenderingContext2D)(Ours, s, o); } catch (e) { native.log('warn', `no 2D canvas: ${e.message}`); return null; }
  return { context: x, resized() { s.clean = true; x._resized(); }, wipe() { x.reset(); x._send(); }, snap() { return x._snap(); } };
};

// ---- Fonts of the page
const ranges = (v, or) => { const m = /^\s*(normal|bold|\d+(?:\.\d+)?)(?:\s+(\d+(?:\.\d+)?|bold))?\s*$/i.exec(v ?? or); if (!m) fail('SyntaxError', 'this is no weight'); const n = (x) => ({ normal: 400, bold: 700 }[x.toLowerCase()] ?? +x); return [n(m[1]), n(m[2] ?? m[1])]; };
class FontFace {
  #name; #bytes = null; #url = null; #status = 'unloaded'; #yes; #no; #promise; #sets = new Set(); #id = `font ${++serials.fonts}`; #o;
  constructor(family, source, o = {}) {
    need(arguments, 2); this.#name = String(family).trim().replace(/^(["'])(.*)\1$/, '$2'); this.#o = { style: 'normal', weight: 'normal', stretch: 'normal', unicodeRange: 'U+0-10FFFF', featureSettings: 'normal', variationSettings: 'normal', display: 'auto', ascentOverride: 'normal', descentOverride: 'normal', lineGapOverride: 'normal', ...o };
    ranges(this.#o.weight); this.#promise = new Promise((yes, no) => { this.#yes = yes; this.#no = no; }); this.#promise.catch(() => {});
    if (typeof source === 'object' && source !== null) { this.#bytes = ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice() : new Uint8Array(source).slice(); this.#read(); }
    else { this.#url = [...String(source).matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/g)].map((m) => m[1] ?? m[2] ?? m[3]); if (!this.#url.length) { this.#status = 'error'; this.#no(new DOMException('this is no source of a font', 'SyntaxError')); } }
  }
  #read() { try { native.fontAdd(this.#id, this.#bytes, '', '{}'); this.#status = 'loaded'; if (this.#sets.size) this.#use(); this.#yes(this); } catch (e) { this.#status = 'error'; this.#no(new DOMException(e.message, this.#url ? 'NetworkError' : 'SyntaxError')); } }
  #use() { native.fontAdd(this.#id, this.#bytes, this.#name, JSON.stringify({ italic: /italic|oblique/.test(this.#o.style), weight: ranges(this.#o.weight) })); }
  load() {
    if (this.#status !== 'unloaded') return this.#promise; this.#status = 'loading'; if (!page.load) { this.#status = 'error'; this.#no(new DOMException('fonts are not loaded here', 'NetworkError')); return this.#promise; }
    (async () => { let e; for (const u of this.#url) { try { this.#bytes = new Uint8Array(await page.load(u)); this.#read(); if (this.#status === 'loaded') return; } catch (x) { e = x; } } this.#status = 'error'; this.#no(new DOMException(e?.message ?? 'the font was not loaded', 'NetworkError')); })(); return this.#promise;
  }
  get family() { return this.#name; } get status() { return this.#status; } get loaded() { return this.#promise; }
  static { for (const k of ['style', 'weight', 'stretch', 'unicodeRange', 'featureSettings', 'variationSettings', 'display', 'ascentOverride', 'descentOverride', 'lineGapOverride']) Object.defineProperty(this.prototype, k, { get() { return this.#o[k]; }, set(v) { this.#o[k] = String(v); if (this.#sets.size && this.#status === 'loaded') { native.fontRemove(this.#id); this.#use(); } }, configurable: true, enumerable: true }); }
  _into(set, on) { if (on === this.#sets.has(set)) return; if (on) { this.#sets.add(set); if (this.#status === 'loaded' && this.#sets.size === 1) this.#use(); } else { this.#sets.delete(set); if (!this.#sets.size) native.fontRemove(this.#id); } }
}
/** For `document.fonts`: the document puts it there. */
class FontFaceSet extends EventTarget {
  #all = new Set(); constructor(key) { ours(key); super(); this.onloading = this.onloadingdone = this.onloadingerror = null; }
  add(f) { if (!(f instanceof FontFace)) throw new TypeError('a FontFace is needed'); this.#all.add(f); f._into(this, true); return this; }
  delete(f) { if (!this.#all.delete(f)) return false; f._into(this, false); return true; }
  clear() { for (const f of [...this.#all]) this.delete(f); }
  has(f) { return this.#all.has(f); } get size() { return this.#all.size; } forEach(f, t) { for (const x of this.#all) f.call(t, x, x, this); }
  values() { return this.#all.values(); } keys() { return this.#all.values(); } entries() { return this.#all.entries(); } [Symbol.iterator]() { return this.#all.values(); }
  #fit(font) { const f = JSON.parse(native.fontCheck(String(font), 16)); if (!f) fail('SyntaxError', 'this is no font'); const names = [...f.text.matchAll(/"((?:[^"\\]|\\.)*)"|([^\s,"][^,"]*)(?=,|$)/g)].map((m) => (m[1] ?? m[2].replace(/^.*px\s+/, '')).trim().toLowerCase()); return [...this.#all].filter((x) => names.includes(x.family.toLowerCase())); }
  async load(font) { const l = this.#fit(font); await Promise.all(l.map((f) => f.load())); return l; }
  check(font) { return this.#fit(font).every((f) => f.status === 'loaded'); }
  get status() { return [...this.#all].some((f) => f.status === 'loading') ? 'loading' : 'loaded'; }
  get ready() { return (async () => { for (;;) { const l = [...this.#all].filter((f) => f.status === 'loading'); if (!l.length) return this; await Promise.allSettled(l.map((f) => f.loaded)); } })(); }
}
stage.fonts = new FontFaceSet(Ours);
visible(Path2D, CanvasGradient, CanvasPattern, TextMetrics, FontFace, FontFaceSet);
define({ Path2D, CanvasGradient, CanvasPattern, TextMetrics, CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D, FontFace, FontFaceSet });
