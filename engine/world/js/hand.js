// ---- The hand of the agent
//
// One mouse, with a place. What it does arrives as in Chrome: the same events in the same order, at the element that is seen at that place
// (`checks/hand.py`). Each is a task of its own, so that promises run in between.

/** `over`: the element under it. `wants`: who has asked for all that the pointer does, and `caught`: who gets it. `docs`: for each document that the hand is over, the element there and the last
 * place in its window; with a frame these are several. `within`: while a button is down, only this document hears of it. `mute`: the page has kept `pointerdown` for itself, so no mouse is heard. */
const hand = kin ? kin.hand : { x: 0, y: 0, moved: false, over: null, buttons: 0, wants: null, caught: null, mute: false, down: null, button: 0, keys: {}, docs: new Map(), within: null, finger: 0, taps: 1 };
/** Whether it is shown where keys go: after a click with the mouse only in fields for text, as in browsers. */
const focusSeen = () => { const e = tally.focus; return !!e && (!hand.last || is(e, 'textarea') || (is(e, 'input') && isTextual(e)) || !!e.isContentEditable); };
/** Where keys go. */
const focusNow = () => { const d = tally.focusIn && (tally.focusIn === document || tally.focusIn.o$box) ? tally.focusIn : document; return tally.focus?.o$c ? tally.focus : d.body ?? d.documentElement; };
/** A step that ends when the next picture would be made. */
const NEXT_FRAME = {};
/** Runs steps one after the other as tasks, then `done`, with a reason when one of them has stopped it. */
const inOrder = (steps, done) => {
  // The page does not come to rest in the middle of it.
  let i = 0; questions++; const go = () => { tasks.unshift(next); }, end = (no) => { questions--; wake(); done(no); };
  const next = () => {
    if (i >= steps.length) { end(); return; } let more; try { heldOn(() => { more = steps[i++](); }, go); } catch (e) { more = { stop: `the mouse or the keys had a fault: ${e.message}` }; }
    if (more === NEXT_FRAME) { requestAnimationFrame(go); return; } if (more?.stop) { end(more.stop); return; }
    if (Array.isArray(more)) steps.splice(i, 0, ...more); go();
  };
  go();
};
const act = (target, type, C, init) => { const e = trust(new C(type, { bubbles: true, cancelable: true, composed: true, view: windowOf(docOf(target)) ?? W, ...init })); e.o$target = target; return [e, () => plan(target, e)]; };

/** One event at the place of the hand. Those of the mouse have whole numbers. */
const tell = (t, type, C, init, heard) => () => {
  if (!t.o$c) return undefined;
  const [e, run] = act(t, type, C, { buttons: hand.buttons, ...hand.keys, ...init }), f = e.o$f, after = AFTER.has(type), fine = C === PointerEvent && !after, d = docOf(t), [ox, oy] = windowAt(d), x = hand.x - ox, y = hand.y - oy, [l, u] = scrollOf(rootOfScroll(d) ?? t);
  f.clientX = fine ? x : Math.floor(x); f.clientY = fine ? y : Math.floor(y); f.screenX = fine ? hand.x : Math.floor(hand.x); f.screenY = fine ? hand.y : Math.floor(hand.y); f.pageX = f.clientX + l; f.pageY = f.clientY + u; e.o$at = [x, y];
  if (init?.by) [f.movementX, f.movementY] = init.by; if (C === PointerEvent) { f.pointerId = 1; f.pointerType = 'mouse'; f.isPrimary = !after; if (hand.buttons && !after) f.pressure = 0.5; }
  heard?.(e); return [run];
};
/** Where an event is, counted from inside the border of its element. */
const placeIn = (e, k) => {
  const f = e.o$f, t = e.o$target, at = e.o$at?.[k] ?? (k ? f.clientY : f.clientX); if (t?.o$t !== 1 || !isLaid(t)) return k ? e.pageY : e.pageX;
  const r = frameOf(t), v = at - (k ? r.top : r.left) - (t.o$u === HTML ? sizesOf(t)[4 + k] : 0); return e instanceof PointerEvent && !AFTER.has(e.type) ? v : Math.sign(v) * Math.round(Math.abs(v)) || 0;
};
for (const [names, get] of [[['offsetX', 'layerX'], (e) => placeIn(e, 0)], [['offsetY', 'layerY'], (e) => placeIn(e, 1)], [['pageX'], (e) => e.o$f.pageX ?? e.o$f.clientX + W.scrollX], [['pageY'], (e) => e.o$f.pageY ?? e.o$f.clientY + W.scrollY]])
  for (const k of names) define(MouseEvent.prototype, k, { get() { return get(this); }, configurable: true, enumerable: true });

/** The elements that are seen at a place of the page: one in each document, from the page down into its frames. `only`: just in this one, also outside of its window. */
const pathAt = (x, y, only = null) => {
  const out = [];
  for (let d = only ?? document; d && isMeasured(d);) {
    const [ox, oy] = windowAt(d), n = native.gAsk(4, numberOf(d), x - ox, y - oy)[0]; let e = n ? nodeAt(n) ?? null : null; while (e && e.o$t !== 1) e = holderOf(e); e ??= d.documentElement; if (!e) break; out.push([d, e]); if (only) break;
    const b = boxOf(e), to = b && !b.shut && !b.gone && b.doc?.documentElement && isMeasured(b.doc) ? b.doc : null; if (!to) break; const [w, h] = windowSize(to), [l, t] = windowAt(to); if (x < l || y < t || x >= l + w || y >= t + h) break; d = to;
  }
  return out;
};
const foundAt = (x, y) => pathAt(x, y).at(-1)?.[1] ?? document.documentElement;
const allAround = (e) => { const l = []; for (; e; e = holderOf(e)) if (e.o$t === 1) l.push(e); return l; };
/** Tells who the hand has left and who it is over now. `button`: what the pointer says for it. */
const passOver = (button = -1, mouse = false) => () => {
  if (!hand.moved) return undefined;
  const only = hand.caught ? docOf(hand.caught) : hand.within?.o$box || hand.within === document ? hand.within : null, path = hand.caught ? [[only, hand.caught]] : pathAt(hand.x, hand.y, only), steps = [], kinds = [...(mouse ? [] : [['pointer', PointerEvent, { button }]]), ...(hand.mute && !mouse ? [] : [['mouse', MouseEvent, {}]])];
  if (!path.length) return undefined;
  const change = (old, now) => {
    const to = now ? allAround(now) : [], from = old ? allAround(old) : [], left = from.filter((e) => !to.includes(e)), come = to.filter((e) => !from.includes(e)).reverse();
    for (const [kind, C, more] of kinds) {
      if (old) { const o = { ...more, relatedTarget: now }; steps.push(tell(old, kind + 'out', C, o)); for (const e of left) steps.push(tell(e, kind + 'leave', C, { ...o, bubbles: false, cancelable: false })); }
      if (now) { const o = { ...more, relatedTarget: old }; steps.push(tell(now, kind + 'over', C, o)); for (const e of come) steps.push(tell(e, kind + 'enter', C, { ...o, bubbles: false, cancelable: false })); }
    }
  };
  if (!only) for (const [d, was] of [...hand.docs].reverse()) if (!path.some((p) => p[0] === d)) { hand.docs.delete(d); touch(); if (was.over.o$c && isLaid(was.over)) change(was.over, null); }
  for (const [d, now] of path) {
    let was = hand.docs.get(d); const old = was?.over.o$c ? was.over : null; if (!was) { const [l, t] = windowAt(d); hand.docs.set(d, was = { over: now, x: hand.x - l, y: hand.y - t }); }
    was.over = now; if (now !== old) { change(old, now); touch(); }
  }
  hand.over = path.at(-1)[1]; return steps;
};
/** Who has asked for the pointer gets it, before the next that it does. */
const settle = () => {
  const { caught: old, wants: now } = hand; if (old === now) return undefined; hand.caught = now?.o$c ? now : null; const o = { button: hand.buttons ? -1 : hand.button, cancelable: false }, steps = [];
  if (old) steps.push(tell(old, 'lostpointercapture', PointerEvent, o)); if (hand.caught) steps.push(tell(hand.caught, 'gotpointercapture', PointerEvent, o)); return steps;
};
const moveTo = (x, y) => () => {
  if (!hand.buttons) hand.within = null; hand.x = x; hand.y = y; hand.moved = true;
  return [settle, passOver(), () => {
    let by = [0, 0]; for (const [d, was] of hand.docs) { const [l, t] = windowAt(d); if (d === docOf(hand.over)) by = [Math.floor(x - l) - Math.floor(was.x), Math.floor(y - t) - Math.floor(was.y)]; was.x = x - l; was.y = y - t; }
    return [tell(hand.over, 'pointermove', PointerEvent, { button: -1, by }), ...(hand.mute ? [] : [tell(hand.over, 'mousemove', MouseEvent, { by })])];
  }];
};
const isOffNow = (e) => { for (; e; e = holderOf(e)) if (e.o$t === 1 && canBeOff(e) && isOff(e)) return true; return false; };
/** What the buttons are in `buttons`. */
const BUTTON_BITS = [1, 4, 2];
/** Without a press of its own: the events that come after one. */
const AFTER = new Set(['click', 'auxclick', 'contextmenu']);
const askMenu = (t, button) => { let e; return [tell(t, 'contextmenu', PointerEvent, { button }, (x) => { e = x; }), () => { if (e && !e.o$canceled) notes.push('the page has no menu of its own there'); }]; };
/** Presses a button. `count`: which click in a row this is. */
const pushDown = (button = 0, count = 1) => () => {
  const t = hand.over; let first, down; hand.button = button; hand.buttons = BUTTON_BITS[button]; hand.down = t; hand.within = docOf(t); hand.grip = false;
  return [tell(t, 'pointerdown', PointerEvent, { button }, (e) => { first = e; }), () => { hand.mute = !!first?.o$canceled; return hand.mute ? undefined : [isOffNow(t) ? () => { down = {}; } : tell(t, 'mousedown', MouseEvent, { button, detail: count }, (e) => { down = e; }), () => {
    if (!down || down.o$canceled) return; hand.grip = true; let e = t; while (e && (e.o$t !== 1 || !canFocus(e))) e = holderOf(e); hand.last = true; moveFocus(e ?? null, docOf(t));
  }]; }, () => (button === 2 ? askMenu(t, button) : undefined)];
};
/** A click of the middle button opens a link in a tab of its own. */
const openBeside = (t) => { const e = allAround(t).find(isLink), u = e && join(attr(e, 'href') ?? '', e.o$d.o$base()); if (u) leadTo(e.o$d, '_blank', u, undefined, undefined, true); };
const letGoOf = (count = 1) => () => {
  const { button } = hand, t = hand.caught ?? hand.over; hand.buttons = 0;
  return [settle, tell(t, 'pointerup', PointerEvent, { button }), () => hand.mute || isOffNow(t) ? undefined : [tell(t, 'mouseup', MouseEvent, { button, detail: count })], () => { hand.wants = null; hand.mute = false; return settle(); }, () => {
    const both = allAround(hand.down), e = allAround(t).find((x) => both.includes(x)); hand.down = null; if (!e) return undefined; let said;
    if (button) return [tell(e, 'auxclick', PointerEvent, { button, detail: count }, (x) => { said = x; }), () => { if (button === 1 && said && !said.o$canceled) openBeside(e); }];
    return isOffNow(e) ? undefined : [tell(e, 'click', PointerEvent, { detail: count }), ...(count === 2 ? [tell(e, 'dblclick', MouseEvent, { detail: 2 })] : [])];
  }, passOver(0), () => { hand.within = null; }];
};
const BUTTONS = ['left', 'middle', 'right'], HELD = { Alt: ['altKey', 18], Control: ['ctrlKey', 17], Meta: ['metaKey', 91], Shift: ['shiftKey', 16] };
/** What the agent asked for: which button, how often. */
const howOf = (j) => { if (win.touch && j.button && j.button !== 'left') throw new Error('this page is shown as on a telephone, where there is only a finger: use the view desktop for other buttons'); return { button: Math.max(BUTTONS.indexOf(j.button ?? 'left'), 0), twice: !!j.double }; };
const tapsOf = (at, twice) => {
  let was, words; const looks_ = (e) => `${e.o$q} ${cut(e.textContent, 1000)}`;
  return [() => { was = foundAt(...at()); words = looks_(was); return [tapAt(...at())]; }, ...(twice ? [() => { const now = foundAt(...at()); return allAround(now).includes(was) || looks_(now) === words ? [tapAt(...at(), 2)] : { stop: 'after the first tap something else was at that place, so the second was not done' }; }] : [])];
};
/** The clicks at the place of the hand. The second one only on what the first was for, or on one made anew that looks the same. */
const clicksOf = ({ button, twice }) => {
  if (win.touch) return tapsOf(() => [hand.x, hand.y], twice);
  let was, words; const looks_ = (e) => `${e.o$q} ${cut(e.textContent, 1000)}`, one = [pushDown(button), letGoOf()]; if (!twice) return one;
  return [() => { was = hand.over; words = was && looks_(was); }, ...one, () => { const now = foundAt(hand.x, hand.y); return hand.caught || !was || allAround(now).includes(was) || looks_(now) === words ? undefined : { stop: 'after the first click something else was at that place, so the second was not done' }; }, pushDown(button, 2), letGoOf(2)];
};
/**
 * A tap of a finger, on a page that is shown as on a telephone: first what the finger does, and then, unless the page keeps the touch for itself, what a
 * mouse would do there. The finger has another number each time.
 */
const tapAt = (x, y, count = 1) => () => {
  hand.x = x; hand.y = y; hand.within = null; hand.wants = hand.caught = null; hand.mute = false; const t = foundAt(x, y), id = hand.finger = ++hand.taps; let first, begun, ended;
  const finger = (type, on, init, heard) => { const at = hand.wants?.o$c ? hand.wants : t; return tell(at, type, PointerEvent, { button: 0, ...init }, (e) => { Object.assign(e.o$f, { pointerId: id, pointerType: 'touch', pressure: on ? 1 : 0, width: on ? 2 : 1, height: on ? 2 : 1 }); heard?.(e); }); };
  const touch_ = (type, on, heard) => () => {
    if (!t.o$c) return undefined; const d = docOf(t), [ox, oy] = windowAt(d), [l, u] = scrollOf(rootOfScroll(d) ?? t), point = new Touch({ identifier: 0, target: t, screenX: x, screenY: y, clientX: x - ox, clientY: y - oy, pageX: x - ox + l, pageY: y - oy + u, radiusX: 1, radiusY: 1, force: on ? 1 : 0 });
    const [e, run] = act(t, type, TouchEvent, { touches: on ? [point] : [], targetTouches: on ? [point] : [], changedTouches: [point], ...hand.keys }); heard(e); return [run];
  };
  const around = (type, init) => allAround(t).map((e) => tell(e, type, PointerEvent, { button: 0, bubbles: false, cancelable: false, ...init }, (x) => { Object.assign(x.o$f, { pointerId: id, pointerType: 'touch', pressure: init.buttons ? 1 : 0 }); }));
  const down = { buttons: 1 };
  return [
    finger('pointerover', true, down), ...around('pointerenter', down).reverse(), finger('pointerdown', true, down, (e) => { first = e; }), () => { hand.buttons = 1; }, touch_('touchstart', true, (e) => { begun = e; }), () => [finger('gotpointercapture', false, { cancelable: false, buttons: 0 })],
    () => { hand.buttons = 0; return [finger('pointerup', false, {}), finger('lostpointercapture', false, { cancelable: false }), finger('pointerout', false, {}), ...around('pointerleave', {})]; }, touch_('touchend', false, (e) => { ended = e; }),
    () => {
      hand.wants = null; hand.finger = 0; if (begun?.o$canceled || ended?.o$canceled) return undefined; hand.moved = true; const kept = !!first?.o$canceled; let press;
      return [passOver(-1, true), () => {
        const t = hand.over; if (kept) return undefined; const off = isOffNow(t);
        return [tell(t, 'mousemove', MouseEvent, {}), () => { hand.buttons = 1; }, off ? () => { press = {}; } : tell(t, 'mousedown', MouseEvent, { detail: count }, (e) => { press = e; }), () => { if (press && !press.o$canceled) { let e = t; while (e && (e.o$t !== 1 || !canFocus(e))) e = holderOf(e); hand.last = true; moveFocus(e ?? null, docOf(t)); } hand.buttons = 0; }, off ? () => undefined : tell(t, 'mouseup', MouseEvent, { detail: count })];
      }, () => { const e = hand.over; return isOffNow(e) ? undefined : [tell(e, 'click', PointerEvent, { detail: count }, (e) => { e.o$f.pointerId = id; e.o$f.pointerType = 'touch'; }), ...(count === 2 ? [tell(e, 'dblclick', MouseEvent, { detail: 2 })] : [])]; }];
    },
  ];
};
/** Runs steps while keys are held down. These are let go also when a step has stopped it. */
const withKeys = (names, steps, done) => {
  hand.keys = {}; const down = [], turn = (name, on) => () => { const [flag, keyCode] = HELD[name]; if (on) { hand.keys = { ...hand.keys, [flag]: true }; down.unshift(name); } else { hand.keys = { ...hand.keys, [flag]: false }; }
    const e = focusNow(); return [act(e, on ? 'keydown' : 'keyup', KeyboardEvent, { key: name, code: name + 'Left', location: 1, keyCode, ...hand.keys })[1]]; };
  const held = [...new Set((names ?? '').split(/[\s+]+/).filter((k) => Object.hasOwn(HELD, k)))];
  inOrder([...held.map((k) => turn(k, true)), ...steps], (no) => { if (down.length) inOrder(down.map((k) => turn(k, false)), () => { hand.keys = {}; done(no); }); else done(no); });
};
/** Moves the innermost box that can still go that way. */
const roll = (e, dx, dy) => {
  // At the end of a frame it goes on around that.
  for (; e && isMeasured(docOf(e)); e = holderOf(e) ?? docOf(e).o$box?.e) {
    const root = rootOfScroll(docOf(e)); if (e.o$t !== 1 || (e !== root && !/auto|scroll/.test(styleNow(e, 'overflow-y') + styleNow(e, 'overflow-x')))) continue;
    const [l, t] = scrollOf(e); scrollTo_(e, Math.max(l + dx, 0), Math.max(t + dy, 0)); const [a, b] = scrollOf(e); if (a !== l || b !== t) return;
  }
};
const wheel = (dx, dy) => () => { let said; return [tell(hand.over, 'wheel', WheelEvent, { deltaX: dx, deltaY: dy }, (e) => { said = e; }), () => { if (!said?.o$canceled) roll(hand.over, dx, dy); }, passOver(), () => NEXT_FRAME]; };

/** Is what is seen there the item, something in it, or its label? */
const belongs = (h, e) => allAround(h).some((x) => x === e || (is(x, 'label') && x.control === e));
/** What lies there, in words: its number, what is written on it, or its tag. */
const wordsFor = (h) => { const n = items.findIndex((x) => x.o$c && belongs(h, x)); if (n >= 0) return `item ${n}`; for (let x = h; x && x !== docOf(h).body; x = holderOf(x)) { const t = x.o$t === 1 ? tidy(shownText(x)) : ''; if (t) return `"${cut(t, 80)}"`; } return `an element <${h.o$q}> without text`; };
/** Points of what is seen of an element: its middle, then others, for when that is covered. */
const pointsOf = (e) => {
  const [ox, oy] = windowAt(e.o$d); let a = 0, b = 0, c = win.w, f = win.h;
  for (let d = e.o$d; d.o$box; d = d.o$box.e.o$d) { const [x, y] = windowAt(d), [w, h] = windowSize(d); a = Math.max(a, x); b = Math.max(b, y); c = Math.min(c, x + w); f = Math.min(f, y + h); }
  return framesOf(e).slice(0, 5).flatMap((r) => { const l = Math.max(r.left + ox, a), t = Math.max(r.top + oy, b), w = Math.min(r.right + ox, c) - l, h = Math.min(r.bottom + oy, f) - t; return w > 0 && h > 0 ? [[0.5, 0.5], [0.2, 0.5], [0.8, 0.5], [0.5, 0.2], [0.5, 0.8]].map(([p, q]) => [l + w * p, t + h * q]) : []; });
};
/** Brings an item into the window and the hand to it. `null`: it has no place that is known, as it takes no room. */
const reach = (e, n) => {
  if (!isLaid(e) || !isMeasured(e.o$d)) return null; bringIn(e, 'center', 'center', true); const all = pointsOf(e); if (!all.length) return null; const at = all.find(([x, y]) => belongs(foundAt(x, y), e));
  if (!at) throw new Error(`${wordsFor(foundAt(...all[0]))} lies over item ${n}, so nothing was done. Close that first, or use another item`);
  // A finger comes from nowhere.
  return [...(win.touch ? [] : [passOver()]), () => (scrolled ? NEXT_FRAME : undefined), win.touch ? () => { [hand.x, hand.y] = at; } : moveTo(...at), () => { const h = foundAt(hand.x, hand.y); return belongs(h, e) || hand.caught ? undefined : { stop: `${wordsFor(h)} came over item ${n} when the mouse was there, so nothing was clicked` }; }];
};
/**
 * Letters and pictures from files can make a picture a little different from the page that scripts measure. So what the agent saw at a place counts:
 * the hand goes to the same element, and as far into it. `x`, `y`: in the picture; `px`, `py`: the same place in the window now. `null`: that is right.
 */
const asSeen = (x, y, px, py, places) => {
  let best = null, small = Infinity; const boxes = new Map();
  for (let i = 0; i + 4 < (places?.length ?? 0); i += 5) {
    const e = spots[places[i]], l = places[i + 1] - 32768, t = places[i + 2] - 32768, w = places[i + 3], h = places[i + 4]; if (!e?.o$c || !isLaid(e)) continue;
    const inside = x >= l && y >= t && x < l + w && y < t + h; boxes.set(e, inside); if (inside && w * h < small) { small = w * h; best = [e, (x - l) / w, (y - t) / h]; }
  }
  const spot = (e) => allAround(e).find((q) => boxes.has(q)), there = px >= 0 && py >= 0 && px < win.w && py < win.h ? spot(foundAt(px, py)) : null;
  if (there && boxes.get(there)) return null;
  if (best) {
    const [e, a, b] = best; let r = frameIn(e, document); if (r.left + a * r.width < 0 || r.top + b * r.height < 0 || r.left + a * r.width >= win.w || r.top + b * r.height >= win.h) { bringIn(e, 'center', 'center', true); r = frameIn(e, document); }
    const at = [r.left + a * r.width, r.top + b * r.height]; if (r.width > 0 && r.height > 0 && belongs(foundAt(...at), e)) return at;
  }
  if (there) throw new Error(`${wordsFor(there)} is at that place now, which is not what the picture shows there, so nothing was done. Take another picture, or use click with the number of an item`);
  return null;
};
/** For an item without a place. */
const pointer = { button: 0, detail: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true };
const clickAnyway = (e, { button, twice }) => {
  const steps = [], put = (type, C, o) => { const [x, s] = act(e, type, C, { ...pointer, button, ...hand.keys, ...o }); steps.push(s); return x; }, buttons = BUTTON_BITS[button];
  put('pointerover', PointerEvent, {}); put('mouseover', MouseEvent, {}); put('pointermove', PointerEvent, {}); put('mousemove', MouseEvent, {});
  for (let detail = 1; detail <= (twice ? 2 : 1); detail++) {
    put('pointerdown', PointerEvent, { buttons, pressure: 0.5 }); const down = put('mousedown', MouseEvent, { buttons, detail });
    steps.push(() => { if (down.o$canceled) return; let t = e; while (t && (t.o$t !== 1 || !canFocus(t))) t = holderOf(t); hand.last = true; moveFocus(t ?? null); }); if (button === 2) steps.push(() => [act(e, 'contextmenu', PointerEvent, { ...pointer, button, buttons, ...hand.keys, isPrimary: false, detail: 0 })[1]]);
    put('pointerup', PointerEvent, {}); put('mouseup', MouseEvent, { detail }); const o = { ...pointer, button, ...hand.keys, isPrimary: false, detail };
    steps.push(() => { if (!e.o$c || (canBeOff(e) && isOff(e))) return undefined; if (button) { const [x, s] = act(e, 'auxclick', PointerEvent, o); return [s, () => { if (button === 1 && !x.o$canceled) openBeside(e); }]; } return [act(e, 'click', PointerEvent, o)[1], ...(detail === 2 ? [act(e, 'dblclick', MouseEvent, o)[1]] : [])]; });
  }
  return steps;
};
const clickSteps = (e, n, how) => { const way = reach(e, n); return way ? [...way, ...clicksOf(how)] : [() => clickAnyway(e, how)]; };

/** The tool `mouse`. Places are those of the last picture: `from` and `scale` say what it shows; `whole`: more than the window. */
const mouseSteps = (j) => {
  const how = howOf(j);
  const num = (v, usual) => v === undefined || v === null ? usual : Number.isFinite(+v) ? Math.max(-1e6, Math.min(1e6, +v)) : usual, steps = [], { left = 0, top = 0, scale = 1, whole = false } = j.map ?? {};
  if (!isMeasured()) throw new Error('places on this page are not known: use click with the number of an item');
  if (j.item !== undefined || j.on !== undefined) { const way = reach(aim(j), targetName(j)); if (!way) throw new Error('that item takes no room on the page, so the mouse cannot go there'); steps.push(...way); }
  else {
    let x = j.x === undefined || j.x === null ? hand.moved ? hand.x : win.w / 2 : left + num(j.x, 0) / scale, y = j.y === undefined || j.y === null ? hand.moved ? hand.y : win.h / 2 : top + num(j.y, 0) / scale;
    if (whole && (j.x !== undefined || j.y !== undefined)) {
      const root = rootOfScroll(), [l, t] = scrollOf(root); if (x < l || y < t || x >= l + win.w || y >= t + win.h) { scrollTo_(root, Math.max(x - win.w / 2, 0), Math.max(y - win.h / 2, 0)); steps.push(passOver(), () => NEXT_FRAME); }
      const [a, b] = scrollOf(root); if (j.x !== undefined && j.x !== null) x -= a; if (j.y !== undefined && j.y !== null) y -= b;
    }
    if (j.x !== undefined && j.x !== null && j.y !== undefined && j.y !== null) { const at = asSeen(left + num(j.x, 0) / scale, top + num(j.y, 0) / scale, x, y, j.map?.places); if (at) { steps.push(passOver(), () => (scrolled ? NEXT_FRAME : undefined)); [x, y] = at; } }
    if (x < 0 || y < 0 || x >= win.w || y >= win.h) throw new Error(`that place is not in the window, which is ${win.w}x${win.h}`);
    steps.push(win.touch && !j.drag ? () => { hand.x = x; hand.y = y; hand.over = foundAt(x, y); } : moveTo(x, y));
  }
  const dx = num(j.dx, 0), dy = num(j.dy, 0), n = Math.min(Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 20), 200); if (j.drag) steps.push(pushDown(how.button));
  steps.push(() => { const { x, y } = hand, l = []; for (let i = 1; i <= n; i++) l.push(() => NEXT_FRAME, moveTo(x + dx * i / n, y + dy * i / n)); return l; });
  if (j.drag) steps.push(letGoOf()); if (j.click || j.double) steps.push(...clicksOf(how)); if (num(j.wheel, 0)) steps.push(wheel(0, num(j.wheel, 0)));
  steps.push(() => { if (hand.over && boxOf(hand.over)?.shut) notes.push('there is a page of another website at that place, which the mouse does not reach'); }); return steps;
};
