// https://github.com/raihankhan-rk/bloodwright: starts a browser in its own way and gives it to Playwright. With the full Chromium, as it
// looks for an installed Chrome. Its makers name Blood Browser as the faster choice; that one is tested by itself.
import { pathToFileURL } from 'node:url';
import { launched } from '../drivers/playwright.mjs';
import { switches } from '../drivers/chromium.mjs';

export default {
  title: 'Bloodwright (raihankhan-rk)', needs: ['bloodwright-core', 'chromium'],
  async start(o) {
    const { chromium } = await import(pathToFileURL(o.where('bloodwright-core')));
    // On Linux without the sandbox, as Playwright does by itself: the runners do not allow it.
    return launched({ engine: 'chromium', executablePath: o.where('chromium'), args: switches(o.block), ...process.platform === 'linux' ? { chromiumSandbox: false } : {} }, chromium);
  },
};
