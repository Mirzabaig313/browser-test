// https://github.com/lexmount/moli. Its documentation: plain for reading, --layout for clicks at a place and for pictures,
// --resource for images. Reading is therefore measured without the two, as it advises.
import { served } from '../drivers/playwright.mjs';

const more = { act: ['--layout'], pictures: ['--layout', '--resource'], webgl: ['--layout', '--resource'], webgpu: ['--layout', '--resource'], web: ['--layout'] };
export default { title: 'Moli', needs: ['moli'], start: o => served(o, o.where('moli'), port => ['serve', ...more[o.block] ?? [], '--port', `${port}`]) };
