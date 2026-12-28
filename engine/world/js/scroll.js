// ---- Scrolling
//
// How far something was moved is written down at the element, that of the window at `<html>` (`<body>` in a page by old rules). How far it can go only `looks`
// knows, so the place is made right when somebody reads it: a page that only scrolls is not laid out for that.

/** All that was moved, for when sizes are worked out from the beginning. */
const movedOnes = kin ? kin.movedOnes : new Set();
/** The element whose place is that of the window. */
const rootOfScroll = (d = document) => d.scrollingElement;
const isWindow = (e) => e === rootOfScroll(e.o$d);
/** `<html>` has the box of the window for `looks`, by all rules. */
const boxForScroll = (e) => isWindow(e) ? e.o$d.documentElement : e;
/** Puts the content of everything where it was, for `looks` that has just begun, or this one. */
const placeAgain = (e) => { const x = e.o$x, at = isLaid(e) && gauge?.pages.has(e.o$d) ? native.gScroll(numberOf(boxForScroll(e)), x.left ?? 0, x.top ?? 0) : null; if (at) [x.left, x.top] = at; x.sure = tally.version; };
/** Left and top. */
const scrollOf = (e) => {
  const x = e.o$x; if (!x || (!x.left && !x.top)) return [0, 0]; if (!e.o$c) return [0, 0];
  if (isLaid(e) && (x.sure !== tally.version || gauge === null)) { if (isMeasured(e.o$d)) placeAgain(e); else if (isWindow(e)) return x.held ?? [0, 0]; }
  if (isWindow(e)) x.held = [x.left, x.top]; return [x.left ?? 0, x.top ?? 0];
};
const scrollTo_ = (e, left, top) => {
  if (!e || !e.o$c) return; const x = more(e); left = Math.round(+left) || 0; top = Math.round(+top) || 0; if (!Number.isFinite(left + top)) return;
  if (left === (x.left ?? 0) && top === (x.top ?? 0)) return;
  x.told ??= [x.left ?? 0, x.top ?? 0]; x.left = left; x.top = top; movedOnes.add(e); touch(); hasScrolled(e);
};
/** Whoever listens hears of it with the next frame, once for each element, and not when it could not move. */
let scrolled = null; const hasScrolled = (e) => {
  if (scrolled) { scrolled.add(e); return; } scrolled = new Set([e]);
  requestAnimationFrame(() => {
    const all = scrolled; scrolled = null;
    const deep = (e) => e.o$d.o$box?.deep ?? 0; for (const e of [...all].sort((a, b) => deep(a) - deep(b))) {
      const x = e.o$x, old = x.told, now = gauge === null ? [x.left, x.top] : scrollOf(e); x.told = undefined; if (!e.o$c || (old[0] === now[0] && old[1] === now[1])) continue;
      lookedAt = -1; const to = isWindow(e) ? e.o$d : e; for (const t of ['scroll', 'scrollend']) fire(to, t, { bubbles: to !== e });
    }
  });
};
/** What `scrollTo` and the like are given: two numbers, or an object. */
const placeFrom = (e, a, by) => { const o = a[0], [l, t] = scrollOf(e), [x, y] = a.length > 1 ? [+a[0], +a[1]] : isObject(o) ? [o.left, o.top] : []; return by ? [l + (+x || 0), t + (+y || 0)] : [x ?? l, y ?? t]; };

/** How far to go so that `at`, with its size, is seen in the room from `from` on. */
const wayTo = (at, size, from, room, how) => {
  const start = at - from, end = at + size - from - room;
  if (how === 'start') return start; if (how === 'end') return end; if (how === 'center') return (start + end) / 2;
  return (start >= 0 && end <= 0) || (start <= 0 && end >= 0) ? 0 : (start < 0) === (size <= room) ? start : end;
};
const holderOf = (e) => e.o$p ?? e.o$host ?? null;
/** The frame of an element as it is in the window of a document around it. */
const frameIn = (e, d) => { const r = frameOf(e); for (let b = e.o$d.o$box; b && e.o$d !== d; e = b.e, b = e.o$d.o$box) { const q = frameOf(b.e), [x, y] = gauge?.pages.get(e.o$d)?.at ?? [0, 0]; r.x += q.left + x; r.y += q.top + y; } return r; };
/** Moves all that holds the element until it can be seen. */
const bringIn = (e, block = 'start', inline = 'nearest', only = false) => {
  if (!isLaid(e) || !isMeasured(e.o$d)) return;
  for (let at = e; at; at = at.o$d.o$box?.e) {
    const d = at.o$d, root = rootOfScroll(d); let fixed = styleNow(at, 'position') === 'fixed';
    const go = (p, x, y, w, h) => {
      const r = frameIn(e, d), sees = only && r.left >= x && r.top >= y && r.right <= x + w && r.bottom <= y + h; if (sees) return; const [l, t] = scrollOf(p);
      scrollTo_(p, l + wayTo(r.left, r.width, x, w, only && r.left >= x && r.right <= x + w ? 'nearest' : inline), t + wayTo(r.top, r.height, y, h, only && r.top >= y && r.bottom <= y + h ? 'nearest' : block));
      if (!isMeasured(e.o$d)) return; placeAgain(p);
    };
    for (let p = holderOf(at); p && !fixed; p = holderOf(p)) {
      if (p.o$t !== 1 || p === root || p === d.documentElement || (p === d.body && styleNow(d.documentElement, 'overflow-y') === 'visible')) continue;
      if (/auto|scroll|hidden/.test(styleNow(p, 'overflow-y') + styleNow(p, 'overflow-x'))) { const q = frameOf(p), k = sizesOf(p); go(p, q.left + k[4], q.top + k[5], k[6], k[7]); }
      fixed = styleNow(p, 'position') === 'fixed';
    }
    if (!fixed && root) go(root, 0, 0, ...windowSize(d));
  }
};
