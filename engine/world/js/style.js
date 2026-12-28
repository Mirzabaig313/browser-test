// ---- Style, as far as it is possible without painting
//
// `style` is text that is taken apart. Values are not checked, and `margin` is not divided into its four sides. `getComputedStyle` knows
// what the elements of HTML are by themselves, the rules in `<style>`, and what is written on the element. Sizes come from `looks` when a script asks, see
// gauge.js; `box` only guesses.

const win = kin ? kin.win : (() => {
  let at = -1, size = [1280, 800];
  const v = { w0: 1280, h0: 800, scale: 1, touch: false, dark: false, still: true, media: '', language: '', plain: false,
    get w() { return v.size()[0]; }, get h() { return v.size()[1]; },
    // A telephone lays a page out as wide as `<meta name=viewport>` says, and without one as for a desktop.
    size() {
      if (!v.touch) return [v.w0, v.h0]; if (at === tally.version && document.o$ready === 'complete') return size; at = tally.version; const o = {}, m = allElements(document, (e) => is(e, 'meta') && lower(attr(e, 'name') ?? '') === 'viewport', 'meta').at(-1);
      for (const [, k, x] of (m && attr(m, 'content') || '').matchAll(/([^\s=,]+)[^=,]*=[\s=]*([^\s=,]*)/g)) o[lower(k)] = lower(x);
      const within = (x, a, b) => Math.min(Math.max(x, a), b), long = (x) => x === 'device-width' ? v.w0 : x === 'device-height' ? v.h0 : parseFloat(x) >= 0 ? within(parseFloat(x), 1, 10000) : 0;
      const k = parseFloat(o['initial-scale']), by = k >= 0 ? v.w0 / within(k, 0.25, 10) : 0, w = Math.floor(within(Math.max(long(o.width), by) || 980, 1, 10000)); return size = [w, Math.floor(long(o.height)) || Math.floor(w * v.h0 / v.w0)];
    },
    /** What the keeper says: is it another one? All numbers are checked here, too. */
    set(j) {
      if (!j) return false; const n = (x, a, b, usual) => Number.isInteger(x) && x >= a && x <= b ? x : usual, all = () => json([v.w0, v.h0, v.scale, v.touch, v.dark, v.still, v.media]), old = all();
      v.w0 = n(j.w, 200, 4096, 1280); v.h0 = n(j.h, 200, 4096, 800); v.scale = j.scale >= 1 && j.scale <= 4 ? j.scale : 1; v.touch = j.touch === true; v.dark = j.dark === true; v.still = j.still === true; at = -1; v.media = j.media ?? ''; return old !== all();
    } };
  return v;
})();
const PROPERTIES = 'accent-color align-content align-items align-self alignment-baseline all anchor-name animation animation-composition animation-delay animation-direction animation-duration animation-fill-mode animation-iteration-count animation-name animation-play-state animation-range animation-timeline animation-timing-function appearance aspect-ratio backdrop-filter backface-visibility background background-attachment background-blend-mode background-clip background-color background-image background-origin background-position background-position-x background-position-y background-repeat background-size baseline-shift block-size border border-block border-block-color border-block-end border-block-end-color border-block-end-style border-block-end-width border-block-start border-block-start-color border-block-start-style border-block-start-width border-block-style border-block-width border-bottom border-bottom-color border-bottom-left-radius border-bottom-right-radius border-bottom-style border-bottom-width border-collapse border-color border-end-end-radius border-end-start-radius border-image border-image-outset border-image-repeat border-image-slice border-image-source border-image-width border-inline border-inline-color border-inline-end border-inline-end-color border-inline-end-style border-inline-end-width border-inline-start border-inline-start-color border-inline-start-style border-inline-start-width border-inline-style border-inline-width border-left border-left-color border-left-style border-left-width border-radius border-right border-right-color border-right-style border-right-width border-spacing border-start-end-radius border-start-start-radius border-style border-top border-top-color border-top-left-radius border-top-right-radius border-top-style border-top-width border-width bottom box-decoration-break box-shadow box-sizing break-after break-before break-inside caption-side caret-color clear clip clip-path clip-rule color color-interpolation color-interpolation-filters color-scheme column-count column-fill column-gap column-rule column-rule-color column-rule-style column-rule-width column-span column-width columns contain contain-intrinsic-height contain-intrinsic-size contain-intrinsic-width container container-name container-type content content-visibility counter-increment counter-reset counter-set cursor cx cy d direction display dominant-baseline empty-cells field-sizing fill fill-opacity fill-rule filter flex flex-basis flex-direction flex-flow flex-grow flex-shrink flex-wrap float flood-color flood-opacity font font-family font-feature-settings font-kerning font-optical-sizing font-palette font-size font-size-adjust font-stretch font-style font-synthesis font-variant font-variant-caps font-variant-ligatures font-variant-numeric font-variation-settings font-weight forced-color-adjust gap grid grid-area grid-auto-columns grid-auto-flow grid-auto-rows grid-column grid-column-end grid-column-gap grid-column-start grid-gap grid-row grid-row-end grid-row-gap grid-row-start grid-template grid-template-areas grid-template-columns grid-template-rows height hyphenate-character hyphens image-orientation image-rendering inline-size inset inset-block inset-block-end inset-block-start inset-inline inset-inline-end inset-inline-start isolation justify-content justify-items justify-self left letter-spacing lighting-color line-break line-clamp line-height list-style list-style-image list-style-position list-style-type margin margin-block margin-block-end margin-block-start margin-bottom margin-inline margin-inline-end margin-inline-start margin-left margin-right margin-top marker marker-end marker-mid marker-start mask mask-clip mask-composite mask-image mask-mode mask-origin mask-position mask-repeat mask-size mask-type max-block-size max-height max-inline-size max-width min-block-size min-height min-inline-size min-width mix-blend-mode object-fit object-position offset offset-anchor offset-distance offset-path offset-position offset-rotate opacity order orphans outline outline-color outline-offset outline-style outline-width overflow overflow-anchor overflow-block overflow-clip-margin overflow-inline overflow-wrap overflow-x overflow-y overscroll-behavior overscroll-behavior-block overscroll-behavior-inline overscroll-behavior-x overscroll-behavior-y padding padding-block padding-block-end padding-block-start padding-bottom padding-inline padding-inline-end padding-inline-start padding-left padding-right padding-top page page-break-after page-break-before page-break-inside paint-order perspective perspective-origin place-content place-items place-self pointer-events position position-anchor position-area print-color-adjust quotes r resize right rotate row-gap ruby-align ruby-position rx ry scale scroll-behavior scroll-margin scroll-margin-block scroll-margin-block-end scroll-margin-block-start scroll-margin-bottom scroll-margin-inline scroll-margin-left scroll-margin-right scroll-margin-top scroll-padding scroll-padding-bottom scroll-padding-left scroll-padding-right scroll-padding-top scroll-snap-align scroll-snap-stop scroll-snap-type scroll-timeline scrollbar-color scrollbar-gutter scrollbar-width tally.shape-image-threshold tally.shape-margin tally.shape-outside tally.shape-rendering stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width tab-size table-layout text-align text-align-last text-anchor text-combine-upright text-decoration text-decoration-color text-decoration-line text-decoration-skip-ink text-decoration-style text-decoration-thickness text-emphasis text-emphasis-color text-emphasis-position text-emphasis-style text-indent text-justify text-orientation text-overflow text-rendering text-shadow text-size-adjust text-transform text-underline-offset text-underline-position text-wrap top touch-action transform transform-box transform-origin transform-style transition transition-behavior transition-delay transition-duration transition-property transition-timing-function translate unicode-bidi user-select vector-effect vertical-align view-timeline view-transition-class view-transition-name visibility white-space white-space-collapse widows width will-change word-break word-spacing word-wrap writing-mode x y z-index zoom';
let known = null;
const isProperty = (k) => (known ??= new Set(PROPERTIES.split(' '))).has(k) || (k.startsWith('-webkit-') && (known.has(k.slice(8)) || /^-webkit-(box|line-clamp|tap|text-fill|text-stroke|font-smoothing|overflow-scrolling|touch-callout|user|mask|margin|padding|perspective|transform|app)/.test(k)));
/** `-webkit-filter` is another name for `filter`. */
const plainName = (k) => { if (!k.startsWith('-webkit-') || !isProperty(k)) return k; const p = k.slice(8); return known.has(p) ? p : k; };
const dashed = new Map();
/** `backgroundColor` and `cssFloat` as they are called in CSS, or null. */
const cssName = (k) => {
  let n = dashed.get(k);
  if (n === undefined) {
    n = k === 'cssFloat' ? 'float' : k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
    if (/^(webkit|moz|ms)-/.test(n)) n = '-' + n;
    n = isProperty(n) ? plainName(n) : null;
    if (dashed.size < 3000) dashed.set(k, n);
  }
  return n;
};
/** Declarations in a text: name, value, whether important. */
const readDeclarations = (s) => {
  const out = new Map();
  let i = 0; const n = s.length;
  while (i < n) {
    let from = i, colon = -1, deep = 0, q = '';
    for (; i < n; i++) {
      const c = s[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = ''; }
      else if (c === '"' || c === "'") q = c;
      else if (c === '\\') i++;
      else if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); s = s.slice(0, i) + ' '.repeat((e < 0 ? n : e + 2) - i) + (e < 0 ? '' : s.slice(e + 2)); }
      else if (c === '(' || c === '[' || c === '{') deep++;
      else if (c === ')' || c === ']' || c === '}') deep--;
      else if (c === ':' && colon < 0) colon = i;
      else if (c === ';' && deep <= 0) break;
    }
    if (colon > 0) {
      let k = strip(s.slice(from, colon)), v = strip(s.slice(colon + 1, i)), important = false;
      const m = /\s*!\s*important$/i.exec(v); if (m) { important = true; v = v.slice(0, m.index); }
      if (!k.startsWith('--')) k = plainName(lower(k));
      if (k && !/\s/.test(k) && (v !== '' || k.startsWith('--')) && (k.startsWith('--') || isProperty(k))) { if (!(out.get(k)?.[1] && !important)) { out.delete(k); out.set(k, [v, important]); } }
    }
    i++;
  }
  return out;
};
class CSSStyleDeclaration {
  constructor() { illegal(); }
  o$map() {
    const e = this.o$el;
    if (!e) return this.o$read;
    if (this.o$read === null) this.o$read = readDeclarations(tally.policed && isShut(e) ? '' : attr(e, 'style') ?? '');
    return this.o$read;
  }
  o$write() { const m = this.o$read, e = this.o$el; if (this.o$changed) this.o$changed(); if (!e) return; const t = this.o$text(m); tally.ours = true; try { setAttr(e, 'style', t); } finally { tally.ours = false; } this.o$read = m; }
  o$text(m) { let out = ''; for (const [k, [v, i]] of m) out += `${out ? ' ' : ''}${k}: ${v}${i ? ' !important' : ''};`; return out; }
  get cssText() { return this.o$fixed ? '' : this.o$text(this.o$map()); }
  set cssText(s) { if (this.o$fixed) this.o$no(); this.o$read = readDeclarations(str(s)); this.o$write(); }
  get length() { return this.o$map().size; }
  get parentRule() { return this.o$rule ?? null; }
  item(i) { return [...this.o$map().keys()][u32(i)] ?? ''; }
  getPropertyValue(k) { need(arguments, 1, 'getPropertyValue'); k = str(k); if (!k.startsWith('--')) k = plainName(lower(k)); return this.o$fixed ? (this.o$part ? partNow(this.o$fixed, k, this.o$part) : styleNow(this.o$fixed, k)) : this.o$map().get(k)?.[0] ?? ''; }
  getPropertyPriority(k) { k = plainName(lower(str(k))); return this.o$map().get(k)?.[1] ? 'important' : ''; }
  setProperty(k, v, p = '') {
    need(arguments, 2, 'setProperty'); if (this.o$fixed) this.o$no();
    k = str(k); if (!k.startsWith('--')) k = plainName(lower(k)); v = v === null ? '' : strip(str(v)); p = p === null ? '' : str(p);
    if (!k.startsWith('--') && !isProperty(k)) return;
    if (v === '') { this.removeProperty(k); return; }
    if (p !== '' && lower(p) !== 'important') return;
    const m = this.o$map(), old = m.get(k); if (old && old[0] === v && old[1] === (p !== '')) return;
    m.set(k, [v, p !== '']); this.o$write();
  }
  removeProperty(k) { need(arguments, 1, 'removeProperty'); if (this.o$fixed) this.o$no(); k = str(k); if (!k.startsWith('--')) k = lower(k); const m = this.o$map(), old = m.get(k); if (!old) return ''; m.delete(k); this.o$write(); return old[0]; }
  o$no() { fail('NoModificationAllowedError', 'a computed style cannot be changed'); }
}
define(CSSStyleDeclaration.prototype, Symbol.iterator, { value: function* () { yield* this.o$map().keys(); }, configurable: true, writable: true });
expose(CSSStyleDeclaration);
const styleTraps = {
  get(t, k) {
    if (typeof k !== 'string' || k in t) return Reflect.get(t, k, t);
    const n = isIndex(k) ? null : cssName(k);
    if (n === null) return isIndex(k) ? t.item(+k) || undefined : undefined;
    return t.getPropertyValue(n);
  },
  set(t, k, v) {
    if (typeof k !== 'string') { t[k] = v; return true; }
    const n = k in t ? null : cssName(k);
    if (n !== null) t.setProperty(n, v); else Reflect.set(t, k, v, t);
    return true;
  },
  has(t, k) { return k in t || (typeof k === 'string' && (isIndex(k) ? +k < t.length : cssName(k) !== null)); },
  ownKeys(t) { return [...t.o$map().keys()].map((_, i) => String(i)); },
  getOwnPropertyDescriptor(t, k) { return typeof k === 'string' && isIndex(k) && +k < t.length ? { value: t.item(+k), enumerable: true, configurable: true } : undefined; },
};
const makeStyle = (e, map, fixed, part = 0) => { const t = bare(CSSStyleDeclaration); t.o$el = e; t.o$read = map; t.o$fixed = fixed; t.o$part = part; t.o$changed = null; return new Proxy(t, styleTraps); };
const styleOf = (e) => { const x = more(e); return x.style ??= makeStyle(e, null, null); };

// ---- Style sheets

class StyleSheet {
  constructor() { illegal(); }
  get type() { return 'text/css'; }
  get href() { return this.o$href ?? null; }
  get ownerNode() { return this.o$owner ?? null; }
  get parentStyleSheet() { return null; }
  get title() { return null; }
  get media() { return this.o$media ??= mediaList(''); }
  get disabled() { return !!this.o$off; }
  set disabled(v) { this.o$off = !!v; styleChanged(); }
}
class CSSStyleSheet extends StyleSheet {
  constructor(o) { return makeSheet('', null, null, o?.media); }
  get cssRules() { readFile(this); return ruleList(this); }
  get rules() { return this.cssRules; }
  get ownerRule() { return null; }
  insertRule(s, i = 0) { need(arguments, 1, 'insertRule'); readFile(this); const list = readRules(str(s), this); i = u32(i); if (list.length !== 1) fail('SyntaxError', 'this is not one rule'); if (i > this.o$rules.length) fail('IndexSizeError', 'behind the last rule'); this.o$rules.splice(i, 0, list[0]); this.o$file = null; styleChanged(); return i; }
  deleteRule(i) { need(arguments, 1, 'deleteRule'); readFile(this); i = u32(i); if (i >= this.o$rules.length) fail('IndexSizeError', 'there is no such rule'); this.o$rules.splice(i, 1); this.o$file = null; styleChanged(); }
  addRule(sel = 'undefined', s = 'undefined', i = this.o$rules.length) { this.insertRule(`${sel}{${s}}`, i); return -1; }
  removeRule(i = 0) { this.deleteRule(i); }
  replaceSync(s) { this.o$rules = readRules(str(s), this); styleChanged(); }
  replace(s) { try { this.replaceSync(s); return Promise.resolve(this); } catch (e) { return Promise.reject(e); } }
}
/** The rules of a `<link>`. Its file is fetched when a script asks for them, and the script waits. `o$file`: its address while the rules are those of the file. */
const readFile = (s) => {
  const e = s.o$owner; if (s.o$file !== undefined || !e || !is(e, 'link')) return;
  const url = e.href, cors = attr(e, 'crossorigin'); if (cors === null && /^https?:/.test(url) && native.url(url)?.[10] !== native.url(e.o$d.o$base())?.[10]) fail('SecurityError', 'the rules of a style sheet of another website cannot be read');
  s.o$file = url; const f = filesNow([{ url, cors: cors === null ? null : lower(cors) || 'anonymous', nonce: more(e).nonce ?? attr(e, 'nonce') ?? '' }], e.o$d)[0]; if (!f) return;
  const [text, set] = sheetText(f, e.o$d.o$set || 'utf-8'); s.o$base = f.url; s.o$rules = readRules(typeof text === 'string' ? text : textFrom(new Uint8Array(text), set), s);
};
class CSSRuleList { constructor() { illegal(); } get length() { return this.o$list().length; } item(i) { return this.o$list()[u32(i)] ?? null; } }
define(CSSRuleList.prototype, Symbol.iterator, { value: Array.prototype.values, configurable: true, writable: true });
const ruleList = (o) => o.o$list ??= (() => { const t = bare(CSSRuleList); t.o$list = () => o.o$rules; return new Proxy(t, listTraps); })();
class CSSRule {
  constructor() { illegal(); }
  get type() { return this.o$kind; }
  get cssText() { return this.o$text(); }
  set cssText(v) {}
  get parentStyleSheet() { return this.o$sheet; }
  get parentRule() { return this.o$parent ?? null; }
}
constants(CSSRule, { STYLE_RULE: 1, CHARSET_RULE: 2, IMPORT_RULE: 3, MEDIA_RULE: 4, FONT_FACE_RULE: 5, PAGE_RULE: 6, KEYFRAMES_RULE: 7, KEYFRAME_RULE: 8, MARGIN_RULE: 9, NAMESPACE_RULE: 10, COUNTER_STYLE_RULE: 11, SUPPORTS_RULE: 12, FONT_FEATURE_VALUES_RULE: 14 });
class CSSGroupingRule extends CSSRule {
  get cssRules() { return ruleList(this); }
  insertRule(s, i = 0) { return CSSStyleSheet.prototype.insertRule.call(this, s, i); }
  deleteRule(i) { CSSStyleSheet.prototype.deleteRule.call(this, i); }
}
class CSSStyleRule extends CSSGroupingRule {
  /** Most rules are never asked for what they say, so that is read late. */
  get o$body() { return this.o$said ??= readDeclarations(this.o$source.includes('{') ? this.o$source.replace(/[^;{}]*\{[^{}]*\}/g, '') : this.o$source); }
  get selectorText() { return this.o$sel; }
  set selectorText(v) { this.o$sel = str(v); ruleChanged(this); }
  get style() { return this.o$style ??= (() => { const s = makeStyle(null, this.o$body, null); s.o$changed = () => ruleChanged(this); return s; })(); }
  o$text() { let s = ''; for (const [k, [v, i]] of this.o$body) s += ` ${k}: ${v}${i ? ' !important' : ''};`; return `${this.o$sel} {${s} }`; }
}
class CSSConditionRule extends CSSGroupingRule { get conditionText() { return this.o$sel; } o$text() { return `@${this.o$at} ${this.o$sel} {\n${this.o$rules.map((r) => '  ' + r.cssText).join('\n')}\n}`; } }
class CSSMediaRule extends CSSConditionRule { get media() { return mediaList(this.o$sel); } }
class CSSSupportsRule extends CSSConditionRule {}
/** Rules that are only kept as they are written. */
class CSSOtherRule extends CSSRule { get name() { return this.o$sel; } get style() { return this.o$style ??= makeStyle(null, this.o$body ?? new Map(), null); } o$text() { return this.o$source; } }
class MediaList { constructor() { illegal(); } get mediaText() { return this.o$t; } set mediaText(v) { this.o$t = str(v); } get length() { return this.o$t ? this.o$t.split(',').length : 0; } item(i) { return this.o$t.split(',')[i]?.trim() ?? null; } appendMedium(s) { this.o$t += (this.o$t ? ', ' : '') + s; } deleteMedium(s) { this.o$t = this.o$t.split(',').map(strip).filter((x) => x !== s).join(', '); } toString() { return this.o$t; } }
const mediaList = (t) => { const m = bare(MediaList); m.o$t = t; return m; };
for (const C of [StyleSheet, CSSStyleSheet, CSSRuleList, CSSRule, CSSGroupingRule, CSSStyleRule, CSSConditionRule, CSSMediaRule, CSSSupportsRule, MediaList]) expose(C);
/** Rules in a text. Rust finds where they begin and end: four numbers for each, its beginning, its `{` or -1, the end of what is in it, its end. */
const readRules = (s, sheet, parent = null) => {
  if (s.includes('/*')) s = s.replace(/\/\*[^]*?(?:\*\/|$)/g, ''); const out = [], at = new Int32Array(native.rules(s));
  for (let i = 0; i < at.length; i += 4) {
    const from = at[i], open = at[i + 1], end = at[i + 3], head = strip(open < 0 ? s.slice(from, end).replace(/;$/, '') : s.slice(from, open)), body = open < 0 ? '' : s.slice(open + 1, at[i + 2]);
    if (!head || (open < 0 && head[0] !== '@')) continue;
    let r;
    if (head[0] !== '@') { r = bare(CSSStyleRule); r.o$kind = 1; r.o$sel = head; r.o$source = body; r.o$said = null; r.o$rules = []; r.o$fits = null; }
    else {
      const m = /^@([\w-]+)\s*([^]*)$/.exec(head) ?? [, '', ''], k = lower(m[1]);
      if (k === 'media' || k === 'supports' || k === 'layer' || k === 'container' || k === 'scope' || k === 'starting-style') {
        if (open < 0) { r = bare(CSSOtherRule); r.o$kind = 0; r.o$sel = strip(m[2]); r.o$source = strip(s.slice(from, end)); r.o$sheet = sheet; r.o$parent = parent; out.push(r); continue; }
        r = bare(k === 'media' ? CSSMediaRule : k === 'supports' ? CSSSupportsRule : CSSConditionRule); r.o$kind = k === 'media' ? 4 : k === 'supports' ? 12 : 0; r.o$at = k; r.o$sel = strip(m[2]); r.o$rules = readRules(body, sheet, r);
      } else { r = bare(CSSOtherRule); r.o$kind = { import: 3, 'font-face': 5, page: 6, keyframes: 7, namespace: 10 }[k] ?? 0; r.o$sel = strip(m[2]); r.o$source = strip(s.slice(from, end)); if (k === 'font-face') r.o$body = readDeclarations(body); }
    }
    r.o$sheet = sheet; r.o$parent = parent; out.push(r);
  }
  return out;
};
const makeSheet = (s, owner, href, media) => { const t = bare(CSSStyleSheet); t.o$owner = owner; t.o$href = href; t.o$media = mediaList(media === undefined || media === null ? '' : str(media.mediaText ?? media)); t.o$rules = s ? readRules(s, t) : []; return t; };
const styleChanged = () => { tally.style++; };
const ruleChanged = (r) => { if (r.o$sheet) r.o$sheet.o$file &&= null; styleChanged(); };
const sheetsOf = (root) => {
  const x = more(root);
  return x.sheets ??= (() => { const t = bare(StyleSheetList); let list, at = -1; t.o$list = () => { if (at !== tally.style) { list = allElements(root, (e) => (is(e, 'style', 'link') || (e.o$u === SVG && e.o$q === 'style')) && !!e.sheet, withTags('style', 'link')).map((e) => e.sheet); at = tally.style; } return list; }; return new Proxy(t, listTraps); })();
};
class StyleSheetList { constructor() { illegal(); } get length() { return this.o$list().length; } item(i) { return this.o$list()[u32(i)] ?? null; } }
define(StyleSheetList.prototype, Symbol.iterator, { value: Array.prototype.values, configurable: true, writable: true });
expose(StyleSheetList);

// ---- Which rule counts

/** How much a selector counts: ids, then classes, then names. */
const weightOf = (s) => {
  let a = 0, b = 0, c = 0;
  s = s.replace(/:where\([^)]*\)/g, '').replace(/:(?:not|is|has|matches)\(/g, ' ').replace(/\\./g, 'x');
  s = s.replace(/\[[^\]]*\]/g, () => { b++; return ' '; }).replace(/#[\w\u0080-\uffff-]+/g, () => { a++; return ' '; }).replace(/\.[\w\u0080-\uffff-]+/g, () => { b++; return ' '; }).replace(/::[\w-]+/g, () => { c++; return ' '; }).replace(/:[\w-]+(\([^)]*\))?/g, () => { b++; return ' '; });
  c += (s.match(/[a-zA-Z][\w-]*/g) ?? []).length;
  return a * 1000000 + b * 1000 + c;
};
/**
 * The rules of a root, for each property that somebody asks for, by what the last part of their selector wants: an id, a class or a name.
 * So only the few that can fit an element are tried. They are put together again when a sheet changes, not when the page does.
 */
let rulesAt = -1, rulesBy = new Map();
const askedBy = (part) => {
  let deep = 0, from = 0;
  for (let i = 0; i < part.length; i++) { const c = part[i]; if (c === '\\') i++; else if (c === '(' || c === '[') deep++; else if (c === ')' || c === ']') deep--; else if (!deep && (c === ' ' || c === '>' || c === '+' || c === '~' || c === '\n' || c === '\t')) from = i + 1; }
  let last = part.slice(from), old; do { old = last; last = last.replace(/\([^()]*\)|\[[^\]]*\]/g, ''); } while (last !== old);
  if (/\\[0-9a-f]/i.test(last)) return '*';
  const m = /([#.])((?:\\.|[\w\u0080-\uffff-])+)/.exec(last); if (m) return m[1] + m[2].replace(/\\(.)/g, '$1');
  const n = /^[a-z][\w-]*/i.exec(last); return n ? lower(n[0]) : '*';
};
/** What a rule asks for: selector, weight, last part. Kept with the rule, also when others come and go. */
const fitsOf = (r) => {
  if (r.o$fits?.sel === r.o$sel) return r.o$fits;
  const list = []; list.sel = r.o$sel;
  for (const part of splitCommas(r.o$sel)) { if (part.includes('::') || /:(before|after|active)\b/.test(part)) continue; try { list.push([compile(part), weightOf(part), askedBy(part)]); } catch { /* A selector that the engine does not know. */ } }
  return r.o$fits = list;
};
const rulesOf = (root) => {
  if (rulesAt !== tally.style) { rulesAt = tally.style; rulesBy = new Map(); }
  const more_ = root.o$adopted?.length ?? 0; let by = rulesBy.get(root); if (by && by.more === more_) return by;
  rulesBy.set(root, by = { more: more_, all: [], keys: new Map() }); const all = by.all;
  const go = (rules) => { for (const r of rules) { if (r.o$kind === 1) all.push(r); else if (r.o$rules && (r.o$at !== 'media' || matchesMedia(r.o$sel))) go(r.o$rules); } };
  for (const s of [...sheetsOf(root), ...(root.o$adopted ?? [])]) if (!s.o$off && (!s.o$media?.o$t || matchesMedia(s.o$media.o$t))) go(s.o$rules);
  return by;
};
/** Those of them that say something about `k`. */
const rulesFor = (root, k) => {
  const { all, keys } = rulesOf(root); let l = keys.get(k); if (l) return l;
  keys.set(k, l = new Map()); const capitals = k.startsWith('--') ? null : upper(k);
  for (let n = 0; n < all.length; n++) {
    const r = all[n];
    // Without reading it: is the name in there at all? Nearly everybody writes names in small letters.
    if (r.o$said === null && !r.o$source.includes(k) && (capitals === null || !/[A-Z][\w-]*\s*:/.test(r.o$source) || !upper(r.o$source).includes(capitals))) continue;
    const x = r.o$body.get(k); if (!x) continue;
    for (const [s, w, at] of fitsOf(r)) { const y = { s, w: w + (x[1] ? 1e12 : 0), n, v: x[0] }, b = l.get(at); if (b) b.push(y); else l.set(at, [y]); }
  }
  return l;
};
const splitCommas = (s) => { const out = []; let deep = 0, from = 0; for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '\\') i++; else if (c === '(' || c === '[') deep++; else if (c === ')' || c === ']') deep--; else if (c === ',' && !deep) { out.push(strip(s.slice(from, i))); from = i + 1; } } out.push(strip(s.slice(from))); return out; };
/** What was found, until the page or a sheet changes. */
let saidAt = -1, saidSheets = -1, said = new Map();
/** What rules and the element itself say about a property, or ''. */
const saidOf = (e, k) => {
  if (saidAt !== tally.version || saidSheets !== tally.style) { saidAt = tally.version; saidSheets = tally.style; said = new Map(); }
  let mine = said.get(e); if (!mine) said.set(e, mine = new Map());
  let v = mine.get(k); if (v === undefined) mine.set(k, v = askRules(e, k));
  return v;
};
/** The words of a class, kept: pages have few different ones. */
const classWords = new Map(), classesOf = (c) => { let l = classWords.get(c); if (!l) { if (classWords.size > 2000) classWords.clear(); classWords.set(c, l = words(c)); } return l; };
const askRules = (e, k) => {
  let best = null; const root = rootOf(e), host = root.o$host ?? e;
  const look = (l) => { if (l) for (const r of l) if ((!best || r.w > best.w || (r.w === best.w && r.n >= best.n)) && r.s.test(e, host)) best = r; };
  if (root.o$t === 9 || root.o$host) {
    const by = rulesFor(root, k);
    if (by.size) { look(by.get('*')); look(by.get(lower(e.o$q))); if (e.o$a !== null) { const id = attr(e, 'id'), c = attr(e, 'class'); if (id) look(by.get('#' + id)); if (c) for (const w of classesOf(c)) look(by.get('.' + w)); } }
    const s = e.o$x?.shadow; if (s && !best) for (const r of rulesFor(s, k).get('*') ?? []) if ((!best || r.w >= best.w) && r.s.test(e, e)) best = r;
  }
  if (e.o$a !== null && hasAttr(e, 'style')) { const own_ = styleOf(e).o$map().get(k); if (own_ && (own_[1] || !best || best.w < 1e12)) return own_[0]; }
  return best ? best.v : '';
};
/** The names without which no rule hides an element: `tag`, `#id`, `.class`, `[attribute`. `null`: a rule could hide any. */
let hidingAt = -1, hidingBy = new Map();
const hidingIn = (root) => {
  if (hidingAt !== tally.style) { hidingAt = tally.style; hidingBy = new Map(); } const more_ = root.o$adopted?.length ?? 0, had = hidingBy.get(root); if (had && had.more === more_) return had;
  const names = new Set(), h = { more: more_, names, keys: null }; let any = false;
  for (const [k, v] of [['display', 'none'], ['visibility', 'hidden']]) for (const [at, l] of rulesFor(root, k)) for (const r of l) if (r.v === v) { if (at !== '*') names.add(at); else for (const c of r.s.list) { const has = c.parts.at(-1).has; if (has) names.add('[' + has); else any = true; } }
  // The same for `read.blood`, one in a line.
  if (any) h.names = null; else if (![...names].some((k) => k.includes('\n'))) h.keys = [...names].join('\n'); hidingBy.set(root, h); return h;
};
/** False: no rule and no style of its own hides it, which is quick to say of nearly all. */
const mayHide = (e) => {
  const { names } = hidingIn(tally.shadows > 0 ? rootOf(e) : e.o$d), a = e.o$a; if (names === null || e.o$x?.shadow || names.has(lower(e.o$q))) return true; if (a === null) return false;
  for (let i = 0; i < a.length; i += 2) { const k = a[i]; if (k === 'style') return true; if (names.size === 0) continue; if (names.has('[' + (k.q ?? k))) return true; if (k === 'id') { if (names.has('#' + a[i + 1])) return true; } else if (k === 'class') for (const w of classesOf(a[i + 1])) if (names.has('.' + w)) return true; }
  return false;
};
const INHERITED = new Set('color cursor direction fill fill-opacity fill-rule font font-family font-size font-style font-variant font-weight letter-spacing line-height list-style list-style-type pointer-events quotes stroke stroke-opacity stroke-width tab-size text-align text-indent text-transform user-select visibility white-space word-break word-spacing writing-mode'.split(' '));
const INITIAL = { color: 'rgb(0, 0, 0)', fill: 'rgb(0, 0, 0)', stroke: 'none', 'stroke-width': '1px', 'fill-opacity': '1', 'stroke-opacity': '1', 'fill-rule': 'nonzero', 'background-color': 'rgba(0, 0, 0, 0)', opacity: '1', visibility: 'visible', position: 'static', float: 'none', clear: 'none', 'z-index': 'auto', overflow: 'visible', 'overflow-x': 'visible', 'overflow-y': 'visible', 'font-size': '16px', 'font-weight': '400', 'font-style': 'normal', 'font-family': 'Times', 'line-height': 'normal', 'text-align': 'start', 'text-transform': 'none', 'white-space': 'normal', direction: 'ltr', cursor: 'auto', transform: 'none', transition: 'all', 'transition-duration': '0s', 'transition-delay': '0s', 'transition-property': 'all', 'animation-name': 'none', 'animation-duration': '0s', 'animation-delay': '0s', animation: 'none', 'box-sizing': 'content-box', 'pointer-events': 'auto', 'margin-top': '0px', 'margin-right': '0px', 'margin-bottom': '0px', 'margin-left': '0px', 'padding-top': '0px', 'padding-right': '0px', 'padding-bottom': '0px', 'padding-left': '0px', 'border-top-width': '0px', 'border-right-width': '0px', 'border-bottom-width': '0px', 'border-left-width': '0px', 'border-top-style': 'none', top: 'auto', left: 'auto', right: 'auto', bottom: 'auto', 'max-width': 'none', 'max-height': 'none', 'min-width': '0px', 'min-height': '0px', 'flex-direction': 'row', 'flex-wrap': 'nowrap', 'grid-template-columns': 'none', 'background-image': 'none', filter: 'none', 'letter-spacing': 'normal', 'user-select': 'auto', content: 'normal', display: 'inline', zoom: '1' };
const INLINE = new Set('a abbr acronym audio b bdi bdo big br cite code data del dfn em font i iframe img ins kbd label map mark nobr output picture q ruby s samp slot small span strike strong sub sup time tt u var video wbr canvas embed object svg noscript'.split(' '));
const DISPLAY = { button: 'inline-block', input: 'inline-block', select: 'inline-block', textarea: 'inline-block', meter: 'inline-block', progress: 'inline-block', li: 'list-item', summary: 'block', table: 'table', tr: 'table-row', td: 'table-cell', th: 'table-cell', tbody: 'table-row-group', thead: 'table-header-group', tfoot: 'table-footer-group', caption: 'table-caption', col: 'table-column', colgroup: 'table-column-group', ruby: 'ruby', rt: 'ruby-text', slot: 'contents', option: 'block', optgroup: 'block' };
const GONE = new Set('script style template head title meta link base datalist noembed noframes param rp area source track'.split(' '));
/** `display` of an element by itself. */
const displayOf = (e) => {
  if (e.o$u !== HTML) return 'inline';
  const n = e.o$q;
  if (GONE.has(n) || (n === 'noscript' && e.o$d.o$view && !win.plain) || (n === 'dialog' && !hasAttr(e, 'open')) || (n === 'input' && lower(attr(e, 'type') ?? '') === 'hidden') || (hasAttr(e, 'popover') && !e.o$x?.popover) || (n === 'audio' && !hasAttr(e, 'controls'))) return 'none';
  if (hasAttr(e, 'hidden')) return 'none';
  return DISPLAY[n] ?? (INLINE.has(n) || n.includes('-') ? 'inline' : 'block');
};
const computed = (e, k) => {
  if (!e.o$c) return '';
  if (k === 'width' || k === 'height' || k === 'inline-size' || k === 'block-size') { if (!isShown(e)) return saidOf(e, k) || 'auto'; return box(e)[k === 'width' || k === 'inline-size' ? 0 : 1] + 'px'; }
  let v = saidOf(e, k), n = e;
  if (v === 'inherit' || (!v && (INHERITED.has(k) || k.startsWith('--')))) { do { n = n.o$p ?? n.o$host; if (n?.o$t === 11) n = n.o$host; if (n?.o$t === 1) v = saidOf(n, k); } while (n && n.o$t === 1 && (!v || v === 'inherit')); if (v === 'inherit') v = ''; }
  if (v.includes('var(')) v = v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (_, name, other) => computed(e, name) || other || '');
  if (v === 'initial' || v === 'unset' || v === 'revert') v = '';
  if (k === 'display') return v || displayOf(e);
  if (k === 'font-weight') v = { bold: '700', normal: '400' }[v] ?? v;
  if (/color$|^fill$|^stroke$/.test(k) && v) v = colorOf(v);
  if (k === 'font-family' && v) v = familiesOf(v);
  return v || (k === 'font-weight' && is(e, 'b', 'strong', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'th') ? '700' : INITIAL[k] ?? '');
};
/** Names of fonts as browsers write them back: in double quotes, except one word that is a name by itself. */
const familiesOf = (v) => (v.match(/"[^"]*"|'[^']*'|[^,"']+/g) ?? []).map((s) => s.trim()).filter(Boolean).map((s) => {
  const quoted = /^["']/.test(s), name = quoted ? s.slice(1, -1) : s.replace(/\s+/g, ' '), usual = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|inherit|initial)$/i.test(name);
  return /^-?[a-z_][\w-]*$/i.test(name) && !(quoted && usual) ? name : `"${name.replace(/"/g, '\\"')}"`;
}).join(', ');
const COLORS = { black: '0, 0, 0', white: '255, 255, 255', red: '255, 0, 0', green: '0, 128, 0', blue: '0, 0, 255', yellow: '255, 255, 0', gray: '128, 128, 128', grey: '128, 128, 128', orange: '255, 165, 0', purple: '128, 0, 128', silver: '192, 192, 192', maroon: '128, 0, 0', navy: '0, 0, 128', lime: '0, 255, 0', aqua: '0, 255, 255', teal: '0, 128, 128', pink: '255, 192, 203' };
const colorOf = (v) => {
  const low = lower(v); if (COLORS[low]) return `rgb(${COLORS[low]})`; if (low === 'transparent') return 'rgba(0, 0, 0, 0)';
  const m = /^#([0-9a-f]{3,8})$/.exec(low); if (!m) return v;
  let h = m[1]; if (h.length < 6) h = [...h].map((c) => c + c).join('');
  const n = [0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2), 16));
  return h.length === 8 ? `rgba(${n[0]}, ${n[1]}, ${n[2]}, ${Math.round(n[3] / 2.55) / 100})` : `rgb(${n[0]}, ${n[1]}, ${n[2]})`;
};
/** Is it there for a person to see, as far as attributes and rules in the page say? */
const isShown = (e) => {
  for (let n = e; n; n = n.o$p ?? n.o$host) { if (n.o$t !== 1) { if (n.o$t === 9) return true; continue; } if (n.o$p && n.o$p.o$q === 'details' && n.o$p.o$u === HTML && !hasAttr(n.o$p, 'open') && parts(n.o$p, 'summary')[0] !== n) return false; if ((saidOf(n, 'display') || displayOf(n)) === 'none' && !(n === e && n.o$q === 'body')) return false; }
  return false;
};
/**
 * Width and height as long as nobody measures (gauge.js). A guess, only good for the question whether something is there: what is hidden has none, the
 * page is as large as the window, and all others are as large as they say or one line high.
 */
const box = (e) => {
  if (!e.o$c || !e.o$d.o$view || !isShown(e)) return [0, 0];
  if (is(e, 'html', 'body')) return [win.w, win.h];
  const size = (k, usual) => { const v = /^(\d+(?:\.\d+)?)(px)?$/.exec(saidOf(e, k) || (is(e, 'img', 'canvas', 'video', 'iframe', 'svg', 'embed', 'object') && attr(e, k)) || ''); return v ? +v[1] : usual; };
  const inline = INLINE.has(e.o$q) && !is(e, 'img', 'canvas', 'video', 'iframe');
  return [size('width', inline ? Math.min(win.w, 8 * textOf(e).length) : is(e, 'canvas') ? 300 : win.w), size('height', is(e, 'canvas') ? 150 : 20)];
};
class DOMRectReadOnly {
  constructor(x = 0, y = 0, w = 0, h = 0) { this.o$x_ = +x; this.o$y_ = +y; this.o$w_ = +w; this.o$h_ = +h; }
  get x() { return this.o$x_; } get y() { return this.o$y_; } get width() { return this.o$w_; } get height() { return this.o$h_; }
  get top() { return Math.min(this.o$y_, this.o$y_ + this.o$h_); } get left() { return Math.min(this.o$x_, this.o$x_ + this.o$w_); }
  get right() { return Math.max(this.o$x_, this.o$x_ + this.o$w_); } get bottom() { return Math.max(this.o$y_, this.o$y_ + this.o$h_); }
  static fromRect(o = {}) { return new this(o.x, o.y, o.width, o.height); }
  toJSON() { const { x, y, width, height, top, right, bottom, left } = this; return { x, y, width, height, top, right, bottom, left }; }
}
class DOMRect extends DOMRectReadOnly {}
for (const [k, f] of [['x', 'o$x_'], ['y', 'o$y_'], ['width', 'o$w_'], ['height', 'o$h_']]) define(DOMRect.prototype, k, { get() { return this[f]; }, set(v) { this[f] = +v; }, configurable: true, enumerable: true });
expose(DOMRectReadOnly); expose(DOMRect);

/** An animation that is over when the script is: its last picture is what counts, and it is not kept on the element. */
class Animation extends EventTarget {
  constructor(e, frames, o) { super(); this.effect = null; this.playState = 'running'; this.currentTime = 0; this.playbackRate = 1; this.id = o?.id ?? ''; let yes; this.finished = new Promise((y) => { yes = y; }); this.ready = Promise.resolve(this); this.o$yes = yes; later(() => this.finish()); }
  finish() { if (this.playState !== 'running') return; this.playState = 'finished'; this.o$yes(this); fire(this, 'finish'); }
  cancel() { if (this.playState === 'idle') return; this.playState = 'idle'; fire(this, 'cancel'); }
  play() {} pause() {} reverse() {} commitStyles() {} persist() {} updatePlaybackRate() {}
}
handlers(Animation.prototype, ['finish', 'cancel', 'remove']);
expose(Animation);

// ---- Media queries, for the window and the screen that `win` names

/** The size of the paper while a page is packed for it, or null. */
let onPaper = null;
const matchesMedia = (s) => lower(s).split(',').some((q) => {
  q = strip(q); if (!q) return true;
  let not = false; const m = /^(not|only)\s+/.exec(q); if (m) { not = m[1] === 'not'; q = q.slice(m[0].length); }
  const [ww, wh] = onPaper ? onPaper : kin && isMeasured() ? windowSize(document) : win.size(), px = (v) => { const n = parseFloat(v); return /r?em$/.test(v) ? n * 16 : n; };
  const dots = (v) => { const n = parseFloat(v); return /dpi$/.test(v) ? n / 96 : /dpcm$/.test(v) ? n * 2.54 / 96 : n; };
  const one = (t) => {
    t = strip(t); if (/^not\s/.test(t)) return !one(t.slice(4)); if (!t.startsWith('(')) return t === 'all' || t === (win.media || (onPaper ? 'print' : 'screen'));
    t = strip(t.slice(1, -1)); if (t.startsWith('(') || t.startsWith('not ')) return all(t);
    const r = /^(?:([\d.]+\w*)\s*(<=?|>=?)\s*)?(width|height|aspect-ratio)\s*(?:(<=?|>=?|=)\s*([\d.]+\w*))?$/.exec(t);
    if (r && (r[2] || r[4])) { const v = r[3] === 'width' ? ww : r[3] === 'height' ? wh : ww / wh, c = (a, o, b) => o === '<' ? a < b : o === '<=' ? a <= b : o === '>' ? a > b : o === '>=' ? a >= b : a === b; return (!r[2] || c(px(r[1]), r[2], v)) && (!r[4] || c(v, r[4], px(r[5]))); }
    const [k, v] = t.split(':').map(strip);
    switch (k) {
      case 'min-width': return ww >= px(v); case 'max-width': return ww <= px(v); case 'width': return v === undefined || ww === px(v);
      case 'min-height': return wh >= px(v); case 'max-height': return wh <= px(v); case 'height': return v === undefined || wh === px(v);
      case 'min-aspect-ratio': case 'max-aspect-ratio': case 'aspect-ratio': { const [a, b = 1] = (v ?? '').split('/').map(parseFloat); return v === undefined || (k[1] === 'i' ? ww * b >= wh * a : k[1] === 'a' ? ww * b <= wh * a : ww * b === wh * a); }
      case 'orientation': return v === (wh >= ww ? 'portrait' : 'landscape'); case 'hover': case 'any-hover': return win.touch ? v === 'none' : v === undefined || v === 'hover'; case 'pointer': case 'any-pointer': return v === undefined || v === (win.touch ? 'coarse' : 'fine');
      case 'prefers-color-scheme': return v === (win.dark ? 'dark' : 'light'); case 'prefers-reduced-motion': return v === undefined ? win.still : v === (win.still ? 'reduce' : 'no-preference'); case 'prefers-contrast': case 'prefers-reduced-transparency': case 'prefers-reduced-data': return v === 'no-preference'; case 'forced-colors': case 'inverted-colors': return v === 'none';
      case 'color': case 'min-color': return true; case 'display-mode': return v === 'browser'; case 'scripting': return v === (win.plain ? 'none' : 'enabled'); case 'update': return v === 'fast'; case 'resolution': return dots(v) === win.scale; case 'min-resolution': case '-webkit-min-device-pixel-ratio': case 'min-device-pixel-ratio': return dots(v) <= win.scale; case 'max-resolution': case '-webkit-max-device-pixel-ratio': case 'max-device-pixel-ratio': return dots(v) >= win.scale;
    }
    return false;
  };
  const all = (t) => { const parts = []; let deep = 0, from = 0, or = false; for (let i = 0; i <= t.length; i++) { const c = t[i]; if (c === '(') deep++; else if (c === ')') deep--; else if (!deep) { const x = /^\s+(and|or)\s+/.exec(t.slice(i, i + 6)); if (x) { parts.push(t.slice(from, i)); or ||= x[1] === 'or'; i += x[0].length - 1; from = i + 1; } } } parts.push(t.slice(from)); return or ? parts.some(one) : parts.every(one); };
  const r = all(q); return not ? !r : r;
});
/** Queries that somebody may listen to: those that did, and all others for as long as somebody has them. */
const heardQueries = new Set(), someQueries = new Set();
class MediaQueryList extends EventTarget {
  constructor() { illegal(); }
  get media() { return this.o$q; }
  get matches() { return matchesMedia(this.o$q); }
  addEventListener(...a) { super.addEventListener(...a); heardQueries.add(this); }
  addListener(f) { if (f) this.addEventListener('change', f); }
  removeListener(f) { if (f) this.removeEventListener('change', f); }
}
handlers(MediaQueryList.prototype, ['change'], (m) => { if (m?.o$q !== undefined) heardQueries.add(m); return m; });
expose(MediaQueryList);
const matchMedia = function matchMedia(q) { need(arguments, 1, 'matchMedia'); const m = bare(MediaQueryList); m.o$e = null; m.o$q = strip(str(q)); m.o$was = m.matches; if (someQueries.size > 2000) for (const r of someQueries) if (!r.deref()) someQueries.delete(r); someQueries.add(new WeakRef(m)); return m; };
/** Tells the scripts of this world that the window or the screen is another one. */
const tellView = () => {
  if (win.touch) haveTouch();
  for (const m of [...someQueries].map((r) => r.deref()).filter(Boolean)) { const now = m.matches; if (now !== m.o$was) { m.o$was = now; fire(m, 'change', { matches: now, media: m.o$q }, W.MediaQueryListEvent); } }
};
const getComputedStyle = function getComputedStyle(e, pseudo) { if (!(e instanceof Element)) throw new TypeError('the first argument is no Element'); const p = pseudo ? /^::?(before|after)$|^::(marker)$/i.exec(str(pseudo)) : null; return p ? makeStyle(null, new Map(), e, p[2] ? 3 : lower(p[1]) === 'before' ? 1 : 2) : pseudo && /^::?(before|after)/.test(pseudo) ? makeStyle(null, new Map(), null) : makeStyle(null, new Map(), e); };
const CSS = {
  escape(s) { need(arguments, 1, 'escape'); s = str(s); return s.replace(/[\0-\x2c\x2e\x2f\x3a-\x40\x5b-\x5e\x60\x7b-\x7f]|^\d|^-\d|^-$/g, (c) => c === '\0' ? '\ufffd' : /[\x01-\x1f\x7f]/.test(c) || /^\d$/.test(c) ? `\\${c.charCodeAt(0).toString(16)} ` : c.length === 2 ? `-\\${c.charCodeAt(1).toString(16)} ` : '\\' + c); },
  supports(a, b) { if (b !== undefined) return a.startsWith('--') || isProperty(lower(str(a))); const m = /^\(?\s*([\w-]+)\s*:/.exec(str(a)); if (m) return m[1].startsWith('--') || isProperty(lower(m[1])); const s = /^selector\((.*)\)$/.exec(str(a)); if (s) try { compile(s[1]); return true; } catch { return false; } return false; },
};
define(CSS, Symbol.toStringTag, { value: 'CSS', configurable: true });
