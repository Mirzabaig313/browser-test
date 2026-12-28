// ---- From HTML to nodes, and back to text. Blood reads it and makes the nodes (`page/grow.blood`); here is what has to be done for a few of them.

/** What may stand in `<head>`. The first other thing that a script writes there ends it, and begins the body. */
const IN_HEAD = new Set('base basefont bgsound link meta title noscript noframes style script template'.split(' '));
/** The head that has ended early, so that what still comes for it goes into the body. */
let endedHead = null;
class Builder {
  /** `inside`: the element whose inside this is, as `h:div`, or null for a whole page. `live`: the document of the page. Its scripts run in between, and what they do is seen. */
  constructor(text, inside, quirks, scripts, root, live, roots) {
    const r = native.tParse(text, inside, quirks, scripts, numberOf(root));
    this.k = r >> 2; this.quirks = (r & 1) === 1; this.doc = docOf(root); this.live = live; this.roots = roots; this.to = 0; this.form = this.table = null; this.written = false; this.inside = inside; this.patch = null; this.root = root; this.into = null;
    // Has any element another registry than its document? Then we have to hear of each.
    this.regs = (tally.registries && (this.doc.o$x?.reg || root.o$x?.reg !== undefined)) || (r & 2) !== 0;
  }
  /** Where the next node goes. */
  place(kind, name) {
    const p = nodeAt(Tw[0]); if (this.patch?.to === p) return p; if (!this.live || (p !== endedHead && !this.written) || p.o$q !== 'head' || p.o$d !== document || p !== document.head) return p;
    if (endedHead !== p) {
      if (kind !== 1 && kind !== 3 || kind === 1 && IN_HEAD.has(name) || document.body) return p;
      endedHead = p; const e = document.createElement('body'); preInsert(e, p.o$p, p.o$n);
    }
    return document.body ?? p;
  }
  put(n) {
    const p = this.place(n.o$t === 3 && !strip(n.o$s) ? 0 : n.o$t, n.o$q), next = this.before(p);
    const prev = tally.watchers ? next ? next.o$v : p.o$l : null;
    link(n, p, next);
    if (p.o$c) { connect(n); if (tally.watchers) record(p, 'childList', { added: [n], prev, next }); if (tally.waiting.length || tally.inserted.length) flush(); }
    if (tally.shadows) slotsChanged(p, n);
  }
  /** What is in a `<template for>` goes in front of this. */
  before(p) { const { patch } = this; return patch !== null && patch.to === p && patch.end?.o$p === p ? patch.end : null; }
  /**
   * `<template for=x>`: what is in it goes to the place in the page that `<?marker name=x>` marks, or takes that of all from `<?start name=x>` to
   * its `<?end>`. The template itself comes nowhere. `false`: there is no such place, and it is one like any other.
   */
  patches(e, scope) {
    const name = attr(e, 'for'), doc = docOf(scope); if (!name || definitionIn(regOf(e) ?? null, 'template', attr(e, 'is'))) return false;
    // From the body the head can be reached, but not by what only is put into a body.
    if (this.inside === null && scope === doc.body) scope = scope.o$p;
    // What goes to a place in the page, piece by piece, reaches what is there already.
    const start = (scope === this.root && this.into !== null ? markIn(name, this.into) : null) ?? markIn(name, scope); if (start === null) return false;
    let end = null, deep = 0; if (start.o$q === 'marker') end = start;
    else for (let c = start.o$n; c; c = c.o$n) if (c.o$t === 7) { if (c.o$q === 'start') deep++; else if (c.o$q === 'end' && deep-- === 0) { end = c; break; } }
    const to = start.o$p, at = to.o$t === 11 && !to.o$host ? this.inside : to.o$u === MATH ? `m:${to.o$q}` : ''; if (/^m:(annotation-xml|m[inos]|mtext)$/.test(at)) return false;
    this.patch = { e, to, start, end, out: this.patch };
    if (start !== end) {
      const old = []; for (let c = start.o$n; c && c !== end; c = c.o$n) old.push(c);
      const go = () => { for (const c of old) if (c.o$p) remove(c); }; if (old.length) whileClosed(doc, () => (this.doc === doc ? go() : whileClosed(this.doc, go)));
    }
    return true;
  }
  patched() { const { start, end, out } = this.patch; if (start.o$p) remove(start); if (end !== null && end.o$p) remove(end); this.patch = out; }
  /** Goes on until a script has to run, which comes back, or to the end. */
  run() {
    const live = this.live;
    reshape();
    for (;;) {
      // Which nodes to hear of: all of them, or those that can be custom elements. In a new fragment there is nobody yet who looks.
      const r = native.tRun(this.k, this.to, (live && !nobodyLooks()) || this.patch !== null || this.form || this.regs || (live && (this.written || endedHead !== null)) ? 2 : (tally.someCustom ? 1 : 0) + (live ? 4 : 0)), n = r >>> 3;
      seeNew(); if (live) reshape();
      if (r & 4) for (const id of native.tNewIds(this.k)) if (native.tId(numberOf(this.doc), id) !== 0) nameThe(id);
      switch (r & 3) {
        case 0: if (tally.policed) styledIn(this.doc); return null;
        case 1: this.made(n); break;
        case 2: {
          const e = nodeAt(n);
          if (this.patch?.e === e) { this.patched(); if (live) flush(); break; }
          if (e.o$hook?.kids) e.o$hook.kids(e);
          // Old pages begin a form between the rows of a table. The parser closes it at once, but the fields that follow belong to it.
          if (e.o$q === 'form' && !e.o$f && e.o$p && is(e.o$p, 'table', 'tbody', 'thead', 'tfoot', 'tr')) { this.form = e; this.table = e.closest('table'); } else if (e === this.table) this.form = this.table = null;
          if (live && e.o$t === 1 && e.o$q === 'script' && (e.o$u === HTML || e.o$u === SVG)) return e;
          break;
        }
        case 3: this.to = this.patch?.e === nodeAt(n) ? numberOf(this.patch.to) : numberOf(nodeAt(n).o$content ?? makeFragment(this.doc)); break;
      }
    }
  }
  /** A node that has to be hung in here. */
  made(i) {
    if (i === 0) { const [kind, name, a, b] = native.tRare(this.k); if (kind === 10) this.put(makeDoctype(this.doc, name, a, b)); else { const p = makeData(ProcessingInstruction, 7, this.doc, a); p.o$q = name; noteMark(p); this.put(p); } return; }
    const w = Tw[i], kind = w & 15;
    if (kind === 3) { const to = this.place(strip(native.tText(i)) ? 3 : 0), next = this.before(to), l = next ? next.o$v : to.o$l; if (l !== null && l.o$t === 3 && to.o$t !== 9) { replaceData(l, l.o$s.length, 0, native.tText(i)); native.tFree(i); return; } }
    let e = makeObject(i, docOf(nodeAt(Tw[0])), false);
    if (kind !== 1) { this.put(e); return; }
    // The body is there already: this one only says more about it.
    if (endedHead !== null && this.live && !this.written && e.o$q === 'body' && e.o$u === HTML && document.body && nodeAt(Tw[0]) === document.documentElement) {
      const b = document.body; for (const k of e.getAttributeNames()) if (!hasAttr(b, k)) b.setAttribute(k, e.getAttribute(k)); this.to = numberOf(b); return;
    }
    // What is in a template belongs to its own document, which has no custom elements.
    let reg, keep = false; const doc = e.o$d, live = this.live && !!doc.o$view;
    if (this.regs) { const up = nodeAt(Tw[0]).o$x; keep = e.o$u === HTML && hasAttr(e, 'customelementregistry'); reg = keep ? null : up?.reg; if (reg !== undefined) setReg(e, reg, keep); }
    if (tally.someCustom && e.o$u === HTML) {
      const is = attr(e, 'is'), def = is !== null || e.o$q.includes('-') ? definitionIn(reg === undefined ? registryAt(doc) : reg, e.o$q, is) : null;
      if (def) {
        const a = e.o$a; objects[i] = undefined; native.tFree(i, true);
        e = whileClosed(live ? doc : null, () => makeCustom(def, doc, e.o$q, null, is, live, reg));
        if (a) for (let k = 0; k < a.length; k += 2) { if (live && (tally.watchers || e.o$a !== null) && typeof a[k] === 'string') { setAttr(e, a[k], a[k + 1]); continue; } putAttr(e, a[k], a[k + 1]); if (typeof a[k] === 'string' && a[k].startsWith('on')) attrHandler(e, a[k], a[k + 1]); }
        if (keep) setReg(e, null, true);
      }
      if (tally.waiting.length && live) whileClosed(doc, flush);
    }
    const hook = e.o$hook?.attr; if (hook && e.o$a && e.o$i === i) for (let k = 0; k < e.o$a.length; k += 2) if (typeof e.o$a[k] === 'string') hook.call(e.o$hook, e, e.o$a[k], null, e.o$a[k + 1]);
    if (e.o$q === 'script') { more(e).parser = this.live; e.o$x.started = !this.live; }
    this.to = numberOf(e);
    if (e.o$q === 'template' && e.o$u === HTML && e.o$a) {
      const to = nodeAt(Tw[0]);
      if ((this.roots && to.o$t === 1 && this.shadow(e, to)) || (hasAttr(e, 'for') && this.patches(e, to))) return;
    }
    if (this.form && isListed(e) && !e.closest('form')) more(e).form = this.form;
    this.put(e);
  }
  /** A template that says it is a shadow root. */
  shadow(e, to) {
    const mode = lower(attr(e, 'shadowrootmode') ?? '');
    if (mode !== 'open' && mode !== 'closed') return false;
    if (to.o$x?.shadow) return false;
    try {
      const r = attachShadow(to, { mode, clonable: hasAttr(e, 'shadowrootclonable'), serializable: hasAttr(e, 'shadowrootserializable'), delegatesFocus: hasAttr(e, 'shadowrootdelegatesfocus') }, hasAttr(e, 'shadowrootcustomelementregistry') ? null : undefined, true);
      r.o$declared = r.o$known = true; e.o$content = r;
      return true;
    } catch { return false; }
  }
}
/** Tells Blood which kinds of elements it cannot make without us: those that do something at their beginning, their end or with an attribute. */
const tellLoud = () => { for (const [tag, M] of [...htmlMakers, ...svgMakers]) { const h = M.prototype.o$hook; if (h && (h.make || h.attr || (h.in && !h.quiet) || h.kids || h.out || h.adopt)) native.tLoud(tag); } };

/** What HTML text is inside of an element: the parsing of a cell is not that of a list. */
/** `at`: whose registry of custom elements it gets, when that is not the element. */
const parseInside = (s, e, roots = false, at = e, into = null) => {
  const doc = e.o$content ? e.o$content.o$d : e.o$d, f = makeFragment(doc);
  if (!e.o$d.o$html) { parseXml(s, f, e); return f; }
  // Text without a sign of HTML is common, and needs no parser.
  if (!/[<&\0\r]/.test(s) && !FUSSY.has(e.o$q)) { if (s !== '') link(makeText(doc, s), f, null); return f; }
  const key = (e.o$u === HTML ? 'h:' : e.o$u === SVG ? 's:' : e.o$u === MATH ? 'm:' : 'x:') + e.o$q;
  // Custom elements in it are upgraded when it is where it belongs: whoever asked for it does that.
  const reg = tally.registries && !e.o$content ? at.o$x?.reg : undefined; if (reg !== undefined) more(f).reg = reg;
  const point = key === 'm:annotation-xml' && /^(text\/html|application\/xhtml\+xml)$/i.test(attr(e, 'encoding') ?? ''), b = new Builder(s, point ? 'h:div' : key, e.o$d.o$quirks, !!e.o$d.o$view, f, false, roots); b.into = into; if (point) b.inside = key; b.run();
  if (reg !== undefined) f.o$x.reg = undefined;
  return f;
};
const FUSSY = new Set('table tbody thead tfoot tr colgroup select html head frameset'.split(' '));

// ---- Nodes as text

const VOID = new Set('area base basefont bgsound br col embed frame hr img input keygen link meta param source track wbr'.split(' '));
const RAW = new Set('style script xmp iframe noembed noframes plaintext'.split(' '));
const quoteText = (s) => /[&\u00a0<>]/.test(s) ? s.replace(/&/g, '&amp;').replace(/\u00a0/g, '&nbsp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : s;
const quoteValue = (s) => /[&\u00a0"<>]/.test(s) ? s.replace(/&/g, '&amp;').replace(/\u00a0/g, '&nbsp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : s;
/** Has an element another registry than what is around it, so that its text has to say so? */
const marksReg = (e) => { if (e.o$u !== HTML) return false; const r = regOf(e), p = e.o$p; return !hasAttr(e, 'customelementregistry') && r !== (p && (p.o$t === 1 || p.o$host) ? regOf(p) : registryAt(docOf(e))); };
const inside = (top, isHtml = true, o) => {
  if (!isHtml) { let out = ''; for (let c = top.o$f; c; c = c.o$n) out += xmlOf(c, top.o$u ?? null, new Map([['xml', XML]])); return out; }
  if (top.o$t === 1 && VOID.has(top.o$q) && top.o$u === HTML) return '';
  const out = [];
  const root = (e) => { const s = e.o$x?.shadow; if (!s || !((o?.serializableShadowRoots && s.o$serial) || o?.shadowRoots?.includes(s))) return; out.push(`<template shadowrootmode="${s.o$mode}"${s.o$delegates ? ' shadowrootdelegatesfocus=""' : ''}${s.o$serial ? ' shadowrootserializable=""' : ''}${s.o$clonable ? ' shadowrootclonable=""' : ''}${tally.registries && (() => { const r = regOf(s); return r === null ? registryAt(e.o$d) !== null : !!r.o$docs; })() ? ' shadowrootcustomelementregistry=""' : ''}>`, inside(s, true, o), '</template>'); };
  if (o && top.o$t === 1) root(top);
  const t = numberOf(top); if (Tf[t] !== 0) writeHtml(Tf[t], 0, docOf(top), o, out, root);
  return out.join('');
};
/** Writes a node and all behind it, or only `only`. Nodes without an object are only looked at. */
const writeHtml = (i, only, doc, o, out, root) => {
  const up = Tp[i], nameAt = (i) => { const n = objects[i]; return n === undefined ? nameOf(Tw[i] >>> 10) : n.o$r && n.o$u !== HTML && n.o$u !== SVG && n.o$u !== MATH ? n.o$r + ':' + n.o$q : n.o$q; };
  const isHtmlAt = (i) => { const n = objects[i]; return (Tw[i] & 15) === 1 && (n === undefined ? (Tw[i] & 48) === 0 : n.o$u === HTML); };
  for (;;) {
    const n = objects[i], k = Tw[i] & 15;
    if (k === 1) {
      const name = nameAt(i), a = n === undefined ? native.tTake(i, true) : n.o$a;
      let s = '<' + name;
      if (n !== undefined && n.o$x?.reg !== undefined && marksReg(n)) s += ' customelementregistry=""';
      if (n !== undefined && n.o$x?.is && !hasAttr(n, 'is')) s += ` is="${quoteValue(n.o$x.is)}"`;
      if (a) for (let j = 0; j < a.length; j += 2) { const k = a[j]; s += ' ' + (typeof k === 'number' ? nameOf(k) : typeof k === 'string' ? k : k.u === XML ? 'xml:' + k.l : k.u === XLINK ? 'xlink:' + k.l : k.u === XMLNS ? (k.l === 'xmlns' ? 'xmlns' : 'xmlns:' + k.l) : k.q) + '="' + quoteValue(a[j + 1]) + '"'; }
      out.push(s, '>');
      if (!(isHtmlAt(i) && VOID.has(name))) {
        if (o && n !== undefined) root(n);
        if (n !== undefined && n.o$content) out.push(inside(n.o$content, true, o));
        else if (Tf[i] !== 0) { i = Tf[i]; continue; }
        out.push('</', name, '>');
      }
    } else if (k === 3 || k === 4) { const p = Tp[i], name = isHtmlAt(p) ? nameAt(p) : ''; out.push(RAW.has(name) || (name === 'noscript' && doc.o$view && !win.plain) ? lettersAt(i) : quoteText(lettersAt(i))); }
    else if (k === 8) out.push('<!--', lettersAt(i), '-->');
    else if (k === 7) out.push('<?', n.o$q, ' ', n.o$s, '?>');
    else if (k === 10) out.push('<!DOCTYPE ', n.o$q, '>');
    while (i !== only && Tn[i] === 0) { i = Tp[i]; if (i === up) return; out.push('</', nameAt(i), '>'); }
    if (i === only) return;
    i = Tn[i];
  }
};
const outside = (e, isHtml = true) => { if (!isHtml) return xmlOf(e, null, new Map([['xml', XML]])); const out = []; writeHtml(numberOf(e), numberOf(e), docOf(e), undefined, out); return out.join(''); };

const xmlValue = (s) => s.replace(/[&<>"\t\n\r]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\t': '&#9;', '\n': '&#10;', '\r': '&#13;' })[c]);
/** A node as XML. `known`: prefixes and what they stand for here. */
const xmlOf = (n, ns, known) => {
  switch (n.o$t) {
    case 1: {
      known = new Map(known); let s = '', name = n.o$q, inner = n.o$u; const list = n.o$a ?? [];
      let written = null;
      for (let i = 0; i < list.length; i += 2) { const k = list[i]; if (k.u === XMLNS) { if (k.p === 'xmlns') known.set(k.l, list[i + 1]); else written = list[i + 1]; } else if (k === 'xmlns') written = list[i + 1]; }
      if (n.o$u === ns && !(n.o$r && known.get(n.o$r) === n.o$u)) { /* The same as around it. */ }
      else if (n.o$u === XML) name = 'xml:' + name;
      else if (n.o$r && n.o$u !== null) { name = n.o$r + ':' + name; if (known.get(n.o$r) !== n.o$u) { known.set(n.o$r, n.o$u); s += ` xmlns:${n.o$r}="${xmlValue(n.o$u)}"`; } inner = ns; }
      else if (written === null || written !== (n.o$u ?? '')) s += ` xmlns="${xmlValue(n.o$u ?? '')}"`;
      if (n.o$x?.reg !== undefined && marksReg(n)) s += ' customelementregistry=""';
      for (let i = 0; i < list.length; i += 2) {
        const k = list[i], v = list[i + 1];
        if (typeof k === 'string') { s += ` ${k}="${xmlValue(v)}"`; continue; }
        if (k.u === XMLNS) { if (k.l === 'xmlns' && v !== (n.o$u ?? '')) continue; s += ` ${k.q}="${xmlValue(v)}"`; continue; }
        let p = k.u === XML ? 'xml' : k.p && known.get(k.p) === k.u ? k.p : [...known].find((x) => x[1] === k.u)?.[0];
        if (!p) { p = k.p && !known.has(k.p) ? k.p : 'ns' + (known.size); known.set(p, k.u); s += ` xmlns:${p}="${xmlValue(k.u ?? '')}"`; }
        s += ` ${p}:${k.l}="${xmlValue(v)}"`;
      }
      let kids = '';
      for (let c = (n.o$content ?? n).o$f; c; c = c.o$n) kids += xmlOf(c, inner, known);
      return kids === '' && !(n.o$u === HTML && !VOID.has(n.o$q)) ? `<${name}${s}${n.o$u === HTML ? ' /' : '/'}>` : `<${name}${s}>${kids}</${name}>`;
    }
    case 3: return n.o$s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    case 4: return `<![CDATA[${n.o$s}]]>`;
    case 7: return `<?${n.o$q} ${n.o$s}?>`;
    case 8: return `<!--${n.o$s}-->`;
    case 10: return `<!DOCTYPE ${n.o$q}${n.o$pub ? ` PUBLIC "${n.o$pub}"` : ''}${n.o$sys ? `${n.o$pub ? '' : ' SYSTEM'} "${n.o$sys}"` : ''}>`;
    case 9: case 11: { let out = ''; for (let c = n.o$f; c; c = c.o$n) out += xmlOf(c, ns, known); return out; }
  }
  return '';
};

// ---- XML. Small: no DTD, and of names only those that every XML has.

const XMLNAME = /[A-Za-z_:\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u037d\u037f-\u1fff\u200c\u200d\u2070-\u218f\u2c00-\u2fef\u3001-\ufffd][\w:.\-\u00b7\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u037d\u037f-\u1fff\u200c\u200d\u203f\u2040\u2070-\u218f\u2c00-\u2fef\u3001-\ufffd]*/y, XMLWHOLE = new RegExp(`^${XMLNAME.source}$`);
const parseXml = (s, to, context) => {
  // What is in a template belongs to another document.
  const own_ = () => to.o$t === 9 ? to : to.o$d; let doc = own_();
  // Which elements are open. What is in a template goes to its content.
  let i = 0; const top = to, open = [];
  const wrong = (why) => { const e = new Error(`${why} at letter ${i}`); e.xml = true; throw e; };
  const name = () => { XMLNAME.lastIndex = i; const m = XMLNAME.exec(s); if (!m) wrong('a name is missing'); i += m[0].length; return m[0]; };
  const space = () => { const from = i; while (i < s.length && ' \t\n\r'.includes(s[i])) i++; return i > from; };
  const real = (t) => t.includes('&') ? t.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|([\w:.-]+))?;?/g, (all, x, d, n) => { if (!all.endsWith(';')) wrong('an unfinished &'); if (n) return own.call(XMLCHARS, n) ? XMLCHARS[n] : wrong(`&${n}; is not known`); const c = x ? parseInt(x, 16) : +d; if (!c || c > 0x10ffff) wrong('no such letter'); return String.fromCodePoint(c); }) : t;
  const add = (n) => { link(n, to, null); if (to.o$c) connect(n); };
  const names = [new Map([['xml', XML], ['xmlns', XMLNS]])];
  if (context) { const up = []; for (let e = context; e && e.o$t === 1; e = e.o$p) up.unshift(e); for (const e of up) { names[0].set(e.o$r ?? '', e.o$u); for (const a of attributeNodes(e)) if (a.o$u === XMLNS) names[0].set(a.o$r ? a.o$q : '', a.value); } }
  if (s[0] === '\ufeff') i++;
  if (s.startsWith('<?xml', i) && ' \t\n\r'.includes(s[i + 5])) { const e = s.indexOf('?>', i); if (e < 0) wrong('unfinished'); i = e + 2; }
  while (i < s.length) {
    if (s[i] !== '<') {
      let e = s.indexOf('<', i); if (e < 0) e = s.length;
      const t = s.slice(i, e).replace(/\r\n?/g, '\n');
      if (to === top && top.o$t === 9) { if (/[^ \t\n]/.test(t)) wrong('text outside of the root'); } else { if (t.includes(']]>')) wrong(']]> in text'); add(makeText(doc, real(t))); }
      i = e; continue;
    }
    if (s.startsWith('<!--', i)) { const e = s.indexOf('-->', i + 4); if (e < 0) wrong('unfinished comment'); add(makeData(Comment, 8, doc, s.slice(i + 4, e))); i = e + 3; continue; }
    if (s.startsWith('<![CDATA[', i)) { const e = s.indexOf(']]>', i); if (e < 0 || (to === top && top.o$t === 9)) wrong('CDATA'); add(makeData(CDATASection, 4, doc, s.slice(i + 9, e))); i = e + 3; continue; }
    if (s.startsWith('<?', i)) { i += 2; const n = name(); if (lower(n) === 'xml') wrong('the declaration has to be first'); const e = s.indexOf('?>', i); if (e < 0) wrong('unfinished'); const p = makeData(ProcessingInstruction, 7, doc, s.slice(i, e).replace(/^\s+/, '')); p.o$q = n; add(p); i = e + 2; continue; }
    if (s.startsWith('<!DOCTYPE', i)) {
      if (to !== top || top.o$t !== 9 || top.documentElement || top.doctype) wrong('a doctype here');
      i += 9; space(); const n = name(); space(); let pub = '', sys = ''; const text = () => { space(); const q = s[i]; if (q !== '"' && q !== "'") wrong('a text is missing'); const e = s.indexOf(q, i + 1); if (e < 0) wrong('unfinished'); const t = s.slice(i + 1, e); i = e + 1; return t; };
      if (s.startsWith('PUBLIC', i)) { i += 6; pub = text(); sys = text(); } else if (s.startsWith('SYSTEM', i)) { i += 6; sys = text(); }
      space(); if (s[i] === '[') { const e = s.indexOf(']', i); if (e < 0) wrong('unfinished'); i = e + 1; space(); }
      if (s[i] !== '>') wrong('unfinished doctype'); i++; add(makeDoctype(doc, n, pub, sys)); continue;
    }
    if (s[i + 1] === '/') {
      i += 2; const n = name(); space(); if (s[i] !== '>') wrong('unfinished'); i++;
      const e = open[open.length - 1]; if (!e || (e.o$r ? e.o$r + ':' + e.o$q : e.o$q) !== n) wrong(`</${n}> closes nothing`);
      open.pop(); const up = open[open.length - 1]; to = up ? up.o$content ?? up : top; doc = own_(); names.pop(); childrenChanged(e); continue;
    }
    i++; const q = name(), list = [], here = new Map(names[names.length - 1]);
    if (to === top && top.o$t === 9 && top.documentElement) wrong('a second root');
    for (;;) {
      const gap = space();
      if (s[i] === '>' || s[i] === '/' || i >= s.length) break;
      if (!gap) wrong('a space is missing');
      const k = name(); space(); if (s[i] !== '=') wrong('= is missing'); i++; space();
      const c = s[i]; if (c !== '"' && c !== "'") wrong('a quote is missing'); const e = s.indexOf(c, i + 1); if (e < 0) wrong('unfinished'); const v = s.slice(i + 1, e); if (v.includes('<')) wrong('< in a value');
      i = e + 1; if (list.some((x) => x[0] === k)) wrong(`${k} is there twice`);
      const w = real(v.replace(/\r\n?|[\t\n]/g, ' ')); list.push([k, w]);
      if (k === 'xmlns') here.set('', w); else if (k.startsWith('xmlns:')) here.set(k.slice(6), w);
    }
    const split = (n) => { const j = n.indexOf(':'); return j < 0 ? [null, n] : [n.slice(0, j), n.slice(j + 1)]; };
    const [p, l] = split(q); if (p !== null && !here.has(p)) wrong(`the prefix ${p} is not known`);
    const space_ = here.get(p ?? '') || null, live = top === doc && !!doc.o$view, make = () => makeElement(doc, l, space_, p, space_ === HTML ? list.find((x) => x[0] === 'is')?.[1] ?? null : null, live, reg);
    let reg, keep = false; if (tally.registries || s.includes('customelementregistry')) { keep = space_ === HTML && list.some((x) => x[0] === 'customelementregistry'); reg = keep ? null : to.o$x?.reg; }
    const e = live && tally.someCustom ? whileClosed(doc, make) : make(); if (keep) more(e).keep = true;
    for (const [k, v] of list) { const [ap, al] = split(k); if (ap !== null && !here.has(ap)) wrong(`the prefix ${ap} is not known`); putAttr(e, k === 'xmlns' ? { q: k, l: k, u: XMLNS, p: null } : ap === null ? k : { q: k, l: al, u: here.get(ap), p: ap }, v); }
    if (l === 'script') more(e).started = true;
    if (live && tally.waiting.length) whileClosed(doc, flush);
    add(e);
    if (s[i] === '/') { i++; if (s[i] !== '>') wrong('unfinished'); i++; childrenChanged(e); continue; }
    if (s[i] !== '>') wrong('unfinished'); i++;
    names.push(here); open.push(e); to = e.o$content ?? e; doc = own_();
  }
  if (open.length) wrong(`<${open[open.length - 1].o$q}> is not closed`);
  if (top.o$t === 9 && !top.documentElement) wrong('there is no root');
  reshape();
};
const XMLCHARS = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: '\u00a0' };

// ---- Documents

const isOf = (o) => { if (!isObject(o) || o.is === undefined) return null; if (o.customElementRegistry !== undefined) fail('NotSupportedError', '"is" and "customElementRegistry" do not go together'); return str(o.is); };
/** Runs what a custom element does while the parser makes it. */
const whileClosed = (doc, f) => { if (doc === null) return f(); const x = more(doc); x.closed = (x.closed ?? 0) + 1; try { return f(); } finally { x.closed--; } };
/** While the parser makes a custom element, its constructor must not write into the page. */
const notClosed = (doc) => { if (doc.o$x?.closed) fail('InvalidStateError', 'the parser is making a custom element'); };
const importReg = (o, doc) => { const r = givenReg(o, doc); if (r === null) throw new TypeError('customElementRegistry is no registry'); return tally.registries ? r ?? registryAt(doc) : undefined; };
class Document extends Node {
  constructor() { const d = makeDocument(false, 'application/xml', undefined, docMaker); return d; }
  get o$nm() { return '#document'; }
  get URL() { return this.o$url; }
  get documentURI() { return this.o$url; }
  get compatMode() { return this.o$quirks ? 'BackCompat' : 'CSS1Compat'; }
  get characterSet() { return this.o$set; }
  get charset() { return this.o$set; }
  get inputEncoding() { return this.o$set; }
  get contentType() { return this.o$kind; }
  get doctype() { for (let i = Tf[this.o$i]; i > 0; i = Tn[i]) if ((Tw[i] & 15) === 10) return nodeAt(i); return null; }
  get documentElement() { return this.firstElementChild; }
  get head() { const r = this.documentElement; return r && is(r, 'html') ? elementsOf(r).find((n) => is(n, 'head')) ?? null : null; }
  get body() { const r = this.documentElement; return r && is(r, 'html') ? elementsOf(r).find((n) => is(n, 'body', 'frameset')) ?? null : null; }
  set body(e) {
    if (!(e instanceof HTMLElement) || !is(e, 'body', 'frameset')) { if (e instanceof Element || e === null) fail('HierarchyRequestError', 'body must be a body'); throw new TypeError('body must be a body'); }
    const old = this.body, r = this.documentElement; if (old === e) return;
    if (old) replace(old, e, old.o$p); else if (r) preInsert(e, r, null); else fail('HierarchyRequestError', 'there is no root');
  }
  get title() { const r = this.documentElement; let t; if (r && r.o$u === SVG && r.o$q === 'svg') { for (let n = r.o$f; n; n = n.o$n) if (n.o$t === 1 && n.o$q === 'title' && n.o$u === SVG) { t = n; break; } } else t = firstOf(this, 'title'); if (!t) return ''; let s = ''; for (let c = t.o$f; c; c = c.o$n) if (c.o$t === 3 || c.o$t === 4) s += c.o$s; return strip(s.replace(/[\t\n\f\r ]+/g, ' ')); }
  set title(v) {
    v = str(v); const r = this.documentElement; if (!r) return;
    let t = null;
    if (r.o$u === SVG && r.o$q === 'svg') { for (let n = r.o$f; n; n = n.o$n) if (n.o$t === 1 && n.o$q === 'title' && n.o$u === SVG) { t = n; break; } if (!t) preInsert(t = makeElement(this, 'title', SVG, null, null, false), r, r.o$f); }
    else { if (r.o$u !== HTML) return; t = firstOf(this, 'title'); if (!t) { const h = this.head; if (!h) return; preInsert(t = makeElement(this, 'title', HTML, null, null, false), h, null); } }
    setText(t, v);
  }
  get dir() { return this.documentElement?.dir ?? ''; }
  set dir(v) { const r = this.documentElement; if (r) r.dir = v; }
  get implementation() { return more(this).impl ??= (() => { const i = bare(DOMImplementation); i.o$d = this; return i; })(); }
  get forms() { return collection(this, 'forms', (e) => is(e, 'form'), 'form'); }
  get images() { return collection(this, 'images', (e) => is(e, 'img'), 'img'); }
  get links() { return collection(this, 'links', isLink, withTags('a', 'area')); }
  get rootElement() { const e = this.documentElement; return e?.o$q === 'svg' && e.o$u === SVG ? e : null; }
  get scripts() { return collection(this, 'scripts', (e) => is(e, 'script'), 'script'); }
  get embeds() { return collection(this, 'embeds', (e) => is(e, 'embed'), 'embed'); }
  get plugins() { return this.embeds; }
  get anchors() { return collection(this, 'anchors', (e) => is(e, 'a') && hasAttr(e, 'name'), 'a'); }
  get applets() { return collection(this, 'applets', () => false, 'applet'); }
  get all() { return collection(this, 'all', () => true, undefined, HTMLAllCollection); }
  getElementsByName(k) { k = str(k); return liveList(NodeList, () => allElements(this, (e) => e.o$u === HTML && attr(e, 'name') === k, withAttr('name'))); }
  getElementsByTagName(k) { need(arguments, 1, 'getElementsByTagName'); return byTag(this, str(k)); }
  getElementsByTagNameNS(ns, k) { need(arguments, 2, 'getElementsByTagNameNS'); return byTagNS(this, ns, str(k)); }
  getElementsByClassName(k) { need(arguments, 1, 'getElementsByClassName'); return byClass(this, k); }
  getElementById(id) { need(arguments, 1, 'getElementById'); return byId(this, str(id)); }
  createElement(name, o) {
    need(arguments, 1, 'createElement'); name = str(name);
    if (badName(name, false)) fail('InvalidCharacterError', `"${name}" is no name of an element`);
    if (this.o$html) name = lower(name);
    const e = makeElement(this, name, this.o$html || this.o$kind === 'application/xhtml+xml' ? HTML : null, null, isOf(o), true, givenReg(o, this));
    if (tally.waiting.length) flush();
    return e;
  }
  createElementNS(ns, name, o) { need(arguments, 2, 'createElementNS'); const [u, p, l] = checkName(ns, name, false); const e = makeElement(this, l, u, p, isOf(o), true, givenReg(o, this)); if (tally.waiting.length) flush(); return e; }
  createDocumentFragment() { return makeFragment(this); }
  createTextNode(s) { need(arguments, 1, 'createTextNode'); return makeText(this, str(s)); }
  createComment(s) { need(arguments, 1, 'createComment'); return makeData(Comment, 8, this, str(s)); }
  createCDATASection(s) { need(arguments, 1, 'createCDATASection'); s = str(s); if (this.o$html) fail('NotSupportedError', 'HTML has no CDATA'); if (s.includes(']]>')) fail('InvalidCharacterError', ']]> cannot be in CDATA'); return makeData(CDATASection, 4, this, s); }
  createProcessingInstruction(t, s) { need(arguments, 2, 'createProcessingInstruction'); return makeInstruction(this, str(t), str(s)); }
  createAttribute(k) { need(arguments, 1, 'createAttribute'); k = str(k); if (badName(k, true)) fail('InvalidCharacterError', `"${k}" is no name of an attribute`); return makeAttr(this, this.o$html ? lower(k) : k, null, null, ''); }
  createAttributeNS(ns, k) { need(arguments, 2, 'createAttributeNS'); const [u, p, l] = checkName(ns, k, true); return makeAttr(this, l, u, p, ''); }
  createEvent(kind) {
    need(arguments, 1, 'createEvent');
    const C = { __proto__: null, beforeunloadevent: W.BeforeUnloadEvent, compositionevent: CompositionEvent, customevent: CustomEvent, dragevent: DragEvent, event: Event, events: Event, focusevent: FocusEvent, hashchangeevent: HashChangeEvent, htmlevents: Event, keyboardevent: KeyboardEvent, messageevent: MessageEvent, mouseevent: MouseEvent, mouseevents: MouseEvent, storageevent: StorageEvent, svgevents: Event, textevent: CompositionEvent, uievent: UIEvent, uievents: UIEvent }[lower(str(kind))];
    if (!C) fail('NotSupportedError', `there is no event "${kind}"`);
    const e = new C(''); e.o$ready = false; return e;
  }
  createRange() { return makeRange(this, 0, this, 0); }
  createNodeIterator(root, show, filter) { return walker(NodeIterator, root, show, filter ?? null); }
  createTreeWalker(root, show, filter) { return walker(TreeWalker, root, show, filter ?? null); }
  get customElementRegistry() { return regFor(this); }
  importNode(n, deep = false) { asNode(n, 'the argument of importNode'); if (n.o$t === 9 || n.o$host) fail('NotSupportedError', 'this node cannot be taken over'); const c = copy(n, this, isObject(deep) ? !deep.selfOnly : !!deep, importReg(deep, this)); flush(); return c; }
  adoptNode(n) { asNode(n, 'the argument of adoptNode'); if (n.o$t === 9) fail('NotSupportedError', 'a document cannot be taken over'); if (n.o$host) fail('HierarchyRequestError', 'a shadow root cannot be taken over'); if (n.o$t === 2) { if (n.o$el) n.o$el.removeAttributeNode(n); n.o$d = this; return n; } adopt(n, this); flush(); return n; }
  get styleSheets() { return sheetsOf(this); }
  get adoptedStyleSheets() { return this.o$adopted ??= []; }
  set adoptedStyleSheets(v) { this.o$adopted = [...v]; styleChanged(); }
  get activeElement() { if (!hasWindow(this)) return null; let f = tally.focus; while (f && docOf(f) !== this) f = docOf(f).o$box?.e; return f ? retarget(f, this) : this.body ?? this.documentElement; }
  hasFocus() { return !!this.o$view; }
  get readyState() { return this.o$ready ?? 'complete'; }
  get defaultView() { return this.o$box !== undefined ? viewOf(this.o$box) : this.o$view ? G : null; }
  get currentScript() { return this.o$view ? currentScript : null; }
  get visibilityState() { return hasWindow(this) ? 'visible' : 'hidden'; }
  get hidden() { return !hasWindow(this); }
  get fgColor() { return ofBody(this, 'text'); } set fgColor(v) { ofBody(this, 'text', v); } get bgColor() { return ofBody(this, 'bgcolor'); } set bgColor(v) { ofBody(this, 'bgcolor', v); } get linkColor() { return ofBody(this, 'link'); } set linkColor(v) { ofBody(this, 'link', v); }
  get vlinkColor() { return ofBody(this, 'vlink'); } set vlinkColor(v) { ofBody(this, 'vlink', v); } get alinkColor() { return ofBody(this, 'alink'); } set alinkColor(v) { ofBody(this, 'alink', v); }
  get lastModified() { const d = new RealDate(this.o$since ?? Date.now()), t = (n) => String(n).padStart(2, '0'); return `${t(d.getMonth() + 1)}/${t(d.getDate())}/${d.getFullYear()} ${t(d.getHours())}:${t(d.getMinutes())}:${t(d.getSeconds())}`; }
  get designMode() { return this.o$design ?? 'off'; }
  set designMode(v) { v = lower(str(v)); if (v === 'on' || v === 'off') this.o$design = v; }
  get scrollingElement() { return this.o$quirks ? this.body : this.documentElement; }
  getSelection() { return this.o$view ? selection : null; }
  elementFromPoint(x, y) { return elementAt(x, y, this); }
  elementsFromPoint(x, y) { return elementsAt(x, y, this); }
  caretPositionFromPoint() { return null; }
  /** Old commands for editors. Nothing is done, and that is what the answer says. */
  execCommand() { return false; }
  queryCommandEnabled() { return false; }
  queryCommandState() { return false; }
  queryCommandSupported() { return false; }
  queryCommandValue() { return ''; }
  getAnimations() { return []; }
  createExpression(s, r) { return xpath(s, r); }
  evaluate(s, n, resolver, type, result) { return xpath(s, resolver).evaluate(n, type); }
  write(...a) { notClosed(this); writeInto(this, a.map(str).join('')); }
  writeln(...a) { notClosed(this); writeInto(this, a.map(str).join('') + '\n'); }
  open() { if (arguments.length > 2) return W.open(...arguments); notClosed(this); return openAgain(this); }
  close() { notClosed(this); closeAgain(this); }
  clear() {}
  captureEvents() {}
  releaseEvents() {}
  get fullscreenEnabled() { return false; }
  get pictureInPictureEnabled() { return false; }
  get fullscreenElement() { return null; }
  get pointerLockElement() { return null; }
  /** The address that others are joined to. */
  o$base() {
    const c = this.o$baseCache ??= { at: -1, url: '' };
    if (c.at !== tally.version) { c.at = tally.version; const b = allElements(this, (e) => is(e, 'base') && hasAttr(e, 'href') && !e.closest('body'), 'base').find((e) => !tally.policed || mayBase(e)); const own_ = /^about:/.test(this.o$url) && (this.o$from !== undefined || this.o$inert === undefined && 'o$inert' in this) ? this.o$from ?? document.o$base() : this.o$url; c.url = b ? join(attr(b, 'href'), own_) ?? own_ : own_; if (/^(data|javascript):/.test(c.url)) c.url = own_; }
    return c.url;
  }
}
/** Colours that old pages set on the document. */
const ofBody = (d, k, ...set) => { const b = d.body, [v] = set; if (!b || !is(b, 'body')) return ''; if (!set.length) return attr(b, k) ?? ''; setAttr(b, k, v === null ? '' : str(v)); };
/** When the server says that this was changed last. */
const sinceOf = (head) => { const v = (head ?? []).find((h) => lower(h[0]) === 'last-modified')?.[1], t = v ? RealDate.parse(v) : NaN; return Number.isNaN(t) ? undefined : t; };
/** The first element of HTML with this name. */
const firstOf = (top, tag) => allElements(top, (e) => is(e, tag), tag)[0];
/** A whole address, or null. */
const join = (s, base) => native.join(s, base);
const collection = (doc, k, test, key, C = HTMLCollection) => { const x = more(doc).lists ??= {}; return x[k] ??= liveList(C, () => allElements(doc, test, key), null, false, k === 'all'); };
mix(Document, parentNode);
define(Document.prototype, Symbol.unscopables, { value: { __proto__: null, prepend: true, append: true, replaceChildren: true }, configurable: true });
class XMLDocument extends Document { constructor() { illegal(); } }
class HTMLDocument extends Document { constructor() { illegal(); } }
const htmlDocMaker = makerOf(HTMLDocument), docMaker = makerOf(Document), xmlDocMaker = makerOf(XMLDocument);
const makeDocument = (isHtml, kind, like, Maker) => {
  const d = new (Maker ?? (like && Object.getPrototypeOf(like) === Document.prototype ? docMaker : isHtml ? htmlDocMaker : xmlDocMaker))(9, null, objects[1] === undefined ? 1 : undefined);
  objects[d.o$i] = d;
  d.o$d = d; d.o$html = isHtml; d.o$kind = kind; d.o$set = like?.o$set ?? 'UTF-8'; d.o$url = like?.o$url ?? 'about:blank'; d.o$quirks = like?.o$quirks ?? false; d.o$view = false; d.o$c = true; d.o$ids = true; if (kin) d.o$kin = me;
  return d;
};
/** Where templates keep what is in them: a document in which nothing runs. */
const inertOf = (doc) => doc.o$inert !== undefined ? doc.o$inert : 'o$inert' in doc ? doc : doc.o$inert = Object.assign(makeDocument(doc.o$html, doc.o$kind, undefined, docMaker), { o$inert: undefined });
class DOMImplementation {
  constructor() { illegal(); }
  createDocumentType(name, pub, sys) { need(arguments, 3, 'createDocumentType'); name = str(name); if (/[\0\t\n\f\r >]/.test(name)) fail('InvalidCharacterError', `"${name}" is no name`); return makeDoctype(this.o$d, name, str(pub), str(sys)); }
  createDocument(ns, name, type = null) {
    need(arguments, 2, 'createDocument');
    if (type !== null && !(type instanceof DocumentType)) throw new TypeError('no DocumentType');
    const d = makeDocument(false, ns === HTML ? 'application/xhtml+xml' : ns === SVG ? 'image/svg+xml' : 'application/xml'); 
    const e = name === null || str(name) === '' ? null : d.createElementNS(ns, name);
    if (type) d.appendChild(type); if (e) d.appendChild(e);
    return d;
  }
  createHTMLDocument(title) {
    const d = makeDocument(true, 'text/html'); d.o$url = 'about:blank'; const e = (n) => makeElement(d, n, HTML, null, null, false);
    preInsert(makeDoctype(d, 'html', '', ''), d, null); const h = preInsert(e('html'), d, null), head = preInsert(e('head'), h, null);
    if (title !== undefined) { const t = preInsert(e('title'), head, null); preInsert(makeText(d, str(title)), t, null); }
    preInsert(e('body'), h, null);
    return d;
  }
  hasFeature() { return true; }
}
const parseDocument = (s, kind) => {
  const isHtml = kind === 'text/html', d = makeDocument(isHtml, kind);
  if (isHtml) { const b = new Builder(s, null, false, false, d, false, false); d.o$quirks = b.quirks; b.run(); return d; }
  parseInto(d, s); return d;
};
const parseInto = (d, s) => {
  try { parseXml(s, d); } catch (e) {
    if (!e.xml) throw e;
    for (const c of childrenOf(d)) remove(c);
    const p = makeElement(d, 'parsererror', 'http://www.mozilla.org/newlayout/xml/parsererror.xml', null, null, false); link(makeText(d, e.message), p, null); preInsert(p, d, null);
  }
  return d;
};
class DOMParser {
  constructor() {}
  parseFromString(s, kind) {
    need(arguments, 2, 'parseFromString'); s = html(s); kind = str(kind);
    if (!['text/html', 'text/xml', 'application/xml', 'application/xhtml+xml', 'image/svg+xml'].includes(kind)) throw new TypeError(`${kind} cannot be parsed`);
    const d = parseDocument(s, kind); d.o$url = document.o$url; return d;
  }
}
class XMLSerializer { constructor() {} serializeToString(n) { need(arguments, 1, 'serializeToString'); asNode(n, 'the argument'); return xmlOf(n, null, new Map([['xml', XML]])); } }
define(Document, 'parseHTMLUnsafe', { value: (s) => { const d = makeDocument(true, 'text/html'), b = new Builder(html(s), null, false, false, d, false, true); d.o$quirks = b.quirks; b.run(); return d; }, configurable: true, writable: true });
handlers(Document.prototype, [...HANDLERS, 'readystatechange', 'visibilitychange', 'pointerlockchange', 'pointerlockerror', 'fullscreenchange', 'fullscreenerror', 'freeze', 'resume']);
for (const C of [Document, XMLDocument, HTMLDocument, DOMImplementation, DOMParser, XMLSerializer]) expose(C);

// ---- XPath 1.0

const XTOKEN = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|"([^"]*)"|'([^']*)'|(\.\.|::|\/\/|!=|<=|>=|[()[\].@,/|+\-=<>*$])|([A-Za-z_\u00c0-\uffff][\w.\u00b7-\uffff-]*(?::(?!:)(?:\*|[A-Za-z_\u00c0-\uffff][\w.\u00b7-\uffff-]*))?))/y;
const AXES = {
  self: (n) => [n], child: (n) => n.o$t === 2 ? [] : childrenOf(n), parent: (n) => { const p = xUp(n); return p ? [p] : []; },
  attribute: (n) => n.o$t === 1 ? [...n.attributes].filter((a) => a.namespaceURI !== 'http://www.w3.org/2000/xmlns/') : [],
  descendant: (n) => { const l = []; if (n.o$t !== 2) for (let c = after(n, n); c; c = after(c, n)) l.push(c); return l; },
  'descendant-or-self': (n) => [n, ...AXES.descendant(n)],
  ancestor: (n) => { const l = []; while ((n = xUp(n))) l.push(n); return l; }, 'ancestor-or-self': (n) => [n, ...AXES.ancestor(n)],
  'following-sibling': (n) => { const l = []; if (n.o$t !== 2) while ((n = n.o$n)) l.push(n); return l; }, 'preceding-sibling': (n) => { const l = []; if (n.o$t !== 2) while ((n = n.o$v)) l.push(n); return l; },
  following: (n) => { const l = []; for (; n; n = xUp(n)) for (const s of AXES['following-sibling'](n)) l.push(...AXES['descendant-or-self'](s)); return l; },
  preceding: (n) => { const l = []; for (; n; n = xUp(n)) for (const s of AXES['preceding-sibling'](n)) l.push(...AXES['descendant-or-self'](s).reverse()); return l; },
};
const xUp = (n) => n.o$t === 2 ? n.ownerElement : n.o$p;
const xText = (n) => n.o$t === 9 || n.o$t === 11 ? textOf(n) : n.o$t === 2 ? n.value : n.textContent;
/** Each once and in the order of the page. An attribute comes directly after its element. */
const xSort = (l) => { l = [...new Set(l)]; return l.length < 2 ? l : l.sort((a, b) => { const x = a.o$t === 2 ? a.ownerElement ?? a : a, y = b.o$t === 2 ? b.ownerElement ?? b : b; if (x === y) return a === x ? -1 : b === y ? 1 : 0; return x.compareDocumentPosition(y) & 4 ? -1 : 1; }); };
const xString = (v) => Array.isArray(v) ? (v.length ? xText(xSort(v)[0]) : '') : typeof v === 'number' && Math.abs(v) >= 1e21 ? BigInt(v).toString() : Object.is(v, -0) ? '0' : String(v);
const xNumber = (v) => { if (typeof v === 'number') return v; if (typeof v === 'boolean') return +v; const s = xString(v).trim(); return /^-?(\d+(\.\d*)?|\.\d+)$/.test(s) ? +s : NaN; };
const xBool = (v) => Array.isArray(v) ? v.length > 0 : !!v;
const xCompare = (op, a, b) => {
  const test = { '=': (x, y) => x === y, '!=': (x, y) => x !== y, '<': (x, y) => x < y, '>': (x, y) => x > y, '<=': (x, y) => x <= y, '>=': (x, y) => x >= y }[op], equal = op === '=' || op === '!=';
  if (typeof a === 'boolean' || typeof b === 'boolean') return equal ? test(xBool(a), xBool(b)) : test(+xBool(a), +xBool(b));
  const each = (v) => Array.isArray(v) ? v.map(xText) : [v], numbers = !equal || typeof a === 'number' || typeof b === 'number';
  const l = each(a), r = each(b).map((v) => numbers ? xNumber(v) : v);
  return l.some((x) => { x = numbers ? xNumber(x) : x; return r.some((y) => test(x, y)); });
};
const xNode = (c, a) => a.length ? xSort(a[0])[0] : c.n;
const xArg = (c, a) => a.length ? xString(a[0]) : xText(c.n);
/** Name: least arguments, most arguments, what it does. */
const XCALLS = {
  last: [0, 0, (c) => c.size], position: [0, 0, (c) => c.at], count: [1, 1, (c, a) => a[0].length],
  id: [1, 1, (c, a) => { const d = docOf(c.n); return (Array.isArray(a[0]) ? a[0].map(xText).join(' ') : xString(a[0])).split(/\s+/).map((k) => k && byId(d, k)).filter(Boolean); }],
  'local-name': [0, 1, (c, a) => { const n = xNode(c, a); return n ? n.localName ?? (n.o$t === 7 ? n.target : '') : ''; }], name: [0, 1, (c, a) => { const n = xNode(c, a); return !n ? '' : n.o$t === 1 ? (n.o$u === HTML ? n.o$q : n.tagName) : n.o$t === 2 ? n.name : n.o$t === 7 ? n.target : ''; }],
  'namespace-uri': [0, 1, (c, a) => xNode(c, a)?.namespaceURI ?? ''],
  string: [0, 1, xArg], concat: [2, 1e9, (c, a) => a.map(xString).join('')], 'starts-with': [2, 2, (c, a) => xString(a[0]).startsWith(xString(a[1]))], contains: [2, 2, (c, a) => xString(a[0]).includes(xString(a[1]))],
  'substring-before': [2, 2, (c, a) => { const s = xString(a[0]), i = s.indexOf(xString(a[1])); return i < 0 ? '' : s.slice(0, i); }], 'substring-after': [2, 2, (c, a) => { const s = xString(a[0]), t = xString(a[1]), i = s.indexOf(t); return i < 0 ? '' : s.slice(i + t.length); }],
  substring: [2, 3, (c, a) => { const from = Math.round(xNumber(a[1])), to = a.length > 2 ? from + Math.round(xNumber(a[2])) : Infinity; return [...xString(a[0])].filter((_, i) => i + 1 >= from && i + 1 < to).join(''); }],
  'string-length': [0, 1, (c, a) => [...xArg(c, a)].length], 'normalize-space': [0, 1, (c, a) => xArg(c, a).replace(/[ \t\r\n]+/g, ' ').replace(/^ | $/g, '')],
  translate: [3, 3, (c, a) => { const from = [...xString(a[1])], to = [...xString(a[2])]; return [...xString(a[0])].map((k) => { const i = from.indexOf(k); return i < 0 ? k : to[i] ?? ''; }).join(''); }],
  boolean: [1, 1, (c, a) => xBool(a[0])], not: [1, 1, (c, a) => !xBool(a[0])], true: [0, 0, () => true], false: [0, 0, () => false],
  lang: [1, 1, (c, a) => { const w = lower(xString(a[0])); for (let n = c.n; n; n = xUp(n)) if (n.o$t === 1) { const l = attr(n, 'xml:lang') ?? attr(n, 'lang'); if (l !== null) return lower(l) === w || lower(l).startsWith(w + '-'); } return false; }],
  number: [0, 1, (c, a) => a.length ? xNumber(a[0]) : xNumber(xText(c.n))], sum: [1, 1, (c, a) => a[0].reduce((s, n) => s + xNumber(xText(n)), 0)], floor: [1, 1, (c, a) => Math.floor(xNumber(a[0]))], ceiling: [1, 1, (c, a) => Math.ceil(xNumber(a[0]))], round: [1, 1, (c, a) => Math.round(xNumber(a[0]))],
};
const XSETS = new Set(['count', 'sum']);
/** Reads an expression into a function of the place where it is asked: `{ n: node, at, size }`. */
const xRead = (source, resolver) => {
  const bad = () => fail('SyntaxError', `"${source}" is no valid XPath`);
  const t = []; XTOKEN.lastIndex = 0;
  for (let i = 0; source.slice(i).trim(); i = XTOKEN.lastIndex) { XTOKEN.lastIndex = i; const m = XTOKEN.exec(source); if (!m) bad(); t.push(m[1] !== undefined ? { k: 'n', v: +m[1] } : m[2] !== undefined || m[3] !== undefined ? { k: 's', v: m[2] ?? m[3] } : m[4] ? { k: m[4] } : { k: 'w', v: m[5] }); }
  let i = 0, depth = 0; const is_ = (k) => t[i]?.k === k, take = (k) => is_(k) && !!++i, must = (k) => { if (!take(k)) bad(); }, word = (...l) => t[i]?.k === 'w' && l.includes(t[i].v);
  const space = (p) => { const u = typeof resolver === 'function' ? resolver(p) : resolver?.lookupNamespaceURI?.(p); if (!u) fail('NamespaceError', `nobody knows the prefix "${p}"`); return u; };
  const chain = (next, ops, make) => () => { let a = next(); for (;;) { const op = t[i]?.k === 'w' ? t[i].v : t[i]?.k; if (!op || !ops.includes(op) || t[i].k === 's' || t[i].k === 'n') return a; i++; a = make(op, a, next()); } };
  const sets = (f) => (c) => { const v = f(c); if (!Array.isArray(v)) fail('SyntaxError', 'this XPath needs nodes here'); return v; };
  const filters = () => { const l = []; while (take('[')) { l.push(or()); must(']'); } return l; };
  const keep = (list, tests, c) => { for (const f of tests) { const size = list.length; list = list.filter((n, j) => { const v = f({ n, at: j + 1, size }); return typeof v === 'number' ? v === j + 1 : xBool(v); }); } return list; };
  const step = () => {
    if (take('.')) return { axis: AXES.self, fits: () => true, tests: [] };
    if (take('..')) return { axis: AXES.parent, fits: () => true, tests: [] };
    let axis = 'child';
    if (take('@')) axis = 'attribute'; else if (t[i]?.k === 'w' && t[i + 1]?.k === '::') { axis = t[i].v; if (!Object.hasOwn(AXES, axis)) bad(); i += 2; }
    const main = axis === 'attribute' ? 2 : 1; let fits;
    if (take('*')) fits = (n) => n.o$t === main;
    else if (is_('w')) {
      const w = t[i++].v;
      if (take('(')) { const a = is_('s') ? t[i++].v : null; must(')'); const T = { node: 0, text: 3, comment: 8, 'processing-instruction': 7 }[w]; if (T === undefined || (a !== null && T !== 7)) bad(); fits = T === 0 ? () => true : (n) => (n.o$t === T || (T === 3 && n.o$t === 4)) && (a === null || n.target === a); }
      else { const j = w.indexOf(':'), u = j < 0 ? null : space(w.slice(0, j)), name = w.slice(j + 1), small = lower(name);
        // In HTML the case of a name doesn't matter, and a name without a prefix means the elements of HTML.
        fits = (n) => n.o$t === main && (name === '*' || (main === 1 && n.o$u === HTML && n.o$d.o$html ? n.o$q === small : n.localName === name)) && (u !== null ? n.namespaceURI === u : main === 1 && n.o$d.o$html ? n.o$u === HTML : n.namespaceURI === null); }
    } else bad();
    return { axis: AXES[axis], fits, tests: filters() };
  };
  const DEEP = { axis: AXES['descendant-or-self'], fits: () => true, tests: [] };
  const steps = () => { const l = [step()]; for (;;) { if (take('//')) l.push(DEEP, step()); else if (take('/')) l.push(step()); else return l; } };
  const walk = (list, l, c) => { for (const s of l) { const out = new Set(); for (const n of list) for (const x of keep(s.axis(n).filter(s.fits), s.tests, c)) out.add(x); list = [...out]; } return list; };
  const starts = () => is_('.') || is_('..') || is_('@') || is_('*') || is_('w');
  const path = () => {
    if (take('//')) { const l = [DEEP, ...steps()]; return (c) => walk([rootOf(c.n)], l, c); }
    if (take('/')) { const l = starts() ? steps() : []; return (c) => walk([rootOf(c.n)], l, c); }
    let f = null;
    if (is_('n') || is_('s')) { const { v } = t[i++]; f = () => v; }
    else if (take('(')) { f = or(); must(')'); }
    else if (is_('$')) fail('SyntaxError', 'XPath in pages has no variables');
    else if (is_('w') && t[i + 1]?.k === '(' && !['node', 'text', 'comment', 'processing-instruction'].includes(t[i].v)) {
      const name = t[i].v; i += 2; const a = []; if (!take(')')) { do a.push(or()); while (take(',')); must(')'); }
      const d = Object.hasOwn(XCALLS, name) ? XCALLS[name] : bad(); if (a.length < d[0] || a.length > d[1]) bad();
      const g = XSETS.has(name) ? a.map(sets) : a; f = (c) => d[2](c, g.map((x) => x(c)));
    }
    if (!f) { if (!starts()) bad(); const l = steps(); return (c) => walk([c.n], l, c); }
    const tests = filters(); let l = null;
    if (take('//')) l = [DEEP, ...steps()]; else if (take('/')) l = steps();
    if (!tests.length && !l) return f;
    const g = sets(f); return (c) => { const list = keep(xSort(g(c)), tests, c); return l ? walk(list, l, c) : list; };
  };
  const union = () => { let a = path(); while (take('|')) { const x = sets(a), y = sets(path()); a = (c) => xSort([...x(c), ...y(c)]); } return a; };
  const minus = () => { let n = 0; while (take('-')) n++; const f = union(); return n ? (c) => (n % 2 ? -1 : 1) * xNumber(f(c)) : f; };
  const sums = (op, a, b) => (c) => { const x = xNumber(a(c)), y = xNumber(b(c)); return op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : op === 'div' ? x / y : x % y; };
  const compare = (op, a, b) => (c) => xCompare(op, a(c), b(c));
  const equal = chain(chain(chain(chain(minus, ['*', 'div', 'mod'], sums), ['+', '-'], sums), ['<', '>', '<=', '>='], compare), ['=', '!='], compare);
  const and = chain(equal, ['and'], (_, a, b) => (c) => xBool(a(c)) && xBool(b(c)));
  const or_ = chain(and, ['or'], (_, a, b) => (c) => xBool(a(c)) || xBool(b(c)));
  function or() { if (++depth > 200) bad(); const f = or_(); depth--; return f; }
  const f = or(); if (i < t.length) bad();
  return f;
};
const xpath = (s, resolver) => {
  const f = xRead(str(s), resolver);
  return { evaluate(top, type = 0) {
    if (!(top instanceof Node)) throw new TypeError('XPath begins at a node');
    let v = f({ n: top, at: 1, size: 1 }); type = +type || 0;
    if (!type) type = Array.isArray(v) ? 4 : typeof v === 'number' ? 1 : typeof v === 'string' ? 2 : 3;
    const r = bare(XPathResult), wrong = () => { throw new TypeError('this result of an XPath is of another type'); };
    const x = { resultType: type, wrong, list: null, value: null, invalid: () => type > 3 && type < 6 && tally.version !== begun }; r.o$r = x; let i = 0; const begun = tally.version;
    if (type === 1) x.value = xNumber(v); else if (type === 2) x.value = xString(v); else if (type === 3) x.value = xBool(v); else { if (!Array.isArray(v)) wrong(); x.list = xSort(v); }
    x.next = () => { if (type !== 4 && type !== 5) wrong(); if (x.invalid()) fail('InvalidStateError', 'the page has changed since'); return x.list[i++] ?? null; };
    return r;
  } };
};
class XPathResult { constructor() { illegal(); } iterateNext() { return this.o$r.next(); } snapshotItem(k) { const x = this.o$r; if (x.resultType !== 6 && x.resultType !== 7) x.wrong(); return x.list[k >>> 0] ?? null; } }
const xGet = { resultType: (x) => x.resultType, invalidIteratorState: (x) => x.invalid(), singleNodeValue: (x) => x.resultType > 7 ? x.list[0] ?? null : x.wrong(), snapshotLength: (x) => x.resultType === 6 || x.resultType === 7 ? x.list.length : x.wrong() };
[['numberValue', 1], ['stringValue', 2], ['booleanValue', 3]].forEach(([k, t]) => { xGet[k] = (x) => x.resultType === t ? x.value : x.wrong(); });
for (const k of Object.keys(xGet)) define(XPathResult.prototype, k, { get() { return xGet[k](this.o$r); }, enumerable: true, configurable: true });
constants(XPathResult, { ANY_TYPE: 0, NUMBER_TYPE: 1, STRING_TYPE: 2, BOOLEAN_TYPE: 3, UNORDERED_NODE_ITERATOR_TYPE: 4, ORDERED_NODE_ITERATOR_TYPE: 5, UNORDERED_NODE_SNAPSHOT_TYPE: 6, ORDERED_NODE_SNAPSHOT_TYPE: 7, ANY_UNORDERED_NODE_TYPE: 8, FIRST_ORDERED_NODE_TYPE: 9 });
expose(XPathResult);
class XPathEvaluator { evaluate(s, n, resolver, type) { return xpath(s, resolver).evaluate(n, type); } createExpression(s, r) { return xpath(s, r); } }
expose(XPathEvaluator);
