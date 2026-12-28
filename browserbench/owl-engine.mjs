// The engine in engine/ of this repository, made by the people who made this benchmark. It waits for the result itself, in one start of the program.
// --real-time: usually it moves the clock of a page on instead of waiting for timers. Here that would make a wrong result, so it is off.
// Without the compiler for scripts, as on a person's computer: see METHODS.md. The time is that of the test, the memory the most that Blood Browser can be given too.
import { createInterface } from 'node:readline';

export default {
  title: 'Owl engine', needs: ['owl-engine'],
  start: async o => ({
    page: async () => ({
      play: (url, code, limit) => new Promise((yes, no) => {
        const c = o.start(o.where('owl-engine'), [url, '--real-time', '--size', '1280x720', '--seconds', `${limit}`, '--script-seconds', `${limit}`, '--memory', '1536', '--script', code], { JSC_useJIT: '0' }, 'pipe'), out = [];
        createInterface({ input: c.stdout }).on('line', l => out.push(l));
        c.on('error', no);
        c.on('close', () => {
          const all = out.join('\n');
          try { const v = JSON.parse(all), text = typeof v === 'string' ? v : v.value ?? all; JSON.parse(text).parts || no(); yes(text) } catch { no(new Error('no result: ' + all.slice(0, 200))) }
        });
      }),
    }),
    close: async () => {},
  }),
};
