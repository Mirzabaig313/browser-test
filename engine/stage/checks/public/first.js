(() => {
  // A clock of the page's pictures: 100 ms for each, up to 5 s, then it stands. The same chance numbers each time.
  let seed = 7, n = 0; const R = globalThis.requestAnimationFrame, now = () => 1000 + Math.min(n, 50) * 100, D = Date, base = 1790000000000;
  Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { Object.defineProperty(performance, 'now', { value: () => now(), configurable: true, writable: true }); } catch {}
  globalThis.Date = class Date extends D { constructor(...a) { if (a.length) super(...a); else super(base + now()); } static now() { return base + now(); } };
  // With a number here (`run.py --pictures`) no picture follows after that many, counted from the first one that draws: so both browsers stop at the same one.
  const STOP = 0; let begun = !STOP;
  if (STOP) { navigator.gpu; for (const [C, k] of [['GPUQueue', 'submit'], ['WebGL2RenderingContext', 'drawElements'], ['WebGL2RenderingContext', 'drawArrays']]) { const P = globalThis[C]?.prototype, old = P?.[k]; if (old) P[k] = function (...a) { begun = true; return old.apply(this, a); }; } }
  let asked = false; globalThis.requestAnimationFrame = (f) => STOP && n >= STOP ? 0 : R.call(globalThis, () => { if (!asked) { asked = true; if (begun) n++; queueMicrotask(() => { asked = false; }); } f(now()); });
  // For the check itself: what `run.py --show` names comes into the window.
  const SHOW = ''; if (SHOW) Object.defineProperty(globalThis, '__show', { value: () => { document.querySelector(SHOW)?.scrollIntoView({ block: 'center', behavior: 'instant' }); }, enumerable: false });
  // Its own pictures are not counted as those of the page.
  Object.defineProperty(globalThis, '__raf', { value: (f) => R.call(globalThis, f), enumerable: false });
  Object.defineProperty(globalThis, '__f', { get: () => STOP ? n : Math.min(n, 50), enumerable: false });
})();
