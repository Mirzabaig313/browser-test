// Playwright with the full Chromium without a window (channel "chromium").
import { launched } from '../drivers/playwright.mjs';
import { switches } from '../drivers/chromium.mjs';

export default { title: 'Playwright, full Chromium', needs: ['playwright', 'chromium'], start: o => launched({ executablePath: o.where('chromium'), channel: 'chromium', args: switches(o.block) }) };
