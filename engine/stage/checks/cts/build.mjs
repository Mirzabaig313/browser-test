// Turns the TypeScript of the CTS into plain modules, and lists its tests. bun build.mjs SRC OUT
import { readdirSync, statSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'; import { join, dirname } from 'node:path';
const [src, out] = process.argv.slice(2), t = new Bun.Transpiler({ loader: 'ts', target: 'browser', trimUnusedImports: true, tsconfig: { compilerOptions: { experimentalDecorators: false, verbatimModuleSyntax: false } } });
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
let n = 0; for (const p of [...walk(join(src, 'common')), ...walk(join(src, 'webgpu')), ...walk(join(src, 'external'))]) {
  const o = join(out, p.slice(src.length + 1)); mkdirSync(dirname(o), { recursive: true });
  if (p.endsWith('.d.ts')) continue; if (p.endsWith('.ts')) { writeFileSync(o.replace(/\.ts$/, '.js'), t.transformSync(readFileSync(p, 'utf8'))); n++; } else if (p.endsWith('.js')) writeFileSync(o, readFileSync(p));
}
console.log(n, 'files');
