// ---- The classes of SVG: https://www.w3.org/TR/SVG2/
//
// What scripts that draw charts, maps and moving pictures ask for: lengths, lists of transforms, where a shape is on the screen, how long a path
// is. A class is made when a page has the first element of its kind, or asks for its name. Attributes hold all values: the objects here only
// read and write them. Animations of SMIL do not run, so `animVal` is what `baseVal` is.

/** Name, what it stands on, elements, members. L lengths, N numbers, S words, E one of several, R `viewBox`, P how it is fitted, T transforms, X lists of lengths, Y lists of numbers, O points. */
const svgKinds = new Map([
  'Graphics|||T:transform', 'Geometry|Graphics||N:pathLength', 'SVG|Graphics|svg|@ F', 'G|Graphics|g|', 'Defs|Graphics|defs|', 'Switch|Graphics|switch|', 'A|Graphics|a|S:href,target',
  'Use|Graphics|use|S:href L:x,y,width,height', 'Image|Graphics|image|S:href L:x,y,width,height P:preserveAspectRatio', 'ForeignObject|Graphics|foreignObject|L:x,y,width,height',
  'Path|Geometry|path|', 'Rect|Geometry|rect|L:x,y,width,height,rx,ry', 'Circle|Geometry|circle|L:cx,cy,r', 'Ellipse|Geometry|ellipse|L:cx,cy,rx,ry', 'Line|Geometry|line|L:x1,y1,x2,y2', 'Polyline|Geometry|polyline|O:points', 'Polygon|Geometry|polygon|O:points',
  'TextContent|Graphics||L:textLength E:lengthAdjust=1/spacing/spacingAndGlyphs', 'TextPositioning|TextContent||X:x,y,dx,dy Y:rotate', 'Text|TextPositioning|text|', 'TSpan|TextPositioning|tspan|', 'TextPath|TextContent|textPath|S:href L:startOffset E:method=1/align/stretch,spacing=2/auto/exact',
  'Symbol|Graphics|symbol|F', 'Marker||marker|L:refX,refY,markerWidth=3,markerHeight=3 E:markerUnits=2/userSpaceOnUse/strokeWidth F', 'Pattern||pattern|S:href L:x,y,width,height E:patternUnits=2/U,patternContentUnits=1/U T:patternTransform F',
  'ClipPath||clipPath|E:clipPathUnits=1/U T:transform', 'Mask||mask|L:x=-10%,y=-10%,width=120%,height=120% E:maskUnits=2/U,maskContentUnits=1/U', 'Gradient|||S:href E:gradientUnits=2/U,spreadMethod=1/pad/reflect/repeat T:gradientTransform',
  'LinearGradient|Gradient|linearGradient|L:x1,y1,x2=100%,y2', 'RadialGradient|Gradient|radialGradient|L:cx=50%,cy=50%,r=50%,fx=50%,fy=50%,fr', 'Stop||stop|N:offset', 'Filter||filter|L:x=-10%,y=-10%,width=120%,height=120% E:filterUnits=2/U,primitiveUnits=1/U',
  'View||view|F', 'Title||title|', 'Desc||desc|', 'Metadata||metadata|', 'Style||style|', 'Animation|||', 'Animate|Animation|animate|', 'AnimateMotion|Animation|animateMotion|', 'AnimateTransform|Animation|animateTransform|', 'Set|Animation|set|', 'MPath||mpath|S:href',
  'FEBlend||feBlend|S:in1,in2,result @', 'FEColorMatrix||feColorMatrix|S:in1,result @', 'FEComponentTransfer||feComponentTransfer|S:in1,result @', 'FEComposite||feComposite|S:in1,in2,result N:k1,k2,k3,k4 @', 'FEConvolveMatrix||feConvolveMatrix|S:in1,result N:divisor,bias @',
  'FEDiffuseLighting||feDiffuseLighting|S:in1,result N:surfaceScale=1,diffuseConstant=1 @', 'FEDisplacementMap||feDisplacementMap|S:in1,in2,result N:scale @', 'FEDistantLight||feDistantLight|N:azimuth,elevation', 'FEDropShadow||feDropShadow|S:in1,result N:dx=2,dy=2 @', 'FEFlood||feFlood|S:result @',
  'FEFuncA||feFuncA|C', 'FEFuncB||feFuncB|C', 'FEFuncG||feFuncG|C', 'FEFuncR||feFuncR|C', 'FEGaussianBlur||feGaussianBlur|S:in1,result @', 'FEImage||feImage|S:href,result P:preserveAspectRatio @', 'FEMerge||feMerge|S:result @', 'FEMergeNode||feMergeNode|S:in1',
  'FEMorphology||feMorphology|S:in1,result @', 'FEOffset||feOffset|S:in1,result N:dx,dy @', 'FEPointLight||fePointLight|N:x,y,z', 'FESpecularLighting||feSpecularLighting|S:in1,result N:surfaceScale=1,specularConstant=1,specularExponent=1 @',
  'FESpotLight||feSpotLight|N:x,y,z,pointsAtX,pointsAtY,pointsAtZ,specularExponent=1,limitingConeAngle', 'FETile||feTile|S:in1,result @', 'FETurbulence||feTurbulence|S:result N:seed @',
].map((l) => { const [name, on, tag, all] = l.split('|'); return [name, { on, tag, all }]; }));
/** What is said in many kinds, in short. */
const svgShort = (s) => s.replace('@', 'L:x,y,width=100%,height=100%').replace(/\bF$/, 'R:viewBox P:preserveAspectRatio').replace(/^C$/, 'N:slope=1,intercept,amplitude=1,exponent=1,offset').replace(/\/U\b/g, '/userSpaceOnUse/objectBoundingBox');
const svgByTag = new Map([...svgKinds].filter(([, k]) => k.tag).map(([name, k]) => [k.tag, name]));
/** Makes the class of a kind, with those that it stands on. */
const svgClass = (name) => {
  const k = svgKinds.get(name), full = `SVG${name}Element`; if (k.C) return k.C;
  const On = k.on ? svgClass(k.on) : SVGElement, C = k.C = { [full]: class extends On {} }[full], tools = svgTools();
  for (const part of svgShort(k.all).split(' ')) if (part) for (const m of part.slice(2).split(',')) {
    const [key, usual] = m.split('='), make = tools[part[0]];
    define(C.prototype, key, { get: Object.getOwnPropertyDescriptor({ get [key]() { const all = more(this).svg ??= {}; return all[key] ??= make(this, key === 'in1' ? 'in' : key, usual); } }, key).get, set: undefined, configurable: true, enumerable: true });
  }
  if (tools.more[name]) mix(C, tools.more[name]);
  // Its rules count in the whole page, like those of the element of HTML.
  if (name === 'Style') C.prototype.o$hook = STYLE;
  expose(C, full, svgIsLate(full)); return C;
};
/** For the first element of a name. Names that SVG does not have are plain elements of it. */
const makeSvgMaker = (local) => { const name = svgByTag.get(local); if (name === undefined) return svgMaker; const M = elementMaker(svgClass(name)); svgMakers.set(local, M); return M; };
/** Whether a name still waits for its class: a page may have put something of its own there. */
const svgIsLate = (name) => !!Object.getOwnPropertyDescriptor(W, name)?.get?.o$own;
const svgLate = (name, get) => { get.o$own = true; define(W, name, { get, set(v) { define(W, name, { value: v, writable: true, configurable: true }); }, configurable: true }); };
for (const name of svgKinds.keys()) svgLate(`SVG${name}Element`, () => svgClass(name));
for (const name of 'Length Number Point Rect Matrix Transform PreserveAspectRatio LengthList NumberList PointList TransformList AnimatedLength AnimatedNumber AnimatedString AnimatedEnumeration AnimatedRect AnimatedPreserveAspectRatio AnimatedLengthList AnimatedNumberList AnimatedTransformList'.split(' ')) svgLate('SVG' + name, () => { svgTools(); return W['SVG' + name]; });

let svgMade = null;
const svgTools = () => {
  if (svgMade) return svgMade;
  const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi, numbersIn = (s) => (s.match(NUMBER) ?? []).map(Number), finite = (v) => { v = +v; if (!Number.isFinite(v)) throw new TypeError('this is no finite number'); return v; };
  const brief = (x) => String(+x.toFixed(6)), Ours = Symbol('svg'), shut = (k) => { if (k !== Ours) illegal(); };
  const show = (C, name) => { const full = 'SVG' + name; define(C, 'name', { value: full, configurable: true }); return expose(C, full, svgIsLate(full)); };

  // ---- Matrices: [a, b, c, d, e, f]
  const ONE = [1, 0, 0, 1, 0, 0], times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const turned = (deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [c, s, -s, c, 0, 0]; }, slope = (deg) => Math.tan(deg * Math.PI / 180);
  class SVGMatrix {
    constructor(k, m) { shut(k); this.o$m = m; }
    multiply(n) { return matrix(times(this.o$m, [n.a, n.b, n.c, n.d, n.e, n.f])); }
    inverse() { const [a, b, c, d, e, f] = this.o$m, q = a * d - b * c; if (!q) fail('InvalidStateError', 'The matrix is not invertible.'); return matrix([d / q, -b / q, -c / q, a / q, (c * f - d * e) / q, (b * e - a * f) / q]); }
    translate(x, y) { return matrix(times(this.o$m, [1, 0, 0, 1, finite(x), finite(y ?? 0)])); }
    scale(s) { s = finite(s); return matrix(times(this.o$m, [s, 0, 0, s, 0, 0])); }
    scaleNonUniform(x, y) { return matrix(times(this.o$m, [finite(x), 0, 0, finite(y), 0, 0])); }
    rotate(a) { return matrix(times(this.o$m, turned(finite(a)))); }
    rotateFromVector(x, y) { return matrix(times(this.o$m, turned(Math.atan2(y, x) * 180 / Math.PI))); }
    flipX() { return matrix(times(this.o$m, [-1, 0, 0, 1, 0, 0])); }
    flipY() { return matrix(times(this.o$m, [1, 0, 0, -1, 0, 0])); }
    skewX(a) { return matrix(times(this.o$m, [1, 0, slope(a), 1, 0, 0])); }
    skewY(a) { return matrix(times(this.o$m, [1, slope(a), 0, 1, 0, 0])); }
  }
  ['a', 'b', 'c', 'd', 'e', 'f'].forEach((k, i) => define(SVGMatrix.prototype, k, { get() { return this.o$m[i]; }, set(v) { this.o$m[i] = finite(v); this.o$tell?.(); }, configurable: true, enumerable: true }));
  const matrix = (m) => new SVGMatrix(Ours, [...m]); show(SVGMatrix, 'Matrix');
  class SVGPoint {
    constructor(k, x = 0, y = 0) { shut(k); this.o$px = x; this.o$py = y; }
    get x() { return this.o$px; } set x(v) { this.o$px = finite(v); this.o$list?.o$write(); }
    get y() { return this.o$py; } set y(v) { this.o$py = finite(v); this.o$list?.o$write(); }
    matrixTransform(m) { const { o$px: x, o$py: y } = this; return point(m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f); }
  }
  const point = (x, y) => new SVGPoint(Ours, x, y); show(SVGPoint, 'Point');

  // ---- How large the surroundings are, and lengths
  const boxIn = (e) => { const v = numbersIn(attr(e, 'viewBox') ?? ''); return v.length === 4 && v[2] >= 0 && v[3] >= 0 ? v : null; };
  /** Width and height of the place that a `<svg>` draws in, in units of what is around it. */
  const placeOf = (e) => { if (!e.ownerSVGElement) { const r = frameOf(e), s = sizesOf(e); return [s[6] || r.width, s[7] || r.height]; } return [lengthOf(e, 'width', 'x', '100%'), lengthOf(e, 'height', 'y', '100%')]; };
  const roomOf = (e) => { const s = e.ownerSVGElement; if (!s) { const r = frameOf(e); return [r.width, r.height]; } const v = boxIn(s); return v ? [v[2], v[3]] : placeOf(s); };
  const UNITS = [null, '', '%', 'em', 'ex', 'px', 'cm', 'mm', 'in', 'pt', 'pc'], unitOf = (e, u, way) => {
    switch (u) {
      case 2: { const [w, h] = e ? roomOf(e) : [100, 100]; return (way === 'x' ? w : way === 'y' ? h : Math.sqrt((w * w + h * h) / 2)) / 100; }
      case 3: case 4: { const s = e ? parseFloat(computed(e, 'font-size')) || 16 : 16; return u === 3 ? s : s / 2; }
      case 6: return 96 / 2.54; case 7: return 9.6 / 2.54; case 8: return 96; case 9: return 4 / 3; case 10: return 16; default: return 1;
    }
  };
  const readLength = (s) => { const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|%|em|ex|cm|mm|in|pt|pc)?\s*$/i.exec(s); return m && [+m[1], UNITS.indexOf(lower(m[2] ?? ''), 1)]; };
  const wayOf = (k) => /^(x|dx|width|[cfr]x|x[12]|refX|markerWidth|textLength|startOffset)$/.test(k) ? 'x' : /^(y|dy|height|[cfr]y|y[12]|refY|markerHeight)$/.test(k) ? 'y' : '';
  const lengthOf = (e, k, way = wayOf(k), usual = '0') => { const [n, u] = readLength(attr(e, k) ?? '') ?? readLength(usual); return n * unitOf(e, u, way); };
  class SVGLength {
    constructor(k, e, key, usual) { shut(k); this.o$from = e; this.o$key = key; this.o$text = usual ?? '0'; }
    o$read() { return readLength((this.o$from && attr(this.o$from, this.o$key)) ?? this.o$text) ?? readLength(this.o$text) ?? [0, 1]; }
    o$put(n, u) { const s = brief(n) + UNITS[u]; if (this.o$from) setAttr(this.o$from, this.o$key, s); else { this.o$text = s; this.o$list?.o$write(); } }
    o$unit(u) { return unitOf(this.o$from ?? this.o$list?.o$from, u, wayOf(this.o$key ?? this.o$list?.o$key ?? '')); }
    get unitType() { return this.o$read()[1]; }
    get value() { const [n, u] = this.o$read(); return n * this.o$unit(u); }
    set value(v) { const u = this.o$read()[1]; v = finite(v); this.o$put(v / (this.o$unit(u) || 1), u); }
    get valueInSpecifiedUnits() { return this.o$read()[0]; }
    set valueInSpecifiedUnits(v) { this.o$put(finite(v), this.o$read()[1]); }
    get valueAsString() { const [n, u] = this.o$read(); return brief(n) + UNITS[u]; }
    set valueAsString(v) { const l = readLength(str(v)); if (!l) fail('SyntaxError', 'this is no length'); this.o$put(...l); }
    newValueSpecifiedUnits(u, v) { if (!(u >= 1 && u <= 10)) fail('NotSupportedError', 'there is no such unit'); this.o$put(finite(v), u); }
    convertToSpecifiedUnits(u) { if (!(u >= 1 && u <= 10)) fail('NotSupportedError', 'there is no such unit'); this.o$put(this.value / (this.o$unit(u) || 1), u); }
  }
  constants(SVGLength, { SVG_LENGTHTYPE_UNKNOWN: 0, SVG_LENGTHTYPE_NUMBER: 1, SVG_LENGTHTYPE_PERCENTAGE: 2, SVG_LENGTHTYPE_EMS: 3, SVG_LENGTHTYPE_EXS: 4, SVG_LENGTHTYPE_PX: 5, SVG_LENGTHTYPE_CM: 6, SVG_LENGTHTYPE_MM: 7, SVG_LENGTHTYPE_IN: 8, SVG_LENGTHTYPE_PT: 9, SVG_LENGTHTYPE_PC: 10 }); show(SVGLength, 'Length');
  class SVGNumber { constructor(k, v = 0) { shut(k); this.o$v = v; } get value() { return this.o$v; } set value(v) { this.o$v = finite(v); this.o$list?.o$write(); } }
  show(SVGNumber, 'Number');
  class SVGRect { constructor(k, e) { shut(k); this.o$from = e; this.o$r = [0, 0, 0, 0]; } o$all() { return this.o$from ? boxIn(this.o$from) ?? [0, 0, 0, 0] : this.o$r; } }
  ['x', 'y', 'width', 'height'].forEach((k, i) => define(SVGRect.prototype, k, { get() { return this.o$all()[i]; }, set(v) { const r = [...this.o$all()]; r[i] = finite(v); if (this.o$from) setAttr(this.o$from, 'viewBox', r.map(brief).join(' ')); else this.o$r = r; }, configurable: true, enumerable: true })); show(SVGRect, 'Rect');
  const ALIGN = ['', 'none', 'xMinYMin', 'xMidYMin', 'xMaxYMin', 'xMinYMid', 'xMidYMid', 'xMaxYMid', 'xMinYMax', 'xMidYMax', 'xMaxYMax'];
  const fitOf = (e) => { const m = /^\s*(none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max))(?:\s+(meet|slice))?\s*$/.exec(attr(e, 'preserveAspectRatio') ?? ''); return m ? [m[1], m[2] ?? 'meet'] : ['xMidYMid', 'meet']; };
  class SVGPreserveAspectRatio {
    constructor(k, e) { shut(k); this.o$from = e; }
    get align() { return ALIGN.indexOf(fitOf(this.o$from)[0]); }
    set align(v) { if (!ALIGN[v]) throw new TypeError('there is no such way'); setAttr(this.o$from, 'preserveAspectRatio', `${ALIGN[v]} ${fitOf(this.o$from)[1]}`); }
    get meetOrSlice() { return fitOf(this.o$from)[1] === 'meet' ? 1 : 2; }
    set meetOrSlice(v) { if (v !== 1 && v !== 2) throw new TypeError('there is no such way'); setAttr(this.o$from, 'preserveAspectRatio', `${fitOf(this.o$from)[0]} ${v === 1 ? 'meet' : 'slice'}`); }
  }
  constants(SVGPreserveAspectRatio, { SVG_PRESERVEASPECTRATIO_UNKNOWN: 0, ...Object.fromEntries(ALIGN.slice(1).map((n, i) => ['SVG_PRESERVEASPECTRATIO_' + n.toUpperCase(), i + 1])), SVG_MEETORSLICE_UNKNOWN: 0, SVG_MEETORSLICE_MEET: 1, SVG_MEETORSLICE_SLICE: 2 }); show(SVGPreserveAspectRatio, 'PreserveAspectRatio');

  // ---- Transforms
  const KINDS = ['', 'matrix', 'translate', 'scale', 'rotate', 'skewX', 'skewY'];
  const matrixOf = (t, v) => {
    switch (t) {
      case 1: return v.length === 6 ? [...v] : ONE; case 2: return [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0]; case 3: return [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
      case 4: { const [a = 0, x = 0, y = 0] = v; return x || y ? times(times([1, 0, 0, 1, x, y], turned(a)), [1, 0, 0, 1, -x, -y]) : turned(a); }
      case 5: return [1, 0, slope(v[0] ?? 0), 1, 0, 0]; case 6: return [1, slope(v[0] ?? 0), 0, 1, 0, 0]; default: return ONE;
    }
  };
  const joined = (l) => l.reduce((m, x) => times(m, matrixOf(x.o$kind, x.o$v)), ONE);
  class SVGTransform {
    constructor(k, t = 1, v = ONE) { shut(k); this.o$kind = t; this.o$v = v; }
    get type() { return this.o$kind; }
    get angle() { return this.o$kind > 3 ? this.o$v[0] ?? 0 : 0; }
    get matrix() { const m = matrix(matrixOf(this.o$kind, this.o$v)); m.o$tell = () => this.o$set(1, [...m.o$m]); return m; }
    o$set(t, v) { this.o$kind = t; this.o$v = v; this.o$list?.o$write(); }
    setMatrix(m) { this.o$set(1, [m.a ?? 1, m.b ?? 0, m.c ?? 0, m.d ?? 1, m.e ?? 0, m.f ?? 0]); }
    setTranslate(x, y) { this.o$set(2, [finite(x), finite(y)]); }
    setScale(x, y) { this.o$set(3, [finite(x), finite(y)]); }
    setRotate(a, x, y) { this.o$set(4, [finite(a), finite(x), finite(y)]); }
    setSkewX(a) { this.o$set(5, [finite(a)]); }
    setSkewY(a) { this.o$set(6, [finite(a)]); }
  }
  const transformOf = (m) => { const t = new SVGTransform(Ours); t.setMatrix(m); return t; };
  constants(SVGTransform, { SVG_TRANSFORM_UNKNOWN: 0, SVG_TRANSFORM_MATRIX: 1, SVG_TRANSFORM_TRANSLATE: 2, SVG_TRANSFORM_SCALE: 3, SVG_TRANSFORM_ROTATE: 4, SVG_TRANSFORM_SKEWX: 5, SVG_TRANSFORM_SKEWY: 6 }); show(SVGTransform, 'Transform');
  const readTransforms = (s) => [...s.matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)].map((m) => { const v = numbersIn(m[2]); if (v.length === 1 && m[1] === 'scale') v.push(v[0]); return new SVGTransform(Ours, KINDS.indexOf(m[1]), v); });

  // ---- Lists: what an attribute says, as objects that write it again when they change
  const listClass = (name, Item, read, write) => {
    const C = class {
      // Pages have a proxy of the list; `o$me` is the list itself.
      constructor(k, e, key) { shut(k); this.o$me = this; this.o$from = e; this.o$key = key; this.o$last = null; this.o$all = []; }
      o$items() { const s = attr(this.o$from, this.o$key) ?? ''; if (s !== this.o$last) { for (const x of this.o$all) x.o$list = null; this.o$last = s; this.o$all = read(s); for (const x of this.o$all) x.o$list = this.o$me; } return this.o$all; }
      o$write() { const s = this.o$all.map(write).join(' '); this.o$last = s; setAttr(this.o$from, this.o$key, s); }
      o$take(x) { if (!(x instanceof Item)) throw new TypeError(`this is no ${Item.name}`); const l = this.o$items(); if (x.o$list) { if (x.o$list === this.o$me) l.splice(l.indexOf(x), 1); else x = read(write(x))[0]; } x.o$list = this.o$me; return x; }
      o$sure(i) { i >>>= 0; if (i >= this.o$items().length) fail('IndexSizeError', `The index provided (${i}) is outside the list.`); return i; }
      get length() { return this.o$items().length; }
      get numberOfItems() { return this.o$items().length; }
      getItem(i) { return this.o$items()[this.o$sure(i)]; }
      clear() { for (const x of this.o$items()) x.o$list = null; this.o$all = []; this.o$write(); }
      initialize(x) { x = this.o$take(x); for (const y of this.o$all) y.o$list = null; x.o$list = this.o$me; this.o$all = [x]; this.o$write(); return x; }
      appendItem(x) { x = this.o$take(x); this.o$all.push(x); this.o$write(); return x; }
      insertItemBefore(x, i) { x = this.o$take(x); this.o$all.splice(Math.min(i >>> 0, this.o$all.length), 0, x); this.o$write(); return x; }
      replaceItem(x, i) { i = this.o$sure(i); const old = this.o$all[i]; x = this.o$take(x); const at = this.o$all.indexOf(old); if (at < 0) this.o$all.splice(i, 0, x); else { old.o$list = null; this.o$all[at] = x; } this.o$write(); return x; }
      removeItem(i) { const [x] = this.o$items().splice(this.o$sure(i), 1); x.o$list = null; this.o$write(); return x; }
      [Symbol.iterator]() { return this.o$items()[Symbol.iterator](); }
    };
    if (name === 'TransformList') mix(C, { consolidate() { const l = this.o$items(); return l.length ? this.initialize(new SVGTransform(Ours, 1, joined(l))) : null; }, createSVGTransformFromMatrix(m) { return transformOf(m); } });
    show(C, name); const isPlace = (k) => typeof k === 'string' && /^\d+$/.test(k);
    return (e, key) => new Proxy(new C(Ours, e, key), { get: (t, k) => isPlace(k) ? t.o$items()[k] : Reflect.get(t, k, t), has: (t, k) => isPlace(k) ? +k < t.o$items().length : k in t });
  };
  const lengths = listClass('LengthList', SVGLength, (s) => s.split(/[\s,]+/).filter(Boolean).map((t) => new SVGLength(Ours, null, undefined, readLength(t) ? t : '0')), (x) => x.valueAsString);
  const numbers = listClass('NumberList', SVGNumber, (s) => numbersIn(s).map((v) => new SVGNumber(Ours, v)), (x) => brief(x.o$v));
  const points = listClass('PointList', SVGPoint, (s) => { const v = numbersIn(s), l = []; for (let i = 0; i + 1 < v.length; i += 2) l.push(point(v[i], v[i + 1])); return l; }, (p) => `${brief(p.o$px)} ${brief(p.o$py)}`);
  const transforms = listClass('TransformList', SVGTransform, readTransforms, (t) => `${KINDS[t.o$kind]}(${t.o$v.map(brief).join(' ')})`);

  // ---- Values with a `baseVal`
  const both = (name, get, set) => {
    const C = class { constructor(k, e, key, usual) { shut(k); this.o$from = e; this.o$key = key; this.o$usual = usual; } };
    define(C.prototype, 'baseVal', { get() { return get(this); }, set: set && function (v) { set(this, v); }, configurable: true, enumerable: true }); define(C.prototype, 'animVal', { get() { return get(this); }, configurable: true, enumerable: true });
    show(C, 'Animated' + name); return (e, key, usual) => new C(Ours, e, key, usual);
  };
  const kept = (make) => (t) => t.o$one ??= make(t.o$from, t.o$key, t.o$usual), hrefOf = (e) => attr(e, 'href') ?? attr(e, 'xlink:href');

  /** The way from the units of an element to the window (7) or to the closest `<svg>` above it (8), as `Gauge.ask` gives it. */
  const drawnWay = (e, what) => { const m = isLaid(e) ? sizeAsked(what, e) : null; return m?.length ? m : ONE; };

  // ---- Outlines as many short lines: [x, y, x, y, ...] for each part
  const STEPS = 64, curve = (l, x0, y0, x1, y1, x2, y2, x3, y3) => { for (let i = 1; i <= STEPS; i++) { const t = i / STEPS, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; l.push(a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3); } };
  /** From the two ends of an arc to its middle: https://www.w3.org/TR/SVG2/implnote.html#ArcConversionEndpointToCenter */
  const arcTo = (l, x0, y0, rx, ry, deg, large, sweep, x, y) => {
    rx = Math.abs(rx); ry = Math.abs(ry); if (!rx || !ry || (x0 === x && y0 === y)) { l.push(x, y); return; }
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = (x0 - x) / 2, dy = (y0 - y) / 2, p = c * dx + s * dy, q = c * dy - s * dx, big = p * p / (rx * rx) + q * q / (ry * ry); if (big > 1) { rx *= Math.sqrt(big); ry *= Math.sqrt(big); }
    const low = rx * rx * q * q + ry * ry * p * p, k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - low) / low)), u = k * rx * q / ry, v = -k * ry * p / rx, mx = c * u - s * v + (x0 + x) / 2, my = s * u + c * v + (y0 + y) / 2;
    const from = Math.atan2((q - v) / ry, (p - u) / rx); let by = Math.atan2((-q - v) / ry, (-p - u) / rx) - from; if (sweep && by < 0) by += 2 * Math.PI; if (!sweep && by > 0) by -= 2 * Math.PI;
    for (let i = 1, n = Math.max(8, Math.ceil(Math.abs(by) * 48)); i < n; i++) { const t = from + by * i / n, ex = rx * Math.cos(t), ey = ry * Math.sin(t); l.push(mx + c * ex - s * ey, my + s * ex + c * ey); }
    l.push(x, y);
  };
  const COUNTS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }, ONE_NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy;
  /** What stands before a mistake is kept. */
  const readPath = (d) => {
    const all = []; let i = 0, l = null, x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, last = '';
    const gap = () => { while (i < d.length && /[\s,]/.test(d[i])) i++; }, flag = () => { gap(); const c = d[i]; if (c !== '0' && c !== '1') return null; i++; return +c; };
    const number = () => { gap(); ONE_NUMBER.lastIndex = i; const r = ONE_NUMBER.exec(d); if (!r) return null; i = ONE_NUMBER.lastIndex; return +r[0]; };
    for (;;) {
      gap(); if (i >= d.length) return all; const c = d[i++], near = c === lower(c); let k = lower(c); if (!own.call(COUNTS, k) || (!last && k !== 'm')) return all;
      for (let first = true; ; first = false) {
        const v = []; for (let j = 0; j < COUNTS[k]; j++) { const n = k === 'a' && (j === 3 || j === 4) ? flag() : number(); if (n === null) break; v.push(n); }
        if (v.length < COUNTS[k]) { if (first || v.length) return all; break; }
        if (k === 'z') { if (l) { l.push(sx, sy); l.closed = true; } x = sx; y = sy; l = null; last = k; break; }
        const X = near ? x : 0, Y = near ? y : 0;
        if (k === 'm') { x = sx = X + v[0]; y = sy = Y + v[1]; all.push(l = [x, y]); last = k; k = 'l'; continue; }
        if (!l) all.push(l = [x, y]); let nx = x, ny = y;
        switch (k) {
          case 'l': nx = X + v[0]; ny = Y + v[1]; l.push(nx, ny); break; case 'h': nx = X + v[0]; l.push(nx, ny); break; case 'v': ny = Y + v[0]; l.push(nx, ny); break;
          case 'a': nx = X + v[5]; ny = Y + v[6]; arcTo(l, x, y, v[0], v[1], v[2], v[3], v[4], nx, ny); break;
          case 'c': case 's': { const back = /[cs]/.test(last), o = k === 'c' ? [X + v[0], Y + v[1], X + v[2], Y + v[3], X + v[4], Y + v[5]] : [back ? 2 * x - cx : x, back ? 2 * y - cy : y, X + v[0], Y + v[1], X + v[2], Y + v[3]]; curve(l, x, y, ...o); [, , cx, cy, nx, ny] = o; break; }
          default: { const back = /[qt]/.test(last), qx = k === 'q' ? X + v[0] : back ? 2 * x - cx : x, qy = k === 'q' ? Y + v[1] : back ? 2 * y - cy : y; nx = X + v.at(-2); ny = Y + v.at(-1); curve(l, x, y, x + 2 * (qx - x) / 3, y + 2 * (qy - y) / 3, nx + 2 * (qx - nx) / 3, ny + 2 * (qy - ny) / 3, nx, ny); cx = qx; cy = qy; }
        }
        x = nx; y = ny; last = k;
      }
    }
  };
  const round = (cx, cy, rx, ry) => { const l = [cx + rx, cy]; for (let i = 1; i <= 256; i++) { const a = i * Math.PI / 128; l.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a)); } l.closed = true; return rx > 0 && ry > 0 ? [l] : []; };
  const outline = (e) => {
    const n = (k) => lengthOf(e, k);
    switch (e.o$q) {
      case 'path': return readPath(attr(e, 'd') ?? ''); case 'line': return [[n('x1'), n('y1'), n('x2'), n('y2')]]; case 'circle': return round(n('cx'), n('cy'), n('r'), n('r')); case 'ellipse': return round(n('cx'), n('cy'), n('rx'), n('ry'));
      case 'polyline': case 'polygon': { const l = numbersIn(attr(e, 'points') ?? ''); if (l.length % 2) l.pop(); if (!l.length) return []; if (e.o$q === 'polygon') { l.push(l[0], l[1]); l.closed = true; } return [l]; }
      case 'rect': {
        const x = n('x'), y = n('y'), w = n('width'), h = n('height'); if (!(w > 0 && h > 0)) return []; const has = (k) => hasAttr(e, k) && attr(e, k) !== 'auto'; let a = has('rx') ? n('rx') : has('ry') ? n('ry') : 0, b = has('ry') ? n('ry') : a; a = Math.min(Math.max(a, 0), w / 2); b = Math.min(Math.max(b, 0), h / 2);
        return readPath(a && b ? `M${x + a} ${y}H${x + w - a}A${a} ${b} 0 0 1 ${x + w} ${y + b}V${y + h - b}A${a} ${b} 0 0 1 ${x + w - a} ${y + h}H${x + a}A${a} ${b} 0 0 1 ${x} ${y + h - b}V${y + b}A${a} ${b} 0 0 1 ${x + a} ${y}Z` : `M${x} ${y}H${x + w}V${y + h}H${x}Z`);
      }
      default: return [];
    }
  };
  /** Kept with the attributes that it was made from: moving pictures ask for a point of the same path many times. `sums`: how long it is up to each point. */
  const outlineOf = (e) => {
    const by = e.o$a?.join('\n') ?? '', had = more(e).outline; if (had?.by === by && (e.o$q === 'path' || had.at === tally.version)) return had;
    const all = outline(e); let sum = 0; for (const l of all) { l.sums = [sum]; for (let i = 2; i < l.length; i += 2) { sum += Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]); l.sums.push(sum); } }
    return more(e).outline = { by, at: tally.version, all, sum };
  };
  const spotAt = (e, at) => {
    const { all, sum } = outlineOf(e); at = Math.min(Math.max(finite(at), 0), sum); if (!all.length) return point(0, 0);
    for (const l of all) if (at <= l.sums.at(-1)) { let a = 0, b = l.sums.length - 1; if (!b) return point(l[0], l[1]); while (b - a > 1) { const m = (a + b) >> 1; if (l.sums[m] <= at) a = m; else b = m; } const part = l.sums[b] - l.sums[a], t = part ? (at - l.sums[a]) / part : 0; return point(l[2 * a] + t * (l[2 * b] - l[2 * a]), l[2 * a + 1] + t * (l[2 * b + 1] - l[2 * a + 1])); }
    const l = all.at(-1); return point(l.at(-2), l.at(-1));
  };
  const saidAbove = (e, k, or) => { for (let n = e; n?.o$t === 1; n = n.o$p) { const v = saidOf(n, k) || attr(n, k); if (v && v !== 'inherit') return v; } return or; };

  // ---- Text. Single letters are not measured: they share the length of the whole.
  const lettersOf = (e) => textOf(e).replace(/\s+/g, ' ').trim(), noLetter = (i) => fail('IndexSizeError', `The charnum provided (${i}) is outside the text.`);
  const letterAt = (e, i) => { i >>>= 0; const n = lettersOf(e).length; if (i >= n) noLetter(i); const r = e.getBBox(); return { x: r.x + r.width * i / n, w: r.width / n, r }; };
  const footOf = (e, r) => { for (let n = e; n?.getComputedTextLength; n = n.o$p) if (hasAttr(n, 'y')) return lengthOf(n, 'y'); return r.y + r.height * 0.8; };

  svgMade = {
    L: both('Length', kept((e, k, usual) => new SVGLength(Ours, e, k, usual))), X: both('LengthList', kept(lengths)), Y: both('NumberList', kept(numbers)), T: both('TransformList', kept(transforms)), R: both('Rect', kept((e) => new SVGRect(Ours, e))), P: both('PreserveAspectRatio', kept((e) => new SVGPreserveAspectRatio(Ours, e))), O: points,
    N: both('Number', (t) => { const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%?)\s*$/i.exec(attr(t.o$from, t.o$key) ?? ''); return m ? +m[1] / (m[2] ? 100 : 1) : +(t.o$usual ?? 0); }, (t, v) => { setAttr(t.o$from, t.o$key, String(finite(v))); }),
    S: both('String', (t) => (t.o$key === 'href' ? hrefOf(t.o$from) : attr(t.o$from, t.o$key)) ?? '', (t, v) => { const e = t.o$from; setAttr(e, t.o$key === 'href' && !hasAttr(e, 'href') && hasAttr(e, 'xlink:href') ? 'xlink:href' : t.o$key, str(v)); }),
    E: both('Enumeration', (t) => { const [usual, ...all] = t.o$usual.split('/'), i = all.indexOf(attr(t.o$from, t.o$key)); return i < 0 ? +usual : i + 1; }, (t, v) => { const w = t.o$usual.split('/')[v]; if (!(v > 0) || !w) throw new TypeError('there is no such value'); setAttr(t.o$from, t.o$key, w); }),
    more: {
      Graphics: {
        getBBox() { const r = isLaid(this) ? sizeAsked(6, this) : null; return r?.length ? new DOMRect(...r) : new DOMRect(0, 0, 0, 0); },
        getCTM() { return matrix(drawnWay(this, 8)); }, getScreenCTM() { return matrix(drawnWay(this, 7)); },
        get nearestViewportElement() { return this.ownerSVGElement; }, get farthestViewportElement() { let s = null; for (let n = this.ownerSVGElement; n; n = n.ownerSVGElement) s = n; return s; },
      },
      Geometry: {
        getTotalLength() { return outlineOf(this).sum; }, getPointAtLength(at) { need(arguments, 1, 'getPointAtLength'); return spotAt(this, at); },
        isPointInFill(p = {}) {
          const x = +(p.x ?? 0), y = +(p.y ?? 0); let turns = 0, cuts = 0;
          for (const l of outlineOf(this).all) for (let i = 0, n = l.length; i < n; i += 2) { const j = (i + 2) % n, a = l[i], b = l[i + 1], c = l[j], d = l[j + 1]; if ((b <= y) !== (d <= y) && x < a + (y - b) * (c - a) / (d - b)) { cuts++; turns += d > b ? 1 : -1; } }
          return saidAbove(this, 'fill-rule', 'nonzero') === 'evenodd' ? cuts % 2 === 1 : turns !== 0;
        },
        isPointInStroke(p = {}) {
          const x = +(p.x ?? 0), y = +(p.y ?? 0), w = (parseFloat(saidAbove(this, 'stroke-width', '1')) || 0) / 2;
          return outlineOf(this).all.some((l) => { for (let i = 2; i < l.length; i += 2) { const a = l[i - 2], b = l[i - 1], dx = l[i] - a, dy = l[i + 1] - b, q = dx * dx + dy * dy, t = q ? Math.min(1, Math.max(0, ((x - a) * dx + (y - b) * dy) / q)) : 0; if (Math.hypot(x - a - t * dx, y - b - t * dy) <= w) return true; } return false; });
        },
      },
      SVG: {
        get currentScale() { return 1; }, set currentScale(v) {}, get currentTranslate() { return (more(this).svg ??= {}).moved ??= point(0, 0); },
        createSVGRect() { return new SVGRect(Ours, null); }, createSVGMatrix() { return matrix(ONE); }, createSVGPoint() { return point(0, 0); }, createSVGNumber() { return new SVGNumber(Ours); }, createSVGLength() { return new SVGLength(Ours, null); }, createSVGTransform() { return new SVGTransform(Ours); }, createSVGTransformFromMatrix(m) { return transformOf(m); },
        getElementById(id) { return allElements(this, (e) => attr(e, 'id') === str(id))[0] ?? null; }, suspendRedraw() { return 1; }, unsuspendRedraw() {}, unsuspendRedrawAll() {}, forceRedraw() {}, deselectAll() { document.getSelection()?.removeAllRanges(); },
        pauseAnimations() { (more(this).svg ??= {}).still = true; }, unpauseAnimations() { (more(this).svg ??= {}).still = false; }, animationsPaused() { return !!this.o$x?.svg?.still; }, getCurrentTime() { return 0; }, setCurrentTime() {},
      },
      TextContent: {
        getNumberOfChars() { return lettersOf(this).length; }, getComputedTextLength() { return this.getBBox().width; },
        getSubStringLength(i, n) { const all = lettersOf(this).length; i >>>= 0; if (i >= all) noLetter(i); return this.getBBox().width * Math.min(n >>> 0, all - i) / all; },
        getStartPositionOfChar(i) { const a = letterAt(this, i); return point(a.x, footOf(this, a.r)); }, getEndPositionOfChar(i) { const a = letterAt(this, i); return point(a.x + a.w, footOf(this, a.r)); },
        getExtentOfChar(i) { const a = letterAt(this, i); return new DOMRect(a.x, a.r.y, a.w, a.r.height); }, getRotationOfChar(i) { letterAt(this, i); return 0; },
        getCharNumAtPosition(p = {}) { const r = this.getBBox(), n = lettersOf(this).length; return n && p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y <= r.y + r.height ? Math.floor((p.x - r.x) * n / r.width) : -1; },
      },
      Style: { get type() { return attr(this, 'type') ?? 'text/css'; }, set type(v) { setAttr(this, 'type', str(v)); }, get media() { return attr(this, 'media') ?? 'all'; }, set media(v) { setAttr(this, 'media', str(v)); },
        get sheet() { return this.o$x?.sheet ?? null; }, get disabled() { return !!this.sheet?.disabled; }, set disabled(v) { if (this.sheet) this.sheet.disabled = v; } },
      Animation: { get targetElement() { const h = hrefOf(this); return h?.[0] === '#' ? byId(this.o$d, h.slice(1)) : this.parentElement; }, getStartTime() { return 0; }, getCurrentTime() { return 0; }, getSimpleDuration() { fail('NotSupportedError', 'animations of SMIL do not run'); }, beginElement() {}, beginElementAt() {}, endElement() {}, endElementAt() {} },
    },
  };
  return svgMade;
};
