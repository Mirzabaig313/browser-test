// https://github.com/lightpanda-io/browser. It loads frames and style sheets only when asked to; the pages here have a frame.
import { served } from '../drivers/playwright.mjs';

export default {
  title: 'Lightpanda', needs: ['lightpanda'],
  start: o => served(o, o.where('lightpanda'), port => ['serve', '--port', `${port}`, '--load-resources', 'iframe', '--load-resources', 'stylesheet'], { LIGHTPANDA_DISABLE_TELEMETRY: 'true', LIGHTPANDA_DISABLE_CORE_DUMP: '1' }),
};
