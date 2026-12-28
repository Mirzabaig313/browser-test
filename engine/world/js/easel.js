// ---- What draws in a worker, on Linux: `OffscreenCanvas` with WebGL and WebGPU, which the process of the graphics card does. See `draw.js` for the same
// in a page. A canvas of the page that was given to this worker is shown there: the page asks for its picture when somebody looks.

/** Until then the page looks at what is drawn here, and the last time that pictures were through. */
let shownUntil = 0, throughAt = 0;
let didDraw = false;
const loadStage = () => {
  if (owl.stage || didDraw || !owl.line) return owl.stage ?? null;
  didDraw = true; for (const k of drawingNames) if (isLazy(k)) delete W[k];
  delete WorkerNavigator.prototype.gpu; stage = native.stage(); if (!stage) return null;
  const start = () => { const id = nextRequest(); return parseJson(native.ask(stringify({ do: 'needs3d', id }), id)[0]).card === true; };
  owl.stage = stage('make', {
    card: true, hold: true, start, collect: native.collect, flat: () => native.fGet(), isLate: () => false, needs3d() {}, picture: () => undefined,
    load: async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`the font answered with ${r.status}`); return r.arrayBuffer(); },
    later, report, now, log: (level, text) => log(level, text), over: (text) => log('error', text),
  }, { graphics: 512 * 1048576, seconds: 5 });
  return owl.stage;
};
const drawingNames = owl.line ? 'ImageData ImageBitmap createImageBitmap OffscreenCanvas ImageBitmapRenderingContext DOMMatrix DOMMatrixReadOnly DOMPoint DOMPointReadOnly Path2D CanvasGradient CanvasPattern TextMetrics OffscreenCanvasRenderingContext2D FontFace WebGLRenderingContext WebGL2RenderingContext'.split(' ').filter((k) => k === 'ImageData' ? false : !(k in W)) : [];
const lazy = new Map(), isLazy = (k) => Object.getOwnPropertyDescriptor(W, k)?.get === lazy.get(k);
for (const k of drawingNames) { const get = () => { loadStage(); return isLazy(k) ? undefined : W[k]; }; lazy.set(k, get); define(W, k, { get, set(v) { define(W, k, { value: v, writable: true, configurable: true }); }, configurable: true }); }
if (owl.line) {
  define(WorkerNavigator.prototype, 'gpu', { get() { loadStage(); return navigator.gpu; }, enumerable: true, configurable: true });
  // Pictures come with the clock of this worker. What other tasks draw is through at the same times.
  const next = () => { makeTimer(() => { if (frames.size) { throughAt = now(); runFrame(); } }, Math.max(1, FRAME - (now() - frameAt)), [], false); };
  scope({ requestAnimationFrame: function requestAnimationFrame_(f) { const first = !frames.size, n = requestAnimationFrame(f); if (first) next(); return n; }, cancelAnimationFrame });
}
/** After each task: how long this worker may sleep while the card works, in ms. 0: it waits for nothing there. */
turnStage = () => {
  if (!stage || !owl.stage) return 0;
  if (!frames.size && now() - throughAt >= FRAME) { throughAt = now(); stage('after'); }
  const wait = stage('turn'); return wait || (now() < shownUntil ? 1 : 0);
};
/** The page wants to see the canvases that it gave away. */
showStage = () => { if (owl.stage?.isMirrored()) shownUntil = now() + 300; };
