// ---- A picture of the page, for the agent. Blood makes it with `../looks`.
//
// Two processes have a part in it. That of the page packs what is there at this moment into one piece: the nodes, what only JavaScript knows of them, and
// the names of sheets. A new one, where no script of a page runs, gets that piece, asks for the files, and draws: see view.js. So a page that cannot be
// drawn is not lost, files of other websites never come to where scripts are, and all of the picture is of one moment.

/** Bytes of a file that only the page has (`blob:`) and that a picture can need. */
const VIEW_FILE = 5e6;
/** A sheet as a text, from its rules. */
const textOfRules = (rules) => {
  let s = ''; for (const r of rules) {
    if (r.o$kind === 1) { s += r.o$sel + '{'; if (r.o$style) for (const [k, [v, i]] of r.o$body) s += `${k}:${v}${i ? '!important' : ''};`; else s += r.o$source; s += '}\n'; }
    else if (r.o$at) s += `@${r.o$at} ${r.o$sel}{${textOfRules(r.o$rules)}}\n`; else s += r.o$source + (r.o$source.endsWith('}') ? '\n' : ';\n');
  } return s;
};
/** The sheets of a root in their order: a text, or the address of a file. */
const viewSheets = (root) => {
  const out = [], base = docOf(root).o$base();
  for (const s of [...sheetsOf(root).o$list(), ...(root.o$adopted ?? [])]) {
    if (s.o$off || (s.o$media?.o$t && !matchesMedia(s.o$media.o$t))) continue; const e = s.o$owner;
    if (e && is(e, 'link')) { if (hasAttr(e, 'disabled') || words(lower(attr(e, 'rel') ?? '')).includes('alternate')) continue; if (s.o$file === null) { out.push({ text: textOfRules(s.o$rules), base: s.o$base ?? base }); continue; }
      const cors = attr(e, 'crossorigin'); out.push({ url: e.href, cors: cors === null ? null : lower(cors) || 'anonymous', nonce: more(e).nonce ?? attr(e, 'nonce') ?? '' }); }
    else out.push({ text: s.o$raw?.() ? textOf(e) : textOfRules(s.o$rules), base });
  }
  return out;
};
/** All canvases of a picture have 20 MB together. A large one goes only as large as it is shown, so that it leaves room for the others. */
const lendCanvas = (i, n) => {
  const large = n.width * n.height > 1 << 20, r = large ? frameOf(n) : null; if (large && !(r.width > 0 && r.height > 0)) return;
  try { const c = owl.stage.points(n, r?.width, r?.height); if (c && !native.kShot(i, c.width, c.height, c.data)) log('warn', 'a canvas is missing in the picture: all canvases together are too large for it'); }
  catch (e) { log('warn', `a canvas is missing in the picture: ${e?.message ?? e}`); }
};
/** Gives attributes and texts that scripts have back to Blood for this picture, with what a person sees in place of what is written. All roots that are shown. */
const lendTo = (top, roots) => {
  if (!roots.length) askWorkers();
  roots.push(top); if (tally.policed) shutIn(nodeAt(top));
  for (let i = top; i > 0; i = afterAt(i, top)) {
    const n = objects[i]; if (n === undefined) continue;
    if (n.o$t === 3 || n.o$t === 4) { native.kLend(i, '', n.o$s); continue; } if (n.o$t !== 1) continue;
    const field = n.o$u === HTML && (n.o$q === 'input' || n.o$q === 'option' || n.o$q === 'select'), a = n.o$a;
    if (a !== null) for (let k = 0; k < a.length; k += 2) { const name = a[k].q ?? a[k]; if (!field || (name !== 'value' && name !== 'checked' && name !== 'selected')) native.kLend(i, name, name === 'style' && tally.policed && isShut(n) ? '' : a[k + 1]); }
    if (n.o$ce === 2) { const l = statesOf(n); if (l) native.kLend(i, ':state', l); }
    if (field) {
      if (n.o$q === 'input') { const v = valueAt(n); if (v !== null) native.kLend(i, 'value', v); if (isOn(n)) native.kLend(i, 'checked', ''); }
      else if (n.o$q === 'option') { if (hasAttr(n, 'value')) native.kLend(i, 'value', attr(n, 'value')); if (isChosen(n)) native.kLend(i, 'selected', ''); }
    }
    if (n.o$q === 'canvas' && n.o$u === HTML && owl.stage?.points) lendCanvas(i, n);
    if (n.o$q === 'textarea' && n.o$u === HTML && n.o$x?.dirty) native.kType(i, n.o$x.value);
    const s = n.o$x?.shadow; if (s) { native.kJoin(i, s.o$i, s.o$manual); lendTo(s.o$i, roots); }
    // What another website shows in a frame is not known here, so that frame stays empty.
    const d = boxOf(n)?.doc; if (d?.documentElement) { const r = numberOf(d); native.kFrame(i, r, !!d.o$quirks, LOW.test(d.doctype?.publicId ?? '')); lendTo(r, roots); }
  }
};
const valueAt = (e) => e.o$x?.dirty ? e.o$x.value : attr(e, 'value');
const LOW = /^-\/\/w3c\/\/dtd (xhtml 1\.0|html 4\.01) (transitional|frameset)\/\//i;

/** An item and its twins, as far as they are in the page. */
const withTwins = (e) => [e, ...(twins.get(e) ?? [])].filter((x) => x.o$c);
/** In place of a number: this one may be drawn in place of the item. */
const STANDS_IN = 4294967295, SPOT = 2147483648;
/** Packs the page as it is now. `e`: the element that the picture is to be of. `numbers`: those of its items are to be on it. */
/** What the mouse may be sent to, as it was when the last picture was taken: that one says where each was in it. */
let spots = [];
const packPage = (e, numbers, paper) => {
  const docs = [document, ...[...boxes].filter((b) => b.doc && !b.shut && !b.gone).map((b) => b.doc)];
  spots = docs.flatMap((d) => allElements(d, (x) => is(x, 'canvas', 'video', 'img') || !!roleOf(x))).slice(0, 3000);
  const moved = []; for (const e of movedOnes) if (e.o$c) { const [l, t] = scrollOf(e); if (l || t) moved.push([numberOf(boxForScroll(e)), l, t]); }
  endGauge(); const under = underHand();
  native.kBegin(!!document.o$quirks, LOW.test(document.doctype?.publicId ?? ''));
  try {
    onPaper = paper ?? null;
    const roots = []; lendTo(1, roots); for (const [n, l, t] of moved) native.kScroll(n, l, t); for (const i of under) native.kOver(i);
    for (const [url, b] of blobs) if (b.size <= VIEW_FILE && /^(image\/|font\/|text\/css|$)/i.test(b.type)) native.kFile(url, b.type, b.o$b);
    const about = stringify({ title: paper ? document.title : undefined, window: win.size(), base: document.o$base(), set: document.o$set, sheets: roots.map((i) => viewSheets(nodeAt(i))), bases: roots.map((i) => docOf(nodeAt(i)).o$base()) }), f = tally.focus?.o$c ? tally.focus : null;
    return native.kPack(roots.join(' '), e?.o$i ?? 0, f?.o$i ?? 0, !!f && focusSeen(), about, [...(numbers ? items.flatMap((x, i) => withTwins(x).map((t) => `${t.o$i} ${i}`)) : e ? withTwins(e).slice(1).map((t) => `${t.o$i} ${STANDS_IN}`) : []), ...spots.map((x, i) => `${numberOf(x)} ${SPOT + i}`)].join(' '));
  } finally { onPaper = null; native.kEnd(); }
};

