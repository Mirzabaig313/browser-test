// The Google Chrome that is installed on computers of GitHub. Only for the comparison with crossbench, see README.md.
import { launched } from '../drivers/playwright.mjs';

export default { title: 'Google Chrome', needs: ['playwright'], start: () => launched({ channel: 'chrome', args: [] }) };
