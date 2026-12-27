export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** The value, or an error when it takes too long. */
export function deadline(promise, ms, what = 'no answer') {
  let t;
  return Promise.race([promise, new Promise((_, no) => { t = setTimeout(() => no(new Error(`${what} within ${ms / 1000} s`)), ms) })]).finally(() => clearTimeout(t));
}

export const middle = list => { const a = [...list].sort((x, y) => x - y), n = a.length; return n ? (a[n - 1 >> 1] + a[n >> 1]) / 2 : undefined };
export const round = (v, n = 2) => v === undefined || v === null ? v : Math.round(v * 10 ** n) / 10 ** n;
