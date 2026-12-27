// https://github.com/context-dot-dev/blood-browser: "serve --cdp: for Playwright and Puppeteer".
import { served } from '../drivers/playwright.mjs';

export default { title: 'Blood Browser', needs: ['blood'], start: o => served(o, o.where('blood'), port => ['serve', '--cdp', `--port=${port}`]) };
