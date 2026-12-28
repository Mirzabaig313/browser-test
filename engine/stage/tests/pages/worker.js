import { five } from './worker-part.js';
onmessage = async ({ data: { canvas } }) => {
  const g = canvas.getContext('webgl2'), small = new OffscreenCanvas(8, 8), t = small.getContext('2d');
  t.fillStyle = '#00f'; t.fillRect(0, 0, 8, 8);
  await new Promise(requestAnimationFrame);
  g.clearColor(1, 128 / 255, 0, 1); g.clear(g.COLOR_BUFFER_BIT);
  await new Promise(requestAnimationFrame);
  const picture = small.transferToImageBitmap(); postMessage({ module: five(), picture }, [picture]);
};
