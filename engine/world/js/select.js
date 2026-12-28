// ---- Selectors: https://drafts.csswg.org/selectors-4/
//
// A selector becomes a list of tests once and is kept by its text. An element is looked at from right to left.

const compiledSelectors = new Map();
const compile = (text) => {
  let s = compiledSelectors.get(text);
  if (!s) {
    s = new Selector(text);
    if (compiledSelectors.size > 1000) compiledSelectors.clear();
    compiledSelectors.set(text, s);
  }
  return s;
};
const matches = (e, text) => compile(text).test(e, e);
const select = (text, top, first) => {
  const s = compile(text);
  if (s.id !== null && top.o$t === 9 && !top.o$quirks) { if (first) return byId(top, s.id); return native.tId(numberOf(top), s.id, true).map(nodeAt); }
  // Pages ask the same again and again before they change anything.
  if (answersAt !== tally.version) { answersAt = tally.version; answers.clear(); }
  const kept = s.plain ? answers.get(s)?.get(top) : undefined;
  if (kept !== undefined && (first || kept.all)) return first ? kept[0] ?? null : kept.slice();
  const out = [], list = s.list, scope = top.o$t === 1 ? top : top.o$t === 11 && top.o$host ? top.o$host : top.o$t === 9 ? top.documentElement : null;
  // Blood names those that can fit. Of a page with old rules it does not know enough: there capitals in ids and classes do not matter.
  const quirks = docOf(top).o$quirks, t = numberOf(top), key = quirks ? s.wide : s.key, exact = s.exact && !quirks;
  walk: for (let from = 0, most = first ? 4 : 4000000; ; most = 4000000) {
    const l = native.tFind(t, key, most, from);
    for (let j = 0; j < l.length; j++) {
      // One that no script has had yet is known to Blood as it is: it need not be tested again.
      const sure = exact && objects[l[j]] === undefined, n = nodeAt(l[j]);
      if (sure && (list[0].name === null || n.o$q === list[0].name)) { out.push(n); if (first) break walk; continue; }
      for (let i = 0; i < list.length; i++) {
        const c = list[i]; if (c.name !== null && n.o$q !== c.name) continue;
        if (c.element === null && matchComplex(c, c.parts.length - 1, n, scope)) { out.push(n); if (first) break walk; break; }
      }
    }
    if (l.length < most) break; from = l[l.length - 1];
  }
  if (s.plain) { out.all = !first; let m = answers.get(s); if (!m) answers.set(s, m = new Map()); m.set(top, out); }
  return first ? out[0] ?? null : out.slice();
};
/** What was found since the last change, for selectors that only look at the tree: selector -> where -> elements. */
const answers = new Map(); let answersAt = -1;

const NAME = /^(?:--|-?(?:[A-Za-z_\u0080-\uffff]|\\[^\n]))(?:[\w\u0080-\uffff-]|\\(?:[0-9A-Fa-f]{1,6}[ \t\n\r\f]?|[^\n]))*/;
const unescape_ = (s) => s.includes('\\') ? s.replace(/\\(?:([0-9A-Fa-f]{1,6})(?:\r\n|[ \t\n\r\f])?|(\n)|([^]))/g, (_, h, nl, c) => { if (h) { const n = parseInt(h, 16); return n === 0 || n > 0x10ffff || (n >= 0xd800 && n < 0xe000) ? '\ufffd' : String.fromCodePoint(n); } return nl ? '' : c; }) : s;
/** Attributes whose values HTML compares without looking at capitals. */
const LOOSE = new Set('accept accept-charset align alink axis bgcolor charset checked clear codetype color compact declare defer dir direction disabled enctype face frame hreflang http-equiv lang language link media method multiple nohref noresize noshade nowrap readonly rel rev rules scope scrolling selected shape target text type valign valuetype vlink'.split(' '));
const SPACE = ' \t\n\r\f';

class Selector {
  constructor(text) {
    this.s = text.replace(/\/\*[^]*?\*\//g, ''); this.i = 0; this.id = null; this.plain = true;
    this.list = this.many(false);
    if (this.i < this.s.length) this.bad();
    if (this.list.length === 1 && this.list[0].parts.length === 1 && this.list[0].parts[0].onlyId) this.id = this.list[0].parts[0].onlyId;
    this.s = '';
    const keyOf = (c, quirks) => { const p = c.parts.at(-1), k = quirks ? [p.name ?? '', '', '', '', p.has ?? '', p.is ?? ''] : [p.name ?? '', '', p.id ?? '', p.cls ?? '', p.has ?? '', p.is ?? '']; return k.every(isPlainKey) ? k.join('\x01') : ANY; };
    // Only a name, an id and a class: all that `tFind` looks at.
    const p = this.list.length === 1 && this.list[0].parts.length === 1 && !this.list[0].element ? this.list[0].parts[0] : null;
    this.exact = p !== null && p.tests.length > 0 && p.tests.length === (p.name !== null) + (p.id !== null) + (p.cls !== null) + (p.is !== null) && keyOf(this.list[0], false) !== ANY;
    this.key = this.list.map((c) => keyOf(c, false)).join('\n'); this.wide = this.list.map((c) => keyOf(c, true)).join('\n');
  }
  test(e, scope) { for (const c of this.list) if (c.element === null && matchComplex(c, c.parts.length - 1, e, scope)) return true; return false; }
  bad(why) { fail('SyntaxError', `"${this.s}" is no valid selector${why ? ': ' + why : ''}`); }
  space() { while (this.i < this.s.length && SPACE.includes(this.s[this.i])) this.i++; }
  name() { const m = NAME.exec(this.s.slice(this.i, this.i + 1000)); if (!m) this.bad(); this.i += m[0].length; return unescape_(m[0]); }
  has(c) { if (this.s[this.i] === c) { this.i++; return true; } return false; }
  /** `forgiving`: what cannot be read is left out, as in `:is()`. `relative`: may begin with `>`, as in `:has()`. */
  many(inside, forgiving, relative) {
    const out = [];
    for (;;) {
      const from = this.i;
      this.space();
      if (forgiving && this.s[this.i] === ')' && !out.length) return out;
      try { out.push(this.complex(relative)); } catch (e) {
        if (!forgiving) throw e;
        this.i = from; let deep = 0;
        for (; this.i < this.s.length; this.i++) { const c = this.s[this.i]; if (c === '\\') this.i++; else if (c === '(' || c === '[') deep++; else if (c === ')' || c === ']') { if (!deep) break; deep--; } else if (c === ',' && !deep) break; }
      }
      this.space();
      if (this.has(',')) continue;
      if (this.i < this.s.length && !(inside && this.s[this.i] === ')')) this.bad();
      return out;
    }
  }
  complex(relative) {
    const parts = [], how = [];
    let element = null, lead = null;
    if (relative) { this.space(); const c = this.s[this.i]; if (c === '>' || c === '+' || c === '~') { lead = c; this.i++; } else lead = ' '; this.space(); }
    for (;;) {
      const c = this.compound();
      parts.push(c); if (c.element) element = c.element;
      const from = this.i; this.space();
      const n = this.s[this.i];
      if (n === undefined || n === ',' || n === ')') break;
      if (element) this.bad();
      if (n === '>' || n === '+' || n === '~') { how.push(n); this.i++; this.space(); } else if (this.i > from) how.push(' '); else this.bad();
    }
    const last = parts.at(-1); return { parts, how, element, lead, name: last.name, has: last.has };
  }
  compound() {
    const tests = []; let element = null, onlyId = null, any = false, tag = null, has = null, is = null, id_ = null, cls = null; // `tag` and `has`: a name and an attribute without which nothing fits. `is`: the value it has to have.
    const c = this.s[this.i];
    if (c === '*' || c === '|' || (c !== undefined && NAME.test(this.s.slice(this.i, this.i + 3)))) {
      any = true;
      let name = c === '*' ? (this.i++, '*') : c === '|' ? '' : this.name(), ns;
      if (this.s[this.i] === '|' && this.s[this.i + 1] !== '=') { this.i++; ns = name; name = this.has('*') ? '*' : this.name(); }
      if (ns !== undefined && ns !== '*') { if (ns !== '') this.bad('namespaces have no names here'); tests.push((e) => e.o$u === null); }
      if (name !== '*') { const low = lower(name); if (low === name) tag = name; tests.push(low === name ? (e) => e.o$q === name : (e) => e.o$q === (e.o$u === HTML && e.o$d.o$html ? low : name)); }
    }
    for (;; any = true) {
      const c = this.s[this.i];
      if (c === '#') { has = 'id'; is = null; this.i++; const m = /^(?:[\w\u0080-\uffff-]|\\(?:[0-9A-Fa-f]{1,6}[ \t\n\r\f]?|[^\n]))+/.exec(this.s.slice(this.i, this.i + 1000)); if (!m || !NAME.test(m[0])) this.bad(); this.i += m[0].length; const id = unescape_(m[0]); id_ = id; onlyId = !any ? id : null; tests.push((e) => { const v = attr(e, 'id'); return v === id || (v !== null && e.o$d.o$quirks && lower(v) === lower(id)); }); if (this.s[this.i] !== undefined && '.[:#'.includes(this.s[this.i])) onlyId = null; }
      else if (c === '.') { if (has === null) has = 'class'; this.i++; cls = this.name(); tests.push(hasClass(cls)); }
      else if (c === '[') { this.wanted = null; tests.push(this.attribute()); if (this.asked !== null && (has === null || has === 'class')) { has = this.asked; is = this.wanted; } }
      else if (c === ':') { const p = this.pseudo(); if (typeof p === 'string') element = p; else tests.push(p); }
      else break;
    }
    if (!any) this.bad();
    return { tests, element, onlyId: element ? null : onlyId, name: tag, has, is, id: id_, cls };
  }
  attribute() {
    this.i++; this.space();
    let ns = null, name;
    if (this.s[this.i] === '*' && this.s[this.i + 1] === '|') { this.i += 2; ns = '*'; name = this.name(); }
    else if (this.has('|')) name = this.name();
    else { name = this.name(); if (this.s[this.i] === '|' && this.s[this.i + 1] !== '=') this.bad('namespaces have no names here'); }
    const low = lower(name); this.asked = ns === null && low === name ? name : null;
    const get = ns === '*' ? (e) => { for (let i = 0; i < (e.o$a?.length ?? 0); i += 2) { const k = e.o$a[i]; if ((k.l ?? k) === name) return e.o$a[i + 1]; } return null; }
      : low === name ? (e) => attr(e, name) : (e) => attr(e, e.o$u === HTML && e.o$d.o$html ? low : name);
    this.space();
    if (this.has(']') || this.i >= this.s.length) return (e) => get(e) !== null;
    let op = this.s[this.i++];
    if (op !== '=') { if (!'~|^$*'.includes(op) || !this.has('=')) this.bad(); }
    this.space();
    let v; const q = this.s[this.i];
    if (q === '"' || q === "'") {
      let j = ++this.i; while (j < this.s.length && this.s[j] !== q) { if (this.s[j] === '\n') this.bad(); j += this.s[j] === '\\' ? 2 : 1; }
      v = unescape_(this.s.slice(this.i, j)); this.i = j + 1;
    } else v = this.name();
    this.space();
    let loose = LOOSE.has(low) ? 'html' : false;
    const f = this.s[this.i];
    if (f === 'i' || f === 'I') { loose = true; this.i++; } else if (f === 's' || f === 'S') { loose = false; this.i++; }
    this.space();
    if (!this.has(']') && this.i < this.s.length) this.bad();
    // Letters of ASCII are the same in Blood.
    if (op === '=' && loose === false && /^[ -~]+$/.test(v)) this.wanted = v;
    const lv = lower(v);
    const test = (a, v) => {
      switch (op) {
        case '=': return a === v;
        case '~': return v !== '' && !/[ \t\n\r\f]/.test(v) && a.split(/[ \t\n\r\f]+/).includes(v);
        case '|': return a === v || a.startsWith(v + '-');
        case '^': return v !== '' && a.startsWith(v);
        case '$': return v !== '' && a.endsWith(v);
        case '*': return v !== '' && a.includes(v);
      }
    };
    return (e) => { const a = get(e); if (a === null) return false; return loose === true || (loose && e.o$u === HTML && e.o$d.o$html) ? test(lower(a), lv) : test(a, v); };
  }
  close() { this.space(); if (!this.has(')') && this.i < this.s.length) this.bad(); }
  pseudo() {
    this.i++;
    const double = this.has(':'), name = lower(this.name()), args = this.s[this.i] === '(';
    if (double || (!args && ['before', 'after', 'first-line', 'first-letter'].includes(name))) {
      if (args) { if (!['slotted', 'part', 'highlight', 'cue', 'view-transition-group', 'picker'].includes(name)) this.bad(); this.i++; let deep = 1; while (this.i < this.s.length && deep) { const c = this.s[this.i++]; if (c === '(') deep++; else if (c === ')') deep--; } return name; }
      if (!/^-webkit-/.test(name) && !['before', 'after', 'first-line', 'first-letter', 'selection', 'placeholder', 'marker', 'backdrop', 'file-selector-button', 'cue', 'target-text', 'spelling-error', 'grammar-error', 'details-content', 'checkmark', 'picker-icon', 'view-transition'].includes(name)) this.bad(`there is no ::${name}`);
      return name;
    }
    if (!args) { const f = own.call(SIMPLE, name) && SIMPLE[name]; if (!f) this.bad(`there is no :${name}`); if (!PLAIN.has(name)) this.plain = false; return f; }
    if (!PLAIN.has(name)) this.plain = false;
    this.i++;
    switch (name) {
      case 'not': { const l = this.many(true); this.close(); return (e, s) => !anyOf(l, e, s); }
      case 'is': case 'where': case 'matches': case '-webkit-any': case '-moz-any': { const l = this.many(true, true); this.close(); return (e, s) => anyOf(l, e, s); }
      case 'has': { const l = this.many(true, false, true); this.close(); return (e) => l.some((c) => hasInside(c, e)); }
      case 'host': { const c = this.compound(); this.close(); return (e, s) => !!e.o$x?.shadow && e === s && c.tests.every((t) => t(e, s)); }
      case 'host-context': { const c = this.compound(); this.close(); return (e, s) => { if (!e.o$x?.shadow || e !== s) return false; for (let n = e; n; n = n.o$p ?? n.o$host) if (n.o$t === 1 && c.tests.every((t) => t(n, n))) return true; return false; }; }
      case 'nth-child': case 'nth-last-child': case 'nth-of-type': case 'nth-last-of-type': return this.nth(name);
      case 'lang': { const all = []; do { this.space(); const q = this.s[this.i]; if (q === '"' || q === "'") { const j = this.s.indexOf(q, this.i + 1); all.push(lower(this.s.slice(this.i + 1, j))); this.i = j + 1; } else all.push(lower(this.name())); this.space(); } while (this.has(',')); this.close(); return (e) => { const l = langOf(e); return l !== null && all.some((a) => a === '' ? l === '' : a === '*' ? l !== '' : l === a || l.startsWith(a + '-')); }; }
      case 'dir': { this.space(); const d = lower(this.name()); this.close(); return (e) => dirOf(e) === d; }
      case 'state': { this.space(); const k = this.name(); this.close(); return (e) => !!e.o$x?.internals?.o$states?.o$s.has(k); }
      case 'active-view-transition-type': case 'heading': this.bad();
    }
    this.bad(`there is no :${name}()`);
  }
  nth(name) {
    let deep = 0, j = this.i;
    for (; j < this.s.length; j++) { const c = this.s[j]; if (c === '(') deep++; else if (c === ')') { if (!deep) break; deep--; } else if (/\s/.test(c) && /^\s+of[\s(.#:[*]/i.test(this.s.slice(j, j + 20))) break; }
    const t = lower(strip(this.s.slice(this.i, j))), m = /^(?:(even)|(odd)|([+-]?\d*)n(?:\s*([+-])\s*(\d+))?|([+-]?\d+))$/.exec(t);
    if (!m) this.bad();
    this.i = j; this.space();
    let of = null;
    if (/^of/i.test(this.s.slice(this.i, this.i + 2))) { if (name.endsWith('type')) this.bad(); this.i += 2; of = this.many(true); }
    this.close();
    const a = m[1] || m[2] ? 2 : m[6] !== undefined ? 0 : m[3] === '' || m[3] === '+' ? 1 : m[3] === '-' ? -1 : +m[3], b = m[1] ? 0 : m[2] ? 1 : m[6] !== undefined ? +m[6] : m[5] ? +(m[4] + m[5]) : 0;
    const last = name.includes('last'), type = name.endsWith('type');
    return (e, s) => {
      if (of && !anyOf(of, e, s)) return false;
      let i = 1;
      for (let n = last ? e.o$n : e.o$v; n; n = last ? n.o$n : n.o$v) if (n.o$t === 1 && (!type || (n.o$q === e.o$q && n.o$u === e.o$u)) && (!of || anyOf(of, n, s))) i++;
      return a === 0 ? i === b : (i - b) % a === 0 && (i - b) / a >= 0;
    };
  }
}
const hasClass = (name) => (e) => {
  const v = attr(e, 'class');
  if (v === null) return false;
  if (v === name) return true;
  if (e.o$d.o$quirks) return words(lower(v)).includes(lower(name));
  for (let i = v.indexOf(name); i >= 0; i = v.indexOf(name, i + 1)) if ((i === 0 || SPACE.includes(v[i - 1])) && (i + name.length === v.length || SPACE.includes(v[i + name.length]))) return true;
  return false;
};
const anyOf = (list, e, scope) => { for (const c of list) if (c.element === null && matchComplex(c, c.parts.length - 1, e, scope)) return true; return false; };
const matchComplex = (c, i, e, scope) => {
  const tests = c.parts[i].tests;
  for (let k = 0; k < tests.length; k++) if (!tests[k](e, scope)) return false;
  if (i === 0) return true;
  switch (c.how[i - 1]) {
    case ' ': for (let p = e.o$p; p && p.o$t === 1; p = p.o$p) if (matchComplex(c, i - 1, p, scope)) return true; return false;
    case '>': { const p = e.o$p; return !!p && p.o$t === 1 && matchComplex(c, i - 1, p, scope); }
    case '+': { const p = e.previousElementSibling; return !!p && matchComplex(c, i - 1, p, scope); }
    default: for (let p = e.previousElementSibling; p; p = p.previousElementSibling) if (matchComplex(c, i - 1, p, scope)) return true; return false;
  }
};
/** `:has()`: something below or beside `e` that fits, and whose way up ends at `e`. */
const hasInside = (c, e) => {
  const fits = (n) => { const go = (n, i) => {
    for (const t of c.parts[i].tests) if (!t(n, e)) return false;
    if (i === 0) { switch (c.lead) { case ' ': return n !== e && holds(e, n); case '>': return n.o$p === e; case '+': return n.previousElementSibling === e; default: for (let p = n.previousElementSibling; p; p = p.previousElementSibling) if (p === e) return true; return false; } }
    switch (c.how[i - 1]) { case ' ': for (let p = n.o$p; p && p.o$t === 1; p = p.o$p) if (go(p, i - 1)) return true; return false; case '>': return !!n.o$p && n.o$p.o$t === 1 && go(n.o$p, i - 1); case '+': { const p = n.previousElementSibling; return !!p && go(p, i - 1); } default: for (let p = n.previousElementSibling; p; p = p.previousElementSibling) if (go(p, i - 1)) return true; return false; }
  }; return go(n, c.parts.length - 1); };
  const top = c.lead === ' ' || c.lead === '>' ? e : e.o$p;
  if (!top) return false;
  for (let n = top === e ? after(e, e) : past(e, top); n; n = after(n, top)) if (n.o$t === 1 && fits(n)) return true;
  return false;
};
const langOf = (e) => { for (let n = e; n; n = n.o$p ?? n.o$host) if (n.o$t === 1) { const l = attr(n, 'lang'); if (l !== null) return lower(l); } return null; };
const dirOf = (e) => { for (let n = e; n; n = n.o$p ?? n.o$host) if (n.o$t === 1) { const d = lower(attr(n, 'dir') ?? ''); if (d === 'ltr' || d === 'rtl') return d; if (d === 'auto' || (n.o$q === 'bdi' && !d)) return /^[^A-Za-z\u00c0-\u02b8\u0370-\u0589]*[\u0590-\u08ff\ufb1d-\ufefc]/.test(textOf(n)) ? 'rtl' : 'ltr'; } return 'ltr'; };
const is = (e, ...names) => e.o$u === HTML && names.includes(e.o$q);
const isLink = (e) => (is(e, 'a', 'area') && hasAttr(e, 'href'));
const canBeOff = (e) => is(e, 'button', 'input', 'select', 'textarea', 'option', 'optgroup', 'fieldset') || !!e.o$x?.def?.form;
const never = () => false;
/** What only depends on the tree and its attributes. */
const PLAIN = new Set('not is where matches has nth-child nth-last-child nth-of-type nth-last-of-type root scope empty first-child last-child only-child first-of-type last-of-type only-of-type link any-link'.split(' '));
const SIMPLE = {
  __proto__: null,
  root: (e) => e.o$p !== null && e.o$p.o$t === 9,
  scope: (e, s) => e === s,
  empty: (e) => { for (let n = e.o$f; n; n = n.o$n) if (n.o$t === 1 || ((n.o$t === 3 || n.o$t === 4) && n.o$s !== '')) return false; return true; },
  'first-child': (e) => { for (let n = e.o$v; n; n = n.o$v) if (n.o$t === 1) return false; return true; },
  'last-child': (e) => { for (let n = e.o$n; n; n = n.o$n) if (n.o$t === 1) return false; return true; },
  'only-child': (e) => SIMPLE['first-child'](e) && SIMPLE['last-child'](e),
  'first-of-type': (e) => { for (let n = e.o$v; n; n = n.o$v) if (n.o$t === 1 && n.o$q === e.o$q && n.o$u === e.o$u) return false; return true; },
  'last-of-type': (e) => { for (let n = e.o$n; n; n = n.o$n) if (n.o$t === 1 && n.o$q === e.o$q && n.o$u === e.o$u) return false; return true; },
  'only-of-type': (e) => SIMPLE['first-of-type'](e) && SIMPLE['last-of-type'](e),
  link: isLink, 'any-link': isLink, visited: never, 'local-link': never,
  hover: (e) => !win.touch && hand.moved && [...hand.docs.values()].some((x) => x.over.o$c && holdsAcross(e, x.over)), active: never, 'focus-visible': (e) => e === tally.focus && focusSeen(), focus: (e) => e === tally.focus || (!!tally.focus && e.o$x?.shadow?.o$delegates && holdsAcross(e.o$x.shadow, tally.focus)), 'focus-within': (e) => !!tally.focus && holdsAcross(e, tally.focus),
  target: (e) => { const h = e.o$d.o$view ? location.hash : ''; if (h.length < 2) return false; let k = h.slice(1); try { k = decodeURIComponent(k); } catch { /* As it is. */ } return attr(e, 'id') === k; }, 'target-within': (e) => { for (let n = e; n; n = after(n, e)) if (n.o$t === 1 && SIMPLE.target(n)) return true; return false; },
  checked: (e) => is(e, 'input') ? (e.type === 'checkbox' || e.type === 'radio') && isOn(e) : is(e, 'option') && isChosen(e),
  indeterminate: (e) => is(e, 'input') ? (e.type === 'checkbox' && !!e.indeterminate) || (e.type === 'radio' && !radios(e).some(isOn)) : is(e, 'progress') && !hasAttr(e, 'value'),
  default: (e) => is(e, 'input') ? ((e.type === 'checkbox' || e.type === 'radio') && hasAttr(e, 'checked')) || ((e.type === 'submit' || e.type === 'image') && isFirstSubmit(e)) : is(e, 'option') ? hasAttr(e, 'selected') : is(e, 'button') && isFirstSubmit(e),
  disabled: (e) => canBeOff(e) && isOff(e), enabled: (e) => canBeOff(e) && !isOff(e),
  required: (e) => is(e, 'input', 'select', 'textarea') && hasAttr(e, 'required'), optional: (e) => is(e, 'input', 'select', 'textarea') && !hasAttr(e, 'required'),
  'read-write': (e) => is(e, 'textarea') || (is(e, 'input') && isTextual(e)) ? !hasAttr(e, 'readonly') && !isOff(e) : e.o$u === HTML && isEditable(e), 'read-only': (e) => !SIMPLE['read-write'](e),
  'placeholder-shown': (e) => is(e, 'input', 'textarea') && hasAttr(e, 'placeholder') && e.value === '',
  valid: (e) => is(e, 'form', 'fieldset') ? controlsIn(e).every((c) => !willCheck(c) || isFine(c)) : willCheck(e) && isFine(e), invalid: (e) => is(e, 'form', 'fieldset') ? !SIMPLE.valid(e) : willCheck(e) && !isFine(e),
  'user-valid': never, 'user-invalid': never, 'in-range': (e) => is(e, 'input') && (hasAttr(e, 'min') || hasAttr(e, 'max')) && !e.validity.rangeUnderflow && !e.validity.rangeOverflow, 'out-of-range': (e) => is(e, 'input') && (e.validity.rangeUnderflow || e.validity.rangeOverflow),
  defined: (e) => e.o$u !== HTML || e.o$ce === 2 || (e.o$ce === 0 && !isCustomName(e.o$q) && (e.o$x?.is ?? null) === null),
  host: (e, s) => !!e.o$x?.shadow && e === s,
  open: (e) => is(e, 'details', 'dialog') && hasAttr(e, 'open'), 'popover-open': (e) => !!e.o$x?.popover, modal: (e) => !!e.o$x?.modal, fullscreen: never, 'picture-in-picture': never,
  autofill: never, '-webkit-autofill': never, playing: never, paused: (e) => is(e, 'video', 'audio'), muted: never, buffering: never, stalled: never, seeking: never, 'volume-locked': never,
  current: never, past: never, future: never, blank: never, 'active-view-transition': never,
};
