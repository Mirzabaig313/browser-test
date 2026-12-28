// Runs one test of the CTS: at most EIGHT of its cases, at equal distances, each with all its subcases.
import { Logger } from './common/internal/logging/logger.js'; import { TestQuerySingleCase } from './common/internal/query/query.js';
import { setBaseResourcePath, getResourcePath } from './common/framework/resources.js'; import { dataCache } from './common/framework/data_cache.js'; import { prettyPrintLog } from './common/internal/logging/log_message.js';
const EIGHT = 8;
export async function go(q) {
  const r = { pass: 0, fail: 0, skip: 0, warn: 0, faults: [] };
  try {
    setBaseResourcePath('../resources'); dataCache.setStore({ load: async (p) => { const a = await fetch(getResourcePath(`cache/${p}`)); if (!a.ok) throw new Error(a.statusText); return new Uint8Array(await a.arrayBuffer()); } });
    const [, file, test] = q.split(':'), m = await import(`./webgpu/${file.replaceAll(',', '/')}.spec.js`); let t; for (const x of m.g.iterate(null)) if (x.testPath.join(',') === test) t = x;
    const all = [...t.iterate(null)], n = Math.min(all.length, EIGHT), log = new Logger();
    for (let i = 0; i < n; i++) {
      const c = all[Math.floor((i + .5) * all.length / n)], s = new TestQuerySingleCase('webgpu', file.split(','), test.split(','), c.id.params), [rec, res] = log.record(s.toString());
      await c.run(rec, s, []); const k = res.status === 'pass' ? 'pass' : res.status === 'skip' ? 'skip' : res.status === 'warn' ? 'warn' : 'fail'; r[k]++;
      if (k === 'fail' && r.faults.length < 3) r.faults.push(`${JSON.stringify(c.id.params)} ${(res.logs ?? []).map(prettyPrintLog).filter((x) => !/INFO: subcase ran/.test(x) || /FAIL|EXCEP/.test(x)).join(' ').replace(/\([^)]*\) INFO: subcase ran\s*(at \(elided[^)]*\))?/g, '').slice(0, 900)}`);
    }
  } catch (e) { r.fail++; r.faults.push(`${e} ${e?.stack ?? ''}`.slice(0, 500)); }
  globalThis.done = r;
}
