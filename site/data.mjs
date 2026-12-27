// What the pages show. The server and the checks both make it from the token of a visit, a random word that is new for every
// visit: a browser that gives an old page, or a page out of a memory, gives a wrong answer.

/** Numbers that look random and are always the same for the same text (FNV-1a to start, then xorshift). */
export function dice(text) {
  let s = 2166136261;
  for (const c of text) s = Math.imul(s ^ c.charCodeAt(0), 16777619);
  s ||= 1;
  return n => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n };
}

const FIRST = ['Oak', 'Slate', 'Café', 'Linen', 'Copper', 'Moss', 'Paper', 'Harbour', 'Ink', 'Müller’s', 'Salt & Pine', 'Nº 5'];
const THING = ['lamp', 'chair', 'kettle', 'blanket', 'shelf', 'notebook', 'vase', 'clock', 'basket', 'mirror', 'stool <small>', 'tray'];
/** Whole cents first: 6 + 0.56 is 6.5600000000000005 for a computer, and no page says that. */
const price = d => (300 + d(40000)) / 100;

export function products(token, n = 60) {
  const d = dice('products' + token);
  return Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `${FIRST[d(12)]} ${THING[d(12)]} ${d(900) + 100}`, price: price(d), stars: 1 + d(5), stock: d(4) > 0 }));
}

/** Rows of [number, article, amount]. */
export function rows(token, n) {
  const d = dice('rows' + token);
  return Array.from({ length: n }, (_, i) => [i + 1, 'A-' + (100000 + d(900000)), d(5000)]);
}

export const PARTS = 30;
export function part(token, i) {
  const d = dice(`part${i}/${token}`);
  return Array.from({ length: 100 }, (_, k) => ({ id: i * 100 + k, value: d(1000) }));
}
export const loaded = token => Array.from({ length: PARTS }, (_, i) => part(token, i)).flat().filter(x => x.value >= 700).map(x => `${x.id}:${x.value}`);

export function late(token) {
  const d = dice('late' + token);
  return Array.from({ length: 40 }, () => 'item ' + d(100000));
}

export function table(token) {
  const d = dice('table' + token);
  return Array.from({ length: 2000 }, (_, i) => ({ id: i + 1, price: 1 + d(100000), stock: d(3) > 0 }));
}
export const sorted = token => table(token).filter(r => r.stock).sort((a, b) => a.price - b.price || a.id - b.id).map(r => [r.id, r.price]);

/** Colours far apart from each other, in an order that changes with the token. */
export function colours(token) {
  const all = [[214, 40, 57], [32, 96, 200], [24, 140, 72], [240, 160, 20], [120, 50, 160], [20, 160, 170], [230, 100, 160], [90, 60, 40]], d = dice('colours' + token);
  for (let i = all.length - 1; i; i--) { const k = d(i + 1); [all[i], all[k]] = [all[k], all[i]] }
  return all;
}
export const css = c => `rgb(${c.join(', ')})`;

export const BANDS = 10, BAND = 400;
export const STEPS = 24;
export const name = token => 'Ada ' + token.slice(0, 4).toUpperCase();
export const password = token => 'p' + dice('password' + token)(1e9);
