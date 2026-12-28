// ---- Canvases. `../stage` draws them: a library that is loaded when a page first asks for something of it.

// `stage`, in loop.js, is the library's function, see `stage/src/border.rs`. Pages must not get at it.
/** The most that buffers, textures and canvases of a page may take on the card, in bytes. Whoever gives a page more memory (`--memory`) gives it more here too. */
const graphicsMost = () => Math.max(512, (owl.memory ?? 0) - 500) * 1048576;
let didDraw = false;
/** The page was finished once, so it has been used. */
let wasCalm = false;
/** The keeper could not open the page again with 3D, so it goes on here without. */
let isFlat = false;
/** The page wants 3D, and this process may not use the graphics card. The keeper opens the page again in one that may, while this one waits here:
 * it is ended when that worked, and goes on without 3D when it did not. A page that has been used already stays as it is: what happened in it would be lost. */
const needs3d = () => {
  if (isFlat) return; if (wasCalm) { say({ do: 'needs3d', late: true }); return; }
  const id = nextRequest(); askNow({ do: 'needs3d', id, late: false }, id); isFlat = true;
};
const isLate = () => wasCalm || isFlat;
/** On Linux the card is in a process of its own. It is started for a page that draws, however late that is; the page is not opened again. */
const startCard = () => { const id = nextRequest(); return parseJson(askNow({ do: 'needs3d', id, late: false }, id)[0]).card === true; };
/** Whether something draws in 3D here, so that pictures are wanted at once. */
const draws = () => owl.withCard || !!owl.stage && (!owl.stage.far || owl.stage.far.state === 1);
/** With `--no-3d` no page gets the card. The agent hears once that a page wanted it. */
let toldFlat = false;
const noCard = () => { if (kin) { kin.noCard(); return; } if (!toldFlat) { toldFlat = true; say({ do: 'needs3d', late: true }); } };
const isFlatKind = (kind) => { if (!owl.no3d || !/^(webgl2?|experimental-webgl|webgpu)$/.test(kind)) return false; noCard(); return true; };
/** One of another website needs its consent (`crossorigin`), as scripts could read it from a canvas. Without that it counts as not here. */
const mayDraw = (e) => !!attr(e, 'src') && (e.crossOrigin !== null || /^(data|blob):/i.test(e.src) || native.url(e.src)?.[10] === location.origin);
/** Pictures of a page are not fetched, as its text does not need them. When a canvas wants one, or a script its size, it is fetched at that moment. */
const pictureNow = (e, forCanvas) => {
  const x = more(e); if (x.picture || x.broken || x.loading || !(forCanvas ? owl.stage : draws()) || !mayDraw(e)) return x.picture ?? null;
  const cross = e.crossOrigin; let near = nearby(e.src, 'image'), body = near?.body;
  if (!near) {
    const id = nextRequest(), [h, bytes] = askNow({ do: 'fetch', id, redirect: 'follow', url: e.src, method: 'GET', head: [], mode: cross === null ? 'same-origin' : 'cors', credentials: cross === 'anonymous' ? 'same-origin' : 'include' }, id);
    near = parseJson(h); body = bytes; if (near.cookies !== undefined) cookies = near.cookies;
  }
  try { if (near.error === undefined && near.status < 300) x.picture = owl.stage.read(new Uint8Array(body)); } catch { /* It is none that can be read. */ }
  x.broken = !x.picture; return x.picture ?? null;
};
/** What an `<img>` shows, for a canvas or a texture. `null`: not here yet, or not to be read. */
const pictureOf = (e) => { if (!is(e, 'img')) return undefined; const picture = pictureNow(e, true); return picture ? { picture, clean: true } : more(e).broken ? { broken: true } : null; };
/** Fetches the picture of an `<img>`. `done`: whether it can be drawn. On a page with 3D that begins at once, also before the first canvas: when the canvas
 * wants them, each one would hold the page up until it is here, one after the other. */
const loadPicture = (e, done) => {
  const x = more(e), from = e.src, cross = e.crossOrigin; x.picture = null; x.broken = false; x.wanted = from;
  const end = (ok) => { if (x.wanted === from) { x.broken = !ok; done(ok); } };
  fetch(from, { mode: cross === null ? 'same-origin' : 'cors', credentials: cross === 'anonymous' ? 'same-origin' : 'include' }).then((r) => r.ok ? r.arrayBuffer() : null)
    .then((b) => { if (b && x.wanted === from) x.picture = loadStage()?.read(b); end(!!x.picture); }).catch(() => end(false));
};
/** For canvases: `objects` holds each element until it is put to sleep, see nodes.js. In this order: whoever was asked by a sweep stays until the task ends. */
const collect = () => { native.collect(); sweep(); };
const loadStage = () => {
  if (owl.stage || didDraw) return owl.stage ?? null;
  // A frame with scripts of its own has classes of its own, on the stage of the page.
  const main = kin ? kin.stage() : null; if (kin && !main) return null;
  didDraw = true;
  // Before the stage is made, because it puts the real things in the place of these.
  for (const k of drawingNames) if (isLazy(k)) delete W[k];
  delete Navigator.prototype.gpu;
  const f = native.stage(); if (!f) return null; if (main === null) stage = f;
  owl.stage = f(main === null ? 'make' : 'more', {
    card: owl.withCard || owl.line, hold: owl.withCard || owl.line, start: kin ? kin.startCard : startCard, collect, flat: () => native.fGet(), graphics: graphicsMost(), isLate: kin ? kin.isLate : isLate, needs3d: kin ? kin.needs3d : needs3d, main,
    picture: pictureOf,
    load: async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`the font answered with ${r.status}`); return r.arrayBuffer(); },
    later, report, now, log: (level, text) => log(level, text), over: (text) => say({ do: 'answer', error: text, last: true }),
  }, { graphics: graphicsMost(), seconds: 5 });
  if (owl.no3d && owl.stage) {
    const p = W.OffscreenCanvas?.prototype, get = p?.getContext, g = navigator.gpu && Object.getPrototypeOf(navigator.gpu);
    if (get) define(p, 'getContext', { value: function getContext(kind, o) { return isFlatKind(str(kind)) ? null : get.call(this, kind, o); }, writable: true, enumerable: true, configurable: true });
    if (g) define(g, 'requestAdapter', { value: async function requestAdapter() { noCard(); return null; }, writable: true, enumerable: true, configurable: true });
  }
  return owl.stage;
};
/** Names of classes that only exist once the library is there. Whoever reads one loads it. */
const drawingNames = 'ImageData ImageBitmap createImageBitmap OffscreenCanvas ImageBitmapRenderingContext DOMMatrix DOMMatrixReadOnly DOMPoint DOMPointReadOnly Path2D CanvasGradient CanvasPattern TextMetrics CanvasRenderingContext2D OffscreenCanvasRenderingContext2D FontFace FontFaceSet WebGLRenderingContext WebGL2RenderingContext'.split(' ').filter((k) => !(k in W));
const lazy = new Map();
const isLazy = (k) => Object.getOwnPropertyDescriptor(W, k)?.get === lazy.get(k);
for (const k of drawingNames) { const get = () => { loadStage(); return isLazy(k) ? undefined : W[k]; }; lazy.set(k, get); define(W, k, { get, set(v) { define(W, k, { value: v, writable: true, configurable: true }); }, configurable: true }); }
/** Fonts that scripts add themselves, for canvases. Those of `@font-face` are not in it. */
define(Document.prototype, 'fonts', { get() { return this === document ? loadStage()?.fonts : undefined; }, enumerable: true, configurable: true });
define(Navigator.prototype, 'gpu', { get() { loadStage(); return navigator.gpu; }, enumerable: true, configurable: true });
// In a page whose card is in another process a canvas can be given to a worker.
if (owl.line) {
  define(W.HTMLCanvasElement.prototype, 'transferControlToOffscreen', { value: function transferControlToOffscreen() { const s = loadStage(); if (!s) fail('NotSupportedError', 'there is no graphics card for this page'); return s.transfer(this); }, writable: true, enumerable: true, configurable: true });
}
/** Workers get ready to show the canvases of this page that they draw. */
const askWorkers = () => { if (owl.line) for (const o of crew) if (o.box) letter(o, { crew: 'show' }); };
/** How long the loop may sleep while the graphics card works, in ms. 0: nothing is waited for. */
let turnedAt = 0;
const turnStage = () => { if (!stage || !owl.stage) return 0; turnedAt = native.now(); return stage('turn'); };
/** This frame has gone: its canvases and what they have on the card go too. */
if (kin) me.hasStage = () => !!owl.stage;
if (kin) me.endStage = () => { const s = owl.stage; owl.stage = null; didDraw = true; s?.end(); };
