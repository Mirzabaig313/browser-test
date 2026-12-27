// https://github.com/vercel-labs/agent-browser as its documentation shows it: every step is a command of its own, and a program in the
// background keeps the browser. More pages at once are more sessions, each with a browser of its own.
import { execFile } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { switches } from '../drivers/chromium.mjs';

const run = promisify(execFile);
export default {
  title: 'agent-browser', needs: ['agent-browser', 'chromium'],
  async start(o) {
    const names = [], args = [...process.platform === 'linux' ? ['--no-sandbox'] : [], ...switches(o.block)].join('\n');
    const env = { ...o.env, AGENT_BROWSER_EXECUTABLE_PATH: o.where('chromium'), AGENT_BROWSER_SOCKET_DIR: join(o.dir, 'ab'), ...args ? { AGENT_BROWSER_ARGS: args } : {} };
    o.note('agent-browser', ['--session', 'NAME', 'open', 'URL', '…'], { AGENT_BROWSER_ARGS: args });
    const page = async () => {
      const name = 's' + names.length; names.push(name);
      const call = async (...a) => { let r; try { r = await run(o.where('agent-browser'), ['--json', '--session', name, ...a], { env, timeout: 15000, maxBuffer: 1 << 26 }) } catch (e) { r = e } let j; try { j = JSON.parse(r.stdout) } catch { throw new Error(r.stderr || r.message || 'no answer') } if (!j.success) throw new Error(typeof j.error === 'string' ? j.error : JSON.stringify(j.error)); return j.data };
      const file = async (kind, ...a) => { const f = join(o.dir, `${name}.${kind}`); await call(...a, f); const b = readFileSync(f); rmSync(f); return b };
      for (const first of [['open', 'about:blank'], ['set', 'viewport', 1280, 720].map(String)]) await call(...first);
      return {
        go: url => call('open', url), js: async code => (await call('eval', code)).result, wait: code => call('wait', '--fn', code), click: s => call('click', s), fill: (s, text) => call('fill', s, text),
        shot: full => file('png', 'screenshot', ...full ? ['--full'] : []), pdf: () => file('pdf', 'pdf'), close: () => call('close'),
      };
    };
    // The programs in the background are not children of this one, so the meter must be told.
    const also = () => names.flatMap(n => { try { return [+readFileSync(join(o.dir, 'ab', n + '.pid'), 'utf8')] } catch { return [] } });
    return { page, also, close: async () => { for (const n of names) await run(o.where('agent-browser'), ['--session', n, 'close'], { env, timeout: 8000 }).catch(() => {}) } };
  },
};
