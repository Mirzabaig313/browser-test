// ---- Ranges: https://dom.spec.whatwg.org/#ranges

/** Ranges that somebody still has. They move with the document, so they are looked at with each change, but only when there are any. */
const ranges = () => { if (!tally.someRanges) return []; const out = []; for (const w of tally.rangeRefs) { const r = w.deref(); if (r) out.push(r); } if (out.length < tally.rangeRefs.length) { tally.rangeRefs = tally.rangeRefs.filter((w) => w.deref() !== undefined); if (!out.length && !tally.iterators.length) tally.someRanges = false; } return out; };
const remember = (r) => { r.o$ref = tally.weak(r); tally.rangeRefs.push(r.o$ref); tally.someRanges = true; };

/** -1, 0 or 1: is the place (a, i) before, at or after (b, j)? */
const comparePlaces = (a, i, b, j) => {
  if (a === b) return i === j ? 0 : i < j ? -1 : 1;
  if (holds(a, b)) { let c = b; while (c.o$p !== a) c = c.o$p; return indexOf(c) < i ? 1 : -1; }
  if (holds(b, a)) { let c = a; while (c.o$p !== b) c = c.o$p; return indexOf(c) < j ? -1 : 1; }
  return before(a, b) ? -1 : 1;
};
const checkPlace = (n, i) => { asNode(n, 'the place of a range'); if (n.o$t === 10) fail('InvalidNodeTypeError', 'a range cannot be in a doctype'); if (i > lengthOf(n)) fail('IndexSizeError', 'behind the end of the node'); };
const isData = (n) => n.o$t === 3 || n.o$t === 4 || n.o$t === 7 || n.o$t === 8;

const checkStatic = (o) => {
  if (!isObject(o)) throw new TypeError('StaticRange needs a start and an end');
  for (const k of ['startContainer', 'startOffset', 'endContainer', 'endOffset']) if (o[k] === undefined) throw new TypeError(`${k} is missing`);
  for (const n of [asNode(o.startContainer, 'startContainer'), asNode(o.endContainer, 'endContainer')]) if (n.o$t === 10 || n.o$t === 2) fail('InvalidNodeTypeError', 'a range cannot be in this node');
  return { o$sn: o.startContainer, o$so: u32(o.startOffset), o$en: o.endContainer, o$eo: u32(o.endOffset) };
};
class AbstractRange {
  constructor() { illegal(); }
  get startContainer() { return this.o$sn; }
  get startOffset() { return this.o$so; }
  get endContainer() { return this.o$en; }
  get endOffset() { return this.o$eo; }
  get collapsed() { return this.o$sn === this.o$en && this.o$so === this.o$eo; }
}
class StaticRange extends AbstractRange {
  constructor(o) { return Object.assign(bare(StaticRange), checkStatic(o)); }
}
class Range extends AbstractRange {
  constructor() { return makeRange(document, 0, document, 0); }
  get commonAncestorContainer() { let n = this.o$sn; while (!holds(n, this.o$en)) n = n.o$p; return n; }
  setStart(n, i) { need(arguments, 2, 'setStart'); i = u32(i); checkPlace(n, i); if (rootOf(this.o$sn) !== rootOf(n) || comparePlaces(n, i, this.o$en, this.o$eo) > 0) { this.o$en = n; this.o$eo = i; } this.o$sn = n; this.o$so = i; moved(this); }
  setEnd(n, i) { need(arguments, 2, 'setEnd'); i = u32(i); checkPlace(n, i); if (rootOf(this.o$sn) !== rootOf(n) || comparePlaces(n, i, this.o$sn, this.o$so) < 0) { this.o$sn = n; this.o$so = i; } this.o$en = n; this.o$eo = i; moved(this); }
  setStartBefore(n) { this.setStart(parentOf(n), indexOf(n)); }
  setStartAfter(n) { this.setStart(parentOf(n), indexOf(n) + 1); }
  setEndBefore(n) { this.setEnd(parentOf(n), indexOf(n)); }
  setEndAfter(n) { this.setEnd(parentOf(n), indexOf(n) + 1); }
  collapse(start = false) { if (start) { this.o$en = this.o$sn; this.o$eo = this.o$so; } else { this.o$sn = this.o$en; this.o$so = this.o$eo; } moved(this); }
  selectNode(n) { const p = parentOf(n), i = indexOf(n); this.o$sn = this.o$en = p; this.o$so = i; this.o$eo = i + 1; moved(this); }
  selectNodeContents(n) { asNode(n, 'the argument'); if (n.o$t === 10) fail('InvalidNodeTypeError', 'a doctype has nothing in it'); this.o$sn = this.o$en = n; this.o$so = 0; this.o$eo = lengthOf(n); moved(this); }
  compareBoundaryPoints(how, o) {
    need(arguments, 2, 'compareBoundaryPoints'); how = Number(how) & 0xffff; if (!(o instanceof Range)) throw new TypeError('no Range');
    if (how > 3) fail('NotSupportedError', 'there is no such comparison');
    if (rootOf(this.o$sn) !== rootOf(o.o$sn)) fail('WrongDocumentError', 'the ranges are in different trees');
    const [a, i] = how === 0 || how === 3 ? [this.o$sn, this.o$so] : [this.o$en, this.o$eo], [b, j] = how === 0 || how === 1 ? [o.o$sn, o.o$so] : [o.o$en, o.o$eo];
    return comparePlaces(a, i, b, j);
  }
  deleteContents() { take(this, 'delete'); flush(); }
  extractContents() { const f = take(this, 'extract'); flush(); return f; }
  cloneContents() { const f = take(this, 'clone'); flush(); return f; }
  insertNode(n) { asNode(n, 'the argument of insertNode'); putIn(this, n); flush(); }
  surroundContents(p) {
    asNode(p, 'the argument of surroundContents');
    const part = (n) => isData(n) ? n.o$p : n;
    const a = this.o$sn, b = this.o$en, common = this.commonAncestorContainer;
    for (let n = part(a); n && n !== common; n = n.o$p) if (!holds(n, b)) fail('InvalidStateError', 'an element is only partly in the range');
    for (let n = part(b); n && n !== common; n = n.o$p) if (!holds(n, a)) fail('InvalidStateError', 'an element is only partly in the range');
    if ([9, 10, 11].includes(p.o$t)) fail('InvalidNodeTypeError', 'this node cannot be put around something');
    const f = take(this, 'extract');
    if (p.o$f) replaceAll(null, p);
    putIn(this, p); preInsert(f, p, null); this.selectNode(p); flush();
  }
  cloneRange() { return makeRange(this.o$sn, this.o$so, this.o$en, this.o$eo); }
  detach() {}
  isPointInRange(n, i) { need(arguments, 2, 'isPointInRange'); asNode(n, 'the first argument'); i = u32(i); if (rootOf(n) !== rootOf(this.o$sn)) return false; checkPlace(n, i); return comparePlaces(n, i, this.o$sn, this.o$so) >= 0 && comparePlaces(n, i, this.o$en, this.o$eo) <= 0; }
  comparePoint(n, i) { need(arguments, 2, 'comparePoint'); asNode(n, 'the first argument'); i = u32(i); if (rootOf(n) !== rootOf(this.o$sn)) fail('WrongDocumentError', 'the node is in another tree'); checkPlace(n, i); return comparePlaces(n, i, this.o$sn, this.o$so) < 0 ? -1 : comparePlaces(n, i, this.o$en, this.o$eo) > 0 ? 1 : 0; }
  intersectsNode(n) { need(arguments, 1, 'intersectsNode'); asNode(n, 'the argument'); if (rootOf(n) !== rootOf(this.o$sn)) return false; const p = n.o$p; if (!p) return true; const i = indexOf(n); return comparePlaces(p, i, this.o$en, this.o$eo) < 0 && comparePlaces(p, i + 1, this.o$sn, this.o$so) > 0; }
  toString() {
    const { o$sn: a, o$so: i, o$en: b, o$eo: j } = this, isText = (n) => n.o$t === 3 || n.o$t === 4;
    if (a === b && isText(a)) return a.o$s.slice(i, j);
    let out = isText(a) ? a.o$s.slice(i) : '';
    const top = this.commonAncestorContainer;
    for (let n = after(top, top); n; n = after(n, top)) if (isText(n) && n !== a && n !== b && inRange(this, n)) out += n.o$s;
    return isText(b) ? out + b.o$s.slice(0, j) : out;
  }
  createContextualFragment(s) {
    need(arguments, 1, 'createContextualFragment');
    let e = this.o$sn.o$t === 1 ? this.o$sn : this.o$sn.parentElement;
    if (!e || (e.o$q === 'html' && e.o$u === HTML && e.o$d.o$html)) e = makeElement(docOf(this.o$sn), 'body', HTML, null, null, false);
    const f = parseInside(str(s), e);
    // Unlike those in `innerHTML`, these scripts run.
    for (let n = after(f, f); n; n = after(n, f)) if (n.o$q === 'script' && n.o$x) n.o$x.started = false;
    flush(); return f;
  }
  /** One frame around all that have a size; without any the first one. */
  getBoundingClientRect() {
    const all = rangeFrames(this), l = all.filter((r) => r.width > 0 && r.height > 0); if (!l.length) return all[0] ?? new DOMRect(0, 0, 0, 0);
    const x = Math.min(...l.map((r) => r.left)), y = Math.min(...l.map((r) => r.top)); return new DOMRect(x, y, Math.max(...l.map((r) => r.right)) - x, Math.max(...l.map((r) => r.bottom)) - y);
  }
  getClientRects() { const l = rangeFrames(this); l.item = (i) => l[i] ?? null; return l; }
}
constants(Range, { START_TO_START: 0, START_TO_END: 1, END_TO_END: 2, END_TO_START: 3 });
/** The frames of the elements that are wholly inside, but not of those within them, and of all letters. Letters begin and end at a 64th of a point, as in other browsers. */
const rangeFrames = (r) => {
  const { o$sn: a, o$so: i, o$en: b, o$eo: j } = r, out = [], whole = new Set(); if (!isLaid(a) || !isMeasured(docOf(a))) { const e = a.o$t === 1 ? a : a.parentElement; return r.collapsed || !e ? [] : [frameOf(e)]; }
  const top = docOf(a), next = (n) => { for (; n; n = n.o$p) if (n.o$n) return n.o$n; return null; }, kids = (n) => n.o$t === 1 || n.o$t === 9 || n.o$t === 11;
  let n = kids(a) ? childrenOf(a)[i] ?? (a.o$f ? next(a) : a) : a; const end = kids(b) ? childrenOf(b)[j] ?? next(b) : after(b, top);
  const has = (e, x) => { for (; x; x = x.o$p) if (x === e) return true; return false; };
  for (; n && n !== end; n = after(n, top)) {
    const inside = whole.has(n.o$p);
    if (n.o$t === 1) { if (inside || !has(n, a) && !has(n, b)) { whole.add(n); if (!inside) out.push(...framesOf(n)); } } else if (n.o$t === 3) {
      const s = n.o$s, l = native.gAsk(5, numberOf(n), n === a ? bytesTo(s, i) : 0, n === b ? bytesTo(s, j) : -1);
      for (let k = 0; k < l.length; k += 4) { const x = Math.floor(l[k] * 64) / 64; out.push(new DOMRect(x, l[k + 1], l[k + 2] > 0 ? Math.ceil((l[k] + l[k + 2]) * 64) / 64 - x : 0, l[k + 3])); }
    }
  }
  return out;
};
/** How many bytes the first `i` letters of a text take. */
const bytesTo = (s, i) => { let n = 0; for (let k = 0; k < i && k < s.length; k++) { const c = s.charCodeAt(k); n += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c < 0xdc00 && s.charCodeAt(k + 1) >> 10 === 55 && k + 1 < i ? (k++, 4) : 3; } return n; };
const makeRange = (a, i, b, j) => { const r = bare(Range); r.o$sn = a; r.o$so = i; r.o$en = b; r.o$eo = j; remember(r); return r; };
const parentOf = (n) => { asNode(n, 'the argument'); if (!n.o$p) fail('InvalidNodeTypeError', 'this node has no parent'); return n.o$p; };
const inRange = (r, n) => comparePlaces(n, 0, r.o$sn, r.o$so) > 0 && comparePlaces(n, lengthOf(n), r.o$en, r.o$eo) < 0;
const partly = (r, n) => holds(n, r.o$sn) !== holds(n, r.o$en);
/** Takes out, copies or deletes what is in a range. */
const take = (r, how) => {
  const doc = docOf(r.o$sn), out = how === 'delete' ? null : makeFragment(doc), copyOnly = how === 'clone';
  const { o$sn: a, o$so: i, o$en: b, o$eo: j } = r;
  if (r.collapsed) return out;
  const cut = (n, from, to) => { if (out && n) { const c = copyOne(n, doc); c.o$s = n.o$s.slice(from, to); if (!copyOnly) replaceData(n, from, to - from, ''); return c; } replaceData(n, from, to - from, ''); return null; };
  if (a === b && isData(a)) { const c = cut(a, i, j); if (out) insert(c, out, null); if (!copyOnly && how !== 'delete') { r.o$en = a; r.o$eo = i; } return out; }
  const top = r.commonAncestorContainer;
  if (how === 'delete') {
    const all = [];
    for (let n = after(top, top); n; n = n && after(n, top)) while (n && inRange(r, n)) { all.push(n); n = past(n, top); if (!n) break; }
    let nn, no;
    if (holds(a, b)) { nn = a; no = i; } else { let x = a; while (x.o$p && !holds(x.o$p, b)) x = x.o$p; nn = x.o$p; no = indexOf(x) + 1; }
    if (isData(a)) replaceData(a, i, a.o$s.length - i, '');
    for (const n of all) if (n.o$p) remove(n);
    if (isData(b)) replaceData(b, 0, j, '');
    r.o$sn = r.o$en = nn; r.o$so = r.o$eo = no;
    return null;
  }
  const kids = childrenOf(top);
  const first = holds(a, b) ? null : kids.find((n) => partly(r, n)), last = holds(b, a) ? null : kids.findLast((n) => partly(r, n));
  const whole = kids.filter((n) => inRange(r, n));
  if (whole.some((n) => n.o$t === 10)) fail('HierarchyRequestError', 'a doctype cannot be moved');
  let nn, no;
  if (holds(a, b)) { nn = a; no = i; } else { let x = a; while (x.o$p && !holds(x.o$p, b)) x = x.o$p; nn = x.o$p; no = indexOf(x) + 1; }
  if (first && isData(first)) insert(cut(a, i, a.o$s.length), out, null);
  else if (first) { const c = copyOne(first, doc); insert(c, out, null); const s = makeRange(a, i, first, lengthOf(first)); insert(take(s, how), c, null); }
  for (const n of whole) if (copyOnly) insert(copy(n, doc, true), out, null); else insert(n, out, null);
  if (last && isData(last)) insert(cut(b, 0, j), out, null);
  else if (last) { const c = copyOne(last, doc); insert(c, out, null); const s = makeRange(last, 0, b, j); insert(take(s, how), c, null); }
  if (!copyOnly) { r.o$sn = r.o$en = nn; r.o$so = r.o$eo = no; }
  return out;
};
const putIn = (r, n) => {
  const s = r.o$sn;
  if (s.o$t === 7 || s.o$t === 8 || (s.o$t === 3 && !s.o$p) || s === n) fail('HierarchyRequestError', 'nothing can be put here');
  let at = null;
  if (s.o$t === 3 || s.o$t === 4) at = s; else { at = s.o$f; for (let i = r.o$so; i > 0 && at; i--) at = at.o$n; }
  const p = at ? at.o$p : s;
  checkInsert(n, p, at, false);
  if (s.o$t === 3 || s.o$t === 4) at = s.splitText(r.o$so);
  if (n === at) at = at.o$n;
  if (n.o$p) remove(n);
  const i = (at ? indexOf(at) : lengthOf(p)) + (n.o$t === 11 ? lengthOf(n) : 1);
  preInsert(n, p, at);
  if (r.collapsed) { r.o$en = p; r.o$eo = i; }
};
expose(AbstractRange); expose(StaticRange); expose(Range);

// ---- What is selected

class Selection {
  constructor() { illegal(); }
  get o$ok() { const r = this.o$r; return r && r.o$sn.o$c && rootOf(r.o$sn) === document ? r : null; }
  get rangeCount() { return this.o$ok ? 1 : 0; }
  get anchorNode() { const r = this.o$ok; return r ? this.o$back ? r.o$en : r.o$sn : null; }
  get anchorOffset() { const r = this.o$ok; return r ? this.o$back ? r.o$eo : r.o$so : 0; }
  get focusNode() { const r = this.o$ok; return r ? this.o$back ? r.o$sn : r.o$en : null; }
  get focusOffset() { const r = this.o$ok; return r ? this.o$back ? r.o$so : r.o$eo : 0; }
  get isCollapsed() { const r = this.o$ok; return r ? r.collapsed : true; }
  get type() { const r = this.o$ok; return !r ? 'None' : r.collapsed ? 'Caret' : 'Range'; }
  get direction() { const r = this.o$ok; return !r || r.collapsed ? 'none' : this.o$back ? 'backward' : 'forward'; }
  getRangeAt(i) { need(arguments, 1, 'getRangeAt'); const r = this.o$ok; if (u32(i) !== 0 || !r) fail('IndexSizeError', 'there is no such range'); return r; }
  addRange(r) { need(arguments, 1, 'addRange'); if (!(r instanceof Range)) throw new TypeError('no Range'); if (rootOf(r.o$sn) !== document || this.o$ok) return; this.o$r = r; this.o$back = false; selected(); }
  removeRange(r) { if (!(r instanceof Range)) throw new TypeError('no Range'); if (this.o$ok !== r) fail('NotFoundError', 'this range is not selected'); this.o$r = null; selected(); }
  removeAllRanges() { if (this.o$r) { this.o$r = null; selected(); } }
  empty() { this.removeAllRanges(); }
  collapse(n, i = 0) { if (n === null || n === undefined) return this.removeAllRanges(); checkPlace(n, u32(i)); if (rootOf(n) !== document) return; this.o$r = makeRange(n, u32(i), n, u32(i)); this.o$back = false; selected(); }
  setPosition(n, i) { this.collapse(n, i); }
  collapseToStart() { const r = this.o$ok; if (!r) fail('InvalidStateError', 'nothing is selected'); this.collapse(r.o$sn, r.o$so); }
  collapseToEnd() { const r = this.o$ok; if (!r) fail('InvalidStateError', 'nothing is selected'); this.collapse(r.o$en, r.o$eo); }
  extend(n, i = 0) { asNode(n, 'the first argument'); if (rootOf(n) !== document) return; if (!this.o$ok) fail('InvalidStateError', 'nothing is selected'); this.setBaseAndExtent(this.anchorNode, this.anchorOffset, n, i); }
  setBaseAndExtent(a, i, b, j) { need(arguments, 4, 'setBaseAndExtent'); i = u32(i); j = u32(j); checkPlace(a, i); checkPlace(b, j); if (rootOf(a) !== document || rootOf(b) !== document) return; const back = comparePlaces(a, i, b, j) > 0; this.o$r = back ? makeRange(b, j, a, i) : makeRange(a, i, b, j); this.o$back = back; selected(); }
  selectAllChildren(n) { asNode(n, 'the argument'); if (n.o$t === 10) fail('InvalidNodeTypeError', 'a doctype has nothing in it'); if (rootOf(n) !== document) return; let k = 0; for (let c = n.o$f; c; c = c.o$n) k++; this.o$r = makeRange(n, 0, n, k); this.o$back = false; selected(); }
  deleteFromDocument() { this.o$ok?.deleteContents(); }
  containsNode(n, part = false) { const r = this.o$ok; if (!r || rootOf(asNode(n, 'the argument')) !== document) return false; if (part) return r.intersectsNode(n); return comparePlaces(r.o$sn, r.o$so, n, 0) <= 0 && comparePlaces(r.o$en, r.o$eo, n, lengthOf(n)) >= 0; }
  modify() {}
  getComposedRanges() { const r = this.o$ok; return r ? [new StaticRange(r)] : []; }
  toString() { return this.o$ok?.toString() ?? ''; }
}
expose(Selection);
const selection = bare(Selection); selection.o$r = null; selection.o$back = false;
let telling2 = false;
const selected = () => { if (telling2) return; telling2 = true; later(() => { telling2 = false; fire(document, 'selectionchange'); }); };
const moved = (r) => { if (selection.o$r === r) { if (rootOf(r.o$sn) !== document) selection.o$r = null; selected(); } };

// ---- Walking through the tree

/** The TypeError of the world that an object is from. */
const errorOf = (x) => { if (clan !== null) { try { let p = x; for (let q; (q = Object.getPrototypeOf(p)) !== null;) p = q; for (const w of clan.all) if (w.W.Object.prototype === p) return w.W.TypeError; } catch { /* Nothing is known of it any more. */ } } return TypeError; };
const ask = (w, n) => {
  if (w.o$busy) fail('InvalidStateError', 'the filter runs already');
  if (!((w.o$show >>> 0) & (1 << (n.o$t - 1)))) return 3;
  const f = w.o$filter;
  if (f === null) return 1;
  w.o$busy = true;
  try { const g = typeof f === 'function' ? null : f.acceptNode; if (g !== null && typeof g !== 'function') throw new (errorOf(f))('acceptNode is not a function'); return Number(g === null ? f(n) : g.call(f, n)); } finally { w.o$busy = false; }
};
class NodeFilter { constructor() { illegal(); } }
constants(NodeFilter, { FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3, SHOW_ALL: 0xffffffff, SHOW_ELEMENT: 1, SHOW_ATTRIBUTE: 2, SHOW_TEXT: 4, SHOW_CDATA_SECTION: 8, SHOW_ENTITY_REFERENCE: 16, SHOW_ENTITY: 32, SHOW_PROCESSING_INSTRUCTION: 64, SHOW_COMMENT: 128, SHOW_DOCUMENT: 256, SHOW_DOCUMENT_TYPE: 512, SHOW_DOCUMENT_FRAGMENT: 1024, SHOW_NOTATION: 2048 });
class TreeWalker {
  constructor() { illegal(); }
  get root() { return this.o$root; }
  get whatToShow() { return this.o$show; }
  get filter() { return this.o$filter; }
  get currentNode() { return this.o$at; }
  set currentNode(n) { this.o$at = asNode(n, 'currentNode'); }
  parentNode() { let n = this.o$at; while (n && n !== this.o$root) { n = n.o$p; if (n && ask(this, n) === 1) return this.o$at = n; } return null; }
  o$child(first) {
    let n = first ? this.o$at.o$f : this.o$at.o$l;
    while (n) {
      const r = ask(this, n);
      if (r === 1) return this.o$at = n;
      if (r === 3) { const c = first ? n.o$f : n.o$l; if (c) { n = c; continue; } }
      for (;;) { const s = first ? n.o$n : n.o$v; if (s) { n = s; break; } const p = n.o$p; if (!p || p === this.o$root || p === this.o$at) return null; n = p; }
    }
    return null;
  }
  firstChild() { return this.o$child(true); }
  lastChild() { return this.o$child(false); }
  o$side(next) {
    let n = this.o$at;
    if (n === this.o$root) return null;
    for (;;) {
      let s = next ? n.o$n : n.o$v;
      while (s) { n = s; const r = ask(this, n); if (r === 1) return this.o$at = n; s = next ? n.o$f : n.o$l; if (r === 2 || !s) s = next ? n.o$n : n.o$v; }
      n = n.o$p;
      if (!n || n === this.o$root || ask(this, n) === 1) return null;
    }
  }
  nextSibling() { return this.o$side(true); }
  previousSibling() { return this.o$side(false); }
  previousNode() {
    let n = this.o$at;
    while (n !== this.o$root) {
      let s = n.o$v;
      while (s) { n = s; let r = ask(this, n); while (r !== 2 && n.o$l) { n = n.o$l; r = ask(this, n); } if (r === 1) return this.o$at = n; s = n.o$v; }
      if (n === this.o$root || !n.o$p) return null;
      n = n.o$p;
      if (ask(this, n) === 1) return this.o$at = n;
    }
    return null;
  }
  nextNode() {
    let n = this.o$at, r = 1;
    for (;;) {
      while (r !== 2 && n.o$f) { n = n.o$f; r = ask(this, n); if (r === 1) return this.o$at = n; }
      n = past(n, this.o$root); if (!n) return null;
      r = ask(this, n); if (r === 1) return this.o$at = n;
    }
  }
}
class NodeIterator {
  constructor() { illegal(); }
  get root() { return this.o$root; }
  get referenceNode() { return this.o$at; }
  get pointerBeforeReferenceNode() { return this.o$before; }
  get whatToShow() { return this.o$show; }
  get filter() { return this.o$filter; }
  o$go(next) {
    let n = this.o$at, b = this.o$before;
    for (;;) {
      if (next) { if (!b) { n = after(n, this.o$root); if (!n) return null; } else b = false; }
      else if (b) { if (n === this.o$root) return null; if (n.o$v) { n = n.o$v; while (n.o$l) n = n.o$l; } else n = n.o$p; } else b = true;
      if (ask(this, n) === 1) break;
    }
    this.o$at = n; this.o$before = b;
    return n;
  }
  nextNode() { return this.o$go(true); }
  previousNode() { return this.o$go(false); }
  detach() {}
}
expose(NodeFilter); expose(TreeWalker); expose(NodeIterator);
const walker = (C, root, show = 0xffffffff, filter = null) => { asNode(root, 'the root'); if (filter !== null && !isObject(filter)) throw new TypeError('the filter is neither a function nor an object'); const w = bare(C); w.o$root = w.o$at = root; w.o$before = true; w.o$show = show >>> 0; w.o$filter = filter; w.o$busy = false; if (C === NodeIterator) { tally.iterators.push(tally.weak(w)); tally.someRanges = true; } return w; };
/** An iterator must not stand on something that goes away. */
const iteratorsBefore = (n) => {
  if (!tally.iterators.length) return;
  tally.iterators = tally.iterators.filter((r) => r.deref());
  for (const r of tally.iterators) {
    const w = r.deref();
    if (!w || holds(n, w.o$root) || !holds(n, w.o$at)) continue;
    if (w.o$before) { const x = past(n, w.o$root); if (x) { w.o$at = x; continue; } w.o$before = false; }
    if (n.o$v) { let x = n.o$v; while (x.o$l) x = x.o$l; w.o$at = x; } else w.o$at = n.o$p;
  }
};
