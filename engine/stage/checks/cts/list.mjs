// All tests of the CTS with the number of their cases. bun list.mjs W > all.txt
import { readdirSync, statSync } from 'node:fs'; import { join } from 'node:path';
const w = process.argv[2], walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
for (const p of walk(join(w, 'webgpu')).filter((p) => p.endsWith('.spec.js')).sort()) {
  const file = p.slice(join(w, 'webgpu').length + 1, -8).split('/').join(',');
  try { const m = await import(p); const c = {}; for (const t of m.g.iterate(null)) { const name = t.testPath.join(','); let k = 0; for (const _ of t.iterate(null)) k++; if (![...t.iterate(null)][0]?.isUnimplemented) console.log(`webgpu:${file}:${name}:* ${k}`); } } catch (e) { console.error(file, String(e).slice(0, 200)); }
}
