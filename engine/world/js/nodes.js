// ---- The document: https://dom.spec.whatwg.org/#nodes

const HTML = 'http://www.w3.org/1999/xhtml', SVG = 'http://www.w3.org/2000/svg', MATH = 'http://www.w3.org/1998/Math/MathML', XLINK = 'http://www.w3.org/1999/xlink', XML = 'http://www.w3.org/XML/1998/namespace', XMLNS = 'http://www.w3.org/2000/xmlns/';
const touch = () => { tally.version++; tally.changed = -1; }, reshape = () => { tally.shape++; touch(); };

// The tree itself is in Blood (`page/nodes.blood`), which alone changes it: `native.tPut` and its sisters. A node is a number there, and here are
// the lists of its links, only to be read. Most nodes of a page are never touched by a script and have no object here. `nodeAt` makes one
// when somebody asks, and from then on the object has the attributes or the text. A node without a parent always has an object.

/** The object of each node that has one. 0 is no node. */
const objects = kin ? kin.objects : [null];
/** What answers questions for sizes, see gauge.js. `soiled` tells it that attributes or text of a node are not in the tree as they are now. */
let gauge = kin ? kin.gauge() : null;
const soiled = (i) => { if (tally.dirty !== null && i > 0) tally.dirty.add(i); };
/** Links by number: parent, first and last child, the one before and the one behind. */
let Tp, Tf, Tl, Tv, Tn;
/** Kind (1, 3, 8, 9 and so on) + 16 x (0 HTML, 1 SVG, 2 MathML) + these + 1024 x number of the name. */
let Tw;
const HAS_ID = 64, HAS_CLASS = 128, CAN_BE_CUSTOM = 256;
let room = 0;
const see = (n) => { room = n; while (objects.length < room) objects.push(undefined); [Tp, Tf, Tl, Tv, Tn, Tw] = [0, 1, 2, 3, 4, 5].map((k) => native.tView(k, room)); };
const widen = (c) => { see(Math.min(4000000, Math.max(room * 2, c, 1024))); if (clan !== null) for (const w of clan.all) if (w.see !== see) w.see(room); };
/** After Blood made nodes on its own. */
const seeNew = () => { const c = Tw[1] >>> 4; if (c > room) widen(c); };
if (kin) see(kin.room()); else widen(1);
const kindAt = (i) => Tw[i] & 15;
const nodeAt = (i) => { const n = objects[i]; return n !== undefined ? n : objectFor(i); };
/** The number of a node. A page can write another one over it, so it is only taken when it leads back to the node. */
const numberOf = (n) => { const i = n.o$i; if (objects[i] !== n) wakeWith(n); return i; };
const rootAt = (i) => { for (let p; (p = Tp[i]) > 0;) i = p; return i; };
const rootOf = (n) => { const i = numberOf_(n); return i === 0 ? n : nodeAt(rootAt(i)); };
/** The same for what is no part of the tree, as attributes and the window: 0. */
const numberOf_ = (n) => n.o$i > 0 ? numberOf(n) : 0;
const docOf = (n) => n.o$t === 9 ? n : n.o$d;
/** The next node in document order, inside of `top`. */
const afterAt = (i, top) => {
  const c = Tf[i]; if (c !== 0) return c;
  while (i > 0 && i !== top) { const n = Tn[i]; if (n !== 0) return n; i = Tp[i]; }
  return 0;
};
/** The same without what is in it. */
const pastAt = (i, top) => { while (i > 0 && i !== top) { const n = Tn[i]; if (n !== 0) return n; i = Tp[i]; } return 0; };
const after = (n, top) => nodeAt(afterAt(numberOf_(n), numberOf_(top)));
const past = (n, top) => nodeAt(pastAt(numberOf_(n), numberOf_(top)));
const holds = (a, b) => { if (!b) return false; if (a === b) return true; const t = a.o$i; for (let i = Tp[b.o$i]; i > 0; i = Tp[i]) if (i === t) return true; return false; };
const indexOf = (n) => { let i = 0; for (let c = Tv[n.o$i]; c > 0; c = Tv[c]) i++; return i; };
const childrenOf = (n) => { const out = []; for (let c = Tf[n.o$i]; c > 0; c = Tn[c]) out.push(nodeAt(c)); return out; };
const lengthOf = (n) => { if (n.o$s !== undefined) return n.o$s.length; if (n.o$t === 10 || n.o$t === 2) return 0; let i = 0; for (let c = Tf[n.o$i]; c > 0; c = Tn[c]) i++; return i; };
const lettersAt = (i) => { const n = objects[i]; return n !== undefined ? n.o$s : native.tText(i); };
const textOf = (n) => { let out = ''; const t = numberOf_(n); for (let i = afterAt(t, t); i > 0; i = afterAt(i, t)) { const k = Tw[i] & 15; if (k === 3 || k === 4) out += lettersAt(i); } return out; };
/** What most elements never need: lists, style, shadow root, state of a field. */
const more = (n) => n.o$x ?? (n.o$x = {});
const asNode = (x, what) => { if (!(x instanceof Node)) throw new TypeError(`${what} is no Node`); return x; };

class Node extends EventTarget {
  constructor() { illegal(); }
  get o$p() { return nodeAt(Tp[this.o$i]); }
  get o$f() { return nodeAt(Tf[this.o$i]); }
  get o$l() { return nodeAt(Tl[this.o$i]); }
  get o$v() { return nodeAt(Tv[this.o$i]); }
  get o$n() { return nodeAt(Tn[this.o$i]); }
  get nodeType() { return this.o$t; }
  // These differ by kind, and all the same are of this class alone: sanitizers take them from here for any node.
  get nodeName() { return this.o$nm; }
  get o$nm() { return ''; }
  get baseURI() { return docOf(this).o$base(); }
  get isConnected() { return this.o$c; }
  get ownerDocument() { return this.o$t === 9 ? null : this.o$d; }
  get parentNode() { return this.o$p; }
  get parentElement() { const p = this.o$p; return p && p.o$t === 1 ? p : null; }
  get firstChild() { return this.o$f; }
  get lastChild() { return this.o$l; }
  get previousSibling() { return this.o$v; }
  get nextSibling() { return this.o$n; }
  get childNodes() { const x = more(this); return x.kids ?? (x.kids = liveList(NodeList, childrenOf, this)); }
  get nodeValue() { return this.o$nv; }
  set nodeValue(v) { this.o$nv = v; }
  get o$nv() { return null; }
  set o$nv(v) {}
  get textContent() { return this.o$tx; }
  set textContent(v) { this.o$tx = v; }
  get o$tx() { return null; }
  set o$tx(v) {}
  hasChildNodes() { return Tf[this.o$i] !== 0; }
  getRootNode(o) { let r = rootOf(this); if (o?.composed) while (r.o$host) r = rootOf(r.o$host); return r; }
  contains(n) { if (n === undefined) throw new TypeError('contains needs 1 argument'); if (n !== null) asNode(n, 'the argument of contains'); return holds(this, n); }
  appendChild(n) { asNode(n, 'the argument of appendChild'); return preInsert(n, this, null); }
  insertBefore(n, before) {
    need(arguments, 2, 'insertBefore'); asNode(n, 'the first argument of insertBefore');
    if (before !== null && before !== undefined) asNode(before, 'the second argument of insertBefore');
    return preInsert(n, this, before ?? null);
  }
  removeChild(n) { asNode(n, 'the argument of removeChild'); if (n.o$p !== this) fail('NotFoundError', 'the node to be removed is no child of this node'); remove(n); flush(); return n; }
  replaceChild(n, old) { need(arguments, 2, 'replaceChild'); asNode(n, 'the first argument'); asNode(old, 'the second argument'); return replace(old, n, this); }
  normalize() {
    for (let n = after(this, this); n;) {
      let next = after(n, this);
      if (n.o$t === 3) {
        if (n.o$s === '') { remove(n); n = next; continue; }
        while (n.o$n?.o$t === 3) {
          const m = n.o$n, at = n.o$s.length;
          replaceData(n, at, 0, m.o$s);
          for (const r of ranges()) {
            if (r.o$sn === m) { r.o$sn = n; r.o$so += at; } if (r.o$en === m) { r.o$en = n; r.o$eo += at; }
            const i = indexOf(m); if (r.o$sn === m.o$p && r.o$so === i) { r.o$sn = n; r.o$so = at; } if (r.o$en === m.o$p && r.o$eo === i) { r.o$en = n; r.o$eo = at; }
          }
          remove(m);
        }
        next = after(n, this);
      }
      n = next;
    }
    flush();
  }
  cloneNode(deep = false) { if (this.o$host) fail('NotSupportedError', 'a shadow root cannot be copied'); const c = copy(this, docOf(this), !!deep); flush(); return c; }
  isEqualNode(o) { return o === null || o === undefined ? false : equal(this, o); }
  isSameNode(o) { return this === o; }
  compareDocumentPosition(other) {
    asNode(other, 'the argument of compareDocumentPosition');
    if (this === other) return 0;
    let a = other, b = this, attrA = null, attrB = null;
    if (a.o$t === 2) { attrA = a; a = a.o$el; }
    if (b.o$t === 2) {
      attrB = b; b = b.o$el;
      if (attrA && a && a === b) { for (const k of attributeNodes(a)) { if (k === attrA) return 32 | 2; if (k === attrB) return 32 | 4; } }
    }
    if (!a || !b || rootOf(a) !== rootOf(b)) return 1 | 32 | (order(other) < order(this) ? 2 : 4);
    if ((holds(a, b) && !attrA) || (a === b && attrB)) return 8 | 2;
    if ((holds(b, a) && !attrB) || (a === b && attrA)) return 16 | 4;
    return before(a, b) ? 2 : 4;
  }
  lookupPrefix(ns) {
    if (!ns) return null;
    const e = elementFor(this); if (!e) return null;
    for (let x = e; x; x = x.o$p) if (x.o$t === 1) {
      if (x.o$u === ns && x.o$r) return x.o$r;
      for (const a of attributeNodes(x)) if (a.o$r === 'xmlns' && a.value === ns) return a.o$q;
    }
    return null;
  }
  lookupNamespaceURI(prefix) { return namespaceOf(elementFor(this), prefix === '' || prefix === undefined ? null : prefix); }
  isDefaultNamespace(ns) { return namespaceOf(elementFor(this), null) === (ns || null); }
  /** Browsers show `{}` for a node as JSON. Without this the parents would run in a circle. */
  toJSON() { return {}; }
}
const elementFor = (n) => n.o$t === 1 ? n : n.o$t === 9 ? n.documentElement : n.o$t === 2 ? n.o$el : n.o$t === 10 || n.o$t === 11 ? null : n.parentElement;
const namespaceOf = (e, prefix) => {
  if (prefix === 'xml' && e) return XML;
  if (prefix === 'xmlns' && e) return XMLNS;
  for (let x = e; x; x = x.o$p) if (x.o$t === 1) {
    if (x.o$u !== null && x.o$r === prefix) return x.o$u;
    for (const a of attributeNodes(x)) if (a.o$u === XMLNS && ((a.o$r === 'xmlns' && a.o$q === prefix) || (a.o$r === null && a.o$q === 'xmlns' && prefix === null))) return a.value || null;
  }
  return null;
};
/** Nodes of different trees have an order, too, which only has to stay the same. */
const orders = new WeakMap(); let lastOrder = 0;
const order = (n) => { n = rootOf(n); if (!orders.has(n)) orders.set(n, ++lastOrder); return orders.get(n); };
/** Does `a` come before `b`? Both are in one tree and neither holds the other. */
const before = (a, b) => {
  const up = [];
  for (let n = a; n; n = n.o$p) up.push(n);
  let n = b;
  while (!up.includes(n.o$p)) n = n.o$p;
  let m = a; while (m.o$p !== n.o$p) m = m.o$p;
  for (m = m.o$n; m; m = m.o$n) if (m === n) return true;
  return false;
};
const all12 = { ELEMENT_NODE: 1, ATTRIBUTE_NODE: 2, TEXT_NODE: 3, CDATA_SECTION_NODE: 4, ENTITY_REFERENCE_NODE: 5, ENTITY_NODE: 6, PROCESSING_INSTRUCTION_NODE: 7, COMMENT_NODE: 8, DOCUMENT_NODE: 9, DOCUMENT_TYPE_NODE: 10, DOCUMENT_FRAGMENT_NODE: 11, NOTATION_NODE: 12, DOCUMENT_POSITION_DISCONNECTED: 1, DOCUMENT_POSITION_PRECEDING: 2, DOCUMENT_POSITION_FOLLOWING: 4, DOCUMENT_POSITION_CONTAINS: 8, DOCUMENT_POSITION_CONTAINED_BY: 16, DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC: 32 };
constants(Node, all12);
Node.prototype.o$hook = null;
// For the prototypes and for attributes, which are in no tree: 0 is no node and leads nowhere, so that no walk goes on from there.
Node.prototype.o$i = 0;
define(Node.prototype, 'toJSON', { enumerable: false });

/** Makes nodes of one class. All get the same fields in the same order, which keeps JavaScriptCore fast. `i`: its number, when it has one. */
const makerOf = (C) => {
  const M = function (type, doc, i) {
    this.o$t = type; this.o$d = doc; this.o$i = i ?? newNumber(this, type, 0, 0); this.o$c = false; this.o$k = null; this.o$x = null; this.o$e = null;
  };
  M.prototype = C.prototype;
  return M;
};
const elementMaker = (C) => {
  const M = function (doc, local, ns, prefix, i) {
    this.o$t = 1; this.o$d = doc; this.o$i = i ?? newNumber(this, 1, atomOf(local), ns === SVG ? 1 : ns === MATH ? 2 : 0); this.o$c = false; this.o$k = null; this.o$x = null; this.o$e = null;
    this.o$q = local; this.o$u = ns; this.o$r = prefix; this.o$a = null; this.o$ce = 0;
  };
  M.prototype = C.prototype;
  return M;
};
const newNumber = (n, kind, atom, space) => { tally.loosened++; const i = native.tNode(kind, atom, space); if (i >= room) widen(i + 1); objects[i] = n; soiled(i); return i; };
/** Names of elements and attributes have numbers in Blood. */
const atoms = new Map(), names = new Map();
const atomOf = (s) => { let a = atoms.get(s); if (a === undefined) { a = native.tAtom(s); if (atoms.size > 5000) atoms.clear(); atoms.set(s, a); } return a; };
const nameOf = (a) => { let s = names.get(a); if (s === undefined) { s = native.tName(a); if (names.size > 5000) names.clear(); names.set(a, s); } return s; };
/** Names of attributes that have a namespace in SVG and MathML: https://html.spec.whatwg.org/#adjust-foreign-attributes */
const foreign = new Map();
for (const l of ['actuate', 'arcrole', 'href', 'role', 'show', 'title', 'type']) foreign.set('xlink:' + l, { q: 'xlink:' + l, l, u: XLINK, p: 'xlink' });
for (const l of ['lang', 'space']) foreign.set('xml:' + l, { q: 'xml:' + l, l, u: XML, p: 'xml' });
foreign.set('xmlns', { q: 'xmlns', l: 'xmlns', u: XMLNS, p: null }); foreign.set('xmlns:xlink', { q: 'xmlns:xlink', l: 'xlink', u: XMLNS, p: 'xmlns' });
/** The object of a node that had none. */
const objectFor = (i) => {
  if (!(i > 0) || kindAt(i) === 0) return null;
  let p = Tp[i]; while (objects[p] === undefined) p = Tp[p];
  const up = objects[p];
  if (up === null) { const g = asleep.get(rootAt(i)); if (g !== undefined) { wakeGroup(g); return nodeAt(i); } }
  if (clan !== null && up !== null) return worldOf(docOf(up)).makeObject(i, docOf(up), up.o$c);
  return up === null ? makeObject(i, document, false) : makeObject(i, docOf(up), up.o$c);
};
const makeObject = (i, doc, on) => {
  if (!on) tally.loosened++;
  const w = Tw[i], kind = w & 15; soiled(i);
  if (kind !== 1) { const n = kind === 3 ? new TextMaker(3, doc, native.tTake(i), i) : new CommentMaker(8, doc, native.tTake(i), i); n.o$c = on; return objects[i] = n; }
  const local = nameOf(w >>> 10), space = w >> 4 & 3; let e;
  if (space === 0) e = new (htmlMakers.get(local) ?? (local.includes('-') && isCustomName(local) ? plainMaker : unknownMaker))(doc, local, HTML, null, i);
  else if (space === 1) e = new (svgMakers.get(local) ?? makeSvgMaker(local))(doc, local, SVG, null, i);
  else e = new mathMaker(doc, local, MATH, null, i);
  e.o$c = on; objects[i] = e;
  if (space === 0) e.o$hook?.make?.(e);
  const a = native.tTake(i);
  if (a !== undefined) {
    let on = false;
    for (let k = 0; k < a.length; k += 2) { const s = nameOf(a[k]); a[k] = space === 0 ? s : foreign.get(s) ?? s; if (s.charCodeAt(0) === 111 && s.charCodeAt(1) === 110) on = true; else if (s === 'is' && space === 0) more(e).is = a[k + 1]; }
    e.o$a = a;
    if (on) for (let k = 0; k < a.length; k += 2) if (typeof a[k] === 'string' && a[k].startsWith('on')) attrHandler(e, a[k], a[k + 1]);
  }
  return e;
};

// ---- Lists

class NodeList {
  constructor() { illegal(); }
  get length() { return this.o$list().length; }
  item(i) { need(arguments, 1, 'item'); return this.o$list()[u32(i)] ?? null; }
  forEach(f, that) { callable(f, 'the argument of forEach'); const l = this.o$list(); for (let i = 0; i < l.length; i++) f.call(that, l[i], i, this); }
  o$list() { return this.o$get(); }
}
class HTMLCollection {
  constructor() { illegal(); }
  get length() { return this.o$list().length; }
  item(i) { need(arguments, 1, 'item'); return this.o$list()[u32(i)] ?? null; }
  namedItem(k) { need(arguments, 1, 'namedItem'); k = str(k); return k === '' ? null : this.o$list().find((e) => attr(e, 'id') === k || (e.o$u === HTML && attr(e, 'name') === k)) ?? null; }
  o$list() { return this.o$get(); }
}
/** `document.all`: `item` takes a number or a name. */
class HTMLAllCollection {
  constructor() { illegal(); }
  get length() { return this.o$list().length; }
  item(k = undefined) { if (k === undefined) return null; k = str(k); return isIndex(k) ? this.o$list()[k] ?? null : this.namedItem(k); }
  namedItem(k) { need(arguments, 1, 'namedItem'); k = str(k); return (k && this.o$named(k)) || null; }
  o$list() { return this.o$get(); }
}
for (const C of [NodeList, HTMLCollection, HTMLAllCollection]) for (const k of C === NodeList ? ['keys', 'values', 'entries', Symbol.iterator] : [Symbol.iterator]) define(C.prototype, k, { value: Array.prototype[k], writable: true, configurable: true, enumerable: typeof k === 'string' });
const isIndex = (k) => { const c = k.charCodeAt(0); return c >= 48 && c <= 57 && (k.length === 1 || (c !== 48 && /^\d+$/.test(k) && +k < 4294967295)); };
/** Whether an element of the list has this name, which cannot be written over. */
const byName = (t, k) => typeof k === 'string' && k !== '' && t.o$named !== undefined && !k.startsWith('o$') && !own.call(t, k) && !(k in t) && !!t.o$named(k);
const listTraps = {
  get(t, k, r) {
    if (typeof k !== 'string') return Reflect.get(t, k, t);
    if (k === 'length') return t.o$list().length;
    if (isIndex(k)) return t.o$list()[k];
    if (k in t) return Reflect.get(t, k, t);
    return (k && t.o$named?.(k)) || undefined;
  },
  has(t, k) { return typeof k === 'string' && isIndex(k) ? +k < t.o$list().length : k in t || (typeof k === 'string' && !!t.o$named?.(k)); },
  set(t, k, v, r) { if (typeof k === 'string' && isIndex(k)) return t.o$put ? (t.o$put(+k, v), true) : false; return !byName(t, k) && Reflect.set(t, k, v, t); },
  defineProperty(t, k, d) { if (typeof k === 'string' && isIndex(k)) return false; return !byName(t, k) && Reflect.defineProperty(t, k, d); },
  deleteProperty(t, k) { if (typeof k === 'string' && isIndex(k)) return !(+k < t.o$list().length); return !byName(t, k) && Reflect.deleteProperty(t, k); },
  ownKeys(t) { return [...t.o$list().keys().map(String), ...(t.o$names?.() ?? []), ...Reflect.ownKeys(t).filter((k) => typeof k !== 'string' || !k.startsWith('o$'))]; },
  getOwnPropertyDescriptor(t, k) {
    if (typeof k === 'string') {
      if (isIndex(k)) { const v = t.o$list()[k]; return v === undefined ? undefined : { value: v, enumerable: true, configurable: true, writable: false }; }
      if (k.startsWith('o$')) return undefined;
      if (!(k in t) && t.o$named) { const v = t.o$named(k); if (v) return { value: v, enumerable: false, configurable: true, writable: false }; }
    }
    return Reflect.getOwnPropertyDescriptor(t, k);
  },
};
/** A list that follows the document. `make` is asked again only after a change. */
const IN_ALL = new Set('a button embed form frame frameset iframe img input map meta object select textarea'.split(' '));
/** What all these lists share. A script that asks each row of a long table for its cells makes one list for each, so a list has fields and no functions of its own. */
const listNow = function () { const at = this.o$shape ? tally.shape : tally.version; if (this.o$seen !== at) { this.o$now = this.o$make(this.o$top); this.o$seen = at; } return this.o$now; };
const ownName = (t, e) => e.o$u === HTML && (!t.o$every || IN_ALL.has(e.o$q)) && attr(e, 'name');
for (const C of [NodeList, HTMLCollection, HTMLAllCollection]) define(C.prototype, 'o$get', { value: listNow });
for (const C of [HTMLCollection, HTMLAllCollection]) {
  define(C.prototype, 'o$named', { value(k) { return this.o$pick ? this.o$pick(k) : k && this.o$get().find((e) => attr(e, 'id') === k || ownName(this, e) === k); } });
  define(C.prototype, 'o$names', { value() { if (this.o$pick) return []; const s = new Set(); for (const e of this.o$get()) { const a = attr(e, 'id'), b = ownName(this, e); if (a) s.add(a); if (b) s.add(b); } return s; } });
}
const liveList = (C, make, top = null, byShape = false, every = false) => {
  const t = bare(C);
  t.o$top = top; t.o$make = make; t.o$seen = -1; t.o$now = null; t.o$shape = byShape; t.o$every = every;
  return new Proxy(t, listTraps);
};
/** A list that stays as it is. */
const fixedList = (list) => {
  const t = bare(NodeList);
  for (let i = 0; i < list.length; i++) t[i] = list[i];
  define(t, 'o$get', { value: () => list });
  return t;
};
const elementsOf = (n) => { const out = []; for (let c = Tf[n.o$i]; c > 0; c = Tn[c]) if ((Tw[c] & 15) === 1) out.push(nodeAt(c)); return out; };
/** `key`: what the elements must have, as `Desk.needs_of` in Blood reads it. Without it every element gets an object, which costs memory. */
const ANY = '\x01', withTags = (...l) => l.join('\n'), withAttr = (k) => '\x01\x01\x01\x01' + k, isPlainKey = (s) => !/[\x01\n]/.test(s);
const allElements = (top, test, key = ANY) => { const out = []; for (const i of native.tFind(numberOf(top), key, 4000000, 0)) { const e = nodeAt(i); if (test(e)) out.push(e); } return out; };
const byTag = (top, name) => {
  const x = more(top).tags ??= new Map();
  let l = x.get(name);
  if (!l) {
    const low = lower(name), html = docOf(top).o$html, all = name === '*', key = all || name.includes(':') || !isPlainKey(name) ? ANY : low + '\x01' + name;
    x.set(name, l = liveList(HTMLCollection, () => allElements(top, (n) => all || (n.o$r ? n.o$r + ':' + n.o$q : n.o$q) === (html && n.o$u === HTML ? low : name), key), null, true));
  }
  return l;
};
const byTagNS = (top, ns, local) => { ns = ns === '' ? null : ns; return liveList(HTMLCollection, () => allElements(top, (e) => (ns === '*' || e.o$u === ns) && (local === '*' || e.o$q === local), local === '*' || !isPlainKey(local) ? ANY : local)); };
const byClass = (top, names) => {
  const all = words(str(names)), quirks = docOf(top).o$quirks;
  return liveList(HTMLCollection, () => all.length ? allElements(top, (e) => { const c = attr(e, 'class'); if (!c) return false; const w = words(quirks ? lower(c) : c); return all.every((x) => w.includes(quirks ? lower(x) : x)); }, quirks || !isPlainKey(all[0]) ? withAttr('class') : '\x01\x01\x01' + all[0]) : []);
};

// ---- Changes of the tree

const flush = () => { while (tally.inserted.length) runInserted(); while (tally.waiting.length) { const list = tally.waiting; tally.waiting = tally.row(); for (const e of list) { const q = e.o$x.queue; if (q) while (q.length) q.shift()(); } } };
/** Something a custom element has to hear. Each has a row of its own, and all in it is done before the next element: also what was there before a call within a call. */
const react = (e, f) => { (more(e).queue ??= []).push(f); tally.waiting.push(e); };
const runInserted = () => { const list = tally.inserted; tally.inserted = tally.row(); for (const [n, f] of list) if (n.o$c) f(n); };

const checkInsert = (node, parent, child, replacing) => {
  const t = parent.o$t;
  if (t !== 1 && t !== 9 && t !== 11) fail('HierarchyRequestError', 'this node can have no children');
  // Only a node that has something in it can hold its new parent.
  if (parent === node || node.o$f || node.o$x || node.o$content) for (let p = parent; p; p = p.o$p ?? p.o$host ?? p.o$owner) if (p === node) fail('HierarchyRequestError', 'a node cannot be put into itself');
  if (child && child.o$p !== parent) fail('NotFoundError', 'the node before which to insert is no child of this node');
  const k = node.o$t;
  if (k === 9 || k === 2) fail('HierarchyRequestError', 'this node cannot be put into another one');
  if ((k === 3 && t === 9) || (k === 10 && t !== 9)) fail('HierarchyRequestError', 'this node cannot be here');
  if (t !== 9) return;
  const follows = (from, type) => { for (let c = from; c; c = c.o$n) if (c.o$t === type) return true; return false; };
  const has = (type) => { for (let c = parent.o$f; c; c = c.o$n) if (c.o$t === type && !(replacing && c === child)) return true; return false; };
  const wrong = () => fail('HierarchyRequestError', 'a document has one element and before it one doctype');
  if (k === 11) {
    const kids = childrenOf(node), n = kids.filter((c) => c.o$t === 1).length;
    if (n > 1 || kids.some((c) => c.o$t === 3)) wrong();
    if (n === 1 && (has(1) || (replacing ? follows(child.o$n, 10) : child && follows(child, 10)))) wrong();
  } else if (k === 1) {
    if (has(1) || (replacing ? follows(child.o$n, 10) : child && follows(child, 10))) wrong();
  } else if (k === 10) {
    if (has(10)) wrong();
    if (child) { for (let c = parent.o$f; c && c !== child; c = c.o$n) if (c.o$t === 1) wrong(); } else if (has(1)) wrong();
  }
};
const preInsert = (node, parent, child) => {
  checkInsert(node, parent, child, false);
  insert(node, parent, child === node ? node.o$n : child);
  flush();
  return node;
};

// Trees that are not in the page live as long as a script has one of their nodes. `objects` would hold them for ever, so now and then they are
// put to sleep: it forgets them, and all of one tree hold each other (`o$k`). Whoever touches one wakes its tree. When JavaScriptCore has
// thrown the objects away, the numbers are free again. Contents of templates and shadow roots are trees of their own that hold their owner.

const asleep = kin ? kin.asleep : new Map();
const wakeGroup = (g) => { asleep.delete(g.root); const all = g.ref.deref(); if (all !== undefined) { tally.loosened += all.length; for (let k = 0; k < all.length; k++) { objects[g.numbers[k]] = all[k]; all[k].o$k = null; } } };
const wakeWith = (n) => { const g = asleep.get(rootAt(n.o$i)); if (g !== undefined) wakeGroup(g); if (objects[n.o$i] !== n) throw new TypeError('this node is broken'); };
const toSleep = (root) => {
  const all = [], numbers = [];
  for (let i = root; i > 0; i = afterAt(i, root)) { const n = objects[i]; if (n !== undefined) { all.push(n); numbers.push(i); } }
  for (const n of all) n.o$k = all;
  for (const i of numbers) objects[i] = undefined;
  asleep.set(root, { root, ref: new WeakRef(all), numbers });
};
const sweep = () => {
  if (tally.someRanges) ranges();
  for (const g of asleep.values()) if (g.ref.deref() === undefined && native.tFree(g.root, true) === 1) { asleep.delete(g.root); for (const p of gauge?.pages.values() ?? []) if (p.roots.includes(g.root)) p.roots.splice(p.roots.indexOf(g.root), 1); }
  for (const root of native.tRoots()) {
    if (asleep.has(root)) continue;
    let top = root, left = 1000; for (let n; --left > 0 && (n = objects[top]) && (n = n.o$owner ?? n.o$host ?? n.o$box?.e);) { top = rootAt(n.o$i); if (asleep.has(top)) break; }
    if (top === 1 || left === 0) continue;
    toSleep(root);
  }
  tally.loosened = 0;
};
/** Is it time for that? Seldom enough that it costs little for each node. */
const maySweep = () => tally.loosened > 256 + (Tw[1] >>> 9);

/** Hangs a node in, without anything else. */
const link = (n, parent, child) => { native.tPut(numberOf(parent), numberOf(n), child ? numberOf(child) : 0); };
const unlink = (n) => { tally.loosened++; native.tOut(numberOf(n)); };
/** Changes of a node that its own kind wants to know: `kids(n)`. */
const childrenChanged = (p) => { p.o$hook?.kids?.(p); };

const insert = (node, parent, child, quiet = false) => {
  if (node.o$t === 11 && nobodyLooks() && node.o$d === docOf(parent)) { insertAll(node, parent, child); return; }
  const nodes = node.o$t === 11 ? childrenOf(node) : [node];
  if (!nodes.length) return;
  if (node.o$t === 11) {
    for (const n of nodes) remove(n, true);
    if (tally.watchers) record(node, 'childList', { removed: nodes });
  }
  if (child && tally.someRanges) { const i = indexOf(child); for (const r of ranges()) { if (r.o$sn === parent && r.o$so > i) r.o$so += nodes.length; if (r.o$en === parent && r.o$eo > i) r.o$eo += nodes.length; } }
  const prev = child ? child.o$v : parent.o$l, doc = docOf(parent);
  reshape();
  for (const n of nodes) {
    if (n.o$p) remove(n);
    if (n.o$d !== doc) adopt(n, doc);
    link(n, parent, child);
    if (tally.shadows) slotsChanged(parent, n);
    if (parent.o$c) connect(n);
    else if (tally.someCustom && parent.o$host) upgradeIn(n);
  }
  // Again: constructors of custom elements ran in between and may have asked for something.
  if (tally.someCustom) reshape();
  if (tally.watchers && !quiet) record(parent, 'childList', { added: nodes, prev, next: child });
  childrenChanged(parent);
};

/** Nothing has to be told of each single node that comes or goes. */
const nobodyLooks = () => !tally.watchers && !tally.someRanges && !tally.shadows;
/** All of a fragment at once, without objects for what is in it. */
const insertAll = (from, parent, child) => {
  const f = numberOf(from), p = numberOf(parent), end = child ? numberOf(child) : 0, first = Tf[f];
  if (first === 0) return;
  native.tMove(f, p, end); reshape();
  if (parent.o$c) for (let c = first; c !== end; c = Tn[c]) connectAt(c);
  if (tally.someCustom) reshape();
  childrenChanged(parent);
};
/** All children go. Those that no script has ever seen are gone for good, and their numbers are used again. */
const removeAll = (parent) => {
  const p = numberOf(parent), on = parent.o$c && rootOf(parent).o$view;
  for (let c = Tf[p]; c > 0;) {
    const next = Tn[c]; let ids = null;
    if (objects[c] === undefined) {
      if (on) for (let i = c; i > 0; i = afterAt(i, c)) if (Tw[i] & HAS_ID) (ids ??= []).push(native.tIdOf(i));
      if (native.tFree(c) === 1) { if (ids) for (const id of ids) idGone(1, id); c = next; continue; }
    }
    remove(nodeAt(c), true); c = next;
  }
  reshape(); childrenChanged(parent);
};

const remove = (n, quiet = false) => {
  const p = n.o$p;
  if (tally.someRanges) {
    const i = indexOf(n);
    for (const r of ranges()) {
      if (holds(n, r.o$sn)) { r.o$sn = p; r.o$so = i; } if (holds(n, r.o$en)) { r.o$en = p; r.o$eo = i; }
      if (r.o$sn === p && r.o$so > i) r.o$so--; if (r.o$en === p && r.o$eo > i) r.o$eo--;
    }
    iteratorsBefore(n);
  }
  const prev = n.o$v, next = n.o$n, slots = tally.shadows ? slotsBefore(n) : null;
  reshape();
  if (tally.watchers) for (let a = p; a; a = a.o$p) for (const r of a.o$x?.watch ?? []) if (r.o.subtree) (more(n).watch ??= []).push({ m: r.m, o: r.o, source: r });
  unlink(n);
  if (n.o$c) disconnect(n, p);
  if (tally.shadows) slotsChanged(p, n, slots);
  if (tally.watchers && !quiet) record(p, 'childList', { removed: [n], prev, next });
  childrenChanged(p);
};

/** All nodes from this one down are in the document now. */
/** A shadow tree outside of the document: its elements become custom ones, but nothing is told that it is in the document. */
const upgradeIn = (n) => { const top = numberOf(n); for (let i = top; i > 0; i = afterAt(i, top)) if (Tw[i] & CAN_BE_CUSTOM && (Tw[i] & 15) === 1) { const e = nodeAt(i); if (e.o$ce === 0 && isCustom(e)) tryUpgrade(e); } };
const connect = (n) => connectAt(numberOf(n));
const connectAt = (top) => {
  let view;
  for (let i = top; i > 0; i = afterAt(i, top)) {
    const w = Tw[i]; let n = objects[i];
    if (w & HAS_ID && (w & 15) === 1) { view ??= !!nodeAt(rootAt(top)).o$view; if (view) nameThe(native.tIdOf(i)); }
    if (n === undefined) { if ((w & 15) !== 1 || !tally.someCustom || !(w & CAN_BE_CUSTOM)) continue; n = nodeAt(i); }
    n.o$c = true;
    if (n.o$t !== 1) continue;
    if (n.o$ce === 2) { const d = n.o$x.def, f = tally.moving ? null : d.connected; if (f) react(n, () => { d.guard(f, n); }); if (d.form && !tally.moving) formNews(n); } else if (tally.someCustom && n.o$ce === 0 && isCustom(n)) tryUpgrade(n);
    if (n.o$hook?.in) tally.inserted.push([n, n.o$hook.in]);
    const s = n.o$x?.shadow;
    if (s) { s.o$c = true; for (let c = Tf[s.o$i]; c > 0; c = Tn[c]) connectAt(c); }
  }
};
const disconnect = (n, from) => disconnectAt(numberOf(n), rootAt(numberOf(from)));
const disconnectAt = (top, root) => {
  const view = nodeAt(root).o$view;
  for (let i = top; i > 0; i = afterAt(i, top)) {
    const w = Tw[i], n = objects[i];
    if (view && w & HAS_ID && (w & 15) === 1) idGone(root, native.tIdOf(i));
    if (n === undefined) continue;
    n.o$c = false; tally.loosened++;
    if (n.o$t !== 1) continue;
    if (n.o$ce === 2) { const d = n.o$x.def, f = tally.moving ? null : d.disconnected; if (f) react(n, () => { d.guard(f, n); }); if (d.form && !tally.moving) formNews(n); }
    n.o$hook?.out?.(n);
    if (n === tally.focus) tally.focus = null;
    const s = n.o$x?.shadow;
    if (s) { s.o$c = false; for (let c = Tf[s.o$i]; c > 0; c = Tn[c]) disconnectAt(c, s.o$i); }
  }
};
/** The element that has the keys. */
const replace = (old, node, parent) => {
  if (old.o$p !== parent) { if (![1, 9, 11].includes(parent.o$t)) fail('HierarchyRequestError', 'this node can have no children'); for (let p = parent; p; p = p.o$p ?? p.o$host ?? p.o$owner) if (p === node) fail('HierarchyRequestError', 'a node cannot be put into itself'); fail('NotFoundError', 'the node to be replaced is no child of this node'); }
  checkInsert(node, parent, old, true);
  let next = old.o$n; if (next === node) next = node.o$n;
  const prev = old.o$v, nodes = node.o$t === 11 ? childrenOf(node) : [node];
  let removed = [];
  if (old !== node) { removed = [old]; remove(old, true); }
  insert(node, parent, next, true);
  if (tally.watchers) record(parent, 'childList', { added: nodes, removed, prev: prev === node ? prev.o$v : prev, next });
  flush();
  return old;
};
const replaceAll = (node, parent) => {
  if (nobodyLooks()) { removeAll(parent); if (node) insert(node, parent, null); flush(); return; }
  const removed = childrenOf(parent), added = !node ? [] : node.o$t === 11 ? childrenOf(node) : [node];
  for (const c of removed) remove(c, true);
  if (node) insert(node, parent, null, true);
  if (tally.watchers && (removed.length || added.length)) record(parent, 'childList', { added, removed });
  flush();
};
const adopt = (top, doc) => {
  const old = docOf(top);
  if (top.o$p) remove(top);
  if (old === doc) return;
  if (old.o$x?.reg) for (let i = numberOf(top), t = i; i > 0; i = afterAt(i, t)) nodeAt(i);
  adoptIn(top, doc, old); if (tally.policed) styledIn(doc);
};
/** Only those with an object know their document. `old`: the kinds of elements are told. */
const adoptIn = (top, doc, old) => {
  const t = numberOf(top);
  for (let i = t; i > 0; i = afterAt(i, t)) {
    let n = objects[i]; if (n === undefined) { if (!tally.registries || old === undefined || objects[Tp[i]]?.o$x?.reg === undefined || (Tw[i] & 15) !== 1) continue; n = nodeAt(i); }
    if (clan !== null) dressFor(n, doc); n.o$d = doc; if (n.o$t !== 1) continue;
    if (old === undefined && n.o$content) n.o$hook?.adopt?.(n, doc);
    if (old !== undefined) {
    if (tally.registries) moveReg(n, old, doc);
    if (n.o$x?.attrs) for (const a of n.o$x.attrs.values()) a.o$d = doc;
    if (n.o$ce === 2) { const d = n.o$x.def, f = d.adopted; if (f) react(n, () => { d.guard(f, n, old, doc); }); }
    n.o$hook?.adopt?.(n, doc);
    }
    const s = n.o$x?.shadow; if (s) { s.o$d = doc; if (tally.registries && old !== undefined) moveReg(s, old, doc); for (let c = Tf[s.o$i]; c > 0; c = Tn[c]) if (objects[c] !== undefined || Tf[c] !== 0) adoptIn(nodeAt(c), doc, old); }
  }
};

const copyOne = (n, doc, fall) => {
  switch (n.o$t) {
    case 1: {
      const c = makeElement(doc, n.o$q, n.o$u, n.o$r, n.o$x?.is ?? null, false, tally.registries ? copyReg(n, doc, fall) : undefined); if (n.o$x?.keep) more(c).keep = true;
      if (n.o$a) { if (c.o$ce || c.o$hook?.attr) for (let i = 0; i < n.o$a.length; i += 2) putAttr(c, n.o$a[i], n.o$a[i + 1]); else { c.o$a = n.o$a.slice(); const id = attr(c, 'id'); if (id) native.tSetId(c.o$i, id); } }
      if (c.o$a) for (let i = 0; i < c.o$a.length; i += 2) if (typeof c.o$a[i] === 'string' && c.o$a[i].startsWith('on')) attrHandler(c, c.o$a[i], c.o$a[i + 1]);
      n.o$hook?.copy?.(n, c); if (tally.policed && hasAttr(n, 'style')) { isShut(n); if (n.o$x?.shut !== undefined) more(c).shut = n.o$x.shut; } if (n.o$x?.nonce) more(c).nonce = n.o$x.nonce;
      return c;
    }
    case 2: return makeAttr(doc, n.o$q, n.o$u, n.o$r, n.value);
    case 3: return makeText(doc, n.o$s);
    case 4: return makeData(CDATASection, 4, doc, n.o$s);
    case 7: { const c = makeData(ProcessingInstruction, 7, doc, n.o$s); c.o$q = n.o$q; noteMark(c); return c; }
    case 8: return makeData(Comment, 8, doc, n.o$s);
    case 9: return makeDocument(n.o$html, n.o$kind, n);
    case 10: return makeDoctype(doc, n.o$q, n.o$pub, n.o$sys);
    case 11: return makeFragment(doc);
  }
};
/** `fall`: the registry for what has none, and undefined to leave it so. */
const copy = (top, doc, deep, fall) => {
  const first = copyOne(top, doc, fall); if (tally.policed) styledIn(doc);
  if (first.o$t === 9) doc = first;
  // A root without a registry stays without one, and so does what is in it.
  const ofRoot = (s) => { const g = s.o$x?.reg !== undefined ? s.o$x.reg : docOf(s).o$x?.reg; return g?.o$docs ? g : g === null || noReg(docOf(s)) ? noneIn(doc) : globalIn(doc); };
  /** In an element that is to stay without one nothing takes `fall`. */
  const fallFor = (n) => { if (fall && tally.registries) for (let p = n.o$p; p; p = p === top ? null : p.o$p) if (p.o$x?.keep && regOf(p) === null) return null; return fall; };
  const roots = (a, b) => {
    const s = a.o$x?.shadow;
    if (s?.o$clonable) { const r = attachShadow(b, { mode: s.o$mode, clonable: true, serializable: s.o$serial, delegatesFocus: s.o$delegates, slotAssignment: s.o$manual ? 'manual' : 'named' }, ofRoot(s), !!s.o$x?.keep); if (s.o$x?.keep) more(r).keep = true; r.o$declared = s.o$declared; r.o$known ||= s.o$declared && s.o$known; for (let c = s.o$f; c; c = c.o$n) link(copy(c, doc, true), r, null); }
    if (deep && a.o$content) for (let c = a.o$content.o$f; c; c = c.o$n) link(copy(c, a.o$content.o$d, true), b.o$content, null);
  };
  if (top.o$t === 1) roots(top, first);
  if (!deep || top.o$t === 2) return first;
  // What no script has seen, Blood copies on its own.
  const t = numberOf(top), from = docOf(top), plain = !tally.registries || (!from.o$x?.reg && !doc.o$x?.reg && (fall ? fall === registryAt(doc) : from === doc || !noReg(from))); let to = numberOf(first);
  for (let i = Tf[t]; i > 0;) {
    const k = plain && objects[i] === undefined ? native.tCopy(i, tally.someCustom) : 0;
    if (k !== 0) { seeNew(); native.tPut(to, k, 0); } else {
      const n = nodeAt(i), c = copyOne(n, doc, fallFor(n));
      native.tPut(to, c.o$i, 0);
      if (n.o$t === 1) roots(n, c);
      if (Tf[i] !== 0) { i = Tf[i]; to = c.o$i; continue; }
      childrenChanged(c);
    }
    while (i > 0 && Tn[i] === 0) { i = Tp[i]; if (i === t) { i = 0; break; } childrenChanged(nodeAt(to)); to = Tp[to]; }
    if (i !== 0) i = Tn[i];
  }
  childrenChanged(first);
  return first;
};

const equal = (a, b) => {
  for (;;) {
    if (a.o$t !== b.o$t) return false;
    switch (a.o$t) {
      case 1: if (a.o$q !== b.o$q || a.o$u !== b.o$u || a.o$r !== b.o$r || !sameAttrs(a, b)) return false; break;
      case 2: if (a.o$q !== b.o$q || a.o$u !== b.o$u || a.value !== b.value) return false; break;
      case 10: if (a.o$q !== b.o$q || a.o$pub !== b.o$pub || a.o$sys !== b.o$sys) return false; break;
      case 7: if (a.o$q !== b.o$q) return false; // falls through
      case 3: case 4: case 8: if (a.o$s !== b.o$s) return false; break;
    }
    let x = a.o$f, y = b.o$f;
    for (; x && y; x = x.o$n, y = y.o$n) if (!equal(x, y)) return false;
    return !x && !y;
  }
};
const sameAttrs = (a, b) => {
  const x = a.o$a ?? [], y = b.o$a ?? [];
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i += 2) {
    const k = x[i]; let ok = false;
    for (let j = 0; j < y.length; j += 2) if (y[j + 1] === x[i + 1] && (y[j] === k || (typeof k === 'object' && typeof y[j] === 'object' && y[j].l === k.l && y[j].u === k.u))) { ok = true; break; }
    if (!ok) return false;
  }
  return true;
};

// ---- What came before and after others: for elements, texts and the like

const toNode = (list, doc) => {
  const nodes = []; for (const x of list) nodes.push(x instanceof Node ? x : makeText(doc, str(x)));
  if (nodes.length === 1) return nodes[0];
  const f = makeFragment(doc);
  for (const n of nodes) preInsert(n, f, null);
  return f;
};
const childNode = {
  before(...list) { const p = this.o$p; if (!p) return; let v = this.o$v; while (v && list.includes(v)) v = v.o$v; const n = toNode(list, docOf(this)); preInsert(n, p, v ? v.o$n : p.o$f); },
  after(...list) { const p = this.o$p; if (!p) return; let v = this.o$n; while (v && list.includes(v)) v = v.o$n; const n = toNode(list, docOf(this)); preInsert(n, p, v); },
  replaceWith(...list) { const p = this.o$p; if (!p) return; let v = this.o$n; while (v && list.includes(v)) v = v.o$n; const n = toNode(list, docOf(this)); if (this.o$p === p) replace(this, n, p); else preInsert(n, p, v); },
  remove() { if (this.o$p) { remove(this); flush(); } },
};
const between = {
  get previousElementSibling() { let i = Tv[this.o$i]; while (i > 0 && (Tw[i] & 15) !== 1) i = Tv[i]; return nodeAt(i); },
  get nextElementSibling() { let i = Tn[this.o$i]; while (i > 0 && (Tw[i] & 15) !== 1) i = Tn[i]; return nodeAt(i); },
  beforeHTMLUnsafe(s) { const f = besideText(this, html(s)); if (f) preInsert(f, this.o$p, this); },
  afterHTMLUnsafe(s) { const f = besideText(this, html(s)); if (f) preInsert(f, this.o$p, this.o$n); },
  replaceWithHTMLUnsafe(s) { const f = besideText(this, html(s)); if (f) replace(this, f, this.o$p); },
  streamBeforeHTMLUnsafe() { return textSink((s) => this.beforeHTMLUnsafe(s)); },
  streamAfterHTMLUnsafe() { return textSink((s) => this.afterHTMLUnsafe(s)); },
  streamReplaceWithHTMLUnsafe() { return textSink((s) => this.replaceWithHTMLUnsafe(s)); },
};
/** Text as nodes for a place beside this one. `null`: it stands nowhere. */
const besideText = (n, s) => { const p = n.o$p; return !p ? null : parseInside(s, p.o$t === 1 ? p : makeElement(docOf(n), 'body', HTML, null, null, false), true); };
const parentNode = {
  get children() { const x = more(this); return x.elements ?? (x.elements = liveList(HTMLCollection, elementsOf, this)); },
  get firstElementChild() { let i = Tf[this.o$i]; while (i > 0 && (Tw[i] & 15) !== 1) i = Tn[i]; return nodeAt(i); },
  get lastElementChild() { let i = Tl[this.o$i]; while (i > 0 && (Tw[i] & 15) !== 1) i = Tv[i]; return nodeAt(i); },
  get childElementCount() { let n = 0; for (let i = Tf[this.o$i]; i > 0; i = Tn[i]) if ((Tw[i] & 15) === 1) n++; return n; },
  prepend(...list) { const n = toNode(list, docOf(this)); preInsert(n, this, this.o$f); },
  append(...list) { const n = toNode(list, docOf(this)); preInsert(n, this, null); },
  replaceChildren(...list) { const n = toNode(list, docOf(this)); checkInsert(n, this, null, false); replaceAll(n, this); },
  moveBefore(n, child) {
    asNode(n, 'the first argument'); if (child !== null && child !== undefined) asNode(child, 'the second argument');
    if (rootOf(n) !== rootOf(this) || n.o$c !== this.o$c || ![1, 3, 4, 7, 8].includes(n.o$t)) fail('HierarchyRequestError', 'only a node of the same tree can be moved');
    checkInsert(n, this, child ?? null, false); if (child === n) child = n.o$n;
    if (!tally.someCustom) { insert(n, this, child ?? null); flush(); return; }
    // Custom elements that know of moves are told that; the others come and go.
    const list = []; if (n.o$c && n.o$t === 1) for (const e of [n, ...everywhere(n)]) if (e.o$ce === 2) list.push(e);
    tally.moving = true; try { insert(n, this, child ?? null); } finally { tally.moving = false; }
    for (const e of list) { const d = e.o$x.def; if (d.moved) react(e, () => { d.guard(d.moved, e); }); else { if (d.disconnected) react(e, () => { d.guard(d.disconnected, e); }); if (d.connected) react(e, () => { d.guard(d.connected, e); }); } if (d.form) formNews(e); }
    flush();
  },
  querySelector(s) { need(arguments, 1, 'querySelector'); return select(str(s), this, true); },
  querySelectorAll(s) { need(arguments, 1, 'querySelectorAll'); return fixedList(select(str(s), this, false)); },
};
const mix = (C, ...from) => { for (const f of from) for (const k of Object.keys(f)) { const d = Object.getOwnPropertyDescriptor(f, k); d.enumerable = true; define(C.prototype, k, d); } };
const UNSCOPABLE = { before: true, after: true, replaceWith: true, remove: true, prepend: true, append: true, replaceChildren: true, slot: true };

// ---- Text

const setData = (n, s) => replaceData(n, 0, n.o$s.length, s);
const replaceData = (n, at, count, data) => {
  const old = n.o$s, size = old.length;
  if (at > size) fail('IndexSizeError', 'behind the end of the text');
  if (at + count > size) count = size - at;
  if (tally.watchers) record(n, 'characterData', { old });
  n.o$s = old.slice(0, at) + data + old.slice(at + count);
  touch(); soiled(n.o$i); if (n.o$t === 7) noteMark(n);
  if (tally.someRanges) for (const r of ranges()) {
    if (r.o$sn === n && r.o$so > at) r.o$so = r.o$so <= at + count ? at : r.o$so + data.length - count;
    if (r.o$en === n && r.o$eo > at) r.o$eo = r.o$eo <= at + count ? at : r.o$eo + data.length - count;
  }
  if (n.o$p) childrenChanged(n.o$p);
};
class CharacterData extends Node {
  get data() { return this.o$s; }
  set data(v) { setData(this, v === null ? '' : str(v)); }
  get length() { return this.o$s.length; }
  get o$nv() { return this.o$s; }
  set o$nv(v) { setData(this, v === null || v === undefined ? '' : str(v)); }
  get o$tx() { return this.o$s; }
  set o$tx(v) { setData(this, v === null || v === undefined ? '' : str(v)); }
  substringData(at, n) { need(arguments, 2, 'substringData'); at = u32(at); if (at > this.o$s.length) fail('IndexSizeError', 'behind the end of the text'); return this.o$s.substr(at, u32(n)); }
  appendData(s) { need(arguments, 1, 'appendData'); replaceData(this, this.o$s.length, 0, str(s)); }
  insertData(at, s) { need(arguments, 2, 'insertData'); replaceData(this, u32(at), 0, str(s)); }
  deleteData(at, n) { need(arguments, 2, 'deleteData'); replaceData(this, u32(at), u32(n), ''); }
  replaceData(at, n, s) { need(arguments, 3, 'replaceData'); replaceData(this, u32(at), u32(n), str(s)); }
}
mix(CharacterData, childNode, between);
define(CharacterData.prototype, Symbol.unscopables, { value: { __proto__: null, before: true, after: true, replaceWith: true, remove: true }, configurable: true });
/** Text for a place in the page, piece by piece. It is read when all of it is there. */
const textSink = (done) => { let all = ''; return new WritableStream({ write(s) { all += html(s); }, close() { done(all); } }); };
class Text extends CharacterData {
  constructor(s = '') { return makeText(document, str(s)); }
  get o$nm() { return '#text'; }
  get wholeText() { let n = this; while (n.o$v && (n.o$v.o$t === 3 || n.o$v.o$t === 4)) n = n.o$v; let out = ''; for (; n && (n.o$t === 3 || n.o$t === 4); n = n.o$n) out += n.o$s; return out; }
  get assignedSlot() { return openSlot(this); }
  splitText(at) {
    at = u32(at); const size = this.o$s.length;
    if (at > size) fail('IndexSizeError', 'behind the end of the text');
    const n = makeText(docOf(this), this.o$s.slice(at)), p = this.o$p;
    if (p) {
      insert(n, p, this.o$n);
      const i = indexOf(this) + 1;
      for (const r of ranges()) {
        if (r.o$sn === this && r.o$so > at) { r.o$sn = n; r.o$so -= at; } if (r.o$en === this && r.o$eo > at) { r.o$en = n; r.o$eo -= at; }
        if (r.o$sn === p && r.o$so === i) r.o$so++; if (r.o$en === p && r.o$eo === i) r.o$eo++;
      }
    }
    replaceData(this, at, size - at, '');
    flush();
    return n;
  }
}
class CDATASection extends Text { get o$nm() { return '#cdata-section'; } }
/** What an instruction says, read like attributes: a map, empty when any of it is not one. */
const saidBy = (n) => {
  const out = new Map(), s = n.o$s, one = /[ \t\r\n]*([^ \t\r\n="'<>&\/?]+)[ \t\r\n]*=[ \t\r\n]*(?:"([^"<]*)"|'([^'<]*)')(?=[ \t\r\n]|$)/y;
  while (one.lastIndex < s.length) {
    const at = one.lastIndex, m = one.exec(s); if (m === null) return /[^ \t\r\n]/.test(s.slice(at)) ? new Map() : out;
    const v = m[2] ?? m[3]; if (out.has(m[1]) || !XMLWHOLE.test(m[1]) || /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/.test(v)) return new Map();
    out.set(m[1], v.replace(/&(?:(amp|lt|gt|quot|apos)|#(\d+)|#x([\da-fA-F]+));/g, (_, k, d, x) => k ? { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[k] : String.fromCodePoint(Math.min(parseInt(d ?? x, d ? 10 : 16), 0x10ffff))));
  }
  return out;
};
const saysNow = (n, all) => { setData(n, [...all].map(([k, v]) => `${k}="${v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}"`).join(' ')); };
/** The instructions that mark a place for a later `<template for>`, by the name they had once: a page can have thousands. */
const laterPlaces = kin ? kin.laterPlaces : new Map();
const noteMark = (n) => { if (n.o$q !== 'marker' && n.o$q !== 'start') return; const k = saidBy(n).get('name'); if (!k) return; let all = laterPlaces.get(k); if (all === undefined) laterPlaces.set(k, all = tally.row()); if (!all.some((r) => r.deref() === n)) all.push(new WeakRef(n)); };
/** The first of them in a tree that has this name. */
const markIn = (name, scope) => {
  const all = laterPlaces.get(name); if (all === undefined) return null; let first = null, gone = false;
  for (const r of all) { const n = r.deref(); if (n === undefined) { gone = true; continue; } if (saidBy(n).get('name') === name && n !== scope && holds(scope, n) && (first === null || first.compareDocumentPosition(n) & 2)) first = n; }
  if (gone) { const left = all.filter((r) => r.deref() !== undefined); if (left.length) laterPlaces.set(name, left); else laterPlaces.delete(name); }
  return first;
};
const makeInstruction = (doc, t, s) => { if (!XMLWHOLE.test(t) || s.includes('?>')) fail('InvalidCharacterError', 'this cannot be in a processing instruction'); const p = makeData(ProcessingInstruction, 7, doc, s); p.o$q = t; noteMark(p); return p; };
class ProcessingInstruction extends CharacterData {
  constructor(t, s = '') { need(arguments, 1, 'ProcessingInstruction'); return makeInstruction(document, str(t), str(s)); }
  get o$nm() { return this.o$q; }
  get target() { return this.o$q; }
  get sheet() { return null; }
  hasAttributes() { return saidBy(this).size > 0; }
  getAttributeNames() { return [...saidBy(this).keys()]; }
  getAttribute(k) { need(arguments, 1, 'getAttribute'); return saidBy(this).get(str(k)) ?? null; }
  hasAttribute(k) { need(arguments, 1, 'hasAttribute'); return saidBy(this).has(str(k)); }
  setAttribute(k, v) { need(arguments, 2, 'setAttribute'); k = str(k); v = str(v); if (badName(k, true)) fail('InvalidCharacterError', `"${k}" is no name of an attribute`); saysNow(this, saidBy(this).set(k, v)); }
  removeAttribute(k) { need(arguments, 1, 'removeAttribute'); const all = saidBy(this); if (all.delete(str(k))) saysNow(this, all); }
  toggleAttribute(k, on) { need(arguments, 1, 'toggleAttribute'); k = str(k); if (badName(k, true)) fail('InvalidCharacterError', `"${k}" is no name of an attribute`); const all = saidBy(this), has = all.has(k); on = on === undefined ? !has : !!on; if (on === has) return on; if (on) all.set(k, ''); else all.delete(k); saysNow(this, all); return on; }
}
class Comment extends CharacterData { constructor(s = '') { return makeData(Comment, 8, document, str(s)); } get o$nm() { return '#comment'; } }
const dataMaker = (C) => { const M = function (type, doc, s, i) { this.o$t = type; this.o$d = doc; this.o$i = i ?? newNumber(this, type, 0, 0); this.o$c = false; this.o$k = null; this.o$x = null; this.o$e = null; this.o$s = s; }; M.prototype = C.prototype; return M; };
const TextMaker = dataMaker(Text), CommentMaker = dataMaker(Comment), dataMakers = new Map([[Comment, CommentMaker], ...[CDATASection, ProcessingInstruction].map((C) => [C, dataMaker(C)])]);
const makeText = (doc, s) => new TextMaker(3, doc, s);
const makeData = (C, type, doc, s) => new (dataMakers.get(C))(type, doc, s);

// ---- Attributes
//
// An element has them in one flat list: name, value, name, value. A name is a text. Only one with a namespace is an object `{q, l, u, p}`:
// whole name, local name, namespace, prefix. Objects for attributes are made when somebody asks for them.

const attr = (e, name) => { const a = e.o$a; if (a !== null) for (let i = 0; i < a.length; i += 2) if (a[i] === name) return a[i + 1]; return null; };
const hasAttr = (e, name) => attr(e, name) !== null;
/** By the whole name, as `getAttribute` looks. */
const findAttr = (e, name) => { const a = e.o$a; if (a !== null) for (let i = 0; i < a.length; i += 2) if (a[i] === name || a[i].q === name) return i; return -1; };
const findAttrNS = (e, ns, local) => { const a = e.o$a; if (a !== null) for (let i = 0; i < a.length; i += 2) if (ns === null ? a[i] === local || (a[i].u === null && a[i].l === local) : a[i].u === ns && a[i].l === local) return i; return -1; };
const setAttr = (e, name, value) => {
  const a = e.o$a;
  if (a !== null) for (let i = 0; i < a.length; i += 2) if (a[i] === name) { changeAttr(e, i, value); return; }
  addAttr(e, name, value);
};
const addAttr = (e, key, value) => {
  if (e.o$a === null) e.o$a = [key, value]; else e.o$a.push(key, value);
  attrChanged(e, key, null, value);
};
const changeAttr = (e, i, value) => { const old = e.o$a[i + 1], key = e.o$a[i]; e.o$a[i + 1] = value; attrChanged(e, key, old, value); };
const dropAttr = (e, i) => {
  const [key, old] = e.o$a.splice(i, 2), n = e.o$x?.attrs?.get(typeof key === 'string' ? key : key.u + ' ' + key.l);
  if (n) { n.o$el = null; n.o$value = old; e.o$x.attrs.delete(typeof key === 'string' ? key : key.u + ' ' + key.l); }
  if (!e.o$a.length) e.o$a = null;
  attrChanged(e, key, old, null);
};
/** Without looking whether it is there. For copies and what comes from the parser. */
const putAttr = (e, key, value) => { if (e.o$a === null) e.o$a = [key, value]; else e.o$a.push(key, value); if (typeof key === 'string') { if (key === 'id') native.tSetId(numberOf(e), value); e.o$hook?.attr?.(e, key, null, value); } if (e.o$ce === 2) customAttr(e, key, null, value); };
const removeAttr = (e, name) => { const a = e.o$a; if (a !== null) for (let i = 0; i < a.length; i += 2) if (a[i] === name) { dropAttr(e, i); return; } };
const attrHandler = (e, name, value) => { if (e.onclick === undefined && !(name in e)) return; if (name in e) { const type = name.slice(2); const on = e.o$q === 'body' && OF_BODY.has(type) ? G : e; if (on !== G || e.o$d.o$view) { if (tally.policed && value !== null && refusesText(e.o$d, 'script-src-attr', value, e)) value = null; setHandler(on, type, value); if (tally.policed && value !== null) handlerOf(on, type).held = true; } } };
const attrChanged = (e, key, old, value) => {
  if (tally.watchers) record(e, 'attributes', { old, name: typeof key === 'string' ? key : key.l, ns: typeof key === 'string' ? null : key.u });
  touch(); soiled(e.o$i);
  if (typeof key === 'string') {
    if (key === 'id') { if (old !== value) { const i = numberOf(e); native.tSetId(i, value ?? ''); if (e.o$c) { const r = rootAt(i); if (nodeAt(r).o$view) { if (old) idGone(r, old); if (value) nameThe(value); } } } }
    else if (key === 'style') { if (tally.policed) styleGiven(e, value); if (e.o$x?.style) e.o$x.style.o$read = null; }
    else if (key === 'slot' || key === 'name') { if (key === 'name' && value) namesGiven.add(value); if (tally.shadows) slotRenamed(e, key, old, value); }
    else if (key === 'nonce') { if (e.o$x?.nonce !== undefined) e.o$x.nonce = value ?? ''; }
    else if (key.charCodeAt(0) === 111 && key.charCodeAt(1) === 110) attrHandler(e, key, value);
    e.o$hook?.attr?.(e, key, old, value);
  }
  if (e.o$ce === 2) customAttr(e, key, old, value);
  if (tally.formed?.size && key === 'id') formsNews();
  if (tally.waiting.length) flush();
};
class Attr extends Node {
  get o$nm() { return this.name; }
  get name() { return this.o$r ? this.o$r + ':' + this.o$q : this.o$q; }
  get localName() { return this.o$q; }
  get prefix() { return this.o$r; }
  get namespaceURI() { return this.o$u; }
  get ownerElement() { return this.o$el; }
  get specified() { return true; }
  get value() { return this.o$el ? this.o$el.o$a[this.o$at()+1] : this.o$value; }
  set value(v) { v = str(v); if (this.o$el) changeAttr(this.o$el, this.o$at(), v); else this.o$value = v; }
  get o$nv() { return this.value; }
  set o$nv(v) { this.value = v === null || v === undefined ? '' : v; }
  get o$tx() { return this.value; }
  set o$tx(v) { this.value = v === null || v === undefined ? '' : v; }
  o$at() { return findAttrNS(this.o$el, this.o$u, this.o$q); }
}
const AttrMaker = makerOf(Attr);
const makeAttr = (doc, local, ns, prefix, value) => { const a = new AttrMaker(2, doc, 0); a.o$q = local; a.o$u = ns; a.o$r = prefix; a.o$value = value; a.o$el = null; return a; };
const keyText = (key) => typeof key === 'string' ? key : key.u + ' ' + key.l;
const attrNode = (e, i) => {
  if (i < 0) return null;
  const key = e.o$a[i], all = more(e).attrs ??= new Map(), k = keyText(key);
  let n = all.get(k);
  if (!n) { n = typeof key === 'string' ? makeAttr(e.o$d, key, null, null, '') : makeAttr(e.o$d, key.l, key.u, key.p, ''); n.o$el = e; all.set(k, n); }
  return n;
};
const attributeNodes = (e) => { const out = []; for (let i = 0; i < (e.o$a?.length ?? 0); i += 2) out.push(attrNode(e, i)); return out; };
const keyOf = (a) => a.o$u === null && a.o$r === null ? a.o$q : { q: a.name, l: a.o$q, u: a.o$u, p: a.o$r };
const giveAttrNode = (e, a) => {
  if (!(a instanceof Attr)) throw new TypeError('no Attr');
  if (a.o$el && a.o$el !== e) fail('InUseAttributeError', 'this attribute belongs to another element');
  if (a.o$el === e) return a;
  const i = findAttrNS(e, a.o$u, a.o$q), value = a.o$value;
  let old = null;
  const all = more(e).attrs ??= new Map();
  if (i >= 0) { old = attrNode(e, i); const was = e.o$a[i + 1]; old.o$el = null; old.o$value = was; e.o$a[i] = keyOf(a); a.o$d = e.o$d; a.o$el = e; all.set(keyText(e.o$a[i]), a); changeAttr(e, i, value); }
  else { a.o$d = e.o$d; a.o$el = e; const k = keyOf(a); all.set(keyText(k), a); addAttr(e, k, value); }
  return old;
};
class NamedNodeMap {
  constructor() { illegal(); }
  get length() { return (this.o$el.o$a?.length ?? 0) / 2; }
  item(i) { need(arguments, 1, 'item'); i = u32(i); return i < this.length ? attrNode(this.o$el, i * 2) : null; }
  getNamedItem(k) { need(arguments, 1, 'getNamedItem'); return this.o$el.getAttributeNode(k); }
  getNamedItemNS(ns, k) { need(arguments, 2, 'getNamedItemNS'); return this.o$el.getAttributeNodeNS(ns, k); }
  setNamedItem(a) { need(arguments, 1, 'setNamedItem'); return giveAttrNode(this.o$el, a); }
  setNamedItemNS(a) { need(arguments, 1, 'setNamedItemNS'); return giveAttrNode(this.o$el, a); }
  removeNamedItem(k) { need(arguments, 1, 'removeNamedItem'); const a = this.o$el.getAttributeNode(k); if (!a) fail('NotFoundError', 'there is no such attribute'); this.o$el.removeAttributeNode(a); return a; }
  removeNamedItemNS(ns, k) { need(arguments, 2, 'removeNamedItemNS'); const a = this.o$el.getAttributeNodeNS(ns, k); if (!a) fail('NotFoundError', 'there is no such attribute'); this.o$el.removeAttributeNode(a); return a; }
  o$list() { return attributeNodes(this.o$el); }
}
define(NamedNodeMap.prototype, Symbol.iterator, { value: Array.prototype.values, writable: true, configurable: true });

// ---- Elements

/** `A-b:c` as a name of an element or attribute: https://dom.spec.whatwg.org/#namespaces */
const badName = (s, attribute) => s === '' || (attribute ? /[\0\t\n\f\r \/=>]/.test(s) : /^[A-Za-z]/.test(s) ? /[\0\t\n\f\r \/>]/.test(s) : !/^[:_\u0080-\u{10ffff}][A-Za-z0-9\-.:_\u0080-\u{10ffff}]*$/u.test(s));
const checkName = (ns, name, attribute) => {
  ns = ns === '' || ns === undefined ? null : ns === null ? null : str(ns);
  name = str(name);
  let prefix = null, local = name;
  const i = name.indexOf(':');
  if (i >= 0) { prefix = name.slice(0, i); local = name.slice(i + 1); if (prefix === '' || /[\0\t\n\f\r \/>]/.test(prefix)) fail('InvalidCharacterError', `"${name}" is no name`); }
  if (badName(local, attribute)) fail('InvalidCharacterError', `"${name}" is no name`);
  if (prefix !== null && ns === null) fail('NamespaceError', 'a prefix needs a namespace');
  if ((prefix === 'xml' && ns !== XML) || ((name === 'xmlns' || prefix === 'xmlns') !== (ns === XMLNS))) fail('NamespaceError', `"${name}" does not belong to this namespace`);
  return [ns, prefix, local];
};

class Element extends Node {
  get o$nm() { return this.tagName; }
  get tagName() { const n = this.o$r ? this.o$r + ':' + this.o$q : this.o$q; return this.o$u === HTML && this.o$d.o$html ? upperOf(n) : n; }
  get localName() { return this.o$q; }
  get namespaceURI() { return this.o$u; }
  get prefix() { return this.o$r; }
  get o$tx() { return textOf(this); }
  set o$tx(v) { setText(this, v === null || v === undefined ? '' : str(v)); }
  get id() { return attr(this, 'id') ?? ''; }
  set id(v) { setAttr(this, 'id', str(v)); }
  get className() { return attr(this, 'class') ?? ''; }
  set className(v) { setAttr(this, 'class', str(v)); }
  get slot() { return attr(this, 'slot') ?? ''; }
  set slot(v) { setAttr(this, 'slot', str(v)); }
  get classList() { const x = more(this); return x.classes ?? (x.classes = tokens(this, 'class')); }
  set classList(v) { this.classList.value = v; }
  get attributes() { const x = more(this); if (x.map) return x.map; const t = bare(NamedNodeMap); t.o$el = this; t.o$named = (k) => this.o$u === HTML && this.o$d.o$html && k !== lower(k) ? null : attrNode(this, findAttr(this, k)); t.o$names = () => new Set((this.o$a ?? []).filter((_, i) => i % 2 === 0).map((k) => k.q ?? k)); return x.map = new Proxy(t, listTraps); }
  hasAttributes() { return this.o$a !== null; }
  getAttributeNames() { const out = [], a = this.o$a; if (a) for (let i = 0; i < a.length; i += 2) out.push(a[i].q ?? a[i]); return out; }
  getAttribute(k) {
    if (typeof k !== 'string') { need(arguments, 1, 'getAttribute'); k = str(k); }
    const a = this.o$a;
    if (a === null) return null;
    if (this.o$u === HTML && this.o$d.o$html) k = lower(k);
    for (let i = 0; i < a.length; i += 2) if (a[i] === k || a[i].q === k) return a[i + 1];
    return null;
  }
  getAttributeNS(ns, k) { need(arguments, 2, 'getAttributeNS'); const i = findAttrNS(this, ns === null || ns === '' ? null : str(ns), str(k)); return i < 0 ? null : this.o$a[i + 1]; }
  hasAttribute(k) { need(arguments, 1, 'hasAttribute'); k = str(k); return findAttr(this, this.o$u === HTML && this.o$d.o$html ? lower(k) : k) >= 0; }
  hasAttributeNS(ns, k) { need(arguments, 2, 'hasAttributeNS'); return findAttrNS(this, ns === null || ns === '' ? null : str(ns), str(k)) >= 0; }
  setAttribute(k, v) {
    need(arguments, 2, 'setAttribute'); k = str(k); v = str(v);
    if (badName(k, true)) fail('InvalidCharacterError', `"${k}" is no name of an attribute`);
    if (this.o$u === HTML && this.o$d.o$html) k = lower(k);
    const i = findAttr(this, k);
    if (i < 0) addAttr(this, k, v); else changeAttr(this, i, v);
  }
  setAttributeNS(ns, name, v) {
    need(arguments, 3, 'setAttributeNS');
    const [u, p, l] = checkName(ns, name, true), i = findAttrNS(this, u, l); v = str(v);
    if (i >= 0) changeAttr(this, i, v); else addAttr(this, u === null ? l : { q: p ? p + ':' + l : l, l, u, p }, v);
  }
  removeAttribute(k) { need(arguments, 1, 'removeAttribute'); k = str(k); const i = findAttr(this, this.o$u === HTML && this.o$d.o$html ? lower(k) : k); if (i >= 0) dropAttr(this, i); }
  removeAttributeNS(ns, k) { need(arguments, 2, 'removeAttributeNS'); const i = findAttrNS(this, ns === null || ns === '' ? null : str(ns), str(k)); if (i >= 0) dropAttr(this, i); }
  toggleAttribute(k, force) {
    need(arguments, 1, 'toggleAttribute'); k = str(k);
    if (badName(k, true)) fail('InvalidCharacterError', `"${k}" is no name of an attribute`);
    if (this.o$u === HTML && this.o$d.o$html) k = lower(k);
    const i = findAttr(this, k);
    if (i < 0) { if (force === undefined || force) { addAttr(this, k, ''); return true; } return false; }
    if (force === undefined || !force) { dropAttr(this, i); return false; }
    return true;
  }
  getAttributeNode(k) { need(arguments, 1, 'getAttributeNode'); k = str(k); return attrNode(this, findAttr(this, this.o$u === HTML && this.o$d.o$html ? lower(k) : k)); }
  getAttributeNodeNS(ns, k) { need(arguments, 2, 'getAttributeNodeNS'); return attrNode(this, findAttrNS(this, ns === null || ns === '' ? null : str(ns), str(k))); }
  setAttributeNode(a) { need(arguments, 1, 'setAttributeNode'); return giveAttrNode(this, a); }
  setAttributeNodeNS(a) { need(arguments, 1, 'setAttributeNodeNS'); return giveAttrNode(this, a); }
  removeAttributeNode(a) { if (!(a instanceof Attr)) throw new TypeError('no Attr'); if (a.o$el !== this) fail('NotFoundError', 'this attribute is not of this element'); dropAttr(this, a.o$at()); return a; }
  matches(s) { need(arguments, 1, 'matches'); return matches(this, str(s)); }
  webkitMatchesSelector(s) { need(arguments, 1, 'webkitMatchesSelector'); return matches(this, str(s)); }
  closest(s) { need(arguments, 1, 'closest'); s = compile(str(s)); for (let e = this; e && e.o$t === 1; e = e.o$p) if (s.test(e, this)) return e; return null; }
  getElementsByTagName(k) { need(arguments, 1, 'getElementsByTagName'); return byTag(this, str(k)); }
  getElementsByTagNameNS(ns, k) { need(arguments, 2, 'getElementsByTagNameNS'); return byTagNS(this, ns, str(k)); }
  getElementsByClassName(k) { need(arguments, 1, 'getElementsByClassName'); return byClass(this, k); }
  insertAdjacentElement(where, e) { need(arguments, 2, 'insertAdjacentElement'); if (!(e instanceof Element)) throw new TypeError('no Element'); return adjacent(this, str(where), e); }
  insertAdjacentText(where, s) { need(arguments, 2, 'insertAdjacentText'); adjacent(this, str(where), makeText(this.o$d, str(s))); }
  insertAdjacentHTML(where, s) {
    need(arguments, 2, 'insertAdjacentHTML');
    const w = lower(str(where)); let c = this;
    if (w === 'beforebegin' || w === 'afterend') { c = this.o$p; if (!c || c.o$t === 9) fail('NoModificationAllowedError', 'this element has no parent'); } else if (w !== 'afterbegin' && w !== 'beforeend') fail('SyntaxError', `"${where}" is no place`);
    const at = c; if (c.o$t !== 1 || (c.o$q === 'html' && c.o$u === HTML && c.o$d.o$html)) c = makeElement(this.o$d, 'body', HTML, null, null, false);
    adjacent(this, w, parseInside(html(s), c, false, at));
  }
  get innerHTML() { return inside(this.o$content ?? this, this.o$d.o$html); }
  set innerHTML(s) { const to = this.o$content ?? this; const f = parseInside(s === null ? '' : html(s), this); replaceAll(f, to); }
  get outerHTML() { return outside(this, this.o$d.o$html); }
  set outerHTML(s) {
    let p = this.o$p; if (!p) return;
    if (p.o$t === 9) fail('NoModificationAllowedError', 'the root cannot be replaced like this');
    if (p.o$t === 11) p = makeElement(this.o$d, 'body', HTML, null, null, false);
    replace(this, parseInside(s === null ? '' : html(s), p), this.o$p);
  }
  setHTMLUnsafe(s) { const to = this.o$content ?? this; replaceAll(parseInside(html(s), this, true), to); }
  appendHTMLUnsafe(s) { preInsert(parseInside(html(s), this, true), this.o$content ?? this, null); }
  prependHTMLUnsafe(s) { const to = this.o$content ?? this; preInsert(parseInside(html(s), this, true), to, to.o$f); }
  streamHTMLUnsafe() { replaceAll(null, this.o$content ?? this); return this.streamAppendHTMLUnsafe(); }
  streamAppendHTMLUnsafe() { return textSink((s) => { const to = this.o$content ?? this; preInsert(parseInside(s, this, true, this, to), to, null); }); }
  streamPrependHTMLUnsafe() { return textSink((s) => this.prependHTMLUnsafe(s)); }
  getHTML(o) { return inside(this.o$content ?? this, this.o$d.o$html, o); }
  get customElementRegistry() { return regFor(this); }
  attachShadow(init) { need(arguments, 1, 'attachShadow'); return attachShadow(this, init); }
  get shadowRoot() { const s = this.o$x?.shadow; return s && s.o$mode === 'open' ? s : null; }
  get assignedSlot() { return openSlot(this); }
  hasPointerCapture(id) { return id === (hand.finger || 1) && hand.wants === this; }
  setPointerCapture(id) { if (id !== (hand.finger || 1)) fail('NotFoundError', 'there is no pointer with this number'); if (!this.o$c) fail('InvalidStateError', 'the element is in no document'); if (hand.buttons) hand.wants = this; }
  releasePointerCapture(id) { if (id !== (hand.finger || 1)) fail('NotFoundError', 'there is no pointer with this number'); if (hand.wants === this) hand.wants = null; }
  scrollIntoView(o) { if (isObject(o)) bringIn(this, o.block, o.inline); else bringIn(this, o === false ? 'end' : 'start'); }
  scrollIntoViewIfNeeded(middle = true) { bringIn(this, middle ? 'center' : 'nearest', middle ? 'center' : 'nearest', true); }
  scroll(...a) { this.scrollTo(...a); }
  scrollTo(...a) { if (a.length) scrollTo_(this, ...placeFrom(this, a, false)); }
  scrollBy(...a) { if (a.length) scrollTo_(this, ...placeFrom(this, a, true)); }
  get scrollTop() { return scrollOf(this)[1]; }
  set scrollTop(v) { scrollTo_(this, scrollOf(this)[0], v); }
  get scrollLeft() { return scrollOf(this)[0]; }
  set scrollLeft(v) { scrollTo_(this, v, scrollOf(this)[1]); }
  get scrollWidth() { return Math.round(contentOf(this)[0]); }
  get scrollHeight() { return Math.round(contentOf(this)[1]); }
  get clientTop() { return Math.round(sizesOf(this)[5]); }
  get clientLeft() { return Math.round(sizesOf(this)[4]); }
  get clientWidth() { return Math.round(sizesOf(this)[6]); }
  get clientHeight() { return Math.round(sizesOf(this)[7]); }
  get currentCSSZoom() { return 1; }
  getBoundingClientRect() { return frameOf(this); }
  getClientRects() { return framesOf(this); }
  checkVisibility(o) { return this.o$c && isShown(this); }
  /** Animations end at once: nobody sees what is between. */
  animate(frames, o) { return new Animation(this, frames, o); }
  getAnimations() { return []; }
  computedStyleMap() { fail('NotSupportedError', 'there is no style map in this engine'); }
}
mix(Element, childNode, between, parentNode);
delete Element.prototype.computedStyleMap;
define(Element.prototype, Symbol.unscopables, { value: { __proto__: null, ...UNSCOPABLE }, configurable: true });
const upperNames = new Map();
const upperOf = (n) => { let u = upperNames.get(n); if (!u) { u = upper(n); if (upperNames.size < 2000) upperNames.set(n, u); } return u; };
const adjacent = (e, where, n) => {
  switch (lower(where)) {
    case 'beforebegin': return e.o$p ? preInsert(n, e.o$p, e) : null;
    case 'afterbegin': return preInsert(n, e, e.o$f);
    case 'beforeend': return preInsert(n, e, null);
    case 'afterend': return e.o$p ? preInsert(n, e.o$p, e.o$n) : null;
  }
  fail('SyntaxError', `"${where}" is no place`);
};
/** Text for `innerHTML`. Pages with rules for trusted types give an object. */
const html = (x) => str(x);
const setText = (e, s) => {
  // React and others change the text of an element in this way.
  if (s !== '' && nobodyLooks()) {
    const p = numberOf(e), c = Tf[p];
    if (c === 0 || (Tn[c] === 0 && (Tw[c] & 15) === 3)) {
      if (objects[c]) { tally.loosened++; native.tOut(c); objects[c].o$c = false; }
      if (s.isWellFormed() && native.tSay(p, s) === 1) seeNew(); else { if (c !== 0 && objects[c] === undefined) native.tFree(c); const n = makeText(docOf(e), s); link(n, e, null); n.o$c = e.o$c; }
      touch(); childrenChanged(e); return;
    }
  }
  replaceAll(s === '' ? null : makeText(docOf(e), s), e);
};

/** Kinds of elements by name, filled by `html.js`. */
const htmlMakers = new Map(), svgMakers = new Map();
let plainMaker, unknownMaker, svgMaker, mathMaker, otherMaker;
/** `reg`: a registry other than that of the document, or null. */
const makeElement = (doc, local, ns, prefix, is, sync, reg) => {
  let e;
  if (ns === HTML) {
    const M = htmlMakers.get(local);
    if (tally.someCustom && (is !== null || (M === undefined && local.includes('-')))) {
      const def = definitionIn(reg === undefined ? registryAt(doc) : reg, local, is);
      if (def) return makeCustom(def, doc, local, prefix, is, sync, reg);
    }
    e = M !== undefined ? new M(doc, local, ns, prefix) : local.includes('-') && isCustomName(local) ? new plainMaker(doc, local, ns, prefix) : new unknownMaker(doc, local, ns, prefix);
    if (is !== null) more(e).is = is;
    e.o$hook?.make?.(e);
  } else if (ns === SVG) e = new (svgMakers.get(local) ?? makeSvgMaker(local))(doc, local, ns, prefix);
  else e = new (ns === MATH ? mathMaker : otherMaker)(doc, local, ns, prefix);
  if (reg !== undefined) setReg(e, reg);
  return e;
};

class DocumentFragment extends Node {
  constructor() { return makeFragment(document); }
  get o$nm() { return '#document-fragment'; }
  get o$tx() { return textOf(this); }
  set o$tx(v) { setText(this, v === null || v === undefined ? '' : str(v)); }
  getElementById(id) { return byId(this, str(id)); }
}
mix(DocumentFragment, parentNode);
define(DocumentFragment.prototype, Symbol.unscopables, { value: { __proto__: null, prepend: true, append: true, replaceChildren: true }, configurable: true });
const FragmentMaker = makerOf(DocumentFragment);
const makeFragment = (doc) => new FragmentMaker(11, doc);

class DocumentType extends Node {
  get o$nm() { return this.o$q; }
  get name() { return this.o$q; }
  get publicId() { return this.o$pub; }
  get systemId() { return this.o$sys; }
}
mix(DocumentType, childNode);
const DoctypeMaker = makerOf(DocumentType);
const makeDoctype = (doc, name, pub, sys) => { const d = new DoctypeMaker(10, doc); d.o$q = name; d.o$pub = pub; d.o$sys = sys; return d; };

/** Words in an attribute, such as `classList`. */
class DOMTokenList {
  constructor() { illegal(); }
  o$all() { const v = attr(this.o$el, this.o$k); if (v !== this.o$seen) { this.o$seen = v; this.o$w = v === null ? [] : words(v); } return this.o$w; }
  o$put(list) { if (!list.length && !hasAttr(this.o$el, this.o$k)) return; setAttr(this.o$el, this.o$k, list.join(' ')); }
  get length() { return this.o$all().length; }
  get value() { return attr(this.o$el, this.o$k) ?? ''; }
  set value(v) { setAttr(this.o$el, this.o$k, str(v)); }
  item(i) { need(arguments, 1, 'item'); return this.o$all()[u32(i)] ?? null; }
  contains(w) { need(arguments, 1, 'contains'); return this.o$all().includes(str(w)); }
  add(...list) { list = checkTokens(list); const all = this.o$all().slice(); for (const w of list) if (!all.includes(w)) all.push(w); this.o$put(all); }
  remove(...list) { list = checkTokens(list); this.o$put(this.o$all().filter((w) => !list.includes(w))); }
  toggle(w, force) {
    need(arguments, 1, 'toggle'); [w] = checkTokens([w]); const all = this.o$all();
    if (all.includes(w)) { if (force === undefined || !force) { this.o$put(all.filter((x) => x !== w)); return false; } return true; }
    if (force === undefined || force) { this.o$put([...all, w]); return true; }
    return false;
  }
  replace(a, b) {
    need(arguments, 2, 'replace'); [a, b] = checkTokens([a, b]); const all = this.o$all();
    if (!all.includes(a)) return false;
    const at = all.indexOf(a); let done = false;
    this.o$put(all.map((w, i) => w === a || w === b ? (done ? null : (done = true, b)) : w).filter((w) => w !== null)); return at >= 0;
  }
  supports(w) { if (!this.o$known) throw new TypeError('there is no list of known words for this attribute'); return this.o$known.includes(lower(str(w))); }
  forEach(f, that) { callable(f, 'the argument of forEach'); this.o$all().forEach((w, i) => f.call(that, w, i, this)); }
  toString() { return this.value; }
}
for (const k of ['keys', 'values', 'entries', Symbol.iterator]) define(DOMTokenList.prototype, k, { value: Array.prototype[k], writable: true, configurable: true, enumerable: typeof k === 'string' });
// A proxy would make `classList.add` slow, and nobody has that many classes.
for (let i = 0; i < 40; i++) define(DOMTokenList.prototype, i, { get() { return this.o$all()[i]; }, configurable: true });
const checkTokens = (list) => { list = list.map(str); if (list.includes('')) fail('SyntaxError', 'a word must not be empty'); for (const w of list) if (/[\t\n\f\r ]/.test(w)) fail('InvalidCharacterError', `"${w}" has a space in it`); return list; };
const tokens = (e, k, known) => { const t = bare(DOMTokenList); t.o$el = e; t.o$k = k; t.o$known = known; t.o$seen = undefined; t.o$w = null; return t; };

// ---- By id

/** Names on the window, see `window.js`. */
let nameThe = () => {}, forgetName = () => {};
/** Every `name` that an element ever had in the document, so that most ids can be forgotten without a search. */
const namesGiven = new Set();
/** An id is not there any more, or not that often. `root`: a number. */
const idGone = (root, id) => { if (native.tId(root, id) === 0) forgetName(id); };
const byId = (root, id) => id === '' ? null : nodeAt(native.tId(numberOf(root), id));

// ---- Shadow roots and slots

class ShadowRoot extends DocumentFragment {
  constructor() { illegal(); }
  get mode() { return this.o$mode; }
  get host() { return this.o$host; }
  get customElementRegistry() { return regFor(this); }
  get delegatesFocus() { return this.o$delegates; }
  get slotAssignment() { return this.o$manual ? 'manual' : 'named'; }
  get clonable() { return this.o$clonable; }
  get serializable() { return this.o$serial; }
  get innerHTML() { return inside(this, true); }
  set innerHTML(s) { replaceAll(parseInside(s === null ? '' : html(s), this.o$host, false, this), this); }
  setHTMLUnsafe(s) { replaceAll(parseInside(html(s), this.o$host, true, this), this); }
  appendHTMLUnsafe(s) { preInsert(parseInside(html(s), this.o$host, true, this), this, null); }
  prependHTMLUnsafe(s) { preInsert(parseInside(html(s), this.o$host, true, this), this, this.o$f); }
  streamHTMLUnsafe() { replaceAll(null, this); return this.streamAppendHTMLUnsafe(); }
  streamAppendHTMLUnsafe() { return textSink((s) => { preInsert(parseInside(s, this.o$host, true, this, this), this, null); }); }
  streamPrependHTMLUnsafe() { return textSink((s) => this.prependHTMLUnsafe(s)); }
  getHTML(o) { return inside(this, true, o); }
  get activeElement() { return tally.focus && holdsAcross(this, tally.focus) ? retarget(tally.focus, this) : null; }
  get styleSheets() { return sheetsOf(this); }
  get adoptedStyleSheets() { return this.o$adopted ??= []; }
  set adoptedStyleSheets(v) { this.o$adopted = [...v]; styleChanged(); }
  getElementById(id) { return byId(this, str(id)); }
  elementFromPoint(x, y) { return elementAt(x, y, this); }
  elementsFromPoint(x, y) { return elementsAt(x, y, this); }
  getAnimations() { return []; }
}
handlers(ShadowRoot.prototype, ['slotchange']);
const RootMaker = makerOf(ShadowRoot);
const CAN_HOST = new Set('article aside blockquote body div footer h1 h2 h3 h4 h5 h6 header main nav p section span'.split(' '));
const attachShadow = (e, init, reg = givenReg(init, e.o$d), keep = false) => {
  if (!isObject(init) || (init.mode !== 'open' && init.mode !== 'closed')) throw new TypeError('mode is "open" or "closed"');
  if (init.slotAssignment !== undefined && init.slotAssignment !== 'named' && init.slotAssignment !== 'manual') throw new TypeError('slotAssignment is "named" or "manual"');
  if (e.o$u !== HTML || !(CAN_HOST.has(e.o$q) || isCustomName(e.o$q))) fail('NotSupportedError', `<${e.o$q}> can have no shadow root`);
  const def = e.o$x?.def ?? definitionIn(regOf(e), e.o$q, e.o$x?.is);
  if (def?.noShadow) fail('NotSupportedError', 'this element does not want a shadow root');
  const old = e.o$x?.shadow;
  if (old) { if (old.o$declared && old.o$mode === init.mode) { for (const c of childrenOf(old)) remove(c); old.o$declared = false; return old; } fail('NotSupportedError', 'this element has a shadow root already'); }
  tally.shadows++;
  const r = new RootMaker(11, e.o$d);
  r.o$host = e; r.o$mode = init.mode; r.o$delegates = !!init.delegatesFocus; r.o$manual = init.slotAssignment === 'manual'; r.o$clonable = !!init.clonable; r.o$serial = !!init.serializable; r.o$declared = false;
  r.o$ids = true; r.o$c = e.o$c; r.o$known = e.o$ce === 2 || e.o$ce === 4;
  more(e).shadow = r; if (reg !== undefined) setReg(r, reg, keep);
  touch(); if (gauge !== null) gauge.hosts.add(e.o$i);
  return r;
};
/** The slots of a shadow root by name. The first with a name gets what belongs there. */
const slotsOf = (r) => {
  if (r.o$slotsAt === tally.version) return r.o$slots;
  const m = new Map();
  for (const n of allElements(r, (n) => n.o$u === HTML, 'slot')) { const k = attr(n, 'name') ?? ''; if (!m.has(k)) m.set(k, n); }
  r.o$slotsAt = tally.version;
  return r.o$slots = m;
};
const slotFor = (n) => {
  const r = n.o$p?.o$x?.shadow;
  if (!r || (n.o$t !== 1 && n.o$t !== 3 && n.o$t !== 4)) return null;
  if (r.o$manual) { const s = n.o$x?.manual; return s && rootOf(s) === r ? s : null; }
  return slotsOf(r).get(n.o$t === 1 ? attr(n, 'slot') ?? '' : '') ?? null;
};
const openSlot = (n) => { const s = tally.shadows ? slotFor(n) : null; return s && rootOf(s).o$mode === 'open' ? s : null; };
const assigned = (slot) => {
  const r = rootOf(slot), out = [];
  if (!r.o$host) return out;
  if (r.o$manual) return (slot.o$x?.given ?? []).filter((n) => n.o$p === r.o$host);
  for (let c = r.o$host.o$f; c; c = c.o$n) if (slotFor(c) === slot) out.push(c);
  return out;
};
const flat = (slot) => {
  if (!rootOf(slot).o$host) return [];
  let list = assigned(slot);
  if (!list.length) list = childrenOf(slot).filter((n) => n.o$t === 1 || n.o$t === 3 || n.o$t === 4);
  return list.flatMap((n) => n.o$t === 1 && n.o$q === 'slot' && n.o$u === HTML && rootOf(n).o$host ? flat(n) : [n]);
};
/** Slots that got something else. They are told when the script is over: https://dom.spec.whatwg.org/#signaling-slot-change */
let signalled = new Set();
const signal = (s) => { if (s) { signalled.add(s); tellSoon(); } };
const isSlot = (n) => n.o$t === 1 && n.o$q === 'slot' && n.o$u === HTML, isGivable = (n) => n.o$t === 1 || n.o$t === 3 || n.o$t === 4, wishOf = (n) => (n.o$t === 1 ? attr(n, 'slot') ?? '' : '');
const slotsIn = (n) => [...(isSlot(n) ? [n] : []), ...(n.o$t === 1 || n.o$t === 11 ? allElements(n, (e) => e !== n && e.o$u === HTML, 'slot') : [])], nameIn = (s) => attr(s, 'name') ?? '';
const isWished = (r, k) => { for (let c = r.o$host.o$f; c; c = c.o$n) if (isGivable(c) && wishOf(c) === k) return true; return false; };
/** The slots in `n` that have something now, before it goes. */
const slotsBefore = (n) => { const r = rootOf(n); return r.o$host ? slotsIn(n).filter((s) => assigned(s).length).map((s) => [s, nameIn(s)]) : null; };
/** `n` came to `p`, or is gone from there: then `was` is what `slotsBefore` said. */
const slotsChanged = (p, n, was) => {
  if (!p) return; const r = p.o$x?.shadow, root = rootOf(p);
  if (r && isGivable(n)) signal(was === undefined ? slotFor(n) : r.o$manual ? n.o$x?.manual : slotsOf(r).get(wishOf(n)));
  if (!root.o$host) return; if (isSlot(p) && isGivable(n) && !assigned(p).length) signal(p);
  if (was) { root.o$slotsAt = -1; for (const [s, k] of was) { if (!root.o$manual) signal(slotsOf(root).get(k)); signal(s); } return; }
  const mine = was === undefined ? slotsIn(n) : []; if (!mine.length) return; root.o$slotsAt = -1; if (root.o$manual) return;
  for (const s of mine) { const k = nameIn(s); if (slotsOf(root).get(k) === s && isWished(root, k)) { signal(s); signal(slotsIn(root).find((x) => nameIn(x) === k && !mine.includes(x))); } }
};
/** The attribute `slot` of a child, or `name` of a slot. */
const slotRenamed = (e, key, old, value) => {
  old ??= ''; value ??= ''; if (old === value) return; const r = e.o$p?.o$x?.shadow, root = rootOf(e);
  if (key === 'slot') { if (r && !r.o$manual) { const a = slotsOf(r).get(old), b = slotsOf(r).get(value); if (a !== b) { signal(a); signal(b); } } return; }
  if (!root.o$host || root.o$manual || !isSlot(e)) return; root.o$slotsAt = -1; const all = slotsIn(root), at = all.indexOf(e);
  for (const k of [old, value]) if (isWished(root, k) && !all.some((x, i) => i < at && nameIn(x) === k)) { signal(e); signal(all.find((x, i) => i > at && nameIn(x) === k)); }
};

// ---- MutationObserver

let telling = false;
const heard = new Set();
const record = (target, type, r) => {
  const told = new Map();
  for (let n = target; n; n = n.o$p) for (const w of n.o$x?.watch ?? []) {
    const o = w.o;
    if (n !== target && !o.subtree) continue;
    if (type === 'attributes' ? !o.attributes || (o.filter && (r.ns !== null || !o.filter.includes(r.name))) : type === 'characterData' ? !o.characterData : !o.childList) continue;
    const old = type === 'attributes' ? o.oldA : type === 'characterData' ? o.oldC : false;
    if (!told.has(w.m) || old) told.set(w.m, old ? r.old : null);
  }
  for (const [m, old] of told) {
    const x = bare(MutationRecord);
    x.o$r = { type, target, addedNodes: fixedList(r.added ?? []), removedNodes: fixedList(r.removed ?? []), previousSibling: r.prev ?? null, nextSibling: r.next ?? null, attributeName: r.name ?? null, attributeNamespace: r.ns ?? null, oldValue: old };
    m.o$list.push(x); heard.add(m);
  }
  if (told.size) tellSoon();
};
const tellSoon = () => {
  if (telling) return;
  telling = true;
  soon(() => {
    telling = false;
    const list = [...heard].sort((a, b) => a.o$nr - b.o$nr); heard.clear();
    const slots = signalled; signalled = new Set();
    for (const m of list) {
      const all = m.takeRecords();
      for (const n of m.o$on) if (n.o$x?.watch) { const w = n.o$x.watch.filter((x) => !(x.source && x.m === m)); if (w.length !== n.o$x.watch.length) n.o$x.watch = w; }
      if (all.length) guard(m.o$f, m, all, m);
    }
    for (const s of slots) fire(s, 'slotchange', { bubbles: true });
  });
};
let observers = 0;
class MutationObserver {
  constructor(f) { need(arguments, 1, 'MutationObserver'); this.o$f = callable(f, 'the argument of MutationObserver'); this.o$list = []; this.o$on = []; this.o$nr = ++observers; }
  observe(n, o) {
    need(arguments, 1, 'observe'); asNode(n, 'the first argument of observe'); o = o ?? {};
    const attributes = o.attributes === undefined ? o.attributeOldValue !== undefined || o.attributeFilter !== undefined : !!o.attributes;
    const characterData = o.characterData === undefined ? o.characterDataOldValue !== undefined : !!o.characterData;
    if (!o.childList && !attributes && !characterData) throw new TypeError('observe has to know what to look for: childList, attributes or characterData');
    if ((o.attributeOldValue && !attributes) || (o.attributeFilter !== undefined && !attributes) || (o.characterDataOldValue && !characterData)) throw new TypeError('these options do not fit together');
    const opts = { childList: !!o.childList, attributes, characterData, subtree: !!o.subtree, oldA: !!o.attributeOldValue, oldC: !!o.characterDataOldValue, filter: o.attributeFilter ? [...o.attributeFilter].map(str) : null };
    const list = more(n).watch ??= [], was = list.find((w) => w.m === this && !w.source);
    if (was) was.o = opts; else { list.push({ m: this, o: opts, source: null }); this.o$on.push(n); tally.watchers++; }
  }
  disconnect() { for (const n of this.o$on) if (n.o$x?.watch) n.o$x.watch = n.o$x.watch.filter((w) => w.m !== this); tally.watchers -= this.o$on.length; this.o$on = []; this.o$list = []; }
  takeRecords() { const l = this.o$list; this.o$list = []; return l; }
}
class MutationRecord { constructor() { illegal(); } }
for (const k of ['type', 'target', 'addedNodes', 'removedNodes', 'previousSibling', 'nextSibling', 'attributeName', 'attributeNamespace', 'oldValue']) define(MutationRecord.prototype, k, { get() { return this.o$r[k]; }, enumerable: true, configurable: true });

// ---- Custom elements: https://html.spec.whatwg.org/multipage/custom-elements.html

const definitions = new Map(), constructors = new Map(), promised = new Map();
const RESERVED = new Set(['annotation-xml', 'color-profile', 'font-face', 'font-face-src', 'font-face-uri', 'font-face-format', 'font-face-name', 'missing-glyph']);
const isCustomName = (s) => /^[a-z][^\0\t\n\f\r \/>A-Z]*$/.test(s) && s.includes('-') && !RESERVED.has(s);
const isCustom = (e) => e.o$u === HTML && (e.o$q.includes('-') || !!e.o$x?.is);
// Registries: `customElements` of a window, and those that pages make for a part of a page. A node only says which one it has (`o$x.reg`) when it is not that of its
// document; null: none, and with `o$x.keep` also in another document. `tally.registries`: is there any of that? Before, nothing here costs more than a look.
const registryAt = (doc) => doc.o$x?.reg ?? (doc.o$view ? clan === null ? customRegistry : worldOf(doc).customRegistry : null);
const regOf = (n) => { const r = n.o$x?.reg; return r !== undefined ? r : registryAt(docOf(n)); };
/** The same for scripts: a frame gets its window when somebody asks for it. */
const regFor = (n) => { const d = docOf(n); if (!d.o$view && d.o$box && n.o$x?.reg === undefined) liven(d.o$box); return regOf(n); };
const setReg = (n, r, keep) => {
  const d = docOf(n); tally.registries = true;
  if (r !== null && r === registryAt(d)) { if (n.o$x) { n.o$x.reg = undefined; n.o$x.keep = false; } } else { more(n).reg = r; n.o$x.keep = !!keep; }
  if (r?.o$docs && !r.o$docs.some((w) => w.deref() === d)) r.o$docs.push(new WeakRef(d));
};
/** Has a document none, not even later? A frame gets its window, and with it a registry, when somebody asks for it. */
const noReg = (doc) => registryAt(doc) === null && !doc.o$box;
/** What to write at a node of this document that has the one of its window (or none, where there is no window), and what at one that has none. */
const globalIn = (doc) => doc.o$x?.reg ? null : undefined, noneIn = (doc) => noReg(doc) ? undefined : null;
/** A node came from `old` to `doc`. Registries of a window stay behind, those that pages made come along. */
const moveReg = (n, old, doc) => {
  const x = n.o$x, r = x?.reg !== undefined ? x.reg : old.o$x?.reg;
  if (r?.o$docs) { setReg(n, r); return; }
  if (x?.keep && (r === null || noReg(old))) { x.reg = null; return; }
  let v = globalIn(doc);
  // One without any takes that of what is around it, unless a page made that one.
  if (n.o$t === 1 && (r === null || noReg(old))) { const p = n.o$p, q = p && (p.o$t !== 11 || p.o$host) ? p.o$x?.reg : undefined; if (q !== undefined) v = null; }
  if (v === null) more(n).reg = null; else if (x) x.reg = undefined;
};
/** What a copy of a node gets, for `makeElement`. `fall`: in place of none. */
const copyReg = (n, doc, fall) => {
  const old = docOf(n), x = n.o$x, r = x?.reg !== undefined ? x.reg : old.o$x?.reg;
  if (r?.o$docs) return r;
  if (r !== null && !noReg(old)) return globalIn(doc);
  return !fall || x?.keep ? noneIn(doc) : fall.o$docs ? fall : globalIn(doc);
};
/** Something that a script gives as `customElementRegistry`. */
const givenReg = (o, doc) => {
  const r = isObject(o) ? o.customElementRegistry : undefined; if (r === undefined || r === null) return r;
  if (!(r instanceof CustomElementRegistry)) throw new TypeError('customElementRegistry is no registry');
  if (!r.o$docs && r !== registryAt(doc)) fail('NotSupportedError', 'this registry belongs to another document'); return r;
};
const definitionIn = (reg, local, is) => { if (reg === null) return null; let d = reg.o$defs.get(local); if (d && d.local === local) return d; if (is === null || is === undefined) return null; d = reg.o$defs.get(is); return d && d.local === local ? d : null; };
/** Kinds of elements that a page can extend. */
let extendable = null;
const construct = (target) => {
  if (target === undefined) throw new TypeError('Illegal constructor');
  const reg = tally.active?.get(target) ?? customRegistry, def = reg.o$cons.get(target);
  if (!def) throw new TypeError('Illegal constructor');
  extendable ??= new Set([...htmlMakers.values()].map((M) => M.prototype.constructor));
  let up = target; while (up !== null && !extendable.has(up)) up = Object.getPrototypeOf(up);
  if (up === target || (up !== null && up.prototype !== (def.local === def.name ? HTMLElement : htmlMakers.get(def.local)).prototype)) throw new TypeError('Illegal constructor');
  const stack = def.stack, M = htmlMakers.get(def.local) ?? plainMaker, p = target.prototype, proto = isObject(p) ? p : M.prototype;
  if (stack.length) {
    const e = stack[stack.length - 1];
    if (e === null) throw new TypeError('the element is made already');
    setProto(e, proto);
    stack[stack.length - 1] = null;
    return e;
  }
  const e = new M(document, def.local, HTML, null);
  setProto(e, proto);
  e.o$ce = 2; more(e).def = def; if (def.name !== def.local) e.o$x.is = def.name;
  if (reg !== customRegistry) setReg(e, reg);
  e.o$hook?.make?.(e);
  return e;
};
/** Runs a constructor. `super()` has to know for which registry: one class can be in several. */
const runConstructor = (def, reg) => {
  if (!tally.registries && reg === customRegistry) return new def.C();
  const all = tally.active ??= new Map(), was = all.get(def.C); if (reg) all.set(def.C, reg);
  try { return new def.C(); } finally { if (was) all.set(def.C, was); else all.delete(def.C); }
};
const makeCustom = (def, doc, local, prefix, is, sync, given) => {
  const reg = given === undefined ? registryAt(doc) : given;
  if (def.local === def.name && sync) {
    let e;
    try {
      e = runConstructor(def, reg);
      if (!(e instanceof HTMLElement)) throw new TypeError('the constructor did not give an element');
      if (e.o$a !== null || e.o$f || e.o$p || e.o$q !== local || e.o$d !== doc) fail('NotSupportedError', 'the constructor of a custom element must not change the element');
      e.o$r = prefix;
    } catch (x) { def.report(x); e = new unknownMaker(doc, local, HTML, prefix); e.o$ce = 3; }
    if (tally.registries) setReg(e, reg);
    return e;
  }
  const e = new (htmlMakers.get(local) ?? plainMaker)(doc, local, HTML, prefix);
  if (is !== null) more(e).is = is;
  if (tally.registries) setReg(e, reg);
  e.o$hook?.make?.(e);
  if (sync) { upgrade(e, def); if (tally.waiting.length) flush(); } else { e.o$ce = 1; react(e, () => upgrade(e, def)); }
  return e;
};
/** An element that was there before its definition. States: 0 not looked at, 1 will be upgraded, 2 custom, 3 failed, 4 its constructor runs. */
const upgrade = (e, def) => {
  if (e.o$ce >= 2) return;
  e.o$ce = 4; more(e).def = def;
  // First what it has already, then what its constructor does.
  const first = [];
  if (def.changed && e.o$a) for (let i = 0; i < e.o$a.length; i += 2) { const k = e.o$a[i], v = e.o$a[i + 1], l = k.l ?? k; if (def.observed.has(l)) first.push(() => { def.guard(def.changed, e, l, null, v, k.u ?? null); }); }
  if (e.o$c && def.connected) first.push(() => { def.guard(def.connected, e); });
  def.stack.push(e);
  try {
    if (def.noShadow && e.o$x.shadow) fail('NotSupportedError', 'this element does not want a shadow root');
    if (runConstructor(def, regOf(e)) !== e) throw new TypeError('the constructor gave another element');
  } catch (x) { e.o$ce = 3; e.o$x.def = null; if (e.o$x.queue) e.o$x.queue.length = 0; def.stack.pop(); touch(); def.report(x); return; }
  def.stack.pop(); e.o$ce = 2; touch();
  // This comes before what the constructor brought about, and what has to do with forms after it.
  if (first.length) { const q = e.o$x.queue ??= []; q.unshift(...first); tally.waiting.push(e); }
  if (def.form) formNews(e);
};
const tryUpgrade = (e) => { const d = definitionIn(regOf(e), e.o$q, e.o$x?.is); if (d) { e.o$ce = 1; react(e, () => upgrade(e, d)); } };
const customAttr = (e, key, old, value) => {
  const d = e.o$x.def, l = key.l ?? key; if (d.changed && d.observed.has(l)) react(e, () => { d.guard(d.changed, e, l, old, value, key.u ?? null); });
  if (d.form && (l === 'disabled' || l === 'form')) formNews(e);
};
class CustomElementRegistry {
  constructor() { this.o$defs = new Map(); this.o$cons = new Map(); this.o$wait = new Map(); this.o$docs = []; tally.registries = true; }
  define(name, C, o) {
    need(arguments, 2, 'define');
    if (typeof C !== 'function') throw new TypeError('the second argument of define is no constructor');
    try { new (new Proxy(C, { construct() { return {}; } }))(); } catch { throw new TypeError('the second argument of define is no constructor'); }
    name = str(name); const defs = this.o$defs;
    if (!isCustomName(name)) fail('SyntaxError', `"${name}" is no name for a custom element`);
    if (defs.has(name)) fail('NotSupportedError', `"${name}" is defined already`);
    if (this.o$cons.has(C)) fail('NotSupportedError', 'this constructor is used already');
    let local = name;
    if (o?.extends !== undefined && o.extends !== null) { local = str(o.extends); if (this.o$docs || isCustomName(local) || !htmlMakers.has(local)) fail('NotSupportedError', `"${local}" cannot be extended`); }
    if (this.o$busy) fail('NotSupportedError', 'another definition is being made');
    const def = { name, local, C, stack: [], observed: new Set(), report, guard };
    this.o$busy = true;
    try {
      const p = C.prototype;
      if (!isObject(p)) throw new TypeError('the prototype is no object');
      const f = (k) => { const v = p[k]; if (v !== undefined) callable(v, k); return v; };
      def.connected = f('connectedCallback'); def.disconnected = f('disconnectedCallback'); def.moved = f('connectedMoveCallback'); def.adopted = f('adoptedCallback'); def.changed = f('attributeChangedCallback');
      if (def.changed) { const l = C.observedAttributes; if (l !== undefined) def.observed = new Set([...l].map(str)); }
      const off = C.disabledFeatures, list = off === undefined ? [] : [...off].map(str);
      def.noInternals = list.includes('internals'); def.noShadow = list.includes('shadow');
      def.form = !!C.formAssociated;
      if (def.form) { def.formAssociated = f('formAssociatedCallback'); def.formReset = f('formResetCallback'); def.formDisabled = f('formDisabledCallback'); def.formState = f('formStateRestoreCallback'); tally.someForms = true; }
    } finally { this.o$busy = false; }
    defs.set(name, def); this.o$cons.set(C, def); tally.someCustom = true;
    for (const d of this.o$docs ? this.o$docs.map((w) => w.deref()) : [document]) if (d) for (const e of everywhere(d)) if (e.o$ce === 0 && e.o$u === HTML && e.o$q === local && (local === name || e.o$x?.is === name) && (!tally.registries || regOf(e) === this)) { e.o$ce = 1; react(e, () => upgrade(e, def)); }
    flush();
    const w = this.o$wait.get(name); if (w) { this.o$wait.delete(name); w.yes(C); }
  }
  get(name) { return this.o$defs.get(str(name))?.C; }
  getName(C) { callable(C, 'the argument of getName'); return this.o$cons.get(C)?.name ?? null; }
  whenDefined(name) {
    name = str(name);
    if (!isCustomName(name)) return Promise.reject(new DOMException(`"${name}" is no name for a custom element`, 'SyntaxError'));
    const d = this.o$defs.get(name); if (d) return Promise.resolve(d.C);
    let w = this.o$wait.get(name); if (!w) { let yes; const p = new Promise((y) => { yes = y; }); this.o$wait.set(name, w = { p, yes }); }
    return w.p;
  }
  upgrade(n) { asNode(n, 'the argument of upgrade'); for (const e of [...(n.o$t === 1 ? [n] : []), ...everywhere(n)]) if (e.o$ce === 0 && isCustom(e) && (!tally.registries || regOf(e) === this)) tryUpgrade(e); flush(); }
  /** Gives this registry to all from a node down that have none. */
  initialize(n) {
    asNode(n, 'the argument of initialize'); const t = numberOf(n);
    if (!this.o$docs && (n.o$t === 9 || registryAt(docOf(n)) !== this)) fail('NotSupportedError', 'this registry belongs to another document');
    const all = []; for (let i = t; i > 0; i = afterAt(i, t)) if ((Tw[i] & 15) === 1 || i === t) { const m = nodeAt(i), r = regOf(m); if (r === null || (r === this && m.o$ce === 0)) all.push(m); }
    for (const e of all) if (regOf(e) === null && (e.o$t === 1 || e.o$t === 9 || e.o$host)) setReg(e, this);
    for (const e of all) if (e.o$ce === 0 && isCustom(e)) tryUpgrade(e);
    flush();
  }
}
/** `customElements` */
const customRegistry = bare(CustomElementRegistry);
customRegistry.o$defs = definitions; customRegistry.o$cons = constructors; customRegistry.o$wait = promised;
/** All elements below a node, also those in shadow roots, that can be custom ones. */
const everywhere = (top) => { const out = []; const go = (t) => { for (let i = t; i > 0; i = afterAt(i, t)) { const n = objects[i], w = Tw[i]; if ((w & 15) !== 1 || (n === undefined && !(w & CAN_BE_CUSTOM))) continue; if (nodeAt(i) !== top) out.push(nodeAt(i)); const s = n?.o$x?.shadow; if (s) for (let c = Tf[s.o$i]; c > 0; c = Tn[c]) go(c); } }; go(numberOf(top)); return out; };

for (const C of [Node, NodeList, HTMLCollection, HTMLAllCollection, CharacterData, Text, CDATASection, ProcessingInstruction, Comment, Attr, NamedNodeMap, Element, DocumentFragment, DocumentType, DOMTokenList, ShadowRoot, MutationObserver, MutationRecord, CustomElementRegistry]) expose(C);
define(Node.prototype, 'toJSON', { enumerable: false });
