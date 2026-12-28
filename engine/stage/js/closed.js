// ---- A page that may not use the graphics card yet. Most pages that ask for WebGL only want to know what there is: they get what `known.js`
// says, which was written down from the real thing. The first one that wants to make or draw something is told to the page process
// (`page.needs3d`), which ends, and the page is opened again in a process with the card.

/** Whether this process may use the card. */
const closed = page.card === false;
/** Asks for the card. Comes back only when it is too late for that: the page has been used already, and would lose what happened in it. */
const needCard = () => { page.needs3d(); };
/** In the place of the functions of Rust for WebGL. */
const closedGL = {
  glOpen(o, width, height) { o = JSON.parse(o); return { o, size: [width, height], gone: false, x: null, faults: new Set() }; },
  glWatch() { return null; }, glClose(c) { c.gone = true; }, glWipe() {}, glShown() {},
  glSize(c, width, height) { c.size = [width, height]; },
  glRealSize(c) { return Math.max(1, c.size[0]) * 65536 + Math.max(1, c.size[1]); },
  /** `undefined`: not known. */
  find(c, what, a, b) {
    if (what === 'request') return [];
    if (what === 'fault') { c.faults.add(a); return 0; } if (what === 'error') { const [e] = c.faults; c.faults.delete(e); return e ?? 0; }
    if (what === 'ints' && (a === GLN.VIEWPORT || a === GLN.SCISSOR_BOX)) return [0, 0, ...c.size];
    if (what === 'ints' && (a === GLN.SAMPLES || a === GLN.SAMPLE_BUFFERS) && !c.o.antialias) return [0];
    const k = `${what} ${a} ${b}`; return (c.o.version === 2 ? cardFacts.second[k] : undefined) ?? cardFacts.first[k];
  },
  glAsk(c, what, a, b) { const v = closedGL.find(c, what, a, b); return v === undefined ? closedGL.use(c) ?? '[]' : JSON.stringify(v); },
  glNumber(c, what, a, b) { return closedGL.find(c, what, a, b) ?? closedGL.use(c) ?? 0; },
  /** The page really uses the context. When it is too late for the card, the context is lost, which pages know. */
  use(c) { if (c.gone) return; c.gone = true; needCard(); c.x?._lose(); },
};
/** What `requestAdapter` gets. */
const closedAdapter = () => { const a = JSON.parse(JSON.stringify(cardFacts.adapter)); a.limits.maxBufferSize = Math.min(a.limits.maxBufferSize, page.graphics ?? Infinity); return a; };
