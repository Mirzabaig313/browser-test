// The website of the benchmark, as a process of its own: what it does must not slow down the program that measures.
//     node site/server.mjs FOLDER_OF_THREE
// The port is always the same, so a second benchmark on the same computer cannot start: two would disturb each other.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { colours, name, part, password } from './data.mjs';
import { pages } from './pages.mjs';
import * as scenes from './scenes.mjs';
import { png } from '../lib/image.mjs';
import { PORT } from './port.mjs';

const [folder] = process.argv.slice(2), seen = new Map();
/** What the server itself has seen of a visit: a second witness beside what the browser says. */
const note = t => { if (!seen.has(t)) seen.set(t, { parts: 0, sent: null, logins: 0, known: 0 }); return seen.get(t) };
const body = async q => { let s = ''; for await (const c of q) s += c; return Object.fromEntries(new URLSearchParams(s)) };

const server = createServer(async (q, a) => {
  const send = (type, data, more = {}, status = 200) => { a.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...more }); a.end(data) };
  const html = (text, more) => send('text/html; charset=utf-8', text, more);
  try {
    const [, kind, t = '', more] = new URL(q.url, 'http://x').pathname.split('/');
    if (kind === 'three' && t.endsWith('.js')) return send('text/javascript', readFileSync(join(folder, t.replace(/[^a-z.]/g, ''))));
    if (!/^[a-z0-9]{8,40}$/.test(t)) return send('text/plain', 'nothing here', {}, 404);
    if (kind === 'part') { note(t).parts++; return send('application/json', JSON.stringify(part(t, +more))) }
    if (kind === 'seen') return send('application/json', JSON.stringify(note(t)));
    if (kind === 'image') { const c = colours(t); return send('image/png', png(200, 200, (x, y) => y < 100 ? c[4] : c[2])) }
    if (kind === 'contact' && q.method === 'POST') { note(t).sent = await body(q); return html(pages.sent()) }
    if (kind === 'login' && q.method === 'POST') {
      const b = await body(q), right = b.user === name(t) && b.password === password(t);
      note(t).logins++;
      return send('text/plain', '', { location: '/account/' + t, ...(right ? { 'set-cookie': `session=${password(t)}x; Path=/; HttpOnly; SameSite=Lax` } : {}) }, 303);
    }
    if (kind === 'account') {
      const known = (q.headers.cookie ?? '').split(/; */).includes(`session=${password(t)}x`);
      if (known) note(t).known++;
      return html(pages.account(t, known));
    }
    if (Object.hasOwn(scenes, kind)) return html(scenes[kind](t));
    if (Object.hasOwn(pages, kind)) return html(pages[kind](t));
    send('text/plain', 'nothing here', {}, 404);
  } catch (e) { send('text/plain', String(e), {}, 500) }
});
server.on('error', e => { console.log(e.code === 'EADDRINUSE' ? `port ${PORT} is in use: is another benchmark running?` : e.message); process.exit(1) });
server.listen(PORT, '127.0.0.1', () => console.log('ready'));
// Ends with the program that started it.
process.stdin.resume().on('end', () => process.exit(0));
