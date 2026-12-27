// Puppeteer with the full Chromium, which is what it starts when nothing is said.
import { pathToFileURL } from 'node:url';
import { switches } from '../drivers/chromium.mjs';

export default {
  title: 'Puppeteer', needs: ['puppeteer', 'chromium'],
  async start(o) {
    const { default: puppeteer } = await import(pathToFileURL(o.where('puppeteer')));
    // On Linux without the sandbox, as Playwright does by itself: the runners do not allow it.
    const settings = { executablePath: o.where('chromium'), headless: true, args: [...process.platform === 'linux' ? ['--no-sandbox'] : [], ...switches(o.block)], defaultViewport: { width: 1280, height: 720 }, timeout: 20000, protocolTimeout: 20000 }, browser = await puppeteer.launch(settings);
    const page = async () => {
      const c = await browser.createBrowserContext(), p = await c.newPage();
      p.setDefaultTimeout(15000);
      return {
        go: url => p.goto(url, { waitUntil: 'load' }), js: code => p.evaluate(code), click: s => p.click(s), fill: (s, text) => p.locator(s).fill(text),
        shot: async full => Buffer.from(await p.screenshot({ type: 'png', fullPage: full })), pdf: async () => Buffer.from(await p.pdf({ format: 'A4', printBackground: true })), close: () => c.close(),
      };
    };
    return { page, close: () => browser.close(), says: await browser.version(), settings };
  },
};
