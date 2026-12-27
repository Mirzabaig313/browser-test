// Driving with Playwright, or with a library that has its names. Most programs are driven through this file.
import { pathToFileURL } from 'node:url';
import { where } from '../fetch.mjs';
import { deadline, sleep } from '../lib/tools.mjs';

export const chromium = async () => (await import(pathToFileURL(where('playwright')))).chromium;
export const VIEW = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 };

/** What the tasks need, for a page of Playwright. */
export const page = (p, close = () => p.close()) => (p.setDefaultTimeout(15000), {
  go: url => p.goto(url, { waitUntil: 'load' }),
  js: code => p.evaluate(code),
  click: selector => p.click(selector),
  fill: (selector, text) => p.fill(selector, text),
  shot: full => p.screenshot({ type: 'png', fullPage: full }),
  pdf: () => p.pdf({ format: 'A4', printBackground: true }),
  close,
});

/** A browser that Playwright (or `kind`, a library like it) starts itself. More pages at once are more contexts of one browser. */
export async function launched(options, kind) {
  const browser = await (kind ?? await chromium()).launch({ timeout: 20000, ...options });
  const more = async () => { const c = await browser.newContext(VIEW); return page(await c.newPage(), () => c.close()) };
  return { page: more, close: () => browser.close(), says: browser.version(), settings: options };
}

/** A program that is a server with the DevTools protocol. More pages at once are more connections to one server. */
export async function served(o, program, args, env = {}) {
  const port = o.port(), child = o.start(program, args(port), env), all = [], to = `http://127.0.0.1:${port}`, end = Date.now() + 15000;
  for (;;) {
    if (child.exitCode !== null || child.signalCode) throw new Error(`the program ended by itself (${child.exitCode ?? child.signalCode})`);
    try { await (await fetch(to + '/json/version')).text(); break } catch { if (Date.now() > end) throw new Error('the server did not answer within 15 s'); await sleep(5) }
  }
  const kind = await chromium();
  return {
    page: async () => {
      const browser = await kind.connectOverCDP(to, { timeout: 15000 }); all.push(browser);
      return page(await browser.newPage(VIEW), () => browser.close());
    },
    close: async () => { for (const b of all) await deadline(b.close(), 3000).catch(() => {}); await o.stop(child) },
  };
}
