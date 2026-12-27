// Owl Headless as a library with the names of Playwright. Made by the people who made this benchmark.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launched } from '../drivers/playwright.mjs';
import { switches } from '../drivers/chromium.mjs';

export default {
  title: 'Owl Headless, library', needs: ['owl', 'chromium'],
  start: async o => launched({ executablePath: o.where('chromium'), chromiumSandbox: process.platform !== 'linux', args: switches(o.block) }, (await import(pathToFileURL(join(o.where('owl'), 'library/index.mjs')))).chromium),
};
