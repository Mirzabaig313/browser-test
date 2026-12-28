// The engine in engine/ of this repository, made by the people who made this benchmark. It has no DevTools protocol. Every page is one start of
// the program, which waits for the result itself; the other browsers stay open from page to page.     OWL_ENGINE=path/to/owl-keeper
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const PROGRAM = process.env.OWL_ENGINE, WAIT = 'new Promise(y => { const f = () => window.__wpt ? y(window.__wpt) : setTimeout(f, 20); f() })';
// Without the compiler for scripts, as on a person's Mac: see METHODS.md.
const env = { ...process.env, JSC_useJIT: '0' };
const version = () => { try { return readFileSync(join(dirname(PROGRAM), 'commit'), 'utf8').trim() } catch { return 'a folder' } };
const none = (status, message) => JSON.stringify({ status, message, tests: [] });

export default {
  title: 'Owl engine', needs: [], version: version(), lacks: PROGRAM ? '' : 'OWL_ENGINE names no program',
  start: async () => ({
    page: async () => {
      let value = null, child;
      return {
        // As long as the runner waits, and as much memory as a page of the other browsers may take.
        async go(url) {
          let out = '', said = ''; child = spawn(PROGRAM, [url, '--seconds', '60', '--script-seconds', '60', '--memory', '900', '--script', WAIT], { env, stdio: ['ignore', 'pipe', 'pipe'] });
          child.stderr.on('data', d => { said = (said + d).slice(-2000) });
          child.stdout.on('data', d => { out += d });
          child.on('close', () => { try { const v = JSON.parse(out); value = typeof v === 'string' ? v : v?.value ?? JSON.stringify(v) } catch { value = none(1, 'no result: ' + (out.slice(0, 200) || said.trim().split('\n').at(-1).slice(0, 200))) } });
          child.on('error', e => { value = none(1, e.message) });
        },
        js: async () => value,
        async close() { if (child && child.exitCode === null) child.kill('SIGKILL') },
      };
    },
    close: async () => {},
  }),
};
