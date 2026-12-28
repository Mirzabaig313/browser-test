// ---- For a script that uses the page as it uses a browser, over a long time (`--for-scripts` with `live`)
//
// Nothing here waits until the page is at rest: it goes on in real time, the script asks in between, and what happens is told as it happens. What is asked
// for is close to what the DevTools protocol has, so that a library made for that one can use this engine. Everything stands in one function, which
// is read only when a page is begun that way. Only the page itself runs it; frames say what they have to say through `kin.live`.

/** Runs text of the script in this world, also when the policy of the page forbids `eval`: that is a rule for the page. */
const runLive = (code) => {
  if (!evalStopped) return runHere(code);
  const old = Object.getOwnPropertyDescriptor(W, 'eval'); define(W, 'eval', { value: (x) => (typeof x === 'string' ? runHere(x) : x), writable: true, configurable: true });
  try { return runHere(code); } finally { define(W, 'eval', old); }
};
/** Functions of the script that the page can call, by their names. They take one text. */
const bindLive = (names) => { for (const k of names) define(W, k, { value: { [k](x) { live.bound(k, str(x), document.o$live); } }[k], writable: true, enumerable: true, configurable: true }); };
const firstLive = () => { if (win.plain) return; bindLive(live.binds); for (const code of live.firsts) runFirst(code); };

const withLive = (given_) => {
  const kept = new Map(), nodes_ = new Map(), numbers = new WeakMap(), open = new Map(), docs = new Map();
  let lastKept = 0, lastNode = 0, lastDoc = 0, lastBox = 0, lastOpen = 0, windows_ = 0;
  const tellNow = (what, o) => { say({ do: 'live', said: stringify({ what, ...o }) }); };
  const idOf = (b) => (b ? b.o$o : 'main');
  const isHere = (d) => d === document || (d.o$box !== undefined && d.o$box.doc === d && !d.o$box.gone);
  const number = (d) => { d.o$live = ++lastDoc; docs.set(d.o$live, d); for (const [n, x] of docs) if (x !== d && !isHere(x)) docs.delete(n); return d.o$live; };
  const worldFor_ = (n) => {
    const d = docs.get(n); if (d === undefined || !isHere(d)) throw new Error('Cannot find context with specified id'); if (d === document) return runLive;
    if (d.o$box.shut) throw new Error('This frame is of another website, and this engine shows nothing of it'); const w = liven(d.o$box); if (!w) throw new Error('No scripts may run in this frame'); return w.runLive;
  };
  const nodeNumber = (e) => { let n = numbers.get(e); if (n === undefined) { numbers.set(e, n = ++lastNode); nodes_.set(n, e); } return n; };
  const nodeFor = (j) => { const e = j.node !== undefined ? nodes_.get(j.node) : kept.get(j.h)?.x; if (!(e instanceof Node)) throw new Error('No node with given id found'); return e; };

  // ---- Values, as the protocol describes them

  const textOf = (f, usual) => { try { return str(f()); } catch { return usual; } };
  const kindOf = (x) => {
    if (x instanceof Node) return 'node'; if (Array.isArray(x)) return 'array';
    const t = textOf(() => Object.prototype.toString.call(x).slice(8, -1), 'Object');
    if (x instanceof Error || t === 'Error' || t === 'DOMException') return 'error'; if (/^(Uint8Clamped|Uint|Int|Float|BigInt|BigUint)\d*Array$/.test(t)) return 'typedarray';
    return { RegExp: 'regexp', Date: 'date', Map: 'map', Set: 'set', WeakMap: 'weakmap', WeakSet: 'weakset', Promise: 'promise', ArrayBuffer: 'arraybuffer', DataView: 'dataview', Generator: 'generator' }[t];
  };
  const className = (x) => textOf(() => { const n = x.constructor?.name; if (typeof n !== 'string' || !n) throw 0; return n; }, textOf(() => Object.prototype.toString.call(x).slice(8, -1), 'Object'));
  /** The lines of a stack, as V8 writes them. */
  const stackOf = (e) => textOf(() => e.stack ?? '', '').split('\n').filter((l) => l && !/^(eval code|native code|\[native code\])/.test(l) && !/@?owl:(world|script)/.test(l)).slice(0, 10).map((l) => { const i = l.indexOf('@'), at = l.slice(i + 1); return i > 0 ? `    at ${l.slice(0, i)} (${at})` : `    at ${at}`; });
  const errorText = (e) => { let name = textOf(() => e.name, 'Error'); if (name === 'Error') name = className(e); const message = textOf(() => e.message, ''); return [message ? `${name}: ${message}` : name, ...stackOf(e)].join('\n'); };
  const describe = (x, kind) => {
    if (typeof x === 'function') return textOf(() => Function.prototype.toString.call(x), 'function'); const c = className(x);
    switch (kind) {
      case 'node': return x.nodeType === 1 ? `${x.localName}${x.id ? '#' + x.id : ''}${x.classList.length ? '.' + [...x.classList].join('.') : ''}` : x.nodeName;
      case 'array': case 'typedarray': return `${c}(${x.length})`; case 'map': case 'set': return `${c}(${x.size})`; case 'error': return errorText(x); case 'regexp': case 'date': return textOf(() => x.toString(), c); default: return c;
    }
  };
  const plainly = (x) => {
    switch (typeof x) {
      case 'undefined': return { type: 'undefined' }; case 'string': return { type: 'string', value: x }; case 'boolean': return { type: 'boolean', value: x };
      case 'number': return Number.isFinite(x) && !Object.is(x, -0) ? { type: 'number', value: x, description: String(x) } : { type: 'number', unserializableValue: Object.is(x, -0) ? '-0' : String(x), description: Object.is(x, -0) ? '-0' : String(x) };
      case 'bigint': return { type: 'bigint', unserializableValue: `${x}n`, description: `${x}n` };
      default: return x === null ? { type: 'object', subtype: 'null', value: null } : null;
    }
  };
  const previewOf = (x, kind) => {
    const list = kind === 'array', properties = []; let overflow = false;
    for (const name of kind === 'error' ? ['name', 'message'].filter((k) => own.call(x, k)) : Object.keys(x)) {
      if (properties.length >= (list ? 100 : 5)) { overflow = true; break; } const d = Object.getOwnPropertyDescriptor(x, name); if (!d) continue; if (d.get) { properties.push({ name, type: 'accessor' }); continue; }
      const v = d.value, p = plainly(v); if (p === null) { const k = typeof v === 'object' ? kindOf(v) : undefined; properties.push({ name, type: typeof v, subtype: k, value: typeof v === 'function' ? '' : describe(v, k) }); continue; }
      let s = p.unserializableValue ?? String(p.value); if (p.type === 'string' && s.length > 100) s = `${s.slice(0, 50)}\u2026${s.slice(-49)}`; properties.push({ name, type: p.type, subtype: p.subtype, value: s });
    }
    return { type: 'object', subtype: kind, description: describe(x, kind), overflow, properties };
  };
  const keep = (x, doc) => { kept.set(++lastKept, { x, doc }); return lastKept; };
  /** What the protocol calls a remote object: the value itself, or a number for it and words that describe it. */
  const remote = (x, doc, look = false) => {
    const p = plainly(x); if (p !== null) return p; if (typeof x === 'symbol') return { type: 'symbol', description: String(x), h: keep(x, doc) }; const subtype = typeof x === 'function' ? undefined : kindOf(x), o = { type: typeof x, subtype, className: className(x), description: describe(x, subtype), h: keep(x, doc) };
    if (look && typeof x === 'object' && (subtype === undefined || subtype === 'array' || subtype === 'error')) { try { o.preview = previewOf(x, subtype); } catch { /* It does not want to be looked at. */ } }
    return o;
  };
  const byValue = (x) => { const p = plainly(x); return p ?? { type: typeof x, value: typeof x === 'object' ? parseJson(stringify(x) ?? 'null') : {} }; };
  const badOf = (e, doc) => ({ bad: { text: 'Uncaught', exception: remote(e, doc) } });
  const goodOf = (x, doc, value) => ({ ok: value ? byValue(x) : remote(x, doc) });
  const argument = (a) => { if (a.h !== undefined) { if (!kept.has(a.h)) throw new Error('Could not find object with given id'); return kept.get(a.h).x; } if (a.u !== undefined) return a.u === 'NaN' ? NaN : a.u === '-0' ? -0 : a.u.endsWith('n') ? BigInt(a.u.slice(0, -1)) : Number(a.u); return a.v; };
  /** Runs something and gives what comes of it. A promise is answered later, with a line `done`. */
  const finish_ = (j, doc, f) => {
    let r; try { r = f(); } catch (e) { return badOf(e, doc); }
    saveStores(); if (!j.wait || !isObject(r) || typeof textOf_(r) !== 'function') return goodOf(r, doc, j.value);
    const n = ++lastOpen, end = (x) => { if (open.delete(n)) tellNow('done', { n, r: x }); }; open.set(n, end);
    then.call(settled, () => r).then((v) => { saveStores(); let x; try { x = goodOf(v, doc, j.value); } catch (e) { x = badOf(e, doc); } end(x); }, (e) => end(badOf(e, doc))); return { later: n };
  };
  const textOf_ = (r) => { try { return r.then; } catch { return undefined; } };

  // ---- Places

  const laid = (e) => { frameOf(document.documentElement ?? e); return isLaid(e) && isMeasured(e.o$d); };
  const quad = (l, t, w, h) => [l, t, l + w, t, l + w, t + h, l, t + h];
  const boxModel = (e) => {
    if (!laid(e) || !framesOf(e).length) throw new Error('Could not compute box model.'); const r = frameIn(e, document), k = sizesOf(e), s = W.getComputedStyle(e), side = (n) => parseFloat(s.getPropertyValue(n)) || 0, bl = side('border-left-width'), bt = side('border-top-width'), br = side('border-right-width'), bb = side('border-bottom-width');
    const pl = side('padding-left'), pt = side('padding-top'), pr = side('padding-right'), pb = side('padding-bottom'), { left: x, top: y, width: w, height: h } = r;
    return { border: quad(x, y, w, h), padding: quad(x + bl, y + bt, w - bl - br, h - bt - bb), content: quad(x + bl + pl, y + bt + pt, Math.max(w - bl - br - pl - pr, 0), Math.max(h - bt - bb - pt - pb, 0)), width: k[2] || Math.round(w), height: k[3] || Math.round(h) };
  };

  // ---- Hands

  const setKeys = (m = 0) => { hand.keys = { altKey: !!(m & 1), ctrlKey: !!(m & 2), metaKey: !!(m & 4), shiftKey: !!(m & 8) }; };
  // ---- Dragging with the mouse what the page marks as `draggable`: https://html.spec.whatwg.org/multipage/dnd.html#drag-and-drop-processing-model
  /** What a press may drag, and from where; then what is on its way, what it is over, and whether that takes it. */
  let grip = null, cargo = null;
  const dragTell = (t, type, init, heard) => tell(t, type, DragEvent, { dataTransfer: cargo.data, ...init }, heard);
  const dragStarts = () => {
    const g = grip; if (!g || Math.abs(hand.x - g.x) + Math.abs(hand.y - g.y) < 4) return undefined; grip = null; if (!g.e.o$c) return undefined; const data = new DataTransfer(); data.o$may = 'uninitialized'; let start;
    const to = isLink(g.e) ? g.e.href : is(g.e, 'img') ? g.e.src : ''; if (to) { data.setData('text/uri-list', to); data.setData('text/plain', to); }
    return [tell(g.e, 'dragstart', DragEvent, { dataTransfer: data }, (e) => { start = e; }), () => { if (!start || start.o$canceled) return undefined; cargo = { e: g.e, data, over: null, takes: false }; tellNow('drag', {}); return [tell(g.e, 'pointercancel', PointerEvent, { button: 0, cancelable: false }), dragOver]; }];
  };
  const dragOver = () => {
    const c = cargo, t = foundAt(hand.x, hand.y), was = c.over, may = c.data.o$may, steps = [dragTell(c.e, 'drag', {})]; let said;
    if (t !== was) { c.over = t; steps.push(dragTell(t, 'dragenter', { relatedTarget: was })); if (was) steps.push(dragTell(was, 'dragleave', { relatedTarget: t, cancelable: false })); }
    steps.push(() => { c.data.o$drop = /^(move|linkMove)$/.test(may) ? 'move' : may === 'link' || may === 'none' ? may : 'copy'; }, dragTell(t, 'dragover', {}, (e) => { said = e; }), () => { c.takes = !!said?.o$canceled && c.data.o$drop !== 'none'; }); return steps;
  };
  const dropIt = () => [cargo.over ? () => undefined : dragOver, () => {
    const c = cargo; hand.buttons = 0; hand.down = hand.within = hand.wants = null; hand.mute = false;
    return [c.takes ? dragTell(c.over, 'drop', {}) : dragTell(c.over, 'dragleave', { cancelable: false }), () => { if (!c.takes) c.data.o$drop = 'none'; return [dragTell(c.e, 'dragend', { cancelable: false })]; }, () => { cargo = null; return passOver()(); }];
  }];
  const mouse_ = (j) => {
    laid(document.documentElement); setKeys(j.mods); const button = Math.max(BUTTONS.indexOf(j.button ?? 'left'), 0);
    switch (j.type) {
      case 'move': if (cargo) { hand.x = j.x; hand.y = j.y; return [dragOver]; } return [moveTo(j.x, j.y), ...(grip && hand.buttons === 1 ? [dragStarts] : [])];
      case 'down': return [...(hand.x !== j.x || hand.y !== j.y || !hand.moved ? [moveTo(j.x, j.y)] : []), pushDown(button, j.count || 1), () => { const e = button || !hand.grip ? null : allAround(hand.over).find((x) => x.draggable === true); grip = e ? { e, x: hand.x, y: hand.y } : null; }];
      case 'up': grip = null; if (cargo) { hand.x = j.x; hand.y = j.y; return [dropIt]; } return [letGoOf(j.count || 1)];
      case 'wheel': return [...(hand.moved && hand.x === j.x && hand.y === j.y ? [] : [moveTo(j.x, j.y)]), wheel(j.dx ?? 0, j.dy ?? 0)];
      case 'tap': return [tapAt(j.x, j.y, j.count || 1)];
    }
    throw new Error(`the mouse cannot "${j.type}"`);
  };
  /** Where the caret goes in a text. Lines are those that the text has itself. */
  const caretTo = (v, at, how) => {
    const from = v.lastIndexOf('\n', at - 1) + 1, e = v.indexOf('\n', at), to = e < 0 ? v.length : e, isWord = (i) => /[\p{L}\p{N}_]/u.test(v[i] ?? '');
    switch (how) {
      case 'left': return Math.max(at - 1, 0); case 'right': return Math.min(at + 1, v.length); case 'line-start': return at ? from : 0; case 'line-end': return to; case 'start': return 0; case 'end': return v.length;
      case 'word-left': while (at > 0 && !isWord(at - 1)) at--; while (at > 0 && isWord(at - 1)) at--; return at;
      case 'word-right': while (at < v.length && !isWord(at)) at++; while (at < v.length && isWord(at)) at++; return at;
      case 'up': if (!at || !from) return 0; return Math.min(v.lastIndexOf('\n', from - 2) + 1 + at - from, from - 1);
      case 'down': { if (to >= v.length) return v.length; const n = v.indexOf('\n', to + 1); return Math.min(to + 1 + at - from, n < 0 ? v.length : n); }
    }
    return at;
  };
  /** The names that macOS has for what a key does to a text: a way, and what is done on it. */
  const wayFor = (c) => {
    if (c === 'selectAll' || c === 'copy' || c === 'cut' || c === 'paste') return [c]; const held = c.endsWith('AndModifySelection'), m = /^(move|delete)(.*?)(AndModifySelection)?$/.exec(c); if (!m) return null;
    const how = { Left: 'left', Backward: 'left', BackwardByDecomposingPreviousCharacter: 'left', Right: 'right', Forward: 'right', WordLeft: 'word-left', WordBackward: 'word-left', WordRight: 'word-right', WordForward: 'word-right', Up: 'up', Down: 'down', ToLeftEndOfLine: 'line-start', ToBeginningOfLine: 'line-start', ToBeginningOfParagraph: 'line-start', ParagraphBackward: 'line-start', ToRightEndOfLine: 'line-end', ToEndOfLine: 'line-end', ToEndOfParagraph: 'line-end', ParagraphForward: 'line-end', ToBeginningOfDocument: 'start', ToEndOfDocument: 'end' }[m[2]];
    return how ? [m[1], how, held] : null;
  };
  /** The same for the keys of Linux and Windows. */
  const waysOf = (j) => {
    const ctrl = !!(j.mods & 2), held = !!(j.mods & 8), k = j.key; if (j.mods & 5) return [];
    if (ctrl) { const c = { a: 'selectAll', c: 'copy', x: 'cut', v: 'paste' }[lower(k)]; if (c) return [[c]]; }
    const how = { ArrowLeft: ctrl ? 'word-left' : 'left', ArrowRight: ctrl ? 'word-right' : 'right', ArrowUp: 'up', ArrowDown: 'down', Home: ctrl ? 'start' : 'line-start', End: ctrl ? 'end' : 'line-end' }[k]; if (how) return [['move', how, held]];
    const gone = { Backspace: ctrl ? 'word-left' : 'left', Delete: ctrl ? 'word-right' : 'right' }[k]; return gone ? [['delete', gone, false]] : [];
  };
  const isField = (e) => (is(e, 'textarea') || (is(e, 'input') && isTextual(e))) && !isOff(e);
  let clip = '';
  const change = (e, [what, how, held]) => {
    const v = e.value, a = e.selectionStart ?? v.length, b = e.selectionEnd ?? v.length, line = !is(e, 'textarea');
    if (what === 'selectAll') return [() => { e.select(); }]; if (what === 'copy' || what === 'cut') { if (a !== b) clip = v.slice(a, b); return what === 'cut' && a !== b && !e.readOnly ? typeAt(e, a, b, '') : []; }
    if (what === 'paste') return e.readOnly ? [] : typeAt(e, a, b, clip); if (line && (how === 'up' || how === 'down')) how = how === 'up' ? 'start' : 'end';
    if (what === 'delete') { if (e.readOnly) return []; const to = a === b ? caretTo(v, a, how) : b, from = Math.min(a, to), end = Math.max(a, to); return end > from ? typeAt(e, from, end, '') : []; }
    if (e.selectionStart === null) return []; const back = e.selectionDirection === 'backward', still = back ? b : a, at = back ? a : b;
    const to = a !== b && !held && how === 'left' ? a : a !== b && !held && how === 'right' ? b : caretTo(v, at, how); return [() => { if (held) e.setSelectionRange(Math.min(still, to), Math.max(still, to), to < still ? 'backward' : 'forward'); else e.setSelectionRange(to, to); }];
  };
  /** Text in an element that can be written in: at the caret, in the place of what is chosen. */
  const writeIn = (e, text, type = 'insertText', ways = null) => {
    const before = act(e, 'beforeinput', InputEvent, { data: text, inputType: type }); return [before[1], () => {
      if (before[0].o$canceled) return undefined; let r = selection.o$ok; if (!r || !holds(e, r.commonAncestorContainer)) { selection.collapse(e, 0); r = selection.o$ok; }
      { const c = r.collapsed ? r.startContainer.childNodes?.[r.startOffset] : null; if (c?.o$t === 3) { selection.collapse(c, 0); r = selection.o$ok; } }
      if (ways && r.collapsed) { const n = r.startContainer, i = r.startOffset; if (n.o$t === 3) { const to = caretTo(n.data, i, ways); r.setStart(n, Math.min(i, to)); r.setEnd(n, Math.max(i, to)); } }
      r.deleteContents(); if (text) { const n = r.startContainer; if (n.o$t === 3) { const i = r.startOffset; n.insertData(i, text); selection.collapse(n, i + text.length); } else { const t = document.createTextNode(text), d = docOf(e); r.insertNode(d === document ? t : d.importNode(t)); const put = d === document ? t : null; if (put) selection.collapse(put, text.length); } }
      return [act(e, 'input', InputEvent, { data: text, inputType: type, cancelable: false })[1]];
    }];
  };
  const inPlace = (e, [what, how, held]) => {
    if (what === 'selectAll') return [() => { selection.selectAllChildren(e); }]; if (what === 'delete') return writeIn(e, null, how.endsWith('right') ? 'deleteContentForward' : 'deleteContentBackward', how); if (what === 'copy' || what === 'cut') { clip = selection.toString(); return what === 'cut' && clip ? writeIn(e, null, 'deleteByCut') : []; } if (what === 'paste') return writeIn(e, clip, 'insertFromPaste');
    return [() => {
      const n = selection.focusNode, i = selection.focusOffset; if (!n || !holds(e, n)) return; if (how === 'start' || how === 'end') { if (held) selection.extend(e, how === 'end' ? e.childNodes.length : 0); else selection.collapse(e, how === 'end' ? e.childNodes.length : 0); return; }
      if (n.o$t !== 3) { let t = how.endsWith('left') || how === 'line-start' ? e.firstChild : e.lastChild; while (t && t.o$t !== 3) t = t.firstChild ?? null; if (t && !held) selection.collapse(t, how === 'line-end' ? t.data.length : how === 'line-start' ? 0 : how === 'right' ? Math.min(1, t.data.length) : 0); return; }
      const to = caretTo(n.data, i, how); if (held) selection.extend(n, to); else selection.collapse(n, to);
    }];
  };
  const keyDown = (j) => {
    const e = focusNow(); if (!e) return []; const field = isField(e), wide = !field && isEditable(e); if (!field && !wide) return pressSteps(j.key).slice(0, -1);
    const ways = j.commands ? j.commands.map(wayFor).filter(Boolean) : waysOf(j), moves = ways.length > 0 || (j.commands && ['Home', 'End', 'ArrowLeft', 'ArrowRight', 'Backspace', 'Delete'].includes(j.key)), text = j.mods & 7 ? '' : j.key.length === 1 ? j.key : wide && j.key === 'Enter' ? '\n' : '';
    if (!moves && !(wide && text)) return pressSteps(j.key).slice(0, -1); const o = keyOf_(j.key), down = act(e, 'keydown', KeyboardEvent, o);
    return [down[1], () => {
      if (down[0].o$canceled) return undefined; if (moves) return ways.map((w) => () => field ? change(e, w) : inPlace(e, w));
      const press_ = act(e, 'keypress', KeyboardEvent, { ...o, charCode: text === '\n' ? 13 : text.charCodeAt(0) }); return [press_[1], () => (press_[0].o$canceled ? undefined : writeIn(e, text, text === '\n' ? 'insertParagraph' : 'insertText'))];
    }];
  };
  const key_ = (j) => {
    setKeys(j.mods); hand.as = { code: j.code, keyCode: j.number, location: j.place ?? 0, repeat: !!j.again }; const isHeld = own.call(HELD, j.key);
    const free = () => { hand.as = null; };
    // A page that has just begun may have nothing yet that keys could go to.
    if (j.type === 'up' || isHeld) return [() => { const e = focusNow(); return e ? [act(e, j.type === 'up' ? 'keyup' : 'keydown', KeyboardEvent, keyOf_(j.key))[1]] : undefined; }, free];
    return [() => keyDown(j), free];
  };
  const insert = (text) => {
    const e = focusNow(); if (!e) return []; if (isField(e)) return e.readOnly ? [] : typeAt(e, e.selectionStart ?? e.value.length, e.selectionEnd ?? e.value.length, text);
    return isEditable(e) ? writeIn(e, text) : [];
  };

  const l = {
    binds: given_.binds ?? [], firsts: given_.firsts ?? [], waits: [],
    tell: tellNow,
    // ---- What frames and documents say
    frame(b) { b.o$o = `f${++lastBox}`; tellNow('attached', { frame: b.o$o, up: idOf(b.up) }); },
    went(b, d, fresh) { const { token } = b; b.token = undefined; tellNow(fresh ? 'world' : 'went', { frame: b.o$o, up: idOf(b.up), doc: number(d), url: d.o$url, name: b.name, token }); },
    /** Before the request goes out, so that the listener knows whose it is. */
    asks(b, url) { tellNow('asks', { frame: b.o$o, url }); },
    blank(b) { tellNow('went', { frame: b.o$o, up: idOf(b.up), doc: number(b.doc), url: b.doc.o$url, name: b.name }); l.state('dom', b.doc); l.state('load', b.doc); },
    gone(b) { tellNow('gone', { frame: b.o$o }); },
    state(what, d) { if (d === document || (d.o$box && !d.o$box.gone)) tellNow('state', { state: what, frame: idOf(d.o$box), doc: d.o$live }); },
    inside(d) { tellNow('inside', { frame: idOf(d.o$box), url: d.o$url, places: d === document ? places.length : undefined, spot: d === document ? spot : undefined }); },
    opened(d) { tellNow('opened', { frame: idOf(d.o$box), doc: d.o$live }); },
    bound(name, text, doc) { tellNow('bound', { name, text, doc }); },
    console(level, a, doc) {
      // Who has called it: the first line of the stack that is not of the engine.
      const line = (new Error().stack ?? '').split('\n').find((s) => /:\d+:\d+$/.test(s) && !/owl:world/.test(s)) ?? '', at = /owl:script/.test(line) ? null : /@?([^@\s]+):(\d+):(\d+)$/.exec(line); tellNow('console', { level, args: a.slice(0, 100).map((x) => remote(x, doc, true)), doc, at: at ? [at[1], +at[2], +at[3]] : undefined });
    },
    fault(e, doc) { tellNow('error', { r: badOf(e, doc).bad }); },
    chooser(e) { tellNow('chooser', { frame: idOf(e.o$d.o$box), node: nodeNumber(e), many: !!e.multiple }); },
    window(url) { if (windows_++ < 50) tellNow('window', { url }); },
    /** `alert` and the like: the script decides, and the page stands still until then. */
    dialog(kind, text, usual) {
      const id = nextRequest(); const j = parseJson(native.ask(stringify({ do: 'live', id, said: stringify({ what: 'dialog', kind, text, usual }) }), id)[0]);
      return kind === 'alert' || !j.yes ? null : kind === 'prompt' ? str(j.text ?? usual) : 'yes';
    },
    hear(j, reply, bad) {
      switch (j.op) {
        case 'eval': if (j.hand) handAt = native.now(); reply(finish_(j, j.doc, ((run) => () => run(j.code))(worldFor_(j.doc)))); return;
        case 'call': {
          if (j.hand) handAt = native.now();
          const has = j.h !== undefined ? kept.get(j.h) : null; if (has === undefined) throw new Error('Could not find object with given id'); const doc = has ? has.doc : j.doc, run = worldFor_(doc), args = (j.args ?? []).map(argument);
          reply(finish_(j, doc, () => Reflect.apply(run(`(${j.fn}\n)`), has ? has.x : undefined, args))); return;
        }
        case 'drop': for (const h of j.all) kept.delete(h); reply(true); return;
        case 'fields': {
          const { x, doc } = kept.get(j.h) ?? {}; if (!isObject(x)) throw new Error('Could not find object with given id'); const out = [];
          for (const k of Reflect.ownKeys(x).slice(0, 1000)) { const d = Object.getOwnPropertyDescriptor(x, k); out.push({ name: typeof k === 'symbol' ? String(k) : k, enumerable: !!d.enumerable, configurable: !!d.configurable, writable: d.writable, isOwn: true, value: d.get ? undefined : remote(d.value, doc) }); }
          reply(out); return;
        }
        case 'node': { const e = nodeFor(j), b = e.nodeType === 1 ? boxOf(e) : null; reply({ node: nodeNumber(e), type: e.nodeType, name: e.nodeName, local: e.localName ?? '', frame: b ? b.o$o : undefined }); return; }
        case 'resolve': { const e = nodeFor(j); reply(remote(e, j.doc ?? docOf(e).o$live)); return; }
        case 'owner': { for (const b of boxes) if (b.o$o === j.frame) { reply({ node: nodeNumber(b.e) }); return; } throw new Error('Frame with the given id was not found.'); }
        case 'quads': { const e = nodeFor(j); if (e.nodeType !== 1 || !laid(e)) throw new Error('Could not compute content quads.'); const [x, y] = windowAt(e.o$d), all = framesOf(e).slice(0, 50).map((r) => quad(r.left + x, r.top + y, r.width, r.height)); if (!all.length) throw new Error('Could not compute content quads.'); reply(all); return; }
        case 'model': reply(boxModel(nodeFor(j))); return;
        case 'show': { let e = nodeFor(j); if (e.nodeType !== 1) e = e.parentElement; if (!e?.o$c) throw new Error('Node is detached from document'); if (!laid(e)) throw new Error('Node does not have a layout object'); bringIn(e, 'center', 'center', true); reply(true); return; }
        case 'files': {
          const e = nodeFor(j); if (!is(e, 'input') || e.type !== 'file') throw new Error('Node is not a file input element');
          more(e).files = fileList(j.files.map((f) => new File([fromBase64(f.base64)], f.name, { type: f.type, lastModified: f.at }))); touch(); inOrder([act(e, 'input', Event, { cancelable: false, composed: true })[1], act(e, 'change', Event, { cancelable: false })[1]], () => reply(true)); return;
        }
        case 'metrics': { frameOf(document.documentElement); const root = rootOfScroll(), [x, y] = root ? scrollOf(root) : [0, 0], [w, h] = root ? contentOf(root) : [win.w, win.h]; reply({ x, y, w: win.w, h: win.h, width: Math.max(w, win.w), height: Math.max(h, win.h) }); return; }
        case 'mouse': inOrder(mouse_(j), (no) => (no ? bad(no) : reply(true))); return;
        case 'key': inOrder(key_(j), (no) => (no ? bad(no) : reply(true))); return;
        case 'insert': inOrder(insert(j.text), (no) => (no ? bad(no) : reply(true))); return;
        case 'binds': l.binds = j.binds; l.firsts = j.firsts; if (j.now) { bindLive(j.now); if (clan !== null) for (const w of clan.all) if (w !== clan.main) w.bindLive(j.now); } reply(true); return;
        case 'line': if (onLine !== j.on) { onLine = j.on; fire(W, onLine ? 'online' : 'offline'); } reply(true); return;
        case 'spot': { const has = !!places[spot + j.by]; if (has) history.go(j.by); reply(has); return; }
        case 'lead': { for (const b of boxes) if (b.o$o === j.frame) { b.token = j.token; goBox(b, j.url); reply(true); return; } throw new Error('No frame with given id found'); }
        default: throw new Error(`"${j.op}" is not known`);
      }
    },
    /** In place of `step`: the page never comes to rest, and its clock is the real one. */
    step() {
      // A page that leads elsewhere goes on until the other one is there.
      if (maySweep()) sweep(); const t = now(), timer = timers[0];
      if (tasks.length) {
        inRow++; if (timer && (inRow > 50 || timer.at + LATE <= t) && timer.at <= t) { inRow = 0; runTimer(timer); return 0; }
        const f = tasks.shift(); tally.me = null; try { f(); } catch (e) { broken = f; report(e); broken = null; } if (!tasks.length) flush(); if (stage && native.now() - turnedAt > 1) turnStage(); return 0;
      }
      const nap = turnStage(); if (tasks.length) return 0;
      if (frames.size && frameAt <= t && !waitsForPart() && !(timer && timer.at < frameAt)) { runFrame(); return 0; }
      if (timer && timer.at <= t) { runTimer(timer); return 0; }
      if (lookAround()) return 0; tryLoad(); if (clan !== null) for (const w of clan.all) if (w !== clan.main) w.tryLoad(); if (tasks.length) return 0;
      if (l.waits.length && holding === 0 && !blocked && !builders.length) { l.waits.shift()(); return 0; }
      saveStores(); const next = Math.min(timer?.at ?? Infinity, frames.size ? frameAt : Infinity) - t; if (nap > 0) return Math.min(nap, Math.max(next, 0.1)); return Math.max(0.1, Math.min(next, crewed ? 20 : 250));
    },
  };
  number(document); return l;
};
