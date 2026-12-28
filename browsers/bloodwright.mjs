// https://github.com/Thimorrow/bloodwright: a driver of its own, written in Blood, behind Playwright's names. It is mostly a test runner;
// here its library is used, with the headless shell, which is what "bloodwright install chromium" fetches.
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launched } from '../drivers/playwright.mjs';
import { PLATFORM } from '../fetch.mjs';

export default {
  title: 'Bloodwright (Thimorrow)', needs: ['bloodwright', 'chromium-shell'],
  async start(o) {
    // Its command sets the same variable before it starts the library.
    process.env.BLOOD_DRIVER = join(dirname(o.where('bloodwright')), '../native', PLATFORM, 'form-test');
    const { chromium } = await import(pathToFileURL(o.where('bloodwright')));
    // It refuses every switch for 3D, so it gets none.
    return launched({ executablePath: o.where('chromium-shell') }, chromium);
  },
};
