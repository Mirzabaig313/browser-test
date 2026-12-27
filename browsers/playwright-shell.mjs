// Playwright as it starts when nothing is said: with the headless shell, a small Chromium without the parts for windows.
import { launched } from '../drivers/playwright.mjs';
import { switches } from '../drivers/chromium.mjs';

export default { title: 'Playwright, headless shell', needs: ['playwright', 'chromium-shell'], start: o => launched({ executablePath: o.where('chromium-shell'), args: switches(o.block) }) };
