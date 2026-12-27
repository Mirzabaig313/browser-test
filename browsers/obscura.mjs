// https://github.com/h4ckf0r0day/obscura. Pages of this computer need --allow-private-network. For WebGL there is a separate preview
// for Linux x64 (WebGL 1 only), which is used for the WebGL pages; it needs `bwrap`.
import { dirname, join } from 'node:path';
import { served } from '../drivers/playwright.mjs';

export default {
  title: 'Obscura', needs: ['obscura'],
  start: o => {
    const gl = o.block === 'webgl' && o.where('obscura-webgl'), at = gl && dirname(gl);
    return served(o, gl || o.where('obscura'), port => ['serve', '--port', `${port}`, '--allow-private-network'], gl ? { OBSCURA_WEBGL_ENABLE: '1', OBSCURA_WEBGL_HELPER: join(at, 'obscura-webgl-helper'), OBSCURA_WEBGL_RUNTIME_DIR: join(at, 'runtime') } : {});
  },
};
