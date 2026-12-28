// For the pages here. Numbers that break things, and a random order that a seed gives again.
let seed = START; const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
const one = (l) => l[rnd(l.length)];
const native = __native, stage = __stage;
const ODD = [0, 1, 2, 3, 4, 5, 7, 8, 16, 63, 64, 255, 256, 1023, 4096, 65535, 65536, 0x7ffffffc, 0x7fffffff, 0x80000000, 0x80000001, 0xfffffffc, 0xfffffffe, 0xffffffff];
const small = () => rnd(24), odd = () => rnd(3) ? one(ODD) : (rnd(65536) << 16 | rnd(65536)) >>> 0;
const HUGE = [...ODD, -1, -0.5, 1.5, 2 ** 31, 2 ** 32, 2 ** 32 + 4, 2 ** 53, 2 ** 63, 2 ** 64, 1e300, -1e300, NaN, Infinity, -Infinity];
const counts = {}; let last = '';
/** Calls something that may refuse. Only a fault of the program is a finding: a broken driver, or a panic. */
const go = (what, f) => {
  counts[what] ??= [0, 0]; counts[what][0]++;
  try { return f(); } catch (e) { counts[what][1]++; if (/had a fault/.test(e.message)) { globalThis.done ??= { fault: `${what}: ${e.message}`, last }; throw e; } }
};
/** A list with some words changed, left out, doubled, or cut off. */
const mutate = (l) => {
  l = [...l]; for (let n = 1 + rnd(4); n--;) {
    const i = rnd(l.length || 1), k = rnd(6);
    if (k === 0) l[i] = odd(); else if (k === 1) l[i] = small(); else if (k === 2) l[i] = (l[i] ^ 1 << rnd(32)) >>> 0; else if (k === 3) l.splice(i, 1 + rnd(4)); else if (k === 4) l.splice(i, 0, ...l.slice(rnd(l.length || 1)).slice(0, 1 + rnd(9))); else if (rnd(3) === 0) l.length = i;
  }
  return l;
};
const words = (l) => new Uint32Array(l), rest = () => new Promise((r) => setTimeout(r));
const until = performance.now() + TIME;
const finish = () => { globalThis.done ??= { counts }; };
