// Runs before the scripts of a page, in both programs: time goes by 1/60 s for each picture, chance is always the same,
// and picture 90 is kept. Pictures while something still loads don't count.
(() => {
  const real = requestAnimationFrame.bind(globalThis), last = 90, begun = performance.now(), clock = performance.now.bind(performance);
  let now = 100, n = 0, seed = 1, waiting = 0, list = new Map(), id = 0, first = 0;
  Object.defineProperty(performance, 'now', { value: () => now, configurable: true });
  Date.now = () => 1.8e12 + now;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const get = globalThis.fetch;
  globalThis.fetch = (...a) => { waiting++; return get(...a).finally(() => setTimeout(() => { waiting--; }, 50)); };
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(v) { waiting++; const over = () => { waiting--; }; this.addEventListener('load', over, { once: true }); this.addEventListener('error', over, { once: true }); src.set.call(this, v); } });
  let asked = false;
  const tick = () => {
    asked = false;
    if (!waiting) { now += 1000 / 60; n++; }
    const l = list; list = new Map();
    for (const f of l.values()) try { f(now); } catch (e) { console.error('in a picture: ' + e + ' ' + e?.stack); }
    if (n === 1) first ||= clock();
    if (n === last) { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; globalThis.done = { firstPicture: Math.round(first), pictures: n, took: Math.round(clock() - first), picture: c?.toDataURL?.('image/png') }; }
    if (list.size) ask();
  };
  const ask = () => { if (!asked) { asked = true; real(tick); } };
  globalThis.requestAnimationFrame = (f) => { list.set(++id, f); ask(); return id; };
  globalThis.cancelAnimationFrame = (i) => { list.delete(i); };
})();
