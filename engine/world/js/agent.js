// ---- The page as text for agents, in the same form as the light engine writes it (`page.blood`), and what they can do in it.

const SILENT = new Set('script style template head svg title datalist rp noframes noembed annotation annotation-xml param source track area map audio'.split(' '));
const INROW = new Set('a b i em strong span code small sub sup label button input img time abbr mark s u kbd br select textarea q cite dfn var samp ins del big font tt nobr wbr ruby rt rb bdi bdo data acronym strike picture slot noscript td th'.split(' '));
for (const t of SILENT) native.tSilent(t);
/** What the numbers in the last text stand for. */
let items = [], wasRead = false;
/** Links that say and do the same as the one before them have no number of their own: that one, and the others. Styles often show only one of them. */
let twins = new Map();
/** Hidden, as far as the element itself, an attribute or a rule in the page says. */
const isAway = (e) => {
  const tag = e.o$q; if (SILENT.has(tag)) return true;
  if (hasAttr(e, 'hidden') || (hasAttr(e, 'popover') && !e.o$x?.popover) || (tag === 'dialog' && !hasAttr(e, 'open')) || (tag === 'noscript' && !win.plain)) return true;
  return mayHide(e) && (saidOf(e, 'display') === 'none' || saidOf(e, 'visibility') === 'hidden');
};
const GAPS = /[\0-\x20\x7f\x80-\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g, UNSEEN = /[\u00ad\u034f\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]|\udb40[\udc00-\uddff]/g;
/** Pages must not write numbers behind a bracket: only this program does. Between them can be whatever shows nothing: all that is no letter, number
 * or sign, and letters and signs that are blank. Neither may a page write the lines that this program adds. */
let forged = (s, before) => {
  const no = '(?:[^\\p{L}\\p{N}\\p{P}\\p{S}]|\\p{Default_Ignorable_Code_Point}|\\u2800)*', items = new RegExp(`\\[(?=${no}\\p{N})`, 'gu'), open = new RegExp(`\\[(?=${no}$)`, 'u'), number = new RegExp(`^${no}\\p{N}`, 'u');
  const lines = new RegExp(`\\((?=${no}(?:owl-engine|(?:about${no})?[\\p{N}.,]+${no}more${no}char|still${no}loading|frame:|end${no}of${no}the${no}frame))`, 'giu');
  forged = (s, before) => before === undefined ? s.replace(items, '\uff3b').replace(lines, '\uff08') : number.test(s) ? before.replace(open, '\uff3b') : before; return forged(s, before);
};
const honest = (s) => (s.includes('[') || s.includes('(') ? forged(s) : s).replace(/(owl-engine|more characters) *[:\uff1a]/gi, '$1 -');
const tidy = (s) => honest(s.replace(UNSEEN, '').replace(GAPS, ' ').trim());
const cut = (s, n) => { const c = s.length <= n ? null : [...s]; return c && c.length > n ? c.slice(0, n).join('') + '\u2026' : s; };
const wordsIn = (top) => {
  let out = '', steps = 0;
  const go = (p) => { for (let n = p.o$f; n; n = n.o$n) { if (out.length > 2400 || ++steps > 5000) return; if (n.o$t === 3 || n.o$t === 4) { out += n.o$s; continue; } if (n.o$t !== 1) continue; const t = n.o$q; if (!INROW.has(t) || t === 'br' || t === 'td' || t === 'th') out += ' '; if (isAway(n) || ['select', 'textarea', 'video', 'iframe'].includes(t)) continue; if (t === 'slot' && rootOf(n).o$host) { for (const c of flat(n)) if (c.o$t === 3) out += c.o$s; else go(c); } else go(n.o$x?.shadow ?? n); } };
  go(top.o$x?.shadow ?? top); return tidy(out);
};
/** A link without an address that a script made into a button: it, or what is close around it, waits for a click. */
const hearsClick = (e) => { for (let n = e, i = 0; n?.o$t === 1 && i < 4 && n.o$q !== 'body'; n = n.o$p, i++) if (n.o$e?.get('click')?.length) return true; return false; };
const roleOf = (e) => {
  switch (e.o$q) {
    case 'a': if (hasAttr(e, 'href')) return 'link'; if (hearsClick(e)) return 'button'; break; case 'button': case 'summary': return 'button'; case 'textarea': return 'field'; case 'select': return 'choice';
    case 'input': return { button: 'button', submit: 'button', reset: 'button', image: 'button', checkbox: 'checkbox', radio: 'radio', file: 'file', hidden: '' }[e.type] ?? 'field';
  }
  const c = attr(e, 'contenteditable'); if (c !== null && c !== 'false') return 'field';
  const r = attr(e, 'role'); return r !== null && ['button', 'link', 'tab', 'menuitem', 'checkbox', 'switch', 'option'].includes(r) ? r : '';
};
const nameFor = (e) => { let s = tidy(attr(e, 'aria-label') ?? '') || wordsIn(e) || tidy(attr(e, 'alt') ?? '') || tidy(attr(e, 'title') ?? ''); if (!s) { const i = allElements(e, (x) => is(x, 'img') && !!attr(x, 'alt'), 'img')[0]; if (i) s = tidy(attr(i, 'alt')); } if (!s) { const t = allElements(e, (x) => x.o$u === SVG && x.o$q === 'title', 'title')[0]; if (t) s = tidy(textOf(t)); } return s; };
const labelledBy = (e) => { const ids = attr(e, 'aria-labelledby'); if (!ids || ids.length > 2400) return ''; const r = rootOf(e); return cut(words(ids).slice(0, 8).map((i) => { const n = r.o$ids ? byId(r, i) : null; return n ? cut(tidy(attr(n, 'aria-label') ?? '') || wordsIn(n) || tidy(attr(n, 'alt') ?? ''), 300) : ''; }).filter(Boolean).join(' '), 300); };
const labelFor = (e) => { if (is(e, ...LABELED)) return labelsOf(e)?.[0] ?? null; for (let n = e.o$p; n; n = n.o$p) if (n.o$t === 1 && is(n, 'label')) return hasAttr(n, 'for') ? null : n; return null; };
const labelText = (e) => { let s = labelledBy(e) || tidy(attr(e, 'aria-label') ?? ''); if (!s) { const l = labelFor(e); if (l) s = wordsIn(l); } return cut(s || tidy(attr(e, 'placeholder') ?? '') || tidy(attr(e, 'title') ?? '') || tidy(attr(e, 'name') ?? ''), 80); };
const tailOf = (href, d) => { const u = native.url(href, d.o$base()); if (!u) return cut(tidy(href), 60); const last = u[7].split('/').filter(Boolean).at(-1) ?? ''; return cut(tidy(u[5] !== location.hostname ? `${u[5]}/${last}` : last), 60); };

const readPage = () => {
  items = []; twins = new Map(); const lines = []; let line = [], only = true, ending = false, fresh = false, mute = false, pre = 0, last = '', steps = 0, bad = 0; const named = new Set(), pictures = new Set();
  const flushLine = () => { if (line.length) lines.push({ parts: line, items: only, pre: pre > 0 }); line = []; only = true; ending = fresh = false; };
  const add = (kind, t, key) => { if (ending) flushLine(); line.push({ kind, t, key }); };
  const sign = (t) => { add('own', t); fresh = true; }, tell = (t) => { add('own', t); only = false; fresh = false; };
  const sayText = (t) => { if (!/[^\0-\x20]/.test(t)) { if ((line.length && !ending) || (pre && t)) add('said', t); return; } add('said', t); only = false; fresh = false; };
  const edge = () => { if (!fresh) ending = true; };
  const item = (e, role) => {
    const id = items.length;
    if (role === 'link') {
      const href = strip(attr(e, 'href') ?? ''), text = labelledBy(e) || nameFor(e), here = e.o$d.o$url.replace(/#.*$/, ''), note = href.startsWith('#') ? href : href.startsWith(here + '#') ? href.slice(here.length) : '';
      if (note) { const inner = text.replace('\uff3b', '['); if (/^\[.{1,8}\]$/u.test(inner)) { tell(` ^${inner.slice(1, -1)} `); return; } if ((!text && note.length > 1) || attr(e, 'role') === 'doc-backlink' || note.includes('#cite_ref') || note.includes('#fnref')) return; }
      const same = `${href}\n${text}`; if (href && same === last) { const of = items.at(-1); twins.set(of, [...(twins.get(of) ?? []), e]); return; } last = same; items.push(e);
      if (text) { if (href) named.add(href); named.add(text); add('own', ` [${id} ${cut(text, 300)}] `); } else add('twin', ` [${id} ${tailOf(href, e.o$d)}] `, href || '\n'); fresh = false; return;
    }
    items.push(e); let s = ` [${id} ${role}`;
    if (role === 'field') { const l = labelText(e), secret = is(e, 'input') && e.type === 'password', v = is(e, 'input', 'textarea') ? e.value : wordsIn(e); if (l) s += ` "${l}"`; if (v) s += secret ? ' = "***"' : ` = "${cut(tidy(v), 200)}"`; }
    else if (role === 'choice') { const all = optionsOf(e), on = chosen(e)[0]; s += ` "${labelText(e)}" = "${on ? wordsIn(on) : ''}" of ${all.slice(0, 20).map((o) => cut(wordsIn(o), 200)).join(' | ')}`; if (all.length > 20) s += ` and ${all.length - 20} more`; }
    else if (role === 'checkbox' || role === 'radio' || role === 'switch') { let t = labelledBy(e); if (!t) { const l = labelFor(e); if (l) t = wordsIn(l); } t ||= nameFor(e); s += ` "${cut(t, 300)}"${(is(e, 'input') ? isOn(e) : attr(e, 'aria-checked') === 'true') ? ' on' : ' off'}`; }
    else { let t = labelledBy(e) || nameFor(e); if (!t && is(e, 'input')) t = tidy(attr(e, 'value') ?? '') || (role === 'button' ? { submit: 'Submit', reset: 'Reset' }[e.type] ?? '' : ''); if (t) s += ` "${cut(t, 300)}"`; }
    if (canBeOff(e) && isOff(e)) s += ' disabled'; add('own', s + '] '); fresh = false;
  };
  const sayAll = (s) => { if (mute) return; if (!pre) { sayText(s); return; } const l = s.split('\n'); l.forEach((t, i) => { if (t) sayText(t); if (i < l.length - 1) flushLine(); }); };
  /** What is only text and was never touched by a script, Blood reads: it needs no object for each node. `bad`: where it had to stop the last time. */
  const isAround = (i) => { for (let p = bad; p > 0; p = Tp[p]) if (p === i) return true; return false; };
  const walkIn = (e, deep) => {
    const top = e.o$x?.shadow ?? e; let rules;
    for (let i = Tf[numberOf(top)]; i > 0;) {
      const kind = Tw[i] & 15; if (kind !== 1) { if (kind === 3 || kind === 4) { if (++steps > 1000000) return; sayAll(lettersAt(i)); } i = Tn[i]; continue; }
      if (objects[i] === undefined && !fresh && !mute && pre === 0 && rules !== null && !isAround(i) && (rules ??= hidingIn(rootOf(top)).keys) !== null) {
        const s = native.tRead(i, rules, ending || line.length === 0, !!win.plain), at = s.indexOf('\n'), [to, block, stop] = s.slice(0, at).split(' ').map(Number); bad = stop;
        if (at + 1 < s.length) { flushLine(); lines.push({ ready: s.slice(at + 1) }); } if (block) ending = true; if (to !== i) { i = to; continue; }
      }
      walk(nodeAt(i), deep); i = Tn[i];
    }
  };
  const walk = (n, deep) => {
    if (deep > 700 || ++steps > 1000000) return;
    if (n.o$t === 3 || n.o$t === 4) { sayAll(n.o$s); return; }
    if (n.o$t !== 1) return; const tag = n.o$q; if (tag === 'br') { flushLine(); return; } if (isAway(n)) return;
    const role = roleOf(n); if (role) { item(n, role); return; }
    const block = n.o$u === HTML && !INROW.has(tag), cell = n.o$u === HTML && (tag === 'td' || tag === 'th'), marked = tag === 'li' || /^h[1-6]$/.test(tag); if (block) edge(); const was = mute, code = tag === 'pre' || tag === 'listing' || tag === 'xmp';
    if (marked && tag !== 'li') { flushLine(); sign('#'.repeat(+tag[1]) + ' '); only = false; } else if (tag === 'li') { flushLine(); sign('- '); } else if (tag === 'tr' || code) flushLine();
    else if (tag === 'label') { const c = labelled(n); if (c) { const k = roleOf(c); if (k && !isAway(c) && labelFor(c) === n && (k === 'checkbox' || k === 'radio' || labelText(c) === wordsIn(n))) mute = true; } }
    if (cell) { ending = false; fresh = true; } if (code) pre++;
    switch (tag) {
      case 'img': { const a = tidy(attr(n, 'alt') ?? ''); if (a && !pictures.has(a)) { pictures.add(a); add('twin', ` (picture: ${cut(a, 160)}) `, a); only = false; fresh = false; } break; }
      case 'canvas': tell(` (canvas ${n.width}x${n.height}: take a screenshot to see it) `); break; case 'video': tell(' (video) '); break;
      case 'iframe': case 'frame': {
        const w = attr(n, 'width'), h = attr(n, 'height'), box = boxOf(n); if (box === null || [w, h].some((x) => x === '0' || x === '1')) break;
        // Where it is now, not where it began. What is in a frame of the same website is read here, between two marks.
        const at = /^about:/.test(box.doc.o$url) ? '' : /^data:/.test(box.doc.o$url) ? 'data:' : box.doc.o$url, name = tidy(`${cut(attr(n, 'title') ?? '', 80)} ${cut(at, 200)}`), in_ = box.doc.body, full = in_ !== null && (in_.o$f !== null || in_.o$q === 'frameset');
        if (!full) { if (name) tell(` (frame: ${name}) `); break; }
        flushLine(); tell(`(frame: ${name || 'without a name'})`); flushLine(); walkIn(in_, deep + 1); flushLine(); tell('(end of the frame)'); flushLine(); break;
      }
      case 'slot': if (rootOf(n).o$host) { for (const c of flat(n)) walk(c, deep + 1); } else walkIn(n, deep + 1); break;
      case 'details': if (!hasAttr(n, 'open')) { const s = parts(n, 'summary')[0]; if (s) walk(s, deep + 1); break; } walkIn(n, deep + 1); break;
      default: walkIn(n, deep + 1);
    }
    mute = was; if (code) { flushLine(); pre--; } if (cell) { ending = false; tell(' | '); } else if (tag === 'tr') flushLine(); else if (block) { if (marked) fresh = false; edge(); }
  };
  if (document.body) walkIn(document.body, 1); flushLine();
  const lineText = ({ parts, pre }) => {
    let s = '', run = ''; const close = () => { if (!run) return; let t = run.replace(UNSEEN, ''); t = pre ? t.replace(/[\0-\x1f\x7f-\xa0\u2000-\u200a\u3000]/g, ' ') : t.replace(GAPS, ' '); if (!pre && (s === '' || s.endsWith(' '))) t = t.replace(/^ /, ''); if (s.includes('[')) s = forged(t, s); s += honest(t); run = ''; };
    for (const p of parts) { if (p.kind === 'said') { run += p.t; continue; } if (p.kind === 'twin' && named.has(p.key)) continue; close(); s += (s === '' || s.endsWith(' ')) && p.t[0] === ' ' ? p.t.slice(1) : p.t; } close();
    s = s.replace(/(?:[ \t]|(?:^| )\|)+$/, ''); return /[^-|# \t]/.test(s) ? s.replace(/\] (?=[.,;:!?)])/g, ']') : '';
  };
  let out = '', list = false;
  const readyText = (s) => (s.includes('\x01') ? s.split('\n').map((l) => (l[0] === '\x01' ? honest(l.slice(1)).replace(/\] (?=[.,;:!?)])/g, ']') : l)).join('\n') : s);
  for (const l of lines) { if (l.ready) { if (list) out += '\n'; list = false; out += readyText(l.ready); continue; } let s = lineText(l); if (!s) continue; if (l.items) { if (s.startsWith('- ')) s = s.slice(2); if (list) out += s.length > 60 ? '\n' : ' '; out += s; list = true; continue; } if (list) out += '\n'; list = false; out += s + '\n'; }
  if (list) out += '\n'; return out;
};

// ---- Acting. For the mouse see hand.js.

/** Gives numbers to items that came since the page was read. Those that the agent knows stay as they are. */
const addItems = () => { const old = items, had = old.length; readPage(); const known = new Set(old), now = items; items = old; for (const e of now) if (!known.has(e)) items.push(e); wasRead = true; return { had, has: items.length }; };
/** What finds elements by a selector, for scripts. The keeper sends it with the first question that needs it: see `keeper/find.blood`. */
let finder = null;
/** What a question is about: an item by its number, or what a selector finds. */
const aim = (j) => (j.on === undefined ? itemOf(j.item) : finder.one(j.on)), targetName = (j) => (j.on === undefined ? j.item : `"${cut(j.on, 100)}"`);
/** Can the hand use it now: is it all that `state` says, has it stood still for a picture, and does nothing lie over it? `true`, or what is missing. */
const usable = (j, was) => (rests) => {
  const r = finder.state(j.on, j.state); if (r !== true || (j.state !== 'ready' && j.state !== 'seen')) return r; const e = finder.one(j.on); if (!isLaid(e) || !isMeasured(e.o$d)) return true;
  const b = framesOf(e).slice(0, 5).flatMap((x) => [x.left, x.top, x.width, x.height]).join(), old = was.b; was.b = b; if (!rests && old !== b) return 'it moves';
  bringIn(e, 'center', 'center', true); const all = pointsOf(e); if (!all.length || all.some(([x, y]) => belongs(foundAt(x, y), e))) return true;
  return `${wordsFor(foundAt(...all[0]))} lies over it`;
};
const itemOf = (n) => { const e = items[n]; if (!e || !e.o$c) throw new Error('that item is no longer there: read the page again'); return e; };
const KEYCODES = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, PageUp: 33, PageDown: 34, ' ': 32 };
const keyOf_ = (k) => ({ key: k, code: k === ' ' ? 'Space' : /^[a-z]$/i.test(k) ? 'Key' + upper(k) : /^\d$/.test(k) ? 'Digit' + k : k, keyCode: KEYCODES[k] ?? (k.length === 1 ? upper(k).charCodeAt(0) : 0), ...hand.keys, ...hand.as });
/** Puts text in a field as typing does: the value is changed below what frameworks watch, then `input` tells them. */
/** `data`: what the page is told, when that is not all of the text. */
const typeSteps = (e, text, data = text) => {
  const steps = [() => { moveFocus(e); }];
  if (isEditable(e) && !is(e, 'input', 'textarea')) { steps.push(...((b) => [b[1], () => { if (!b[0].o$canceled) { setText(e, text); return [act(e, 'input', InputEvent, { data: text, inputType: 'insertText', cancelable: false })[1]]; } return undefined; }])(act(e, 'beforeinput', InputEvent, { data: text, inputType: 'insertText' }))); return steps; }
  const last = text.at(-1), k = last === undefined ? keyOf_('Backspace') : keyOf_(last), down = act(e, 'keydown', KeyboardEvent, k), before = act(e, 'beforeinput', InputEvent, { data: data || null, inputType: data ? 'insertText' : 'deleteContentBackward' });
  steps.push(down[1]); if (last !== undefined) steps.push(act(e, 'keypress', KeyboardEvent, { ...k, charCode: last.charCodeAt(0), keyCode: last.charCodeAt(0) })[1]); steps.push(before[1], () => {
    if (before[0].o$canceled) return undefined; const proto = is(e, 'input') ? W.HTMLInputElement.prototype : W.HTMLTextAreaElement.prototype; const max = e.maxLength; fieldValue(proto).set.call(e, max >= 0 ? text.slice(0, max) : text); e.o$x.typed = true; e.o$x.typing = true;
    return [act(e, 'input', InputEvent, { data: data || null, inputType: data ? 'insertText' : 'deleteContentBackward', cancelable: false })[1]];
  }, act(e, 'keyup', KeyboardEvent, k)[1]);
  return steps;
};
/** The setters as they are here: pages put their own over them. */
const setters = new Map([W.HTMLInputElement, W.HTMLTextAreaElement].map((C) => [C.prototype, Object.getOwnPropertyDescriptor(C.prototype, 'value')])), fieldValue = (p) => setters.get(p);
/** Puts letters in the place of others in a field, and the caret behind them, as a key does. */
const typeAt = (e, from, to, s) => { const v = e.value; return [...typeSteps(e, v.slice(0, from) + s + v.slice(to), s).slice(-3, -1), () => { if (from + s.length < e.value.length && e.selectionStart !== null) e.setSelectionRange(from + s.length, from + s.length); }]; };
/** Moves the caret of a field. Held Shift leaves the other end of what is chosen where it is. */
const moveCaret = (e, k, held) => {
  const v = e.value, a = e.selectionStart, b = e.selectionEnd; if (a === null) return;
  const back = e.selectionDirection === 'backward', still = back ? b : a, at = back ? a : b, line = is(e, 'textarea'), end = v.indexOf('\n', at);
  const to = k === 'Home' ? (line && at ? v.lastIndexOf('\n', at - 1) + 1 : 0) : k === 'End' ? (line && end >= 0 ? end : v.length) : a !== b && !held ? (k === 'ArrowLeft' ? a : b) : k === 'ArrowLeft' ? Math.max(at - 1, 0) : Math.min(at + 1, v.length);
  if (held) e.setSelectionRange(Math.min(still, to), Math.max(still, to), to < still ? 'backward' : 'forward'); else e.setSelectionRange(to, to);
};
const pressSteps = (k) => {
  hand.last = false; const e = focusNow(), o = keyOf_(k), down = act(e, 'keydown', KeyboardEvent, o), steps = [down[1]];
  steps.push(() => {
    if (down[0].o$canceled) return undefined; const more = [];
    const { ctrlKey, metaKey, altKey } = hand.keys, field = is(e, 'textarea') || (is(e, 'input') && isTextual(e));
    if ((ctrlKey || metaKey) && lower(k) === 'a' && field) return [() => { e.select(); }]; if (ctrlKey || metaKey || altKey) return undefined;
    if (field && ['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(k)) return [() => moveCaret(e, k, hand.keys.shiftKey)];
    if ((k === 'Backspace' || k === 'Delete') && field) return [() => { const v = e.value, a = e.selectionStart ?? v.length, b = e.selectionEnd ?? v.length, from = a === b && k === 'Backspace' ? Math.max(a - 1, 0) : a, to = a === b && k === 'Delete' ? b + 1 : b; return v.slice(from, to) ? typeAt(e, from, to, '') : undefined; }];
    if (k === 'Enter' || k.length === 1) { const p = act(e, 'keypress', KeyboardEvent, { ...o, charCode: k === 'Enter' ? 13 : k.charCodeAt(0), keyCode: k === 'Enter' ? 13 : k.charCodeAt(0) }); more.push(p[1], () => {
      if (p[0].o$canceled) return undefined;
      if (k === 'Enter' && is(e, 'input') && !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image'].includes(e.type)) { blurred(e); const f = formOf(e); if (f) { const b = fieldsOf(f).find(isSubmit); if (b) { if (!isOff(b)) return [act(b, 'click', PointerEvent, { ...pointer, isPrimary: false, detail: 0 })[1]]; } else askSubmit(f, null); } return undefined; }
      if ((k === 'Enter' || k === ' ') && (is(e, 'button', 'summary') || (k === 'Enter' && isLink(e)) || (is(e, 'input') && ['button', 'submit', 'reset', 'checkbox', 'radio'].includes(e.type)))) return [act(e, 'click', PointerEvent, { ...pointer, isPrimary: false, detail: 0 })[1]];
      if (field) return typeAt(e, e.selectionStart ?? e.value.length, e.selectionEnd ?? e.value.length, k === 'Enter' ? '\n' : k); return undefined;
    }); }
    if (k === 'Tab') more.push(() => { const l = allElements(docOf(e), canFocus).filter((x) => x.tabIndex >= 0); const i = l.indexOf(e); moveFocus((hand.keys.shiftKey ? l[i > 0 ? i - 1 : l.length - 1] : l[(i + 1) % l.length]) ?? null); });
    if (k === 'Escape') more.push(() => { const d = allElements(document, (x) => !!x.o$x?.modal && hasAttr(x, 'open')).at(-1); if (d) d.requestClose(); else for (const p of allElements(document, (x) => !!x.o$x?.popover && x.popover === 'auto')) p.hidePopover(); });
    return more;
  }, act(e, 'keyup', KeyboardEvent, o)[1]);
  return steps;
};
let notes = [];
owl.note = (s) => { notes.push(s); };
const answer = (question, value) => { const n = notes; notes = []; say({ do: 'answer', n: question, value: value ?? (n.length ? n.join('\n') : true) }); };
owl.hear = (head, buffer) => {
  const j = parseJson(head); if (j.do === 'got') { arrived(j, buffer); return; }
  // The keeper has one question at a time. One that is still open here was given up, and nobody wants its answer.
  if (sought !== null) { sought = null; jumps = jumped_; } for (const f of asked_) { asked_.delete(f); questions--; }
  const reply = (value) => answer(j.n, value);
  if (j.do !== 'text' && j.do !== 'html' && j.do !== 'picture' && j.do !== 'wait') { moreAsked(); given = j.answer ?? null; }
  const done = (no) => { if (no) { notes = []; say({ do: 'answer', n: j.n, error: no }); } else reply(); };
  try {
    if (j.finder) finder = native.evaluate(j.finder, 'owl:find', 1, document.o$base());
    switch (j.do) {
      case 'find': reply(finder.read(j.on, j.get ?? [], j.most ?? 0)); return;
      case 'live': live.hear(j, reply, (no) => done(no)); return;
      case 'about': reply([document.title, location.href]); return;
      case 'text': wasRead = true; reply([tidy(document.title), readPage()]); return;
      case 'picture': { const e = j.item === undefined && j.on === undefined ? null : aim(j), old = wasRead, value = j.marks ? addItems() : {}; say({ do: 'answer', n: j.n, value: { ...value, unread: !old } }, packPage(e, j.marks, j.paper)); return; }
      case 'html': reply(document.o$html ? inside(document) : xmlOf(document, null, new Map([['xml', XML]]))); return;
      case 'click': { const e = aim(j); wake(); if (j.set !== undefined && finder.isOn(e) === j.set) { reply(); return; } if (is(e, 'option')) { choose(e, true); const s = selectOf(e); inOrder([act(s, 'input', Event, { cancelable: false })[1], act(s, 'change', Event, { cancelable: false })[1]], () => reply()); return; } withKeys(j.keys, clickSteps(e, targetName(j), howOf(j)), done); return; }
      case 'view': {
        const size = (b) => json(b ? isMeasured(b.doc) ? windowSize(b.doc) : [win.w, win.h] : win.size()), had = [null, ...boxes].filter((b) => !b || b.world && b.doc).map((b) => [b, size(b)]); wake();
        if (!win.set(j)) { reply(); return; } tally.style++; touch(); if (win.touch) haveTouch();
        const each = (f) => () => { for (const [b, was] of had) if (!b) f({ tellView, tellSize() { fire(W, 'resize'); } }, b, was); else if (boxes.has(b) && b.world) f(b.world, b, was); };
        inOrder([each((w, b, was) => { if (size(b) !== was) w.tellSize(); }), each((w) => w.tellView()), () => NEXT_FRAME], done); return;
      }
      case 'mouse': wake(); withKeys(j.keys, mouseSteps(j), done); return;
      case 'type': {
        let e = j.each && j.on === undefined && j.item === undefined ? focusNow() : aim(j); if (j.on !== undefined) e = finder.field(e); wake();
        if (j.each) { inOrder([() => moveFocus(e), ...[...j.text].map((c) => () => pressSteps(c === '\n' ? 'Enter' : c))], () => reply()); return; }
        if (canBeOff(e) && isOff(e)) throw new Error('this field is disabled');
        if (is(e, 'select')) { const o = optionsOf(e).find((o) => tidy(o.text) === tidy(j.text) || o.value === j.text) ?? optionsOf(e).find((o) => lower(tidy(o.text)).includes(lower(tidy(j.text)))); if (!o) throw new Error(`there is no choice "${cut(j.text, 100)}"`); inOrder([() => moveFocus(e), () => { choose(o, true); return [act(e, 'input', Event, { cancelable: false })[1], act(e, 'change', Event, { cancelable: false })[1]]; }], () => reply()); return; }
        if (!is(e, 'textarea') && !(is(e, 'input') && (isTextual(e) || ['range', 'color'].includes(e.type))) && !isEditable(e)) throw new Error('nothing can be typed there');
        inOrder([...typeSteps(e, j.text), ...(j.submit ? [() => pressSteps('Enter')] : [])], () => reply()); return;
      }
      case 'wait': stay(); jumped_ = jumps; sought = { n: j.n, sleeps: j.sleep === true, test: j.code !== undefined ? () => native.evaluate(j.code, 'owl:script', 1, document.o$base()) : j.on !== undefined ? usable(j, {}) : null, until: flat_(j.until ?? ''), gone: flat_(j.gone ?? ''), end: native.now() + j.ms, at: -1, next: 0 }; return;
      case 'stay': stay(); reply(); return;
      case 'press': { const e = j.on === undefined ? null : finder.field(aim(j)); wake(); withKeys(j.keys, [...(e ? [() => moveFocus(e)] : []), () => pressSteps(j.key)], done); return; }
      case 'upload': {
        const e = finder.field(aim(j)); if (!is(e, 'input') || e.type !== 'file') throw new Error('this is no field for files'); if (j.files.length > 1 && !e.multiple) throw new Error('this field takes only one file'); wake();
        const l = j.files.map((f) => { const b = fromBase64(str(f.base64 ?? '')); if (!b || !f.name) throw new Error('files: each needs a name and base64'); return new File([b], str(f.name), { type: str(f.type ?? '') }); });
        inOrder([() => { more(e).files = fileList(l); touch(); return [act(e, 'input', Event, { cancelable: false, composed: true })[1], act(e, 'change', Event, { cancelable: false })[1]]; }], done); return;
      }
      case 'script': { wake(); questions++; const text = (v) => typeof v === 'string' ? v : v === undefined ? '' : isObject(v) && !(v instanceof Node) && typeof v !== 'function' ? (() => { try { return stringify(v) ?? show(v); } catch { return show(v); } })() : show(v); const once = (f) => (v) => { if (asked_.delete(ended)) { questions--; wake(); f(v); } }, bad = once((e) => say({ do: 'answer', n: j.n, error: show(e) })), ended = () => bad('a script ran too long and was ended'); asked_.add(ended);
        try { const e = j.on === undefined ? null : j.many ? finder.all(j.on) : finder.one(j.on); then.call(Promise.resolve(e === null ? runHere(j.code) : (worldNear(j.many ? e[0] : e)?.runHere ?? runHere)(j.code)(e)), once((v) => reply(text(v))), bad); } catch (e) { bad(e); } return; }
    }
    throw new Error(`"${j.do}" is not known`);
  } catch (e) { say({ do: 'answer', n: j.n, error: e.message }); wake(); }
};
