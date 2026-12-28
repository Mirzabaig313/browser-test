// ---- Events: https://dom.spec.whatwg.org/#events

class Event {
  constructor(type, init) {
    need(arguments, 1, 'Event');
    if (init !== undefined && !isObject(init) && init !== null) throw new TypeError('the second argument of Event is no object');
    this.o$type = str(type);
    this.o$bubbles = !!init?.bubbles; this.o$cancelable = !!init?.cancelable; this.o$composed = !!init?.composed;
    this.o$ready = true;
    this.o$target = this.o$current = this.o$related = null; this.o$path = null; this.o$phase = 0;
    this.o$stop = this.o$now = this.o$canceled = this.o$passive = this.o$busy = this.o$trusted = false;
    this.o$time = now();
    this.o$i = init ?? {};
  }
  get type() { return this.o$type; }
  get target() { return this.o$target; }
  get srcElement() { return this.o$target; }
  get currentTarget() { return this.o$current; }
  get eventPhase() { return this.o$phase; }
  get bubbles() { return this.o$bubbles; }
  get cancelable() { return this.o$cancelable; }
  get composed() { return this.o$composed; }
  get defaultPrevented() { return this.o$canceled; }
  get timeStamp() { return this.o$time; }
  get isTrusted() { return this.o$trusted; }
  get returnValue() { return !this.o$canceled; }
  set returnValue(v) { if (!v) this.preventDefault(); }
  get cancelBubble() { return this.o$stop; }
  set cancelBubble(v) { if (v) this.o$stop = true; }
  stopPropagation() { this.o$stop = true; }
  stopImmediatePropagation() { this.o$stop = this.o$now = true; }
  preventDefault() { if (this.o$cancelable && !this.o$passive) this.o$canceled = true; }
  composedPath() {
    const p = this.o$path, at = this.o$current;
    if (!p || !p.length) return [];
    // What is in a closed shadow root is not told to those outside of it.
    let here = 0, level = 0;
    for (let i = p.length - 1; i >= 0; i--) { if (p[i].closed) level++; if (p[i].on === at) { here = i; break; } if (p[i].slotted) level--; }
    const out = [at];
    let now = level, most = level;
    for (let i = here - 1; i >= 0; i--) { if (p[i].closed) now++; if (now <= most) out.unshift(p[i].on); if (p[i].slotted) { now--; if (now < most) most = now; } }
    now = most = level;
    for (let i = here + 1; i < p.length; i++) { if (p[i].slotted) now++; if (now <= most) out.push(p[i].on); if (p[i].closed) { now--; if (now < most) most = now; } }
    return out;
  }
  initEvent(type, bubbles = false, cancelable = false) {
    need(arguments, 1, 'initEvent');
    if (this.o$busy) return;
    this.o$ready = true; this.o$stop = this.o$now = this.o$canceled = false; this.o$trusted = false; this.o$target = null;
    this.o$type = str(type); this.o$bubbles = !!bubbles; this.o$cancelable = !!cancelable;
  }
}
constants(Event, { NONE: 0, CAPTURING_PHASE: 1, AT_TARGET: 2, BUBBLING_PHASE: 3 });
expose(Event);
/** An event of the engine itself and not of a script. */
const trust = (e) => { e.o$trusted = true; return e; };

/** A kind of event that only has more fields. `fields`: their names and what they are when nobody says anything. */
const eventClass = (name, Parent, fields, more) => {
  const kinds = Object.keys(fields).map((k) => [k, fields[k], typeof fields[k]]);
  const C = { [name]: class extends Parent {
    constructor(type, init = undefined) {
      super(type, init);
      const from = init ?? {}, to = this.o$f ?? (this.o$f = {});
      for (const [k, usual, kind] of kinds) {
        const v = from[k];
        to[k] = v === undefined ? usual : kind === 'number' ? (k === 'deltaX' || k === 'deltaY' || k === 'deltaZ' || k === 'elapsedTime' || k === 'pressure' || k === 'width' || k === 'height' || k === 'loaded' || k === 'total' ? +v : Math.trunc(+v) || 0) : kind === 'string' ? str(v) : kind === 'boolean' ? !!v : v;
      }
    }
  } }[name];
  for (const [k] of kinds) define(C.prototype, k, { get: { get [k]() { return this.o$f[k]; } }.__lookupGetter__(k), configurable: true, enumerable: true });
  if (more) Object.defineProperties(C.prototype, Object.getOwnPropertyDescriptors(more));
  return expose(C, name);
};
const CustomEvent = eventClass('CustomEvent', Event, { detail: null }, {
  initCustomEvent(type, bubbles, cancelable, detail = null) { need(arguments, 1, 'initCustomEvent'); if (this.o$busy) return; this.initEvent(type, bubbles, cancelable); this.o$f.detail = detail; },
});
const UIEvent = eventClass('UIEvent', Event, { view: null, detail: 0, which: 0 }, {
  initUIEvent(type, b, c, view = null, detail = 0) { if (this.o$busy) return; this.initEvent(type, b, c); this.o$f.view = view; this.o$f.detail = detail; },
});
const KEYS = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };
const modifier = { getModifierState(k) { return !!({ Control: this.ctrlKey, Shift: this.shiftKey, Alt: this.altKey, Meta: this.metaKey }[k] ?? this.o$i['modifier' + k]); } };
const MouseEvent = eventClass('MouseEvent', UIEvent, { screenX: 0, screenY: 0, clientX: 0, clientY: 0, ...KEYS, button: 0, buttons: 0, relatedTarget: null, movementX: 0, movementY: 0 }, {
  ...modifier,
  initMouseEvent(type, b, c, view = null, detail = 0, screenX = 0, screenY = 0, clientX = 0, clientY = 0, ctrlKey = false, altKey = false, shiftKey = false, metaKey = false, button = 0, relatedTarget = null) {
    if (this.o$busy) return; this.initEvent(type, b, c); Object.assign(this.o$f, { view, detail, screenX, screenY, clientX, clientY, ctrlKey, altKey, shiftKey, metaKey, button, relatedTarget }); this.o$related = relatedTarget;
  },
});
for (const [k, from] of [['pageX', 'clientX'], ['pageY', 'clientY'], ['x', 'clientX'], ['y', 'clientY'], ['offsetX', 'clientX'], ['offsetY', 'clientY'], ['layerX', 'clientX'], ['layerY', 'clientY']]) define(MouseEvent.prototype, k, { get() { return this.o$f[from]; }, configurable: true, enumerable: true });
define(MouseEvent.prototype, 'which', { get() { return this.o$f.button + 1; }, configurable: true, enumerable: true });
const PointerEvent = eventClass('PointerEvent', MouseEvent, { pointerId: 0, width: 1, height: 1, pressure: 0, tangentialPressure: 0, tiltX: 0, tiltY: 0, twist: 0, pointerType: '', isPrimary: false }, { getCoalescedEvents() { return []; }, getPredictedEvents() { return []; } });
const WheelEvent = eventClass('WheelEvent', MouseEvent, { deltaX: 0, deltaY: 0, deltaZ: 0, deltaMode: 0 });
constants(WheelEvent, { DOM_DELTA_PIXEL: 0, DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 });
const DragEvent = eventClass('DragEvent', MouseEvent, { dataTransfer: null });
const KeyboardEvent = eventClass('KeyboardEvent', UIEvent, { key: '', code: '', location: 0, ...KEYS, repeat: false, isComposing: false, charCode: 0, keyCode: 0 }, {
  ...modifier,
  initKeyboardEvent(type, b, c, view = null, key = '', location = 0, ctrlKey = false, altKey = false, shiftKey = false, metaKey = false) { if (this.o$busy) return; this.initEvent(type, b, c); Object.assign(this.o$f, { view, key, location, ctrlKey, altKey, shiftKey, metaKey }); },
});
constants(KeyboardEvent, { DOM_KEY_LOCATION_STANDARD: 0, DOM_KEY_LOCATION_LEFT: 1, DOM_KEY_LOCATION_RIGHT: 2, DOM_KEY_LOCATION_NUMPAD: 3 });
define(KeyboardEvent.prototype, 'which', { get() { return this.o$f.keyCode || this.o$f.charCode; }, configurable: true, enumerable: true });
const InputEvent = eventClass('InputEvent', UIEvent, { data: null, isComposing: false, inputType: '', dataTransfer: null }, { getTargetRanges() { return []; } });
const FocusEvent = eventClass('FocusEvent', UIEvent, { relatedTarget: null });
const CompositionEvent = eventClass('CompositionEvent', UIEvent, { data: '' });
const ProgressEvent = eventClass('ProgressEvent', Event, { lengthComputable: false, loaded: 0, total: 0 });
const MessageEvent = eventClass('MessageEvent', Event, { data: null, origin: '', lastEventId: '', source: null, ports: [] }, {
  initMessageEvent(type, b, c, data = null, origin = '', lastEventId = '', source = null, ports = []) { if (this.o$busy) return; this.initEvent(type, b, c); this.o$f = { data, origin, lastEventId, source, ports }; },
});
const ErrorEvent = eventClass('ErrorEvent', Event, { message: '', filename: '', lineno: 0, colno: 0, error: undefined });
const PromiseRejectionEvent = eventClass('PromiseRejectionEvent', Event, { promise: undefined, reason: undefined });
const HashChangeEvent = eventClass('HashChangeEvent', Event, { oldURL: '', newURL: '' });
const PopStateEvent = eventClass('PopStateEvent', Event, { state: null, hasUAVisualTransition: false });
const PageTransitionEvent = eventClass('PageTransitionEvent', Event, { persisted: false });
const StorageEvent = eventClass('StorageEvent', Event, { key: null, oldValue: null, newValue: null, url: '', storageArea: null });
const SubmitEvent = eventClass('SubmitEvent', Event, { submitter: null });
const FormDataEvent = eventClass('FormDataEvent', Event, { formData: null });
const ToggleEvent = eventClass('ToggleEvent', Event, { oldState: '', newState: '' });
const ClipboardEvent = eventClass('ClipboardEvent', Event, { clipboardData: null });
const CloseEvent = eventClass('CloseEvent', Event, { wasClean: false, code: 0, reason: '' });
eventClass('AnimationEvent', Event, { animationName: '', elapsedTime: 0, pseudoElement: '' });
eventClass('TransitionEvent', Event, { propertyName: '', elapsedTime: 0, pseudoElement: '' });
eventClass('MediaQueryListEvent', Event, { media: '', matches: false });
const Touch = class Touch { constructor(o) { if (!isObject(o) || o.identifier === undefined || !(o.target instanceof EventTarget)) throw new TypeError('a Touch needs a number and a target'); this.o$f = { screenX: 0, screenY: 0, clientX: 0, clientY: 0, pageX: 0, pageY: 0, radiusX: 0, radiusY: 0, rotationAngle: 0, force: 0, ...o }; } };
for (const k of ['identifier', 'target', 'screenX', 'screenY', 'clientX', 'clientY', 'pageX', 'pageY', 'radiusX', 'radiusY', 'rotationAngle', 'force']) define(Touch.prototype, k, { get() { return this.o$f[k]; }, enumerable: true, configurable: true });
expose(Touch);
const touchList = (l) => { const x = [...(l ?? [])]; Object.defineProperty(x, 'item', { value: (i) => x[i] ?? null }); return x; };
const TouchEvent = eventClass('TouchEvent', UIEvent, { touches: null, targetTouches: null, changedTouches: null, ...KEYS });
for (const k of ['touches', 'targetTouches', 'changedTouches']) define(TouchEvent.prototype, k, { get() { return this.o$t3 ??= {}, this.o$t3[k] ??= touchList(this.o$f[k]); }, enumerable: true, configurable: true });
eventClass('BeforeUnloadEvent', Event, {});

// ---- Who listens

const PASSIVE = new Set(['touchstart', 'touchmove', 'wheel', 'mousewheel']);
class EventTarget {
  constructor() { this.o$e = null; }
  addEventListener(type, f, options) {
    need(arguments, 2, 'addEventListener');
    const that = windowFrom(this), o = options;
    const capture = isObject(o) ? !!o.capture : !!o;
    let once = false, passive, signal;
    if (isObject(o)) {
      once = !!o.once; passive = o.passive === undefined ? undefined : !!o.passive; signal = o.signal;
      if (signal !== undefined && !(signal instanceof AbortSignal)) throw new TypeError('signal is no AbortSignal');
    }
    type = str(type);
    if (f === null || f === undefined) return;
    if (!isObject(f)) throw new TypeError('the listener is neither a function nor an object');
    if (signal?.aborted) return;
    // Scrolling must not wait for scripts, so these are passive on the page as a whole.
    passive ??= PASSIVE.has(type) && (that === G || that === document || that === document.body || that === document.documentElement);
    listen(that, type, { f, capture, once, passive, gone: false, handler: false }, signal);
  }
  removeEventListener(type, f, o) {
    need(arguments, 2, 'removeEventListener');
    const that = windowFrom(this), capture = isObject(o) ? !!o.capture : !!o, list = that.o$e?.get(str(type));
    if (!list) return;
    const i = list.findIndex((x) => x.f === f && x.capture === capture && !x.handler);
    if (i >= 0) forget(that, type, list[i]);
  }
  dispatchEvent(event) {
    if (!(event instanceof Event)) throw new TypeError('dispatchEvent needs an Event');
    if (event.o$busy || !event.o$ready) fail('InvalidStateError', 'this event is on its way already, or not ready');
    event.o$trusted = false;
    return dispatch(windowFrom(this), event);
  }
}
expose(EventTarget);
const listen = (that, type, l, signal) => {
  if (clan !== null) l.me = tally.me;
  const all = that.o$e ?? (that.o$e = new Map()), list = all.get(type);
  if (!list) all.set(type, [l]);
  else {
    for (const x of list) if (x.f === l.f && x.capture === l.capture && !x.handler && !l.handler) return;
    // The list is copied and not changed: an event may be on its way through it.
    all.set(type, [...list, l]);
  }
  signal?.o$then(() => forget(that, type, l));
};
const forget = (that, type, l) => {
  l.gone = true;
  const list = that.o$e?.get(type)?.filter((x) => x !== l);
  if (list?.length) that.o$e.set(type, list); else that.o$e?.delete(type);
};

/** The window of a document, as scripts have it, or null. */
const windowOf = (d) => d.o$box !== undefined ? d.o$box.view : d.o$view ? G : null;
/** The world of a document or a window. */
const worldOf = (x) => x.o$kin ?? clan.main;
/** The event that runs now, for `window.event`. */
let current;

const retarget = (a, b) => {
  for (;;) {
    if (!(a instanceof Node)) return a;
    const root = rootOf(a);
    if (!root.o$host || (b instanceof Node && holdsAcross(root, b))) return a;
    a = root.o$host;
  }
};
/** `b` is `root` or in it, also through shadow roots. */
const holdsAcross = (root, b) => { for (let n = b; n; n = n.o$p ?? n.o$host ?? null) if (n === root) return true; return false; };

const parentFor = (n, event) => {
  if (!(n instanceof Node)) return null;
  if (n.o$host) return event.o$composed || rootOf(event.o$path[0].on) !== n ? n.o$host : null;
  if (n.nodeType === 9) return event.o$type === 'load' ? null : windowOf(n);
  return (tally.shadows && slotFor(n)) || n.o$p;
};

/** The way of an event, from its target up. `target`: whom those on this place see as the target, where that changes. */
const pathOf = (target, event) => {
  const path = event.o$path = [], related = event.o$i?.relatedTarget ?? event.o$related ?? null;
  let r = tally.shadows && related ? retarget(related, target) : related;
  if (target === r && target !== related) return path;
  const push = (on, target, r) => path.push({ on, target, related: r, closed: !!on.o$host && on.o$mode === 'closed', slotted: false });
  push(target, target, r);
  let n = parentFor(target, event), slot = tally.shadows && target instanceof Node && slotFor(target);
  let seen = target;
  while (n) {
    if (!tally.shadows || !(n instanceof Node)) push(n, null, r);
    else {
      r = related ? retarget(related, n) : null;
      const inside = holdsAcross(rootOf(seen), n);
      if (inside) push(n, null, r);
      else if (n === r) break;
      else { seen = n; push(n, n, r); }
      if (slot && slot === n) { path[path.length - 1].slotted = rootOf(n).o$mode === 'closed'; slot = false; }
    }
    const next = parentFor(n, event);
    slot = tally.shadows && next && next !== n.o$p && !n.o$host ? next : slot;
    n = next;
  }
  return path;
};

/** A document whose frame is gone or shows something else: nothing in it hears. */
const isLeft = (d) => { for (let b = d.o$box; b; b = d.o$box) { if (d.o$left || b.gone || b.doc !== d) return true; d = b.e.o$d; } return false; };
const invoke = (entry, event, phase, capture) => {
  const list = entry.on.o$e?.get(event.o$type);
  if (!list && !(event.o$trusted && LEGACY[event.o$type] && entry.on.o$e)) return;
  const on = entry.on, d = on instanceof Node ? on.o$d ?? on : null; if (d !== null && (d.o$left || (d.o$box && isLeft(d)))) return;
  event.o$current = on; event.o$phase = phase;
  event.o$target = entry.seen;
  if (event.o$f && 'relatedTarget' in event.o$f) event.o$f.relatedTarget = entry.related;
  const run = (list) => {
    let any = false;
    for (const l of list) {
      if (l.gone || l.capture !== capture) continue;
      any = true;
      if (l.once) forget(on, event.o$type, l);
      const before = current, was = tally.me; if (clan !== null) tally.me = l.me ?? null;
      current = on.o$host || (on instanceof Node && tally.shadows && rootOf(on).o$host) ? undefined : event;
      event.o$passive = l.passive;
      try {
        if (l.handler) handle(l, on, event);
        else if (typeof l.f === 'function') l.f.call(on, event);
        else callable(l.f.handleEvent, 'handleEvent').call(l.f, event);
      } catch (e) { report(e); }
      event.o$passive = false; current = before; if (clan !== null) tally.me = was;
      if (event.o$now) return any;
    }
    return any;
  };
  if (!(list && run(list)) && event.o$trusted && LEGACY[event.o$type]) {
    const old = on.o$e?.get(LEGACY[event.o$type]), type = event.o$type;
    if (old) { event.o$type = LEGACY[type]; run(old); event.o$type = type; }
  }
};
const LEGACY = { animationend: 'webkitAnimationEnd', animationiteration: 'webkitAnimationIteration', animationstart: 'webkitAnimationStart', transitionend: 'webkitTransitionEnd' };

/** Steps of an event: one for each place on its way. An event of a person runs them one by one, with the promises of each in between. */
const plan = (target, event) => {
  event.o$busy = true;
  const path = pathOf(target, event), steps = [];
  let active = null;
  const click = event.o$type === 'click' && event instanceof MouseEvent;
  if (click) for (const p of path) if ((p === path[0] || event.o$bubbles) && p.on instanceof Element && doing(p.on)) { active = p.on; break; }
  let seen = null;
  for (const p of path) { if (p.target) seen = p.target; p.seen = event.o$as ?? seen; }
  const before = active && doing(active).before?.(active);
  for (let i = path.length - 1; i >= 0; i--) steps.push(() => { if (!event.o$stop) invoke(path[i], event, path[i].target ? 2 : 1, true); });
  for (let i = 0; i < path.length; i++) if (path[i].target || event.o$bubbles) steps.push(() => { if (!event.o$stop) invoke(path[i], event, path[i].target ? 2 : 3, false); });
  steps.push(() => {
    event.o$phase = 0; event.o$current = null; event.o$busy = event.o$stop = event.o$now = false; event.o$path = null;
    // Nothing of the inside of a shadow root stays in the event.
    const last = path.findLast((p) => p.target);
    const hidden = (x) => x instanceof Node && rootOf(x).o$host;
    if (path.length) { event.o$target = path.findLast((p) => p.target)?.seen ?? event.o$target; if (event.o$f && 'relatedTarget' in event.o$f && last) event.o$f.relatedTarget = last.related; }
    if (last && tally.shadows && (hidden(last.target) || hidden(last.related))) { event.o$target = null; if (event.o$f && 'relatedTarget' in event.o$f) event.o$f.relatedTarget = null; }
    if (active) { if (event.o$canceled) doing(active).undo?.(active, before); else doing(active).act?.(active, event, before); }
  });
  return steps;
};
const dispatch = (target, event) => {
  event.o$target = target;
  if (!event.o$busy) for (const s of plan(target, event)) s();
  return !event.o$canceled;
};
/** Fires an event on a window that says it is one of its document. */
const fireAs = (win, doc, type, init, C = Event) => { const e = trust(new C(type, init)); e.o$as = doc; return dispatch(win, e); };
/** Fires an event of the engine. */
const fire = (target, type, init, C = Event) => dispatch(target, trust(new C(type, init)));

// ---- Handlers: `onclick` and the like, as a property and in the page

const HANDLERS = 'abort auxclick beforeinput beforematch beforetoggle blur cancel canplay canplaythrough change click close contextlost contextmenu contextrestored copy cuechange cut dblclick drag dragend dragenter dragleave dragover dragstart drop durationchange emptied ended error focus formdata input invalid keydown keypress keyup load loadeddata loadedmetadata loadstart mousedown mouseenter mouseleave mousemove mouseout mouseover mouseup paste pause play playing progress ratechange reset resize scroll scrollend securitypolicyviolation seeked seeking select slotchange stalled submit suspend timeupdate toggle volumechange waiting webkitanimationend webkitanimationiteration webkitanimationstart webkittransitionend wheel animationcancel animationend animationiteration animationstart transitioncancel transitionend transitionrun transitionstart pointercancel pointerdown pointerenter pointerleave pointermove pointerout pointerover pointerup gotpointercapture lostpointercapture selectstart selectionchange'.split(' ');
const OF_WINDOW = 'afterprint beforeprint beforeunload hashchange languagechange message messageerror offline online pagehide pageshow popstate rejectionhandled storage unhandledrejection unload'.split(' ');
/** Events of `body` that are those of the window. */
const OF_BODY = new Set(['blur', 'error', 'focus', 'load', 'resize', 'scroll', ...OF_WINDOW]);
const NAMES = { webkitanimationend: 'webkitAnimationEnd', webkitanimationiteration: 'webkitAnimationIteration', webkitanimationstart: 'webkitAnimationStart', webkittransitionend: 'webkitTransitionEnd' };

const handlerOf = (that, type) => that.o$e?.get(NAMES[type] ?? type)?.find((l) => l.handler);
/** `f`: a function, an object, or the text of an attribute. */
const setHandler = (that, type, f) => {
  const old = handlerOf(that, type), name = NAMES[type] ?? type;
  if (f === null) { if (old) forget(that, name, old); return; }
  if (old) old.f = f; else listen(that, name, { f, capture: false, once: false, passive: false, gone: false, handler: true });
};
/** The text of an attribute becomes a function when it is needed, which is often never. */
const compiled = (l, on, type) => {
  if (typeof l.f !== 'string') return l.f; if (win.plain) return null;
  // It runs in the world of its document, whoever fires the event, and not at all where scripts may not run.
  const d = on instanceof Node ? docOf(on) : null; if (d !== null && !d.o$view) { const w = d.o$box !== undefined ? liven(d.o$box) : null; return w === null ? null : w.compiled(l, on, type); }
  if (clan !== null) { const w = worldOf(on instanceof Node ? docOf(on) : on); if (w.compiled !== compiled) return w.compiled(l, on, type); }
  if (tally.policed && !l.held && refusesText(document, 'script-src-attr', l.f, on === G ? document.body : on)) { l.f = null; return null; }
  const text = l.f, element = on === G ? document.body : on;
  const args = on === G && type === 'error' ? 'event, source, lineno, colno, error' : 'event';
  l.f = null;
  try {
    l.f = native.run(`(function(owl$1,owl$2,owl$3){with(owl$1){with(owl$2){with(owl$3){return function on${type}(${args}) {\n${text}\n}}}}})`, location.href, 1, `${(document.o$base?.() ?? '').replace(/#.*/s, '')}#owl-handler`)(document, element?.form ?? {}, element ?? {});
  } catch (e) { report(e); }
  return l.f;
};
const handle = (l, on, event) => {
  const f = compiled(l, on, event.o$type);
  if (typeof f !== 'function') return;
  if (event.o$type === 'error' && event instanceof ErrorEvent && (on === G || (clan !== null && clan.all.some((w) => w.G === on)))) { if (f.call(on, event.message, event.filename, event.lineno, event.colno, event.error) === true) event.preventDefault(); return; }
  const r = f.call(on, event);
  if (event.o$type === 'beforeunload' ? r !== undefined && r !== null : r === false) event.preventDefault();
};
const handles = new Map();
const handlers = (proto, names, to) => {
  for (const type of names) {
    // Without `to` they are the same for all kinds of objects, and are made once.
    let d = to ? undefined : handles.get(type);
    if (!d) {
      const on = (x) => { x = windowFrom(x); return to ? to(x) : x; };
      d = {
        get() { const x = on(this), l = x && handlerOf(x, type); return l ? compiled(l, x, type) : null; },
        set(f) { const x = on(this); if (x) setHandler(x, type, isObject(f) ? f : null); },
        enumerable: true, configurable: true,
      };
      if (!to) handles.set(type, d);
    }
    define(proto, 'on' + type, d);
  }
};

// ---- Giving up

class AbortSignal extends EventTarget {
  constructor() { illegal(); }
  get aborted() { return this.o$done; }
  get reason() { return this.o$reason; }
  throwIfAborted() { if (this.o$done) throw this.o$reason; }
  /** Called before the event, in the order of asking. */
  o$then(f) { if (!this.o$done) this.o$list.push(f); }
  static abort(reason) { const s = makeSignal(); giveUp(s, reason === undefined ? new DOMException('This operation was aborted', 'AbortError') : reason); return s; }
  static timeout(ms) { const s = makeSignal(); setTimeout(() => giveUp(s, new DOMException('The operation timed out', 'TimeoutError')), ms); return s; }
  static any(list) {
    const s = makeSignal(), all = [...list];
    for (const x of all) if (!(x instanceof AbortSignal)) throw new TypeError('no AbortSignal');
    for (const x of all) if (x.o$done) { s.o$done = true; s.o$reason = x.o$reason; return s; }
    for (const x of all) (x.o$next ??= []).push(s);
    return s;
  }
}
const makeSignal = () => { const s = bare(AbortSignal); s.o$e = null; s.o$done = false; s.o$reason = undefined; s.o$list = []; return s; };
const giveUp = (s, reason) => {
  if (s.o$done) return;
  // First all that hang on this one, then the events: nobody may see half of it.
  const all = [s];
  s.o$done = true; s.o$reason = reason;
  for (let i = 0; i < all.length; i++) for (const n of all[i].o$next ?? []) if (!n.o$done) { n.o$done = true; n.o$reason = reason; all.push(n); }
  for (const x of all) { const list = x.o$list; x.o$list = []; for (const f of list) guard(f); fire(x, 'abort'); }
};
class AbortController {
  constructor() { this.o$signal = makeSignal(); }
  get signal() { return this.o$signal; }
  abort(reason) { giveUp(this.o$signal, reason === undefined ? new DOMException('This operation was aborted', 'AbortError') : reason); }
}
handlers(AbortSignal.prototype, ['abort']);
expose(AbortSignal); expose(AbortController);
