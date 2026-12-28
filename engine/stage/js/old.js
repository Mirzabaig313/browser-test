// ---- Pictures that nobody will see. An animation draws again and again while its work waits (held.js). Of the work before the newest
// whole picture only what still counts is kept: things that were made, bytes, settings, and pictures in textures. When it is not certain
// that something is covered it stays, and when too much stays it is drawn.

/** From this size on it is worth to look for old work. */
const OLD = 1 << 20;
/** A picture is whole. `last` and `begin`: where the newest whole one begins and ends. */
const whole = (q, tidy) => {
  if (q.begin === q.l.length) return; q.last = q.begin ?? 0; q.begin = q.l.length;
  if (q.bytes > (q.next ?? OLD)) { forgetOld(q, tidy); q.next = Math.max(OLD, q.bytes * 2); }
};
const forgetOld = (q, tidy) => {
  if (!q.last) return; const old = tidy(q, q.l.slice(0, q.last)), rest = q.l.slice(q.last);
  q.begin += old.length - q.last; q.last = old.length; q.l = [...old, ...rest]; q.bytes = q.words = 0; for (const w of q.l) { q.bytes += w.bytes + 100; if (COMMANDS.test(w.f)) q.words += w.bytes + 100; }
};

// ---- WebGL. Drawings into the canvas go: the next picture starts with an empty one. Then a setting that is set again before anything uses it goes too.
/** Settings that need nothing else and are needed by drawings only. Those with the same word replace each other. */
const settings = { useProgram: 'program', activeTexture: 'unit', bindVertexArray: 'array', blendEquation: 'equation', blendEquationSeparate: 'equation', blendFunc: 'blend', blendFuncSeparate: 'blend' };
for (const n of 'viewport scissor clearColor clearDepthf clearStencil blendColor depthFunc depthMask colorMask cullFace frontFace polygonOffset lineWidth sampleCoverage depthRangef'.split(' ')) settings[n] = n;
let glWords;
/** The commands of a list: [where, how many words, what it sets, what it needs]. `at`: the program, the unit and so on at this place. null: there is one of unknown length. */
const readGL = (u, at) => {
  glWords ??= [...GLSpec.map(([n, l]) => ({ n, k: [...l].reduce((s, c) => s + (c === 'p' ? 2 : 1), 1) })), ...GLLists.map((n) => ({ n }))];
  const out = [];
  for (let i = 0; i < u.length;) {
    const op = u[i], w = glWords[op], j = op - GLSpec.length, a = u[i + 1]; let k = w?.k, key = null, need = null;
    if (j >= 0 && j < 12) k = 3 + u[i + 2] * (j % 4 + 1); else if (j >= 12 && j < 21) k = 4 + u[i + 2] * [4, 9, 16, 6, 8, 6, 12, 8, 12][j - 12]; else if (j >= 21 && j < 24) k = 7; else if (j === 24) k = 2 + a;
    if (!k) return null;
    const n = w.n;
    if (settings[n]) { key = settings[n]; if (key === 'program') at.program = a; else if (key === 'unit') at.unit = a; else if (key === 'array') at.array = a; }
    else if (n === 'enable' || n === 'disable') key = 'switch' + a; else if (n === 'pixelStorei') key = 'store' + a; else if (n === 'bindFramebuffer') key = 'frame' + a;
    else if (n === 'bindTexture') { key = `texture${at.unit},${a}`; need = ['unit']; }
    else if (n === 'bindBuffer') { key = a === GLN.ELEMENT_ARRAY_BUFFER ? `buffer${a},${at.array}` : 'buffer' + a; need = ['array']; }
    else if (/^uniform(\d|Matrix)/.test(n)) { key = `uniform${at.program},${a},${j < 0 ? 1 : u[i + 2]}`; need = ['program']; }
    else if (n === 'flush' || n === 'finish') key = 'none';
    out.push([i, k, key, need]); i += k;
  }
  return out;
};
const tidyGL = (q, l) => {
  // The page reads its canvas, so the pictures before count.
  if (q.keeps) return l;
  const at = { program: '?', unit: '?', array: '?' }, runs = [];
  for (const w of l) {
    if (w.f === 'glWipe' || w.f === 'glShown') continue;
    if (w.f !== 'glRun') { runs.push(w); continue; }
    const [c, u, n] = w.a, parts = []; let from = 0; for (let i = 0; i < w.cuts.length; i += 2) { parts.push(u.subarray(from, w.cuts[i])); from = w.cuts[i + 1]; } parts.push(u.subarray(from, n));
    const v = new Uint32Array(parts.reduce((s, p) => s + p.length, 0)); let i = 0; for (const p of parts) { v.set(p, i); i += p.length; }
    const list = readGL(v, at); if (!list) return l; runs.push({ f: 'glRun', a: [c, v, v.length], bytes: v.length * 4, cuts: [], solid: w.solid, list });
  }
  // From the end to the beginning: what is set later, and used by nothing in between.
  let later = new Set(['none']); const uniformsOnly = () => new Set(['none', ...[...later].filter((k) => k.startsWith('uniform'))]), out = [];
  for (const w of runs.reverse()) {
    if (!w.list) { later = uniformsOnly(); out.push(w); continue; }
    if (w.solid) { later = new Set(['none']); delete w.list; out.push(w); continue; }
    const stay = [];
    for (const x of w.list.reverse()) {
      if (x[2] === null) { later = uniformsOnly(); stay.push(x); continue; }
      if (later.has(x[2])) continue;
      later.add(x[2]); x[3]?.forEach((k) => later.delete(k)); stay.push(x);
    }
    const u = w.a[1], v = new Uint32Array(stay.reduce((s, x) => s + x[1], 0)); let i = 0; for (const [from, k] of stay.reverse()) { v.set(u.subarray(from, from + k), i); i += k; }
    if (v.length) out.push({ f: 'glRun', a: [w.a[0], v, v.length], bytes: v.length * 4, cuts: [] });
  }
  return out.reverse();
};

// ---- WebGPU. Commands go when all they do is to draw into targets that the newest picture empties before anything looks at them.
/** Remembers what groups and views lead to, as commands only have numbers. */
const learn = (q, f, a, r) => {
  q.view ??= new Map(); q.group ??= new Map(); q.stores ??= new Set();
  if (f === 'makeBuffer') { if (a[2] & 128) q.stores.add(r); return; }
  if (f === 'bundle') { const g = []; readGPU(q, a[2], { reads: (x) => g.push(x) }, a[3]); q.group.set(r, { all: g.flatMap((x) => x.all), solid: g.some((x) => x.solid) }); return; }
  if (a[1] !== 'view' && a[1] !== 'group' && a[1] !== 'texture') return;
  const j = JSON.parse(a[2]);
  if (a[1] === 'view') q.view.set(r, j.texture); else if (a[1] === 'texture') { if (j.usage & 8) q.stores.add(r); }
  else { const t = j.entries.filter((e) => e.kind === 'view').map((e) => q.view.get(e.id)); q.group.set(r, { all: t, solid: j.entries.some((e) => e.kind === 'buffer' && q.stores.has(e.id)) || t.some((x) => q.stores.has(x)) }); }
};
const gpuWords = { 12: 5, 13: 5, 14: 5, 15: 6, 16: 3, 17: 3, 18: 7, 19: 5, 20: 5, 21: 2, 24: 1, 25: 1, 10: 2 };
/** Goes through commands: `write(view, emptied)`, `reads(group)`. False: they do more than draw. */
const readGPU = (q, u, on, n = u.length) => {
  for (let i = 0; i < n;) {
    const op = u[i];
    if (op === 1) {
      const colors = u[i + 1]; i += 2;
      for (let c = 0; c < colors; c++, i += 9) if (u[i]) { on.write(u[i], !u[i + 3]); if (u[i + 1]) on.write(u[i + 1], true); }
      if (u[i]) on.write(u[i], u[i + 1] !== 1 && u[i + 4] !== 1); i += 7;
      if (u[i] || u[i + 1]) return false; i += 4;
    } else if (op === 11) { if (u[i + 2]) { const g = q.group.get(u[i + 2]); if (!g || g.solid) return false; on.reads(g); } i += 4 + u[i + 3]; }
    else if (op === 22) { for (let k = 0; k < u[i + 1]; k++) { const g = q.group.get(u[i + 2 + k]); if (!g || g.solid) return false; on.reads(g); } i += 2 + u[i + 1]; }
    else if (gpuWords[op]) i += gpuWords[op]; else return false;
  }
  return true;
};
const tidyGPU = (q, l) => {
  const empty = new Set(), used = new Set(), seen = new Set();
  for (const w of q.l.slice(q.last, q.begin)) if (w.f === 'encode') {
    const plain = readGPU(q, w.a[1], { write(v, all) { const t = q.view.get(v); if (all && !used.has(t) && !seen.has(v)) empty.add(v); seen.add(v); if (!all) used.add(t); }, reads(g) { for (const t of g.all) if (![...empty].some((v) => q.view.get(v) === t)) used.add(t); } });
    // What it does after this place is not known, but all before it is.
    if (!plain) break;
  }
  const out = [], later = new Set(); let covered = true;
  for (let i = l.length - 1; i >= 0; i--) {
    const w = l[i]; if (!covered) { out.push(w); continue; }
    if (w.f === 'encode' && w.a[2]) {
      let all = true; const plain = readGPU(q, w.a[1], { write(v) { all &&= empty.has(v); }, reads() {} });
      // An empty one stays in its place: the numbers of things must come out the same.
      if (plain && all) out.push({ ...w, a: [w.a[0], new Uint32Array(1), 0, w.a[3]], bytes: 0 }); else { covered = false; out.push(w); }
    } else if (w.f === 'writes') {
      const u = w.a[1], stay = []; for (let k = 0; k < w.a[2]; k += 3 + u[k + 2]) stay.push(k);
      const parts = []; let n = 0; for (const k of stay.reverse()) { const id = `${u[k]},${u[k + 1]},${u[k + 2] * 4}`; if (later.has(id)) continue; later.add(id); parts.push(u.subarray(k, k + 3 + u[k + 2])); n += 3 + u[k + 2]; }
      if (!n) continue; const v = new Uint32Array(n); let at = 0; for (const p of parts.reverse()) { v.set(p, at); at += p.length; } out.push({ ...w, a: [w.a[0], v, n], bytes: n * 4 });
    } else if (w.f === 'writeBuffer') { const id = `${w.a[1]},${w.a[2]},${w.a[5]}`; if (!later.has(id)) { later.add(id); out.push(w); } }
    else out.push(w);
  }
  return out.reverse();
};
