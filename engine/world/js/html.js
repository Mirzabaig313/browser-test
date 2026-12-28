// ---- The elements of HTML: https://html.spec.whatwg.org/multipage/

class HTMLElement extends Element {
  constructor() { return construct(new.target); }
  get title() { return attr(this, 'title') ?? ''; } set title(v) { setAttr(this, 'title', str(v)); }
  get lang() { return attr(this, 'lang') ?? ''; } set lang(v) { setAttr(this, 'lang', str(v)); }
  get hidden() { const v = attr(this, 'hidden'); return v === null ? false : lower(v) === 'until-found' ? 'until-found' : true; }
  set hidden(v) { if (typeof v === 'string' && lower(v) === 'until-found') setAttr(this, 'hidden', 'until-found'); else if (v === false || v === null || v === '' || v === 0 || v === undefined || Number.isNaN(v)) removeAttr(this, 'hidden'); else setAttr(this, 'hidden', ''); }
  get tabIndex() { const n = toInt(attr(this, 'tabindex')); return n ?? (canFocusByItself(this) ? 0 : -1); } set tabIndex(v) { setAttr(this, 'tabindex', String(v | 0)); }
  get innerText() { return this.o$c && hasWindow(this.o$d) && isShown(this) ? shownText(this) : textOf(this); }
  set innerText(v) { replaceAll(linesOf(v === null ? '' : str(v), this.o$d), this); }
  get outerText() { return this.innerText; }
  set outerText(v) { const p = this.o$p; if (!p) fail('NoModificationAllowedError', 'this element has no parent'); let f = linesOf(v === null ? '' : str(v), this.o$d); if (!f || (f.o$t === 11 && !f.o$f)) f = makeText(this.o$d, ''); const a = this.o$v, b = this.o$n; replace(this, f, p); if (b?.o$t === 3 && b.o$v?.o$t === 3) { const t = b.o$v; replaceData(t, t.o$s.length, 0, b.o$s); remove(b); } if (a?.o$t === 3 && a.o$n?.o$t === 3) { const t = a.o$n; replaceData(a, a.o$s.length, 0, t.o$s); remove(t); } flush(); }
  get isContentEditable() { return isEditable(this); }
  get contentEditable() { const v = lower(attr(this, 'contenteditable') ?? 'inherit'); return v === '' ? 'true' : ['true', 'false', 'plaintext-only'].includes(v) ? v : 'inherit'; }
  set contentEditable(v) { v = lower(str(v)); if (v === 'inherit') removeAttr(this, 'contenteditable'); else if (['true', 'false', 'plaintext-only'].includes(v)) setAttr(this, 'contenteditable', v); else fail('SyntaxError', `"${v}" is no value for contentEditable`); }
  get draggable() { const v = lower(attr(this, 'draggable') ?? ''); return v === 'true' || (v !== 'false' && (is(this, 'img') || isLink(this))); } set draggable(v) { setAttr(this, 'draggable', v ? 'true' : 'false'); }
  get spellcheck() { for (let n = this; n?.o$t === 1; n = n.o$p) { const v = lower(attr(n, 'spellcheck') ?? '-'); if (v === 'true' || v === '') return true; if (v === 'false') return false; } return true; } set spellcheck(v) { setAttr(this, 'spellcheck', v ? 'true' : 'false'); }
  get translate() { for (let n = this; n?.o$t === 1; n = n.o$p) { const v = lower(attr(n, 'translate') ?? '-'); if (v === 'yes' || v === '') return true; if (v === 'no') return false; } return true; } set translate(v) { setAttr(this, 'translate', v ? 'yes' : 'no'); }
  get accessKeyLabel() { const k = words(attr(this, 'accesskey') ?? ''); return k.length === 1 && [...k[0]].length === 1 ? `Alt+${k[0].toUpperCase()}` : ''; }
  get offsetParent() { if (gauge !== null) { const n = sizesOf(this)[8]; return n ? nodeAt(n) : null; } if (!isShown(this) || is(this, 'body', 'html')) return null; for (let n = this.o$p; n?.o$t === 1; n = n.o$p) if (is(n, 'body', 'td', 'th', 'table')) return n; return this.o$d.body; }
  get offsetTop() { return Math.round(sizesOf(this)[1]); }
  get offsetLeft() { return Math.round(sizesOf(this)[0]); }
  get offsetWidth() { return Math.round(sizesOf(this)[2]); }
  get offsetHeight() { return Math.round(sizesOf(this)[3]); }
  click() { if ((canBeOff(this) && isOff(this)) || this.o$x?.clicking) return; const x = more(this); x.clicking = true; try { const e = new PointerEvent('click', { bubbles: true, cancelable: true, composed: true, view: G, pointerId: -1 }); dispatch(this, e); } finally { x.clicking = false; } }
  attachInternals() {
    const def = this.o$x?.def; if ((this.o$ce !== 2 && this.o$ce !== 4) || !def || def.name !== def.local) fail('NotSupportedError', 'only custom elements have internals'); if (def.noInternals || this.o$x.internals) fail('NotSupportedError', 'the internals are taken already');
    const i = bare(ElementInternals); i.o$el = this; i.o$states = null; i.o$flags = {}; i.o$said = ''; return this.o$x.internals = i;
  }
  get popover() { const v = attr(this, 'popover'); return v === null ? null : { '': 'auto', auto: 'auto', hint: 'hint' }[lower(v)] ?? 'manual'; } set popover(v) { if (v === null || v === undefined) removeAttr(this, 'popover'); else setAttr(this, 'popover', str(v)); }
  showPopover() { this.o$pop(true); }
  hidePopover() { this.o$pop(false); }
  togglePopover(o) { const force = isObject(o) ? o.force : o, x = !!this.o$x?.popover; if (force === undefined ? true : !!force !== x) this.o$pop(!x); return !!this.o$x?.popover; }
  o$pop(open) {
    if (this.popover === null) fail('NotSupportedError', 'this element is no popover'); if (!this.o$c) fail('InvalidStateError', 'this element is not in the document');
    if (!!this.o$x?.popover === open) return; const a = open ? 'closed' : 'open', b = open ? 'open' : 'closed';
    if (!fire(this, 'beforetoggle', { oldState: a, newState: b, cancelable: open }, ToggleEvent)) return;
    if (open && this.popover === 'auto') for (const e of allElements(document, (e) => e !== this && !!e.o$x?.popover && e.popover === 'auto' && !holds(e, this))) e.hidePopover();
    more(this).popover = open; touch(); later(() => fire(this, 'toggle', { oldState: a, newState: b }, ToggleEvent));
  }
}
class SVGElement extends Element { get ownerSVGElement() { for (let n = this.o$p; n?.o$t === 1; n = n.o$p) if (n.o$u === SVG && n.o$q === 'svg') return n; return null; } get viewportElement() { return this.ownerSVGElement; } get className() { const e = this; return { get baseVal() { return attr(e, 'class') ?? ''; }, set baseVal(v) { setAttr(e, 'class', str(v)); }, get animVal() { return attr(e, 'class') ?? ''; } }; } get tabIndex() { return toInt(attr(this, 'tabindex')) ?? -1; } set tabIndex(v) { setAttr(this, 'tabindex', String(v | 0)); } }
/** What `Gauge.ask` gives as a way. Its class is made with the first one, as `DOMMatrix` comes with what draws: a way that cannot be turned around throws. */
let Way = null;
const wayFor = (...a) => {
  if (Way === null) { Way = class SVGMatrix extends DOMMatrix { inverse() { if (!(this.a * this.d - this.b * this.c)) fail('InvalidStateError', 'this matrix cannot be turned around'); return super.inverse(); } }; define(Way.prototype, Symbol.toStringTag, { value: 'SVGMatrix', configurable: true }); }
  return new Way(...a);
};
const drawnWay = (what, e) => { const m = isLaid(e) ? sizeAsked(what, e) : null; return m?.length ? wayFor(m) : wayFor(); };
class SVGGraphicsElement extends SVGElement { getBBox() { const r = isLaid(this) ? sizeAsked(6, this) : null; return r?.length ? new DOMRect(...r) : new DOMRect(0, 0, 0, 0); } getCTM() { return drawnWay(8, this); } getScreenCTM() { return drawnWay(7, this); } }
class SVGSVGElement extends SVGGraphicsElement { createSVGRect() { return new DOMRect(0, 0, 0, 0); } createSVGMatrix() { return wayFor(); } createSVGPoint() { return new DOMPoint(); } getElementById(id) { return this.querySelector('#' + CSS.escape(id)); } }
class MathMLElement extends Element { get tabIndex() { return toInt(attr(this, 'tabindex')) ?? -1; } set tabIndex(v) { setAttr(this, 'tabindex', String(v | 0)); } }

/** What elements of HTML, SVG and MathML have in common. */
const common = {
  get dataset() { const e = this, x = more(e); return x.data ??= new Proxy(bare(DOMStringMap), dataTraps(e)); },
  get style() { return styleOf(this); }, set style(v) { styleOf(this).cssText = v; },
  get nonce() { return nonceOf(this); }, set nonce(v) { more(this).nonce = str(v); },
  get autofocus() { return hasAttr(this, 'autofocus'); }, set autofocus(v) { if (v) setAttr(this, 'autofocus', ''); else removeAttr(this, 'autofocus'); },
  focus() { if (canFocus(this)) moveFocus(this); },
  blur() { if (tally.focus === this) moveFocus(null); },
};
class DOMStringMap { constructor() { illegal(); } }
const dataKey = (k) => 'data-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const dataTraps = (e) => ({
  get(t, k) { return typeof k === 'string' && !/-[a-z]/.test(k) ? attr(e, dataKey(k)) ?? Reflect.get(t, k) : Reflect.get(t, k); },
  set(t, k, v) { if (typeof k !== 'string') return Reflect.set(t, k, v); if (/-[a-z]/.test(k)) fail('SyntaxError', `"${k}" cannot be in dataset`); const a = dataKey(k); if (badName(a, true)) fail('InvalidCharacterError', `"${k}" cannot be in dataset`); setAttr(e, a, str(v)); return true; },
  has(t, k) { return (typeof k === 'string' && !/-[a-z]/.test(k) && hasAttr(e, dataKey(k))) || k in t; },
  deleteProperty(t, k) { if (typeof k === 'string' && !/-[a-z]/.test(k)) removeAttr(e, dataKey(k)); return true; },
  defineProperty(t, k, d) { if (typeof k === 'string' && 'value' in d) { this.set(t, k, d.value); return true; } return Reflect.defineProperty(t, k, d); },
  ownKeys() { const out = []; for (let i = 0; i < (e.o$a?.length ?? 0); i += 2) { const k = e.o$a[i]; if (typeof k === 'string' && k.startsWith('data-') && !/[A-Z]/.test(k)) out.push(k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())); } return out; },
  getOwnPropertyDescriptor(t, k) { if (typeof k !== 'string') return undefined; const v = attr(e, dataKey(k)); return v === null ? undefined : { value: v, enumerable: true, configurable: true, writable: true }; },
});
for (const C of [HTMLElement, SVGElement, MathMLElement]) { mix(C, common); handlers(C.prototype, HANDLERS); }

// ---- Attributes as properties

const toInt = (s) => { const m = s === null ? null : /^[\t\n\f\r ]*([+-]?\d+)/.exec(s); return m ? +m[1] || 0 : null; };
const toFloat = (s) => { const m = s === null ? null : /^[\t\n\f\r ]*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(s); return m && Number.isFinite(+m[1]) ? +m[1] : null; };
/** The names of attributes that are not the name of the property in small letters. */
const OTHER = { htmlCustomElementRegistry: 'customelementregistry', className: 'class', htmlFor: 'for', httpEquiv: 'http-equiv', acceptCharset: 'accept-charset', defaultValue: 'value', defaultChecked: 'checked', defaultSelected: 'selected', defaultMuted: 'muted', vAlign: 'valign', chOff: 'charoff', ch: 'char' };
const MAX = 2147483647;
const setSize = (e, k, v) => { v = u32(v); setAttr(e, k, String(v > MAX ? 0 : v)); };
/** Old attributes for which `null` is no text. */
const EMPTY = new Set('text link vLink aLink bgColor color marginHeight marginWidth border cellPadding cellSpacing'.split(' '));
const reflect = (C, spec) => {
  for (const item of spec.trim().split(/\s+/)) {
    const [k, kind = 's', ...rest] = item.split(':'), a = OTHER[k] ?? lower(k);
    let get, set = (e, v) => setAttr(e, a, str(v));
    const [first, second] = rest.map(Number);
    const unsigned = (n) => (n >= 0 && n <= MAX ? n : null);
    switch (kind) {
      case 's': get = (e) => attr(e, a) ?? ''; if (EMPTY.has(k) && C.name !== 'HTMLHRElement' && !(k === 'bgColor' && C.name === 'HTMLMarqueeElement') && !(k === 'border' && C.name === 'HTMLTableElement')) set = (e, v) => setAttr(e, a, v === null ? '' : str(v)); break;
      case 'b': get = (e) => hasAttr(e, a); set = (e, v) => { if (v) setAttr(e, a, ''); else removeAttr(e, a); }; break;
      case 'u': get = (e) => { const v = attr(e, a); return v === null ? '' : join(v, e.o$d.o$base()) ?? v; }; break;
      case 'i': get = (e) => { const n = toInt(attr(e, a)); return n !== null && n >= -MAX - 1 && n <= MAX ? n : first || 0; }; set = (e, v) => setAttr(e, a, String(v | 0)); break;
      case 'l': get = (e) => unsigned(toInt(attr(e, a)) ?? -1) ?? -1; set = (e, v) => { v = v | 0; if (v < 0) fail('IndexSizeError', `${k} cannot be below 0`); setAttr(e, a, String(v)); }; break;
      case 'n': get = (e) => unsigned(toInt(attr(e, a)) ?? -1) ?? (first || 0); set = (e, v) => { v = u32(v); setAttr(e, a, String(v > MAX ? first || 0 : v)); }; break;
      case 'p': get = (e) => { const n = unsigned(toInt(attr(e, a)) ?? -1); return n ? n : first; }; set = (e, v) => { v = u32(v); if (v === 0 && !second) fail('IndexSizeError', `${k} cannot be 0`); setAttr(e, a, String(v === 0 || v > MAX ? first : v)); }; break;
      case 'c': get = (e) => { const n = toInt(attr(e, a)); return n === null || n < 0 ? rest[2] ? +rest[2] : 1 : Math.min(Math.max(n, first), second); }; set = (e, v) => { v = u32(v); setAttr(e, a, String(v > MAX ? +(rest[2] ?? 1) : v)); }; break;
      case 'd': get = (e) => toFloat(attr(e, a)) ?? (first || 0); set = (e, v) => { v = +v; if (!Number.isFinite(v)) throw new TypeError(`${k} is no number`); setAttr(e, a, String(v)); }; break;
      // e:what is there without the attribute:with a word that is not known:words. `~` stands for null.
      case 'e': { const words_ = rest[2].split('|'), none = rest[0] === '~' ? null : rest[0], bad = rest[1] === '~' ? null : rest[1]; get = (e) => { const v = attr(e, a); if (v === null) return none; const w = lower(v); return words_.includes(w) ? w : w === '' && words_.includes('_') ? '' : bad; }; if (none === null) set = (e, v) => { if (v === null || v === undefined) removeAttr(e, a); else setAttr(e, a, str(v)); }; break; }
      case 'q': get = (e) => attr(e, a); set = (e, v) => { if (v === null || v === undefined) removeAttr(e, a); else setAttr(e, a, str(v)); }; break;
      case 't': { const words_ = rest[0]?.split('|'); get = (e) => { const x = more(e); return (x.lists ??= {})[a] ??= tokens(e, a, words_); }; break; }
    }
    define(C.prototype, k, { get() { return get(this); }, set(v) { set(this, v); }, enumerable: true, configurable: true });
  }
};
const POLICY = 'referrerPolicy:e:::_|no-referrer|no-referrer-when-downgrade|same-origin|origin|strict-origin|origin-when-cross-origin|strict-origin-when-cross-origin|unsafe-url', CROSS = 'crossOrigin:e:~:anonymous:anonymous|use-credentials', PRIORITY = 'fetchPriority:e:auto:auto:high|low|auto', LAZY = 'loading:e:eager:eager:lazy|eager';
reflect(HTMLElement, 'accessKey dir:e:::ltr|rtl|auto inert:b autocapitalize:e::sentences:off|none|on|sentences|words|characters inputMode:e:::none|text|tel|url|email|numeric|decimal|search enterKeyHint:e:::enter|done|go|next|previous|search|send htmlCustomElementRegistry');
reflect(Element, 'role:q ' + 'ActiveDescendant Atomic AutoComplete BrailleLabel BrailleRoleDescription Busy Checked ColCount ColIndex ColIndexText ColSpan Current Description Disabled Expanded HasPopup Hidden Invalid KeyShortcuts Label Level Live Modal MultiLine MultiSelectable Orientation Placeholder PosInSet Pressed ReadOnly Relevant Required RoleDescription RowCount RowIndex RowIndexText RowSpan Selected SetSize Sort ValueMax ValueMin ValueNow ValueText'.split(' ').slice(1).map((k) => `aria${k}:q`).join(' '));
for (const d of Object.entries(Object.getOwnPropertyDescriptors(Element.prototype))) if (d[0].startsWith('aria')) { const a = 'aria-' + lower(d[0].slice(4)); define(Element.prototype, d[0], { get() { return attr(this, a); }, set(v) { if (v === null || v === undefined) removeAttr(this, a); else setAttr(this, a, str(v)); }, enumerable: true, configurable: true }); }

// `ariaLabelledByElements` and the like. An element that a script gave stands behind an empty attribute; any other text there names ids.
for (const k of 'ActiveDescendant Controls DescribedBy Details ErrorMessage FlowTo LabelledBy Owns'.split(' ')) {
  const one = k === 'ActiveDescendant', a = 'aria-' + lower(k), name = `aria${k}Element${one ? '' : 's'}`;
  const isNear = (e, x) => { for (let r = rootOf(e); r; r = r.o$host ? rootOf(r.o$host) : null) if (rootOf(x) === r) return true; return false; };
  define(Element.prototype, name, {
    get() {
      const v = attr(this, a); if (v === null) return null; const given = v === '' ? this.o$x?.named?.[k] : undefined, r = rootOf(this);
      const l = given ? given.filter((x) => isNear(this, x)) : r.o$ids || r === this.o$d ? words(v).map((id) => byId(r, id)).filter(Boolean) : [];
      return one ? l[0] ?? null : Object.freeze(l);
    },
    set(v) {
      if (v === null || v === undefined) { if (this.o$x?.named) this.o$x.named[k] = undefined; removeAttr(this, a); return; }
      v = one ? [v] : [...v]; for (const x of v) if (!(x instanceof Element)) throw new TypeError(`${name} takes elements`);
      setAttr(this, a, ''); (more(this).named ??= {})[k] = v;
    }, enumerable: true, configurable: true });
}

/** Makes the class of an element and its maker. */
const element = (name, tags, spec, members, Parent = HTMLElement) => {
  const C = { [name]: class extends Parent {} }[name];
  if (spec) reflect(C, spec);
  if (members) Object.defineProperties(C.prototype, Object.getOwnPropertyDescriptors(members));
  if (tags) { const M = elementMaker(C); for (const t of tags.split(' ')) htmlMakers.set(t, M); }
  return expose(C, name);
};
for (const C of [HTMLElement, SVGElement, SVGGraphicsElement, SVGSVGElement, MathMLElement, DOMStringMap]) expose(C);
plainMaker = elementMaker(HTMLElement); svgMaker = elementMaker(SVGElement); mathMaker = elementMaker(MathMLElement); otherMaker = elementMaker(Element);
svgMakers.set('svg', elementMaker(SVGSVGElement));
{ const M = elementMaker(SVGGraphicsElement); for (const t of 'g path rect circle ellipse line polyline polygon text tspan use image a defs switch foreignObject'.split(' ')) svgMakers.set(t, M); }
for (const t of 'abbr acronym address article aside b basefont bdi bdo big center cite code dd dfn dt em figcaption figure footer header hgroup i kbd main mark nav nobr noembed noframes noscript plaintext rb rp rt rtc ruby s samp search section small strike strong sub summary sup tt u var wbr'.split(' ')) htmlMakers.set(t, plainMaker);
unknownMaker = elementMaker(element('HTMLUnknownElement', '', ''));

// ---- Links

const LINK = {
  o$url() { const v = attr(this, 'href'); return v === null ? null : native.url(inPage(v, this.o$d.o$set), this.o$d.o$base()); },
  get href() { const v = attr(this, 'href'); return v === null ? '' : join(inPage(v, this.o$d.o$set), this.o$d.o$base()) ?? v; }, set href(v) { setAttr(this, 'href', str(v)); },
  get origin() { return this.o$url()?.[10] ?? ''; },
  toString() { return this.href; },
};
['protocol', 'username', 'password', 'host', 'hostname', 'port', 'pathname', 'search', 'hash'].forEach((k, i) => define(LINK, k, { get() { const u = this.o$url(); return u ? u[i + 1] : k === 'protocol' ? ':' : ''; }, set(v) { const u = this.o$url(); if (u) setAttr(this, 'href', native.urlSet(u[0], k, str(v))[0]); }, enumerable: true, configurable: true }));
element('HTMLAnchorElement', 'a', `target download ping rel relList:t:noreferrer|noopener|opener hreflang type ${POLICY} coords charset name rev shape`, Object.defineProperties({ get text() { return textOf(this); }, set text(v) { setText(this, str(v)); } }, Object.getOwnPropertyDescriptors(LINK)));
element('HTMLAreaElement', 'area', `alt coords shape target download ping rel relList:t:noreferrer|noopener|opener ${POLICY} noHref:b`, LINK);

// ---- Simple elements

element('HTMLHtmlElement', 'html', 'version');
element('HTMLHeadElement', 'head', '');
element('HTMLTitleElement', 'title', '', { get text() { let s = ''; for (let c = this.o$f; c; c = c.o$n) if (c.o$t === 3) s += c.o$s; return s; }, set text(v) { setText(this, str(v)); } });
element('HTMLBaseElement', 'base', 'target', { get href() { const v = attr(this, 'href') ?? ''; return join(v, this.o$d.o$url) ?? v; }, set href(v) { setAttr(this, 'href', str(v)); } });
element('HTMLMetaElement', 'meta', 'name httpEquiv content scheme media');
/** A policy that stands in the page counts from there on. Other `meta` need no object of their own: see `tellLoud`. */
W.HTMLMetaElement.prototype.o$hook = { quiet: true, in(e) { if (didLoad && e.o$d === document && lower(attr(e, 'http-equiv') ?? '') === 'refresh') later(followMeta); if (e.o$x?.policed || e.o$p?.o$q !== 'head' || lower(attr(e, 'http-equiv') ?? '') !== 'content-security-policy') return; more(e).policed = true; addRules(e.o$d, attr(e, 'content') ?? '', false, false); } };
const Body = element('HTMLBodyElement', 'body', 'text link vLink aLink bgColor background');
element('HTMLFrameSetElement', 'frameset', 'cols rows');
for (const C of [Body, W.HTMLFrameSetElement]) handlers(C.prototype, [...OF_BODY], (e) => e.o$d.o$view ? G : null);
element('HTMLHeadingElement', 'h1 h2 h3 h4 h5 h6', 'align');
element('HTMLParagraphElement', 'p', 'align');
element('HTMLDivElement', 'div', 'align');
element('HTMLSpanElement', 'span', '');
element('HTMLHRElement', 'hr', 'align color noShade:b size width');
element('HTMLBRElement', 'br', 'clear');
element('HTMLPreElement', 'pre listing xmp', 'width:i');
element('HTMLQuoteElement', 'blockquote q', 'cite:u');
element('HTMLOListElement', 'ol', 'reversed:b start:i:1 type compact:b');
element('HTMLUListElement', 'ul', 'compact:b type');
element('HTMLLIElement', 'li', 'value:i type');
element('HTMLDListElement', 'dl', 'compact:b');
element('HTMLMenuElement', 'menu', 'compact:b');
element('HTMLDirectoryElement', 'dir', 'compact:b');
element('HTMLFontElement', 'font', 'color face size');
element('HTMLMarqueeElement', 'marquee', 'bgColor direction:e:left:left:up|right|down|left behavior:e:scroll:scroll:scroll|slide|alternate height hspace:n scrollAmount:n:6 scrollDelay:n:85 trueSpeed:b vspace:n width', { start() {}, stop() {} });
element('HTMLModElement', 'ins del', 'cite:u dateTime');
element('HTMLTimeElement', 'time', 'dateTime');
element('HTMLDataElement', 'data', 'value');
element('HTMLMapElement', 'map', 'name', { get areas() { return more(this).areas ??= liveList(HTMLCollection, () => allElements(this, (e) => is(e, 'area'), 'area')); } });
element('HTMLPictureElement', 'picture', '');
element('HTMLSourceElement', 'source', 'src:u type srcset sizes media width:n height:n');
element('HTMLTrackElement', 'track', 'kind:e:subtitles:metadata:subtitles|captions|descriptions|chapters|metadata src:u srclang label default:b', { get readyState() { return 0; } });
element('HTMLEmbedElement', 'embed', 'src:u type width height align name', { getSVGDocument() { return null; } });
element('HTMLParamElement', 'param', 'name value type valueType');
element('HTMLSlotElement', 'slot', 'name', {
  assignedNodes(o) { return o?.flatten ? flat(this) : assigned(this); },
  assignedElements(o) { return this.assignedNodes(o).filter((n) => n.o$t === 1); },
  assign(...list) { for (const n of list) if (!(n instanceof Element || n instanceof Text)) throw new TypeError('only elements and texts can be given to a slot'); const mine = new Set([this]); for (const n of list) if (n.o$x?.manual) mine.add(n.o$x.manual); const was = [...new Set([...mine].map(rootOf))].flatMap((r) => slotsIn(r).filter((s) => mine.has(s))).map((s) => [s, assigned(s)]); for (const n of this.o$x?.given ?? []) more(n).manual = null; for (const n of list) { const old = more(n).manual; if (old && old !== this) old.o$x.given = old.o$x.given.filter((x) => x !== n); n.o$x.manual = this; } more(this).given = [...new Set(list)]; touch(); for (const [s, a] of was) { const b = assigned(s); if (a.length !== b.length || a.some((n, i) => n !== b[i])) signal(s); } },
});
W.HTMLSlotElement.prototype.o$hook = null;
const Template = element('HTMLTemplateElement', 'template', 'shadowRootMode:e:::open|closed shadowRootDelegatesFocus:b shadowRootClonable:b shadowRootSerializable:b shadowRootCustomElementRegistry htmlFor', { get content() { return this.o$content; } });
Template.prototype.o$hook = {
  make(e) { const f = makeFragment(inertOf(e.o$d)); f.o$owner = e; e.o$content = f; },
  adopt(e, doc) { const to = inertOf(doc), f = e.o$content; if (f.o$t === 11 && !f.o$host && f.o$d !== to) { adoptIn(f, to); f.o$d = to; } },
};

// ---- Style sheets and other files. Nothing is fetched for them: there is no picture. That they were loaded is said all the same,
// because pages wait for it.

const loaded = (e, type = 'load') => { later(() => fire(e, type)); };
element('HTMLLinkElement', 'link', `href:u rel relList:t:alternate|dns-prefetch|expect|icon|manifest|modulepreload|next|preconnect|prefetch|preload|search|stylesheet as:e:::audio|document|embed|fetch|font|image|manifest|object|report|script|sharedworker|style|track|video|worker|xslt media hreflang type integrity imageSrcset imageSizes sizes:t ${CROSS} ${POLICY} ${PRIORITY} charset rev target disabled:b blocking:t:render`, { get sheet() { return this.o$x?.sheet ?? null; } });
/** Asked once for each address, as it is told to the page. */
const mayBase = (e) => { const x = more(e), v = attr(e, 'href'); if (x.based?.[0] !== v) { const u = join(v, e.o$d.o$url); x.based = [v, !u || !refuses(e.o$d, 'base-uri', u)]; } return x.based[1]; };
const LINKED = { script: 'script-src-elem', style: 'style-src-elem', image: 'img-src', font: 'font-src', fetch: 'connect-src', audio: 'media-src', video: 'media-src', track: 'media-src', worker: 'worker-src' };
const mayLink = (e, rel) => { const kind = rel.includes('stylesheet') ? 'style-src-elem' : rel.includes('modulepreload') ? 'script-src-elem' : rel.includes('preload') ? LINKED[lower(attr(e, 'as') ?? '')] : undefined; return kind === undefined || !e.href || !refuses(e.o$d, kind, e.href, { nonce: nonceOf(e), integrity: attr(e, 'integrity') ?? '', free: true }); };
W.HTMLLinkElement.prototype.o$hook = {
  in(e) { const rel = words(lower(attr(e, 'rel') ?? '')); if (!attr(e, 'href') || (!e.o$d.o$view && !e.o$d.o$box)) return; if (tally.policed && !mayLink(e, rel)) { if (e.o$x?.sheet) { e.o$x.sheet = null; styleChanged(); } loaded(e, 'error'); return; } if (rel.includes('stylesheet')) { more(e).sheet ??= makeSheet('', e, e.href, attr(e, 'media')); styleChanged(); loaded(e); } else if (rel.includes('preload') || rel.includes('modulepreload') || rel.includes('prefetch')) { if (rel.includes('modulepreload')) preload(e.href); loaded(e); } },
  out(e) { if (e.o$x?.sheet) { e.o$x.sheet = null; styleChanged(); } },
  attr(e, k, old, v) { if (e.o$c && (k === 'href' || k === 'rel') && v !== null) W.HTMLLinkElement.prototype.o$hook.in(e); },
};
element('HTMLStyleElement', 'style', 'media type blocking:t:render', { get sheet() { return this.o$x?.sheet ?? null; }, get disabled() { return !!this.sheet?.disabled; }, set disabled(v) { if (this.sheet) this.sheet.disabled = v; } });
const STYLE = W.HTMLStyleElement.prototype.o$hook = {
  in(e) { STYLE.kids(e); later(() => fire(e, e.o$x?.refused === undefined ? 'load' : 'error')); },
  out(e) { if (e.o$x) { e.o$x.sheet = null; e.o$x.refused = undefined; } styleChanged(); },
  /** The rules are read when somebody asks for them. */
  kids(e) {
    if (!e.o$c) return; const t = attr(e, 'type'); if (t && lower(t) !== 'text/css') return;
    if (tally.policed) {
      // The parser comes twice, with the element and with its text. The page hears once of it, and never of an empty one.
      const text = textOf(e), known = e.o$x?.refused; if (known !== undefined && known === text) return;
      if (text !== '' && refusesText(e.o$d, 'style-src-elem', text, e)) { const x = more(e); x.refused = text; x.sheet = null; styleChanged(); return; }
    }
    const s = makeSheet('', e, null, attr(e, 'media')); let rules = null;
    define(s, 'o$rules', { get: () => rules ??= readRules(textOf(e), s), set: (v) => { rules = v; }, configurable: true }); s.o$raw = () => rules === null;
    more(e).sheet = s; styleChanged();
  },
};
const Img = element('HTMLImageElement', 'img', `alt src:u srcset sizes ${CROSS} useMap isMap:b ${POLICY} decoding:e:auto:auto:async|sync|auto ${LAZY} ${PRIORITY} name lowsrc:u align hspace:n vspace:n longDesc:u border`, {
  get width() { return this.o$c ? seenBox(this)[0] : toInt(attr(this, 'width')) ?? pictureNow(this)?.width ?? 0; }, set width(v) { setSize(this, 'width', v); },
  get height() { return this.o$c ? seenBox(this)[1] : toInt(attr(this, 'height')) ?? pictureNow(this)?.height ?? 0; }, set height(v) { setSize(this, 'height', v); },
  get naturalWidth() { return this.o$x?.picture?.width ?? knownSize(this)?.[0] ?? toInt(attr(this, 'width')) ?? pictureNow(this)?.width ?? 0; }, get naturalHeight() { return this.o$x?.picture?.height ?? knownSize(this)?.[1] ?? toInt(attr(this, 'height')) ?? pictureNow(this)?.height ?? 0; },
  get complete() { return !this.o$x?.loading; }, get currentSrc() { return this.src; }, get x() { return 0; }, get y() { return 0; },
  decode() { return this.o$x?.loading && this.o$x.wanted ? new Promise((f, no) => { const end = () => this.o$x.broken ? no(new DOMException('this is no picture that can be read', 'EncodingError')) : f(); this.addEventListener('load', end, { once: true }); this.addEventListener('error', end, { once: true }); }) : hasAttr(this, 'src') ? Promise.resolve() : Promise.reject(new DOMException('there is no picture', 'EncodingError')); },
});
Img.prototype.o$hook = { attr(e, k, old, v) {
  if (k === 'src' && e.o$x) Object.assign(e.o$x, { picture: null, broken: false, wanted: null });
  if (tally.policed && (k === 'src' || k === 'srcset') && v && e.src && refuses(e.o$d, 'img-src', e.src)) { more(e).loading = true; later(() => { e.o$x.loading = false; e.o$x.broken = true; fire(e, 'error'); }); return; }
  // One that is made by a script of a page with a canvas, and is in no document, is most likely to be drawn.
  if (k === 'src' && v && draws() && !e.o$c && mayDraw(e)) { more(e).loading = true; loadPicture(e, (ok) => { e.o$x.loading = false; fire(e, ok ? 'load' : 'error'); }); return; }
  if ((k === 'src' || k === 'srcset') && v && e.o$d.o$view && !e.o$x?.loading) { more(e).loading = true; later(() => { e.o$x.loading = false; fire(e, 'load'); }); } } };
element('HTMLIFrameElement', 'iframe', `src:u srcdoc name sandbox:t:allow-downloads|allow-forms|allow-modals|allow-popups|allow-same-origin|allow-scripts|allow-top-navigation allow allowFullscreen:b width height ${POLICY} ${LAZY} align scrolling frameBorder longDesc:u marginHeight marginWidth`, {
});
element('HTMLFrameElement', 'frame', 'name scrolling src:u frameBorder longDesc:u noResize:b marginHeight marginWidth');
element('HTMLObjectElement', 'object', 'data:u type name useMap width height align archive code declare:b hspace:n standby vspace:n codeBase:u codeType border', { get contentDocument() { return null; }, get contentWindow() { return null; }, getSVGDocument() { return null; }, get form() { return formOf(this); }, get willValidate() { return false; }, checkValidity() { return true; }, reportValidity() { return true; } });
const Canvas = element('HTMLCanvasElement', 'canvas', 'width:n:300 height:n:150', {
  /**
   * `owl.stage` is `Stage::object` of the crate `stage`, which draws, when it is there. Without it there is no picture: `null` says so, as
   * in a browser without this function. It keeps the context of each element and says no to a second kind.
   */
  getContext(kind, o) { need(arguments, 1, 'getContext'); kind = str(kind); return isFlatKind(kind) ? null : loadStage()?.canvas(this, kind, o) ?? null; },
  toDataURL(type, quality) { return loadStage()?.canvasData(this, type, quality) ?? 'data:,'; },
  toBlob(f, type, quality) { callable(f, 'the first argument'); if (loadStage()) owl.stage.canvasBlob(this, f, type, quality); else later(() => f(null)); },
});
// A new size empties the picture, also when it is the same as before.
Canvas.prototype.o$hook = { attr(e, k) { if (owl.stage && (k === 'width' || k === 'height')) owl.stage.resized(e); } };
for (const [name, tag] of [['HTMLVideoElement', 'video'], ['HTMLAudioElement', 'audio']]) element(name, tag, tag === 'video' ? 'width:n height:n poster:u playsInline:b' : '', tag === 'video' ? { get videoWidth() { return 0; }, get videoHeight() { return 0; } } : null, W.HTMLMediaElement ?? element('HTMLMediaElement', '', `src:u ${CROSS} preload:e:metadata:metadata:none|metadata|auto autoplay:b loop:b controls:b defaultMuted:b`, {
  // Nothing is played: the answers are those of a file that has not come.
  get currentSrc() { return this.src; }, get networkState() { return hasAttr(this, 'src') ? 3 : 0; }, get readyState() { return 0; }, get paused() { return true; }, get ended() { return false; }, get duration() { return NaN; }, get seeking() { return false; }, get error() { return null; }, get buffered() { return { length: 0 }; }, get played() { return { length: 0 }; }, get seekable() { return { length: 0 }; }, get textTracks() { return []; },
  get currentTime() { return this.o$x?.time ?? 0; }, set currentTime(v) { more(this).time = +v; }, get volume() { return this.o$x?.volume ?? 1; }, set volume(v) { more(this).volume = +v; }, get muted() { return this.o$x?.muted ?? hasAttr(this, 'muted'); }, set muted(v) { more(this).muted = !!v; }, get playbackRate() { return this.o$x?.rate ?? 1; }, set playbackRate(v) { more(this).rate = +v; }, defaultPlaybackRate: 1,
  canPlayType() { return ''; }, load() {}, pause() {}, play() { return Promise.reject(new DOMException('this engine plays nothing', 'NotSupportedError')); },
}));

// ---- Tables

const rowsIn = (e) => { const out = []; for (let n = e.o$f; n; n = n.o$n) if (n.o$t === 1 && is(n, 'tr')) out.push(n); return out; };
const parts = (e, ...names) => elementsOf(e).filter((c) => is(c, ...names)), cellsIn = (e) => parts(e, 'td', 'th');
const make = (e, name) => makeElement(e.o$d, name, HTML, null, null, false);
const Table = element('HTMLTableElement', 'table', 'align border frame rules summary width bgColor cellPadding cellSpacing', {
  get caption() { return parts(this, 'caption')[0] ?? null; }, set caption(v) { this.deleteCaption(); if (v) preInsert(v, this, this.o$f); },
  get tHead() { return parts(this, 'thead')[0] ?? null; }, set tHead(v) { if (v && !is(v, 'thead')) fail('HierarchyRequestError', 'no thead'); this.deleteTHead(); if (v) preInsert(v, this, elementsOf(this).find((c) => !is(c, 'caption', 'colgroup')) ?? null); },
  get tFoot() { return parts(this, 'tfoot')[0] ?? null; }, set tFoot(v) { if (v && !is(v, 'tfoot')) fail('HierarchyRequestError', 'no tfoot'); this.deleteTFoot(); if (v) preInsert(v, this, null); },
  get tBodies() { return more(this).bodies ??= liveList(HTMLCollection, () => parts(this, 'tbody')); },
  get rows() { return more(this).rows ??= liveList(HTMLCollection, () => [...parts(this, 'thead').flatMap(rowsIn), ...elementsOf(this).flatMap((c) => is(c, 'tr') ? [c] : is(c, 'tbody') ? rowsIn(c) : []), ...parts(this, 'tfoot').flatMap(rowsIn)]); },
  createCaption() { return this.caption ?? preInsert(make(this, 'caption'), this, this.o$f); }, deleteCaption() { this.caption?.remove(); },
  createTHead() { let h = this.tHead; if (!h) this.tHead = h = make(this, 'thead'); return h; }, deleteTHead() { this.tHead?.remove(); },
  createTFoot() { let f = this.tFoot; if (!f) preInsert(f = make(this, 'tfoot'), this, null); return f; }, deleteTFoot() { this.tFoot?.remove(); },
  createTBody() { const l = parts(this, 'tbody').at(-1); return preInsert(make(this, 'tbody'), this, l ? l.o$n : null); },
  insertRow(i = -1) { const rows = [...this.rows]; if (i < -1 || i > rows.length) fail('IndexSizeError', 'there is no such row'); const r = make(this, 'tr'); if (!rows.length) { const b = parts(this, 'tbody').at(-1) ?? this.createTBody(); preInsert(r, b, null); } else if (i === -1 || i === rows.length) preInsert(r, rows.at(-1).o$p, null); else preInsert(r, rows[i].o$p, rows[i]); return r; },
  deleteRow(i) { const rows = [...this.rows]; if (i === -1) i = rows.length - 1; if (i < 0 && !rows.length) return; if (i < 0 || i >= rows.length) fail('IndexSizeError', 'there is no such row'); rows[i].remove(); },
});
void Table;
element('HTMLTableCaptionElement', 'caption', 'align');
element('HTMLTableColElement', 'col colgroup', 'span:c:1:1000 align ch chOff vAlign width');
element('HTMLTableSectionElement', 'tbody thead tfoot', 'align ch chOff vAlign', {
  get rows() { return more(this).rows ??= liveList(HTMLCollection, rowsIn, this); },
  insertRow(i = -1) { const rows = rowsIn(this); if (i < -1 || i > rows.length) fail('IndexSizeError', 'there is no such row'); return preInsert(make(this, 'tr'), this, i === -1 ? null : rows[i] ?? null); },
  deleteRow(i) { const rows = rowsIn(this); if (i === -1) i = rows.length - 1; if (i === -1) return; if (i < 0 || i >= rows.length) fail('IndexSizeError', 'there is no such row'); rows[i].remove(); },
});
element('HTMLTableRowElement', 'tr', 'align ch chOff vAlign bgColor', {
  get rowIndex() { let t = this.o$p; if (t && is(t, 'tbody', 'thead', 'tfoot')) t = t.o$p; return t && is(t, 'table') ? [...t.rows].indexOf(this) : -1; },
  get sectionRowIndex() { return this.o$p && is(this.o$p, 'table', 'tbody', 'thead', 'tfoot') ? rowsIn(this.o$p).indexOf(this) : -1; },
  get cells() { return more(this).cells ??= liveList(HTMLCollection, cellsIn, this); },
  insertCell(i = -1) { const c = parts(this, 'td', 'th'); if (i < -1 || i > c.length) fail('IndexSizeError', 'there is no such cell'); return preInsert(make(this, 'td'), this, i === -1 ? null : c[i] ?? null); },
  deleteCell(i) { const c = parts(this, 'td', 'th'); if (i === -1) i = c.length - 1; if (i === -1) return; if (i < 0 || i >= c.length) fail('IndexSizeError', 'there is no such cell'); c[i].remove(); },
});
element('HTMLTableCellElement', 'td th', 'colSpan:c:1:1000 rowSpan:c:0:65534 headers abbr scope:e:::row|col|rowgroup|colgroup align axis height width ch chOff noWrap:b vAlign bgColor', { get cellIndex() { return this.o$p && is(this.o$p, 'tr') ? parts(this.o$p, 'td', 'th').indexOf(this) : -1; } });

// ---- What opens and closes

element('HTMLDetailsElement', 'details', 'open:b name');
W.HTMLDetailsElement.prototype.o$hook = { attr(e, k, old, v) {
  if (k !== 'open' || (old === null) === (v === null)) return; const x = more(e), a = v === null ? 'open' : 'closed', b = v === null ? 'closed' : 'open';
  if (v !== null && attr(e, 'name')) for (const o of allElements(rootOf(e), (o) => o !== e && is(o, 'details') && attr(o, 'name') === attr(e, 'name') && hasAttr(o, 'open'), 'details')) removeAttr(o, 'open');
  if (x.toggling) { x.toggling.b = b; return; } x.toggling = { a, b }; later(() => { const t = x.toggling; x.toggling = null; fire(e, 'toggle', { oldState: t.a, newState: t.b }, ToggleEvent); });
} };
element('HTMLDialogElement', 'dialog', 'open:b closedBy', {
  get returnValue() { return this.o$x?.returns ?? ''; }, set returnValue(v) { more(this).returns = str(v); },
  show() { if (hasAttr(this, 'open')) { if (this.o$x?.modal) fail('InvalidStateError', 'the dialog is open already'); return; } setAttr(this, 'open', ''); this.o$first(); },
  showModal() { if (hasAttr(this, 'open')) { if (!this.o$x?.modal) fail('InvalidStateError', 'the dialog is open already'); return; } if (!this.o$c) fail('InvalidStateError', 'the dialog is not in the document'); setAttr(this, 'open', ''); more(this).modal = true; this.o$first(); },
  o$first() { const f = allElements(this, (e) => hasAttr(e, 'autofocus') && canFocus(e))[0] ?? allElements(this, canFocus)[0]; if (f) moveFocus(f); },
  close(v) { if (!hasAttr(this, 'open')) return; removeAttr(this, 'open'); more(this).modal = false; if (v !== undefined) this.returnValue = v; if (tally.focus && holds(this, tally.focus)) moveFocus(null); later(() => fire(this, 'close')); },
  requestClose(v) { if (hasAttr(this, 'open') && fire(this, 'cancel', { cancelable: true })) this.close(v); },
});

// ---- Forms: https://html.spec.whatwg.org/multipage/forms.html

const CONTROL = 'button fieldset input object output select textarea'.split(' '), LABELED = 'button input meter output progress select textarea'.split(' ');
const isListed = (e) => is(e, ...CONTROL) || (e.o$ce === 2 && e.o$x.def.form);
const formOf = (e) => {
  const id = attr(e, 'form');
  if (id !== null && e.o$c && isListed(e)) { const r = rootOf(e), f = r.o$ids ? byId(r, id) : null; return f && is(f, 'form') ? f : null; }
  if (e.o$x?.form && e.o$x.form.o$c && e.o$c) return e.o$x.form;
  for (let n = e.o$p; n; n = n.o$p) if (n.o$t === 1 && is(n, 'form')) return n;
  return null;
};
/** Tells a custom element that is a field when it has another form, or can be used or not. */
const formNews = (e) => {
  const x = e.o$x, d = x.def, f = formOf(e), off = isOff(e); if (hasAttr(e, 'form') && e.o$c) (tally.formed ??= new Set()).add(e); else tally.formed?.delete(e);
  if (f !== (x.owner ?? null)) { x.owner = f; if (d.formAssociated) react(e, () => { d.guard(d.formAssociated, e, f); }); }
  if (off !== !!x.off) { x.off = off; if (d.formDisabled) react(e, () => { d.guard(d.formDisabled, e, off); }); }
};
/** The same for those that name their form by its id, when a form came or went or another element got the id; and for all in a fieldset. */
const formsNews = () => { if (tally.formed) for (const e of [...tally.formed]) formNews(e); };
const insideNews = (f) => { if (tally.someForms) for (const e of allElements(f, (e) => e.o$ce === 2 && e.o$x.def.form, ANY)) formNews(e); };
/** Fields of a form in the order of the document. */
/** With custom elements every name can be one of a field. */
const fieldKey = () => tally.someCustom ? ANY : withTags('button', 'fieldset', 'input', 'object', 'output', 'select', 'textarea');
const fieldsOf = (f) => allElements(rootOf(f), (e) => isListed(e) && formOf(e) === f, fieldKey());
const controlsIn = (e) => is(e, 'form') ? fieldsOf(e) : allElements(e, isListed, fieldKey());
const isOff = (e) => {
  if (is(e, 'option')) return hasAttr(e, 'disabled') || (!!e.o$p && is(e.o$p, 'optgroup') && hasAttr(e.o$p, 'disabled'));
  if (hasAttr(e, 'disabled')) return true;
  for (let n = e.o$p, was = e; n?.o$t === 1; was = n, n = n.o$p) if (is(n, 'fieldset') && hasAttr(n, 'disabled') && !(is(was, 'legend') && parts(n, 'legend')[0] === was)) return true;
  return false;
};
const labelsOf = (e) => { if (is(e, 'input') && e.type === 'hidden') return null; const x = more(e); return x.labels ??= liveList(NodeList, () => allElements(rootOf(e), (l) => is(l, 'label') && labelled(l) === e, 'label')); };
const labelled = (l) => { const id = attr(l, 'for'); if (id !== null) { const r = rootOf(l), e = r.o$ids ? byId(r, id) : null; return e && (is(e, ...LABELED) || e.o$x?.def?.form) && !(is(e, 'input') && e.type === 'hidden') ? e : null; } for (let n = after(l, l); n; n = after(n, l)) if (n.o$t === 1 && ((is(n, ...LABELED) && !(is(n, 'input') && n.type === 'hidden')) || n.o$x?.def?.form)) return n; return null; };
const field = { get form() { return formOf(this); }, get labels() { return labelsOf(this); } };
const fieldChecks = {
  get willValidate() { return willCheck(this); }, get validity() { return more(this).validity ??= (() => { const v = bare(ValidityState); v.o$el = this; return v; })(); },
  get validationMessage() { return !willCheck(this) || isFine(this) ? '' : this.o$x?.wrong || 'this field is not filled in as it should be'; },
  checkValidity() { return !willCheck(this) || isFine(this) || (fire(this, 'invalid', { cancelable: true }), false); }, reportValidity() { return this.checkValidity(); },
  setCustomValidity(s) { more(this).wrong = str(s).replace(/\r\n?/g, '\n'); },
};
const willCheck = (e) => (is(e, 'input') ? !['hidden', 'button', 'reset'].includes(e.type) && !(hasAttr(e, 'readonly') && !['checkbox', 'radio', 'range', 'color', 'submit', 'image', 'file'].includes(e.type)) : is(e, 'textarea') ? !hasAttr(e, 'readonly') : is(e, 'select') || (is(e, 'button') && e.type === 'submit') || (e.o$ce === 2 && e.o$x.def.form && !hasAttr(e, 'readonly'))) && !isOff(e) && !e.closest('datalist');
const FLAWS = ['valueMissing', 'typeMismatch', 'patternMismatch', 'tooLong', 'tooShort', 'rangeUnderflow', 'rangeOverflow', 'stepMismatch', 'badInput', 'customError'];
const flaw = (e, k) => {
  if (e.o$x?.internals) return !!e.o$x.internals.o$flags[k];
  const input = is(e, 'input'), t = input ? e.type : '', v = input || is(e, 'textarea') ? e.value : '';
  switch (k) {
    case 'customError': return !!e.o$x?.wrong;
    case 'valueMissing': if (!hasAttr(e, 'required')) return t === 'radio' && !!attr(e, 'name') && radios(e).some((r) => hasAttr(r, 'required')) && !radios(e).some(isOn); return is(e, 'select') ? !e.multiple && !chosen(e).some((o) => o.value !== '' || optionsOf(e)[0] !== o || o.o$p !== e) : t === 'checkbox' ? !isOn(e) : t === 'radio' ? !radios(e).some(isOn) : t === 'file' ? !e.files.length : is(e, 'textarea') || isTextual(e) ? v === '' && !hasAttr(e, 'readonly') : false;
    case 'typeMismatch': return v !== '' && (t === 'email' ? !(e.multiple ? v.split(',') : [v]).every((x) => /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(x)) : t === 'url' ? native.url(v) === null : false);
    case 'patternMismatch': { const p = attr(e, 'pattern'); if (p === null || v === '' || !['text', 'search', 'url', 'tel', 'email', 'password'].includes(t)) return false; try { const r = new RegExp(`^(?:${p})$`, 'v'); return !(t === 'email' && e.multiple ? v.split(',') : [v]).every((x) => r.test(x)); } catch { return false; } }
    // Only what a person typed can be too long.
    case 'tooLong': return !!e.o$x?.typed && e.maxLength >= 0 && v.length > e.maxLength; case 'tooShort': return !!e.o$x?.typed && v !== '' && e.minLength > 0 && v.length < e.minLength;
    case 'rangeUnderflow': case 'rangeOverflow': case 'stepMismatch': {
      if (!input || !NUMERIC[t] || v === '') return false; const n = NUMERIC[t].read(v); if (n === null) return false; const min = NUMERIC[t].read(attr(e, 'min') ?? '') ?? (t === 'range' ? 0 : null), max = NUMERIC[t].read(attr(e, 'max') ?? '') ?? (t === 'range' ? 100 : null);
      if (k === 'rangeUnderflow') return min !== null && n < min; if (k === 'rangeOverflow') return max !== null && n > max;
      const s = stepOf(e); if (s === null) return false; const d = Math.abs((n - (min ?? NUMERIC[t].read(attr(e, 'value') ?? '') ?? NUMERIC[t].base ?? 0)) / s); return Math.abs(d - Math.round(d)) > 1e-7;
    }
  }
  return false;
};
const isFine = (e) => !FLAWS.some((k) => flaw(e, k));
class ValidityState { constructor() { illegal(); } get valid() { return isFine(this.o$el); } }
for (const k of FLAWS) define(ValidityState.prototype, k, { get() { return flaw(this.o$el, k); }, enumerable: true, configurable: true });
expose(ValidityState);
/** The states of a custom element for `:state()`. */
class CustomStateSet {
  constructor() { illegal(); }
  get size() { return this.o$s.size; } has(v) { return this.o$s.has(str(v)); }
  add(v) { need(arguments, 1, 'add'); v = str(v); if (!this.o$s.has(v)) { this.o$s.add(v); stateChanged(this.o$el); } return this; }
  delete(v) { const was = this.o$s.delete(str(v)); if (was) stateChanged(this.o$el); return was; }
  clear() { if (this.o$s.size) { this.o$s.clear(); stateChanged(this.o$el); } }
  forEach(f, that) { callable(f, 'the argument of forEach'); this.o$s.forEach((v) => f.call(that, v, v, this)); }
  values() { return this.o$s.values(); } entries() { return this.o$s.entries(); }
}
for (const k of ['keys', Symbol.iterator]) define(CustomStateSet.prototype, k, { value: CustomStateSet.prototype.values, writable: true, configurable: true, enumerable: k === 'keys' });
class ElementInternals {
  constructor() { illegal(); }
  get shadowRoot() { const s = this.o$el.o$x.shadow; return s?.o$known ? s : null; }
  get states() { if (this.o$states === null) { const s = this.o$states = bare(CustomStateSet); s.o$el = this.o$el; s.o$s = new Set(); } return this.o$states; }
  o$form() { if (!this.o$el.o$x.def?.form) fail('NotSupportedError', 'this element does not belong to forms'); return this.o$el; }
  get form() { return formOf(this.o$form()); } get labels() { return labelsOf(this.o$form()); } get willValidate() { return willCheck(this.o$form()); }
  get validity() { return fieldGet('validity', this.o$form()); } get validationMessage() { this.o$form(); return willCheck(this.o$el) ? this.o$said : ''; }
  setFormValue(v) { need(arguments, 1, 'setFormValue'); this.o$form(); this.o$value = v instanceof FormData ? v.o$list.slice() : v === null || v === undefined || v instanceof Blob ? v : usv(v); }
  setValidity(f = {}, s, anchor) {
    const e = this.o$form(), bad = FLAWS.some((k) => f?.[k]); if (bad && !s) throw new TypeError('a message is needed');
    if (anchor !== undefined && anchor !== null) { if (!(anchor instanceof HTMLElement)) throw new TypeError('the anchor is no element'); if (anchor !== e && !holdsAcross(e, anchor)) fail('NotFoundError', 'the anchor is not inside of the element'); }
    this.o$flags = { ...f }; this.o$said = bad ? str(s).replace(/\r\n?/g, '\n') : ''; touch();
  }
  checkValidity() { return fieldChecks.checkValidity.call(this.o$form()); } reportValidity() { return this.checkValidity(); }
}
// What the element is for those who read the page aloud, and for agents, without an attribute.
for (const k of Object.keys(Object.getOwnPropertyDescriptors(Element.prototype))) if (k === 'role' || k.startsWith('aria')) define(ElementInternals.prototype, k, { get() { return this.o$aria?.[k] ?? null; }, set(v) { (this.o$aria ??= {})[k] = v === null || v === undefined ? null : k.endsWith('Elements') ? Object.freeze([...v]) : k.endsWith('Element') ? v : str(v); }, enumerable: true, configurable: true });
const stateChanged = (e) => { touch(); soiled(e.o$i); };
/** The same as text, which sheets know as an attribute with the name `:state`. */
const statesOf = (e) => { const s = e.o$x.internals?.o$states?.o$s; return s?.size ? [...s].join(' ') : ''; };
const fieldGet = (k, e) => Object.getOwnPropertyDescriptor(fieldChecks, k).get.call(e);
expose(ElementInternals); expose(CustomStateSet);

const Form = element('HTMLFormElement', 'form', 'acceptCharset autocomplete:e:on:on:on|off enctype:e:application/x-www-form-urlencoded:application/x-www-form-urlencoded:application/x-www-form-urlencoded|multipart/form-data|text/plain method:e:get:get:get|post|dialog name noValidate:b target rel relList:t:noreferrer|noopener|opener', {
  get action() { const v = attr(this, 'action'); return v ? join(v, this.o$d.o$base()) ?? v : this.o$d.o$url; }, set action(v) { setAttr(this, 'action', str(v)); },
  get encoding() { return this.enctype; }, set encoding(v) { this.enctype = v; },
  get elements() { return more(this).fields ??= liveList(HTMLFormControlsCollection, () => fieldsOf(this).filter((e) => !(is(e, 'input') && e.type === 'image'))); },
  get length() { return this.elements.length; },
  submit() { sendForm(this, null); },
  requestSubmit(b = null) { if (b !== null) { if (!(b instanceof HTMLElement) || !isSubmit(b)) throw new TypeError('this does not send a form'); if (formOf(b) !== this) fail('NotFoundError', 'this button belongs to another form'); } askSubmit(this, b); },
  reset() { if (this.o$x?.resetting) return; more(this).resetting = true; if (fire(this, 'reset', { bubbles: true, cancelable: true })) { const all = fieldsOf(this); for (const e of all) if (!(e.o$ce === 2 && e.o$x.def.form)) resetField(e); for (const e of all) if (e.o$ce === 2) { const f = e.o$x.def.formReset; if (f) react(e, () => { e.o$x.def.guard(f, e); }); } flush(); } this.o$x.resetting = false; },
  checkValidity() { return fieldsOf(this).map((e) => !willCheck(e) || isFine(e) || (fire(e, 'invalid', { cancelable: true }), false)).every(Boolean); }, reportValidity() { return this.checkValidity(); },
});
define(Form.prototype, Symbol.iterator, { value: Array.prototype.values, writable: true, configurable: true });
class RadioNodeList extends NodeList { get value() { return this.o$list().find((e) => is(e, 'input') && e.type === 'radio' && isOn(e))?.value ?? ''; } set value(v) { const r = this.o$list().find((e) => is(e, 'input') && e.type === 'radio' && e.value === str(v)); if (r) r.checked = true; } }
class HTMLFormControlsCollection extends HTMLCollection { o$pick(k) { return namedFields(this.o$list(), k); } namedItem(k) { return namedFields(this.o$list(), str(k)); } }
class HTMLOptionsCollection extends HTMLCollection {
  get length() { return this.o$list().length; } set length(n) { const l = this.o$list(), e = this.o$el; n = u32(n); if (n > 100000) return; for (let i = l.length; i < n; i++) preInsert(make(e, 'option'), e, null); for (const o of l.slice(n)) o.remove(); }
  get selectedIndex() { return this.o$el.selectedIndex; } set selectedIndex(v) { this.o$el.selectedIndex = v; }
  add(o, b) { this.o$el.add(o, b); } remove(i) { this.o$el.remove(i); }
}
expose(RadioNodeList); expose(HTMLFormControlsCollection); expose(HTMLOptionsCollection);
const namedFields = (list, k) => { if (k === '') return null; const l = list.filter((e) => attr(e, 'id') === k || attr(e, 'name') === k); if (!l.length) return null; if (l.length === 1) return l[0]; const r = bare(RadioNodeList); l.forEach((e, i) => { r[i] = e; }); define(r, 'o$get', { value: () => l }); return r; };
// `form.email` finds the field with this name. Forms are few, so each gets its own way to look.
Form.prototype.o$hook = { in() { formsNews(); }, out() { formsNews(); }, make(e) {
  // An empty object between them, so that `instanceof` still finds the class.
  setProto(e, new Proxy(Object.create(Object.getPrototypeOf(e)), {
    get(t, k, r) { if (typeof k === 'string' && !(k in t)) { if (isIndex(k)) return e.elements[k]; if (!k.startsWith('o$')) { const f = namedFields(fieldsOf(e), k); if (f) return f; } } return Reflect.get(t, k, r); },
    has(t, k) { return k in t || (typeof k === 'string' && !k.startsWith('o$') && !!namedFields(fieldsOf(e), k)); },
  }));
} };
element('HTMLLabelElement', 'label', 'htmlFor', { get control() { return labelled(this); }, get form() { const c = labelled(this); return c && isListed(c) ? formOf(c) : null; } });
element('HTMLFieldSetElement', 'fieldset', 'disabled:b name', { ...{ type: 'fieldset' }, get elements() { return more(this).fields ??= liveList(HTMLCollection, () => allElements(this, isListed, fieldKey())); } });
mix(W.HTMLFieldSetElement, { get form() { return formOf(this); } }, fieldChecks);
W.HTMLFieldSetElement.prototype.o$hook = { attr(e, k) { if (k === 'disabled') insideNews(e); }, kids(e) { insideNews(e); } };
element('HTMLLegendElement', 'legend', 'align', { get form() { return this.o$p && is(this.o$p, 'fieldset') ? formOf(this.o$p) : null; } });
element('HTMLDataListElement', 'datalist', '', { get options() { return more(this).options ??= liveList(HTMLCollection, () => allElements(this, (e) => is(e, 'option'), 'option')); } });
element('HTMLButtonElement', 'button', 'disabled:b formEnctype:e::application/x-www-form-urlencoded:application/x-www-form-urlencoded|multipart/form-data|text/plain formMethod:e::get:get|post|dialog formNoValidate:b formTarget name type:e:submit:submit:submit|reset|button value', { get formAction() { const v = attr(this, 'formaction'); return v ? join(v, this.o$d.o$base()) ?? v : this.o$d.o$url; }, set formAction(v) { setAttr(this, 'formaction', str(v)); } });
element('HTMLOutputElement', 'output', 'htmlFor:t name', { ...{ type: 'output' }, get value() { return textOf(this); }, set value(v) { const x = more(this); x.usual ??= textOf(this); setText(this, str(v)); }, get defaultValue() { return this.o$x?.usual ?? textOf(this); }, set defaultValue(v) { const x = more(this); if (x.usual === undefined) setText(this, str(v)); else x.usual = str(v); } });
element('HTMLProgressElement', 'progress', '', { get value() { return Math.min(Math.max(toFloat(attr(this, 'value')) ?? 0, 0), this.max); }, set value(v) { setAttr(this, 'value', String(+v)); }, get max() { const m = toFloat(attr(this, 'max')); return m > 0 ? m : 1; }, set max(v) { if (+v > 0) setAttr(this, 'max', String(+v)); }, get position() { return hasAttr(this, 'value') ? this.value / this.max : -1; }, get labels() { return labelsOf(this); } });
element('HTMLMeterElement', 'meter', '', { get labels() { return labelsOf(this); } });
{ const m = (k, f) => define(W.HTMLMeterElement.prototype, k, { get() { return f(this, toFloat(attr(this, k))); }, set(v) { setAttr(this, k, String(+v)); }, enumerable: true, configurable: true }); const c = (v, a, b) => Math.min(Math.max(v, a), b); m('min', (e, v) => v ?? 0); m('max', (e, v) => Math.max(v ?? 1, e.min)); m('value', (e, v) => c(v ?? 0, e.min, e.max)); m('low', (e, v) => c(v ?? e.min, e.min, e.max)); m('high', (e, v) => c(v ?? e.max, e.low, e.max)); m('optimum', (e, v) => c(v ?? (e.min + e.max) / 2, e.min, e.max)); }

// ---- Fields

const TYPES = new Set('hidden text search tel url email password date month week time datetime-local number range color checkbox radio file submit image reset button'.split(' '));
const TEXTUAL = new Set('text search tel url email password'.split(' '));
const isTextual = (e) => TEXTUAL.has(e.type) || ['date', 'month', 'week', 'time', 'datetime-local', 'number'].includes(e.type);
/** `value` is the text of the field; `default` and `on` that of the attribute; `file` a made up name. */
const modeOf = (t) => t === 'hidden' || t === 'submit' || t === 'image' || t === 'reset' || t === 'button' ? 'default' : t === 'checkbox' || t === 'radio' ? 'on' : t === 'file' ? 'file' : 'value';
const DAY = 86400000;
const dateOf = (s) => { const m = /^(\d{4,})-(\d\d)-(\d\d)$/.exec(s); if (!m || +m[1] < 1) return null; const d = new RealDate(0); d.setUTCFullYear(+m[1], +m[2] - 1, +m[3]); return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d.getTime() : null; };
const timeOf = (s) => { const m = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.(\d{1,3}))?)?$/.exec(s); return m ? +m[1] * 3600000 + +m[2] * 60000 + +(m[3] ?? 0) * 1000 + +(m[4] ?? '0').padEnd(3, '0') : null; };
const iso = (n) => new RealDate(n).toISOString();
const timeText = (n) => { n = ((n % DAY) + DAY) % DAY; const s = iso(n).slice(11, 23); return s.endsWith(':00.000') ? s.slice(0, 5) : s.endsWith('.000') ? s.slice(0, 8) : s.replace(/0+$/, ''); };
const weekStart = (y) => { const d = RealDate.UTC(y, 0, 4), w = new RealDate(d).getUTCDay() || 7; return d - (w - 1) * DAY; };
const NUMERIC = {
  number: { read: (s) => /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) && Number.isFinite(+s) ? +s : null, write: String, step: 1, unit: 1 }, range: { read: (s) => NUMERIC.number.read(s), write: String, step: 1, unit: 1 },
  date: { read: dateOf, write: (n) => iso(n).slice(0, 10), step: 1, unit: DAY, date: true }, time: { read: timeOf, write: timeText, step: 60, unit: 1000, date: true },
  'datetime-local': { read: (s) => { const m = /^(.+)[T ](.+)$/.exec(s); if (!m) return null; const d = dateOf(m[1]), t = timeOf(m[2]); return d === null || t === null ? null : d + t; }, write: (n) => `${iso(n).slice(0, 10)}T${timeText(n)}`, step: 60, unit: 1000 },
  month: { read: (s) => { const m = /^(\d{4,})-(0[1-9]|1[0-2])$/.exec(s); return m && +m[1] > 0 ? (+m[1] - 1970) * 12 + +m[2] - 1 : null; }, write: (n) => `${String(1970 + Math.floor(n / 12)).padStart(4, '0')}-${String(((n % 12) + 12) % 12 + 1).padStart(2, '0')}`, step: 1, unit: 1, date: true },
  week: { read: (s) => { const m = /^(\d{4,})-W(\d\d)$/.exec(s); if (!m || +m[1] < 1 || +m[2] < 1 || +m[2] > 53) return null; const n = weekStart(+m[1]) + (+m[2] - 1) * 7 * DAY; return n < weekStart(+m[1] + 1) ? n : null; }, write: (n) => { const d = new RealDate(n); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); const y = d.getUTCFullYear(); return `${y}-W${String(Math.floor((n - weekStart(y)) / (7 * DAY)) + 1).padStart(2, '0')}`; }, step: 1, unit: 7 * DAY, base: -259200000, date: true },
};
const stepOf = (e) => { const s = attr(e, 'step'), t = NUMERIC[e.type]; if (s !== null && lower(s) === 'any') return null; const n = toFloat(s); return (n !== null && n > 0 ? n : t.step) * t.unit; };
/** A value as the kind of field takes it. */
const clean = (e, t, v) => {
  switch (t) {
    case 'text': case 'search': case 'tel': case 'password': return v.replace(/[\r\n]/g, '');
    case 'url': return strip(v.replace(/[\r\n]/g, '')); case 'email': return hasAttr(e, 'multiple') ? v.split(',').map(strip).join(',') : strip(v.replace(/[\r\n]/g, ''));
    case 'number': return NUMERIC.number.read(v) === null ? '' : v; case 'date': case 'time': case 'month': case 'week': return NUMERIC[t].read(v) === null ? '' : v;
    case 'datetime-local': { const n = NUMERIC[t].read(v); return n === null ? '' : NUMERIC[t].write(n); } case 'color': return /^#[0-9a-fA-F]{6}$/.test(v) ? lower(v) : colorText(v);
    case 'range': { const min = toFloat(attr(e, 'min')) ?? 0, max = toFloat(attr(e, 'max')) ?? 100, s = stepOf(e); let n = NUMERIC.number.read(v) ?? (max < min ? min : min + (max - min) / 2); if (n > max) n = max; if (n < min) n = min; if (s !== null) { n = min + Math.round((n - min) / s) * s; if (n > max) n -= s; n = +n.toPrecision(12); } return String(n); }
  }
  return v;
};
const colorText = (v) => { const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(colorOf(strip(v))); return m ? '#' + m.slice(1).map((n) => (+n).toString(16).padStart(2, '0')).join('') : '#000000'; };
const isOn = (e) => e.o$x?.on ?? hasAttr(e, 'checked');
const setOn = (e, v) => { more(e).on = v; touch(); if (v && e.type === 'radio') for (const r of radios(e)) if (r !== e) more(r).on = false; };
const radios = (e) => { const n = attr(e, 'name'), f = formOf(e); return n ? allElements(rootOf(e), (r) => is(r, 'input') && r.type === 'radio' && attr(r, 'name') === n && formOf(r) === f, 'input') : [e]; };
/** Selecting text in a field. Fields that are no text have none. */
const typing = {
  get selectionStart() { return hasSelection(this) ? Math.min(this.o$x?.from ?? this.value.length, this.value.length) : null; }, set selectionStart(v) { mustSelect(this); v = u32(v); this.setSelectionRange(v, Math.max(v, this.selectionEnd)); },
  get selectionEnd() { return hasSelection(this) ? Math.min(this.o$x?.to ?? this.value.length, this.value.length) : null; }, set selectionEnd(v) { mustSelect(this); this.setSelectionRange(this.selectionStart, u32(v)); },
  get selectionDirection() { return hasSelection(this) ? this.o$x?.way ?? 'none' : null; }, set selectionDirection(v) { mustSelect(this); this.setSelectionRange(this.selectionStart, this.selectionEnd, v); },
  setSelectionRange(a, b, way) { mustSelect(this); const n = this.value.length, x = more(this); b = Math.min(u32(b), n); a = Math.min(u32(a), b); x.from = a; x.to = b; x.way = way === 'forward' || way === 'backward' ? way : 'none'; later(() => fire(this, 'select', { bubbles: true })); },
  setRangeText(s, a, b, how = 'preserve') { mustSelect(this); s = str(s); const v = this.value; let from = this.selectionStart, to = this.selectionEnd; if (a === undefined) { a = from; b = to; } a = Math.min(u32(a), v.length); b = Math.min(u32(b), v.length); if (a > b) fail('IndexSizeError', 'the beginning is behind the end'); this.value = v.slice(0, a) + s + v.slice(b); const d = s.length - (b - a); if (how === 'select') { from = a; to = a + s.length; } else if (how === 'start') from = to = a; else if (how === 'end') from = to = a + s.length; else { from = from > b ? from + d : from > a ? a : from; to = to > b ? to + d : to > a ? a + s.length : to; } this.setSelectionRange(from, to); },
  select() { if (hasSelection(this)) { const x = more(this); x.from = 0; x.to = this.value.length; later(() => fire(this, 'select', { bubbles: true })); } },
};
const hasSelection = (e) => is(e, 'textarea') || ['text', 'search', 'tel', 'url', 'password'].includes(e.type), mustSelect = (e) => { if (!hasSelection(e)) fail('InvalidStateError', 'this field has no text to be selected'); };
const Input = element('HTMLInputElement', 'input', 'accept alt autocomplete defaultChecked:b dirName disabled:b formEnctype:e::application/x-www-form-urlencoded:application/x-www-form-urlencoded|multipart/form-data|text/plain formMethod:e::get:get|post|dialog formNoValidate:b formTarget max maxLength:l min minLength:l multiple:b name pattern placeholder readOnly:b required:b size:p:20 src:u step defaultValue align useMap capture', {
  get type() { const t = lower(attr(this, 'type') ?? 'text'); return TYPES.has(t) ? t : 'text'; }, set type(v) { setAttr(this, 'type', str(v)); },
  get formAction() { const v = attr(this, 'formaction'); return v ? join(v, this.o$d.o$base()) ?? v : this.o$d.o$url; }, set formAction(v) { setAttr(this, 'formaction', str(v)); },
  get value() { const x = this.o$x; if (x !== null && x.dirty) return x.value; const t = this.type, v = attr(this, 'value'); switch (modeOf(t)) { case 'default': return v ?? ''; case 'on': return v ?? 'on'; case 'file': return this.files.length ? 'C:\\fakepath\\' + this.files[0].name : ''; } return clean(this, t, v ?? ''); },
  set value(v) { v = v === null ? '' : str(v); const t = this.type; switch (modeOf(t)) { case 'default': case 'on': setAttr(this, 'value', v); return; case 'file': if (v !== '') fail('InvalidStateError', 'a script cannot choose a file'); more(this).files = null; return; } const x = more(this), old = this.value; x.value = clean(this, t, v); x.dirty = true; x.typed = false; touch(); if (x.value !== old) x.from = x.to = x.value.length; },
  get checked() { return isOn(this); }, set checked(v) { setOn(this, !!v); },
  get indeterminate() { return !!this.o$x?.half; }, set indeterminate(v) { more(this).half = !!v; },
  get files() { if (this.type !== 'file') return null; const x = more(this); return x.files ??= fileList([]); }, set files(v) { if (v && this.type === 'file') more(this).files = v; },
  get list() { const id = attr(this, 'list'), r = rootOf(this), e = id && r.o$ids ? byId(r, id) : null; return e && is(e, 'datalist') ? e : null; },
  get width() { return toInt(attr(this, 'width')) ?? 0; }, set width(v) { setSize(this, 'width', v); }, get height() { return toInt(attr(this, 'height')) ?? 0; }, set height(v) { setSize(this, 'height', v); },
  get valueAsNumber() { const t = NUMERIC[this.type]; return t ? t.read(this.value) ?? NaN : NaN; }, set valueAsNumber(v) { const t = NUMERIC[this.type]; if (!t) fail('InvalidStateError', 'this field is no number'); v = +v; if (Math.abs(v) === Infinity) throw new TypeError('no number'); this.value = Number.isNaN(v) ? '' : t.write(v); },
  get valueAsDate() { const t = NUMERIC[this.type]; if (!t?.date) return null; const n = t.read(this.value); return n === null ? null : new RealDate(this.type === 'month' ? RealDate.UTC(1970 + Math.floor(n / 12), ((n % 12) + 12) % 12) : n); }, set valueAsDate(d) { const t = NUMERIC[this.type]; if (!t?.date) fail('InvalidStateError', 'this field is no date'); if (d === null) { this.value = ''; return; } if (!(d instanceof RealDate)) throw new TypeError('no Date'); const n = d.getTime(); this.value = Number.isNaN(n) ? '' : t.write(this.type === 'month' ? (d.getUTCFullYear() - 1970) * 12 + d.getUTCMonth() : this.type === 'time' ? ((n % DAY) + DAY) % DAY : n); },
  stepUp(n = 1) { stepBy(this, n | 0); }, stepDown(n = 1) { stepBy(this, -(n | 0)); },
  showPicker() {},
});
const stepBy = (e, n) => { const t = NUMERIC[e.type], s = t && stepOf(e); if (!s) fail('InvalidStateError', 'this field has no steps'); const min = t.read(attr(e, 'min') ?? ''), max = t.read(attr(e, 'max') ?? ''), base = min ?? t.read(attr(e, 'value') ?? '') ?? t.base ?? 0; if (min !== null && max !== null && min > max) return; let v = t.read(e.value) ?? 0; const was = v, off = (v - base) / s; if (Math.abs(off - Math.round(off)) > 1e-7) v = base + (n > 0 ? Math.floor(off) : Math.ceil(off)) * s; v += n * s; if (min !== null && v < min) v = min; if (max !== null && v > max) v = base + Math.floor((max - base) / s) * s; if ((n > 0 && v < was) || (n < 0 && v > was)) return; e.value = t.write(+v.toPrecision(15)); };
Input.prototype.o$hook = {
  attr(e, k, old, v) {
    if (k === 'type' && e.o$x) { const a = modeOf(TYPES.has(lower(old ?? '')) ? lower(old) : 'text'), t = e.type, b = modeOf(t), x = e.o$x; if (a === 'value' && b !== 'value' && b !== 'file' && x.dirty && x.value !== '') { const s = x.value; x.dirty = false; setAttr(e, 'value', s); } else if (a !== 'value' && b === 'value') { x.dirty = false; } if (b === 'file') x.dirty = false; if (x.dirty && b === 'value') x.value = clean(e, t, x.value); }
    else if (k === 'checked' && e.type === 'radio' && v !== null && e.o$x?.on === undefined) setOnQuiet(e);
    else if ((k === 'min' || k === 'max' || k === 'step') && e.o$x?.dirty) e.o$x.value = clean(e, e.type, e.o$x.value);
  },
  copy(a, b) { const x = a.o$x; if (!x) return; const y = more(b); y.value = x.value; y.dirty = x.dirty; y.on = x.on; y.half = x.half; y.files = x.files; },
};
const setOnQuiet = (e) => { for (const r of radios(e)) if (r !== e && (r.o$x?.on ?? hasAttr(r, 'checked'))) more(r).on = false; };
element('HTMLTextAreaElement', 'textarea', 'autocomplete cols:p:20:1 dirName disabled:b maxLength:l minLength:l name placeholder readOnly:b required:b rows:p:2:1 wrap', {
  ...{ type: 'textarea' }, get defaultValue() { let s = ''; for (let c = this.o$f; c; c = c.o$n) if (c.o$t === 3) s += c.o$s; return s; }, set defaultValue(v) { setText(this, str(v)); },
  get value() { return (this.o$x?.dirty ? this.o$x.value : this.defaultValue).replace(/\r\n?/g, '\n'); }, set value(v) { const x = more(this), old = this.value; x.value = v === null ? '' : str(v); x.dirty = true; x.typed = false; touch(); if (this.value !== old) x.from = x.to = this.value.length; },
  get textLength() { return this.value.length; },
});
W.HTMLTextAreaElement.prototype.o$hook = { copy(a, b) { if (a.o$x?.dirty) { more(b).value = a.o$x.value; b.o$x.dirty = true; } } };
const optionsOf = (s) => { const out = []; for (let n = s.o$f; n; n = n.o$n) if (n.o$t === 1) { if (is(n, 'option')) out.push(n); else if (is(n, 'optgroup')) for (const c of elementsOf(n)) if (is(c, 'option')) out.push(c); else; else if (is(n, 'div', 'button', 'datalist')) out.push(...allElements(n, (o) => is(o, 'option'))); } return out; };
const selectOf = (o) => { let p = o.o$p; if (p && is(p, 'optgroup')) p = p.o$p; while (p && is(p, 'div')) p = p.o$p; return p && is(p, 'select') ? p : null; };
/** The options that are chosen. A choice of one always has one. */
const chosen = (s) => {
  const all = optionsOf(s), on = all.filter((o) => o.o$x?.on ?? hasAttr(o, 'selected'));
  if (hasAttr(s, 'multiple')) return on;
  if (on.length) return [on.length > 1 ? on.find((o) => o === s.o$x?.last) ?? on.at(-1) : on[0]];
  if (s.o$x?.none || s.size > 1) return [];
  const first = all.find((o) => !isOff(o)); return first ? [first] : [];
};
const isChosen = (o) => { const s = selectOf(o); return s ? chosen(s).includes(o) : o.o$x?.on ?? hasAttr(o, 'selected'); };
const choose = (o, v) => { const s = selectOf(o); more(o).on = v; touch(); if (s) { more(s).none = false; if (v && !hasAttr(s, 'multiple')) { s.o$x.last = o; for (const x of optionsOf(s)) if (x !== o) more(x).on = false; } } };
const Select = element('HTMLSelectElement', 'select', 'autocomplete disabled:b multiple:b name required:b size:n', {
  get type() { return hasAttr(this, 'multiple') ? 'select-multiple' : 'select-one'; },
  get options() { const x = more(this); if (!x.options) { const t = x.options = liveList(HTMLOptionsCollection, () => optionsOf(this)); t.o$el = this; t.o$put = (i, o) => { const l = optionsOf(this); if (o === null || o === undefined) { l[i]?.remove(); return; } if (!(o instanceof HTMLElement && is(o, 'option'))) throw new TypeError('no option'); while (optionsOf(this).length < i) preInsert(make(this, 'option'), this, null); if (l[i]) replace(l[i], o, l[i].o$p); else preInsert(o, this, null); }; } return x.options; },
  get length() { return optionsOf(this).length; }, set length(n) { this.options.length = n; },
  item(i) { return optionsOf(this)[u32(i)] ?? null; }, namedItem(k) { return this.options.namedItem(k); },
  add(o, b = null) { if (!(o instanceof HTMLElement) || !is(o, 'option', 'optgroup')) throw new TypeError('no option'); if (holds(o, this)) fail('HierarchyRequestError', 'the option holds the choice'); const at = typeof b === 'object' ? b : optionsOf(this)[b] ?? null; if (at && !holds(this, at)) fail('NotFoundError', 'this is no part of the choice'); if (at !== o) preInsert(o, at ? at.o$p : this, at); },
  remove(i) { if (!arguments.length) { childNode.remove.call(this); return; } optionsOf(this)[i | 0]?.remove(); },
  get selectedOptions() { return more(this).picked ??= liveList(HTMLCollection, () => chosen(this)); },
  get selectedIndex() { const o = chosen(this)[0]; return o ? optionsOf(this).indexOf(o) : -1; }, set selectedIndex(v) { const l = optionsOf(this); for (const o of l) more(o).on = false; more(this).none = true; const o = l[v | 0]; if (o) choose(o, true); touch(); },
  get value() { return chosen(this)[0]?.value ?? ''; }, set value(v) { v = str(v); const l = optionsOf(this); for (const o of l) more(o).on = false; more(this).none = true; const o = l.find((o) => o.value === v); if (o) choose(o, true); touch(); },
  showPicker() {},
});
define(Select.prototype, Symbol.iterator, { value: function () { return optionsOf(this)[Symbol.iterator](); }, writable: true, configurable: true });
for (let i = 0; i < 200; i++) define(Select.prototype, i, { get() { return optionsOf(this)[i]; }, set(v) { this.options[i] = v; }, configurable: true });
element('HTMLOptGroupElement', 'optgroup', 'disabled:b label');
element('HTMLOptionElement', 'option', 'disabled:b defaultSelected:b', {
  get text() { let s = ''; for (let n = after(this, this); n;) { if (n.o$t === 1 && n.o$q === 'script') { n = past(n, this); continue; } if (n.o$t === 3) s += n.o$s; n = after(n, this); } return strip(s.replace(/[\t\n\f\r ]+/g, ' ')); }, set text(v) { setText(this, str(v)); },
  get value() { return attr(this, 'value') ?? this.text; }, set value(v) { setAttr(this, 'value', str(v)); },
  get label() { return attr(this, 'label') || this.text; }, set label(v) { setAttr(this, 'label', str(v)); },
  get selected() { return isChosen(this); }, set selected(v) { choose(this, !!v); },
  get index() { const s = selectOf(this); return s ? optionsOf(s).indexOf(this) : 0; }, get form() { const s = selectOf(this); return s ? formOf(s) : null; },
});
W.HTMLOptionElement.prototype.o$hook = { attr(e, k, old, v) { if (k === 'selected' && (old === null) !== (v === null)) { const s = selectOf(e); if (s && !hasAttr(s, 'multiple') && v !== null) { more(s).last = e; } } }, copy(a, b) { if (a.o$x?.on !== undefined) more(b).on = a.o$x.on; } };
mix(Input, field, fieldChecks, typing); mix(W.HTMLTextAreaElement, field, fieldChecks, typing);
mix(Select, field, fieldChecks); mix(W.HTMLButtonElement, field, fieldChecks); mix(W.HTMLOutputElement, field, fieldChecks); mix(W.HTMLObjectElement, { setCustomValidity: fieldChecks.setCustomValidity });
const resetField = (e) => {
  const x = more(e);
  if (is(e, 'input')) { x.dirty = false; x.on = undefined; x.files = null; x.half = false; } else if (is(e, 'textarea')) x.dirty = false;
  else if (is(e, 'select')) { x.none = false; x.last = null; for (const o of optionsOf(e)) more(o).on = undefined; } else if (is(e, 'output')) { if (x.usual !== undefined) { setText(e, x.usual); x.usual = undefined; } }
  touch();
};
const isSubmit = (e) => (is(e, 'button') && e.type === 'submit') || (is(e, 'input') && (e.type === 'submit' || e.type === 'image'));
const isFirstSubmit = (e) => { const f = formOf(e); return !!f && fieldsOf(f).find(isSubmit) === e; };
/** What a form sends: https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#constructing-the-form-data-set */
const entriesOf = (f, button, set = 'UTF-8') => {
  if (f.o$x?.listing) return null; more(f).listing = true;
  const out = [];
  for (const e of fieldsOf(f)) {
    if (isOff(e) || e.closest('datalist') || is(e, 'object', 'output', 'fieldset') || (is(e, 'button') && e !== button)) continue;
    const t = is(e, 'input') ? e.type : '', name = attr(e, 'name') ?? '';
    if (((t === 'submit' || t === 'reset' || t === 'button' || t === 'image') && e !== button) || ((t === 'checkbox' || t === 'radio') && !isOn(e))) continue;
    if (t === 'image') { const p = name ? name + '.' : ''; out.push([p + 'x', '0'], [p + 'y', '0']); continue; }
    if (e.o$x?.internals) { const v = e.o$x.internals.o$value; if (Array.isArray(v)) out.push(...v); else if (v !== null && v !== undefined && name) out.push([name, v instanceof Blob ? v : str(v)]); continue; }
    if (name === '') continue;
    if (is(e, 'select')) for (const o of chosen(e)) { if (!isOff(o)) out.push([name, o.value]); }
    else if (t === 'file') { if (e.files.length) for (const x of e.files) out.push([name, x]); else out.push([name, new File([], '', { type: 'application/octet-stream' })]); }
    else if (t === 'hidden' && lower(name) === '_charset_') out.push([name, set]);
    else out.push([name, e.value]);
    if (attr(e, 'dirname') && (is(e, 'textarea') || TEXTUAL.has(t) || t === 'hidden')) out.push([attr(e, 'dirname'), dirOf(e)]);
  }
  f.o$x.listing = false;
  const d = new FormData(); d.o$list = out.map(([k, v]) => [usv(k), typeof v === 'string' ? usv(v) : v]);
  fire(f, 'formdata', { bubbles: true, formData: d }, FormDataEvent);
  return d;
};
const askSubmit = (f, b) => {
  if (!f.o$c || f.o$x?.sending) return;
  const x = more(f); x.sending = true;
  try {
    const free = hasAttr(f, 'novalidate') || (b && hasAttr(b, 'formnovalidate'));
    if (!free && !f.checkValidity()) { const e = fieldsOf(f).find((e) => willCheck(e) && !isFine(e)); if (e && canFocus(e)) moveFocus(e); owl.note?.(`the form was not sent: ${e ? attr(e, 'name') ?? e.o$q : 'a field'} is not filled in as it should be`); return; }
    if (!fire(f, 'submit', { bubbles: true, cancelable: true, submitter: b }, SubmitEvent)) return;
  } finally { x.sending = false; }
  sendForm(f, b);
};
/** The encoding of what a form sends: the first in `accept-charset` that is known, or that of the document. */
const formSet = (f) => { let s = ''; for (const k of words(attr(f, 'accept-charset') ?? '')) if ((s = native.encoding(k))) break; s = setName(s || lower(f.o$d.o$set)); return /^(UTF-16|replacement)/.test(s) ? 'UTF-8' : s; };
/** Letters that the encoding does not have go as `&#N;`. */
const formCode = (s, set) => {
  if (set === 'UTF-8') return escapeQuery(s); let out = '';
  for (const x of new Uint8Array(native.encodeAs(s, set))) out += x === 32 ? '+' : (x >= 48 && x <= 57) || (x >= 65 && x <= 90) || (x >= 97 && x <= 122) || x === 42 || x === 45 || x === 46 || x === 95 ? String.fromCharCode(x) : '%' + (x < 16 ? '0' : '') + x.toString(16).toUpperCase();
  return out;
};
const sendForm = (f, b) => {
  if (!f.o$c || !hasWindow(f.o$d)) return;
  const from = (k, plain) => b && hasAttr(b, 'form' + k) ? b['form' + plain] : f[plain[0].toLowerCase() + plain.slice(1)];
  const method = from('method', 'Method') || 'get', kind = from('enctype', 'Enctype') || 'application/x-www-form-urlencoded', action = from('action', 'Action');
  if (method === 'dialog') { const d = f.closest('dialog'); if (d && hasAttr(d, 'open')) d.close(b ? attr(b, 'value') ?? undefined : undefined); return; }
  const set = formSet(f), data = entriesOf(f, b, set); if (!data) return;
  const u = native.url(action, f.o$d.o$base()); if (!u) return;
  const text = data.o$list.map(([k, v]) => [k.replace(/\r\n?|\n/g, '\r\n'), (typeof v === 'string' ? v : v.name).replace(/\r\n?|\n/g, '\r\n')]);
  const go = (url, post) => { if (tally.policed && refuses(f.o$d, 'form-action', url)) return; leadTo(f.o$d, b && hasAttr(b, 'formtarget') ? attr(b, 'formtarget') : attr(f, 'target'), url, post); }, query = () => text.map(([k, v]) => formCode(k, set) + '=' + formCode(v, set)).join('&');
  if (/^javascript:/.test(u[0])) { go(u[0]); return; }
  if (method === 'get') { go(native.urlSet(u[0], 'search', query())[0]); return; }
  let body, type = kind;
  if (kind === 'multipart/form-data') { const m = multipart(data, set); body = m.body; type = `multipart/form-data; boundary=${m.mark}`; } else body = kind === 'text/plain' ? native.encodeAs(text.map(([k, v]) => `${k}=${v}\r\n`).join(''), set) : native.encode(query());
  go(u[0], { kind: type, body });
};

// ---- What a click does by itself

const doing = (e) => {
  if (e.o$u !== HTML) return e.o$u === SVG && e.o$q === 'a' && (hasAttr(e, 'href') || findAttrNS(e, XLINK, 'href') >= 0) ? DEEDS.a : null;
  switch (e.o$q) {
    case 'a': case 'area': return hasAttr(e, 'href') ? DEEDS.a : null;
    case 'input': return DEEDS.input; case 'button': return DEEDS.button; case 'label': return DEEDS.label;
    case 'summary': return e.o$p && is(e.o$p, 'details') && parts(e.o$p, 'summary')[0] === e ? DEEDS.summary : null;
  }
  return null;
};
const press = (e) => {
  if (isOff(e)) return; const f = formOf(e), t = e.type;
  if (t === 'submit' || t === 'image') { if (f) askSubmit(f, e); } else if (t === 'reset') f?.reset();
  if (is(e, 'button')) { const id = attr(e, 'popovertarget') ?? attr(e, 'commandfor'), to = id && byId(e.o$d, id); if (to) { const how = lower(attr(e, 'popovertargetaction') ?? attr(e, 'command') ?? 'toggle'); if (how === 'show-modal') to.showModal?.(); else if (how === 'close') to.close?.(); else if (how.startsWith('show')) { if (!to.o$x?.popover) to.showPopover?.(); } else if (how.startsWith('hide')) { if (to.o$x?.popover) to.hidePopover?.(); } else if (how.startsWith('toggle')) to.togglePopover?.(); } }
};
const DEEDS = {
  a: { act(e, event) { const beside = event.metaKey || event.shiftKey || event.ctrlKey; if (!hasWindow(e.o$d)) return; const h = attr(e, 'href') ?? e.o$a[findAttrNS(e, XLINK, 'href') + 1], u = join(h, e.o$d.o$base()); if (u) leadTo(e.o$d, beside ? '_blank' : attr(e, 'target'), u, undefined, undefined, true); } },
  button: { act: press },
  input: {
    before(e) { if (e.type === 'checkbox') { const was = { on: e.o$x?.on, half: e.indeterminate }; setOn(e, !isOn(e)); e.indeterminate = false; return was; } if (e.type === 'radio') { const was = { radio: radios(e).find(isOn) ?? null, on: isOn(e) }; setOn(e, true); return was; } return null; },
    undo(e, was) { if (e.type === 'checkbox') { more(e).on = was.on; e.indeterminate = was.half; } else if (e.type === 'radio') { if (was.radio) setOn(was.radio, true); else more(e).on = false; } touch(); },
    act(e, event, was) { if (e.type === 'checkbox' || e.type === 'radio') { if (e.o$c && !(e.type === 'radio' && was.on)) { fire(e, 'input', { bubbles: true, composed: true }); fire(e, 'change', { bubbles: true }); } } else press(e); },
  },
  label: { act(e, event) { const c = labelled(e); if (!c || (event.o$first instanceof Node && holds(c, event.o$first))) return; for (let n = event.o$target; n && n !== e; n = n.o$p) if (n === c || (n.o$t === 1 && n !== e && (is(n, ...LABELED) || isLink(n)))) return; if (!isOff(c)) { if (canFocus(c)) moveFocus(c); c.click(); } } },
  summary: { act(e) { const d = e.o$p; if (hasAttr(d, 'open')) removeAttr(d, 'open'); else setAttr(d, 'open', ''); } },
};

// ---- Who has the keys

const canFocusByItself = (e) => is(e, 'button', 'select', 'textarea', 'iframe', 'summary') || (is(e, 'input') && e.type !== 'hidden') || isLink(e);
const canFocus = (e) => e.o$c && hasWindow(e.o$d) && !(canBeOff(e) && isOff(e)) && (canFocusByItself(e) || toInt(attr(e, 'tabindex')) !== null || (e.o$u === HTML && hasAttr(e, 'contenteditable') && isEditable(e))) && isShown(e);
const isEditable = (e) => { for (let n = e; n?.o$t === 1; n = n.o$p) { const v = attr(n, 'contenteditable'); if (v !== null) { if (lower(v) === 'false') return false; if (['', 'true', 'plaintext-only'].includes(lower(v))) return true; } } return e.o$d.o$design === 'on'; };
const windowFor = (d) => d.o$box ? d.o$box.view : kin ? clan.main.W : W;
/** `d`: the document that has the focus when no element of it has. */
const moveFocus = (e, d = e ? docOf(e) : null) => {
  const old = tally.focus, from = tally.focusIn ?? (kin ? clan.main.doc : document); d ??= old ? docOf(old) : from; const other = d !== from; if (old === e && !other) return; tally.focusIn = d;
  if (old) { blurred(old); tally.focus = null; touch(); const relatedTarget = other ? null : e; fire(old, 'blur', { relatedTarget, composed: true }, FocusEvent); if (old.o$c) fire(old, 'focusout', { relatedTarget, bubbles: true, composed: true }, FocusEvent); if (tally.focus) return; }
  if (other) { const a = windowFor(from), b = windowFor(d); if (a) fire(a, 'blur', {}, FocusEvent); if (b) fire(b, 'focus', {}, FocusEvent); if (tally.focus) return; }
  tally.focus = e; touch();
  if (e) { const relatedTarget = other ? null : old; more(e).before = is(e, 'input', 'textarea') ? e.value : null; fire(e, 'focus', { relatedTarget, composed: true }, FocusEvent); if (tally.focus === e) fire(e, 'focusin', { relatedTarget, bubbles: true, composed: true }, FocusEvent); }
};
const blurred = (e) => { if (e.o$x?.typing) { e.o$x.typing = false; fire(e, 'change', { bubbles: true }); } };

// ---- Text as a person sees it: https://html.spec.whatwg.org/multipage/dom.html#the-innertext-idl-attribute

const linesOf = (s, doc) => { const p = s.split(/\r\n?|\n/); if (p.length === 1) return s === '' ? null : makeText(doc, s); const f = makeFragment(doc); p.forEach((t, i) => { if (i) link(makeElement(doc, 'br', HTML, null, null, false), f, null); if (t) link(makeText(doc, t), f, null); }); return f; };
/** How white space is kept: 1 all of it, 2 only the ends of lines. */
const wayOf_ = (v) => (v === 'pre-line' || v === 'preserve-breaks' ? 2 : /^(pre|break)/.test(v) ? 1 : 0);
const shownText = (top) => {
  // Texts, and numbers for how many ends of a line have to be here.
  const out = [];
  const go = (e, pre, form) => {
    for (let n = (e.o$x?.shadow ?? e).o$f; n; n = n.o$n) one(n, pre, form);
  };
  const one = (n, pre, form) => {
    if (n.o$t === 3 || n.o$t === 4) { let t = n.o$s; if (form === 'uppercase') t = t.toUpperCase(); else if (form === 'lowercase') t = t.toLowerCase(); else if (form === 'capitalize') t = t.replace(/(^|[^\p{L}\p{N}'\u2019])(\p{L})/gu, (_, a, c) => a + c.toUpperCase()); if (t) out.push([t, pre]); return; }
    if (n.o$t !== 1) return;
    if (n.o$q === 'slot' && rootOf(n).o$host) { for (const c of flat(n)) one(c, pre, form); return; }
    const d = saidOf(n, 'display') || displayOf(n);
    if (d === 'none' || saidOf(n, 'visibility') === 'hidden') return;
    if (n.o$q === 'br') { out.push(0); return; }
    if (is(n, 'textarea', 'input', 'select', 'img', 'video', 'audio', 'iframe', 'canvas', 'object')) { if (is(n, 'select')) for (const o of optionsOf(n)) out.push(1, [o.text, 0], 1); return; }
    const white = saidOf(n, 'white-space'), p = white ? wayOf_(white) : is(n, 'pre', 'listing', 'xmp', 'plaintext') ? 1 : pre, f = saidOf(n, 'text-transform') || form;
    const block = !(d.startsWith('inline') || d === 'contents' || d.startsWith('ruby') || d.startsWith('table-c') || d === 'table-row');
    if (n.o$q === 'p' && block) out.push(2); else if (block || d === 'table-caption') out.push(1);
    if (n.o$q === 'details' && !hasAttr(n, 'open')) { const s = parts(n, 'summary')[0]; if (s) one(s, p, f); } else go(n, p, f);
    if (d === 'table-cell') { let m = n.o$n; while (m && !(m.o$t === 1 && is(m, 'td', 'th'))) m = m.o$n; if (m) out.push(['\t', 1]); }
    if (d === 'table-row') { let m = after(n, n.closest('table')); m = past(n, n.closest('table') ?? top); while (m && !(m.o$t === 1 && is(m, 'tr'))) m = after(m, n.closest('table') ?? top); if (m) out.push(0); }
    if (n.o$q === 'p' && block) out.push(2); else if (block || d === 'table-caption') out.push(1);
  };
  // What stands around counts, too.
  const from = (k) => { for (let n = top; n; n = n.o$p ?? n.o$host) if (n.o$t === 1) { const v = saidOf(n, k); if (v) return v; if (k === 'white-space' && is(n, 'pre', 'listing', 'xmp', 'textarea')) return 'pre'; } return ''; };
  go(top, wayOf_(from('white-space')), from('text-transform'));
  // `soft`: the last space goes away before the end of a line.
  let s = '', breaks = 0, begun = false, soft = false; const hard = () => { if (soft) { s = s.slice(0, -1); soft = false; } };
  for (const x of out) {
    if (x === 0) { hard(); s += '\n'.repeat(begun ? breaks : 0) + '\n'; breaks = 0; begun = true; continue; }
    if (typeof x === 'number') { breaks = Math.max(breaks, x); continue; }
    let [t, pre] = x; t = pre === 1 ? t.replace(/\r\n?/g, '\n') : pre === 2 ? t.replace(/\r\n?/g, '\n').replace(/[\t ]*\n[\t ]*/g, '\n').replace(/[\t ]+/g, ' ') : t.replace(/[\t\n\f\r ]+/g, ' ');
    if (pre !== 1 && t[0] === ' ' && (breaks || soft || s === '' || s.endsWith('\n'))) t = t.slice(1); if (t === '') continue;
    if (breaks) { hard(); if (begun) s += '\n'.repeat(breaks); breaks = 0; } if (t[0] === '\n') hard();
    s += t; begun = true; soft = pre !== 1 && t.endsWith(' ');
  }
  hard(); return s;
};

/** Forms, pictures and frames are also names on the document and the window: `document.login`. */
const NAMED_TAGS = withTags('embed', 'form', 'iframe', 'img', 'object');
/** The names under which the document has this element, the id first. */
const namesOf_ = (e) => { if (e.o$u !== HTML) return []; const n = attr(e, 'name') || null, id = attr(e, 'id') || null, q = e.o$q; if (q === 'img' && n === null) return []; return (q === 'object' || q === 'img' ? [id, n] : [n]).filter((k) => k !== null); };
const namedIn = (d, k) => {
  const has = (e) => is(e, 'embed', 'form', 'iframe', 'img', 'object') && namesOf_(e).includes(k), l = allElements(d, has, NAMED_TAGS); if (l.length > 1) return collection(d, `named ${k}`, has, NAMED_TAGS);
  const b = l[0]?.o$q === 'iframe' ? boxOf(l[0]) : null; return b ? viewOf(b) : l[0];
};
const nameGetters = new WeakSet();
const putName = (d, k) => { if (k in d || k.startsWith('o$')) return; const get = () => namedIn(d, k); nameGetters.add(get); define(d, k, { get, set(v) { define(d, k, { value: v, writable: true, enumerable: true, configurable: true }); }, configurable: true }); };
const dropName = (d, k) => { if (k && nameGetters.has(Object.getOwnPropertyDescriptor(d, k)?.get) && namedIn(d, k) === undefined) delete d[k]; };
const NAMED = {
  in(e) {
    const d = e.o$d, k = attr(e, 'name'); if (k && d.o$view) { namesGiven.add(k); nameThe(k); } for (const k of namesOf_(e)) putName(d, k);
  },
  out(e, d = e.o$d) { for (const k of [attr(e, 'id'), attr(e, 'name')]) dropName(d, k); },
  attr(e, k, old) { if (e.o$c && (k === 'name' || k === 'id')) { NAMED.in(e); dropName(e.o$d, old); NAMED.out(e); } },
};
for (const C of [Form, Img, W.HTMLObjectElement, W.HTMLEmbedElement]) { const old = C.prototype.o$hook; C.prototype.o$hook = { ...old, in(e) { NAMED.in(e); old?.in?.(e); }, out(e, d) { NAMED.out(e, d); old?.out?.(e, d); }, attr(e, k, was, v) { NAMED.attr(e, k, was); old?.attr?.(e, k, was, v); } }; }

// ---- Short ways to make elements

for (const [name, C, f] of [['Image', Img, (w, h) => { const e = document.createElement('img'); if (w !== undefined) e.width = w; if (h !== undefined) e.height = h; return e; }], ['Audio', W.HTMLAudioElement, (src) => { const e = document.createElement('audio'); setAttr(e, 'preload', 'auto'); if (src !== undefined) e.src = src; return e; }],
  ['Option', W.HTMLOptionElement, (text = '', value, def = false, on = false) => { const e = document.createElement('option'); if (text !== '') setText(e, str(text)); if (value !== undefined) e.value = value; if (def) setAttr(e, 'selected', ''); more(e).on = !!on; return e; }]]) {
  const F = { [name]: function (...a) { if (!new.target) throw new TypeError(`${name} needs new`); return f(...a); } }[name];
  F.prototype = C.prototype; define(W, name, { value: F, writable: true, configurable: true });
}

// The mouse cannot be caught here, as there is none. Pages hear it the way a browser says no.
define(Element.prototype, 'requestPointerLock', { value: function requestPointerLock() { later(() => fire(document, 'pointerlockerror', { bubbles: true })); return Promise.reject(new DOMException('the mouse cannot be caught here', 'NotAllowedError')); }, writable: true, enumerable: true, configurable: true });
define(Document.prototype, 'exitPointerLock', { value: function exitPointerLock() {}, writable: true, enumerable: true, configurable: true });
