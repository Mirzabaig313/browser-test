// ---- Colours of CSS: a text becomes [red, green, blue, alpha], each from 0 to 1, or null.
const colorNames = 'aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32 canvas ffffff canvastext 000000 linktext 0000ee visitedtext 551a8b activetext ff0000 buttonface efefef buttontext 000000 buttonborder 767676 field ffffff fieldtext 000000 highlight b2d7ff highlighttext 000000 selecteditem 0069d9 selecteditemtext ffffff mark ffff00 marktext 000000 graytext 808080 accentcolor 0075ff accentcolortext ffffff';
let named;
const readHex = (h) => {
  if (!/^([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(h)) return null;
  if (h.length < 5) h = [...h].map((c) => c + c).join('');
  const n = [0, 2, 4, 6].map((i) => i < h.length ? parseInt(h.slice(i, i + 2), 16) / 255 : 1); n.space = 'rgb'; return n;
};
const unit = (x) => Math.min(1, Math.max(0, x));
const toGamma = (x) => { const a = Math.abs(x); return a <= 0.0031308 ? 12.92 * x : Math.sign(x) * (1.055 * a ** (1 / 2.4) - 0.055); };
const toLinear = (x) => { const a = Math.abs(x); return a <= 0.04045 ? x / 12.92 : Math.sign(x) * ((a + 0.055) / 1.055) ** 2.4; };
const fromXYZ = (x, y, z) => [3.2409699419 * x - 1.5373831776 * y - 0.4986107603 * z, -0.9692436363 * x + 1.8759675015 * y + 0.0415550574 * z, 0.0556300797 * x - 0.2039769589 * y + 1.0569715142 * z].map(toGamma);
const fromXYZ50 = (x, y, z) => fromXYZ(0.9554734 * x - 0.0230985 * y + 0.0632593 * z, -0.0283697 * x + 1.0099955 * y + 0.0210414 * z, 0.0123140 * x - 0.0205077 * y + 1.3303659 * z);
const fromHue = (h, s, l) => { const f = (n) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
const fromLab = (l, a, b) => { const y = (l + 16) / 116, x = y + a / 500, z = y - b / 200, f = (t) => t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27); return fromXYZ50(0.9642956764 * f(x), l > 8 ? y ** 3 : l / (24389 / 27), 0.8251046025 * f(z)); };
const fromOklab = (L, a, b) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(toGamma);
};
const colorSpaces = {
  srgb: (r, g, b) => [r, g, b], 'srgb-linear': (...c) => c.map(toGamma), xyz: fromXYZ, 'xyz-d65': fromXYZ, 'xyz-d50': fromXYZ50,
  'display-p3': (...c) => { const [r, g, b] = c.map(toLinear); return [1.2249401763 * r - 0.2249401763 * g, -0.0420569547 * r + 1.0420569547 * g, -0.0196375546 * r - 0.0786360456 * g + 1.0982736001 * b].map(toGamma); },
};
const readFunction = (name, inside) => {
  const comma = inside.includes(','); let list;
  if (comma) { if (inside.includes('/')) return null; list = inside.split(',').map((x) => x.trim()); if (list.length < 3 || list.length > 4 || list.some((x) => !x || /\s/.test(x))) return null; }
  else {
    const [main, alpha, ...more] = inside.split('/'); if (more.length || (alpha !== undefined && !alpha.trim())) return null;
    list = main.trim().split(/\s+/); if (alpha !== undefined) list.push(alpha.trim()); else list.push('1'); if (list.length !== (name === 'color' ? 5 : 4)) return null;
  }
  /** A number; `whole`: what 100% is. */
  const num = (s, whole, only) => { if (s === 'none') return comma ? NaN : 0; const m = /^([+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?)(%?)$/.exec(s); if (!m || (only === '%' && !m[2]) || (only === 'n' && m[2])) return NaN; return m[2] ? +m[1] / 100 * whole : +m[1]; };
  const angle = (s) => { if (s === 'none') return comma ? NaN : 0; const m = /^([+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?)(deg|rad|grad|turn)?$/.exec(s); if (!m) return NaN; const a = +m[1] * ({ rad: 180 / Math.PI, grad: 0.9, turn: 360 }[m[2]] ?? 1); return (a % 360 + 360) % 360; };
  let space = null; if (name === 'color') { space = list.shift(); if (!Object.hasOwn(colorSpaces, space)) return null; }
  const alpha = list.length > 3 ? unit(num(list[3], 1)) : 1; let c;
  if (name === 'rgb' || name === 'rgba') { if (comma && new Set(list.slice(0, 3).map((x) => x.endsWith('%'))).size > 1) return null; c = list.slice(0, 3).map((x) => unit(num(x, 255) / 255)); }
  else if (name === 'hsl' || name === 'hsla') c = fromHue(angle(list[0]), unit(num(list[1], 100, comma ? '%' : '') / 100), unit(num(list[2], 100, comma ? '%' : '') / 100));
  else if (comma) return null;
  else if (name === 'hwb') { let w = unit(num(list[1], 100) / 100), b = unit(num(list[2], 100) / 100); const h = angle(list[0]); c = w + b >= 1 ? [0, 0, 0].map(() => w / (w + b)) : fromHue(h, 1, 0.5).map((x) => x * (1 - w - b) + w); }
  else if (name === 'lab') c = fromLab(Math.min(100, Math.max(0, num(list[0], 100))), num(list[1], 125), num(list[2], 125));
  else if (name === 'lch') { const r = Math.max(0, num(list[1], 150)), h = angle(list[2]) * Math.PI / 180; c = fromLab(Math.min(100, Math.max(0, num(list[0], 100))), r * Math.cos(h), r * Math.sin(h)); }
  else if (name === 'oklab') c = fromOklab(unit(num(list[0], 1)), num(list[1], 0.4), num(list[2], 0.4));
  else if (name === 'oklch') { const r = Math.max(0, num(list[1], 0.4)), h = angle(list[2]) * Math.PI / 180; c = fromOklab(unit(num(list[0], 1)), r * Math.cos(h), r * Math.sin(h)); }
  else if (space) c = colorSpaces[space](...list.slice(0, 3).map((x) => num(x, 1)));
  else return null;
  if (c.some(Number.isNaN) || Number.isNaN(alpha)) return null;
  // Colours that a screen of sRGB cannot show are cut.
  const out = [...c.map(unit), alpha]; out.space = /^(rgb|hsl|hwb)/.test(name) ? 'rgb' : 'wide'; return out;
};
const knownColors = new Map();
const readColor = (s) => {
  let c = knownColors.get(s); if (c !== undefined) return c;
  const t = s.trim().toLowerCase();
  if (t[0] === '#') c = readHex(t.slice(1));
  else if (t === 'transparent') { c = [0, 0, 0, 0]; c.space = 'rgb'; }
  else if (/^[a-z]+$/.test(t)) { if (!named) { const l = colorNames.split(' '); named = new Map(); for (let i = 0; i < l.length; i += 2) named.set(l[i], l[i + 1]); } c = named.has(t) ? readHex(named.get(t)) : null; }
  else { const m = /^([a-z]+)\(([^()]*)\)?$/.exec(t); c = m ? readFunction(m[1], m[2].trim()) : null; }
  if (knownColors.size > 4096) knownColors.clear();
  knownColors.set(s, c); return c;
};
/** As pages read a colour back. */
const showColor = (c) => {
  const b = c.slice(0, 3).map((x) => Math.round(x * 255));
  if (c.space === 'wide') return `color(srgb ${c.slice(0, 3).map((x) => +x.toFixed(6)).join(' ')}${c[3] < 1 ? ` / ${+c[3].toFixed(6)}` : ''})`;
  if (c[3] === 1) return '#' + b.map((x) => x.toString(16).padStart(2, '0')).join('');
  // Two digits when they are enough to get the same step of 255 again.
  const a = Math.round(c[3] * 255); let t = Math.round(c[3] * 100) / 100; if (Math.round(t * 255) !== a) t = Math.round(c[3] * 1000) / 1000;
  return `rgba(${b.join(', ')}, ${t})`;
};
