// As in ../browsers/blood.mjs, but with the most memory for a page that it can be given (768 to 1536 MiB). It has no setting for how long a script may
// run: after some seconds it ends one with "Script execution timed out".
import { served } from '../drivers/playwright.mjs';

export default { title: 'Blood Browser', needs: ['blood'], start: o => served(o, o.where('blood'), port => ['serve', '--cdp', `--port=${port}`, '--page-memory-mb=1536']) };
