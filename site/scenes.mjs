// The three pages with 3D. Each turns something around the middle: the middle always has one colour and the corners another, whatever
// the moment, so a picture can be checked at any time. `scene` says what the page itself knows.
import { colours } from './data.mjs';

const part = c => c.map(v => (v / 255).toFixed(6)).join(', ');
const page = (title, script, type = '') => `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${title}</title><link rel="icon" href="data:,"><style>body{margin:0;overflow:hidden}canvas{display:block}</style></head>
<body><canvas id="view" width="1280" height="720"></canvas><script>window.scene = { frames: 0, state: 'starting' }; addEventListener('error', e => { scene.state = 'failed'; scene.why = String(e.message) }); addEventListener('unhandledrejection', e => { scene.state = 'failed'; scene.why = String(e.reason && e.reason.message || e.reason) });</script><script${type}>${script}</script></body></html>`;

/** Reads one point after each picture, so that a picture counts only when it is really finished. */
export const webgl2 = t => {
  const c = colours(t);
  return page('WebGL2', `
const gl = document.getElementById('view').getContext('webgl2', { antialias: false });
if (!gl) { scene.state = 'none'; scene.why = 'getContext("webgl2") gives nothing' } else {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  scene.by = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const program = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, \`#version 300 es
uniform float turn; const vec2 p[3] = vec2[](vec2(0., .8), vec2(-.7, -.5), vec2(.7, -.5));
void main() { float s = sin(turn), c = cos(turn); vec2 q = mat2(c, s, -s, c) * p[gl_VertexID]; gl_Position = vec4(q.x * .5625, q.y, 0., 1.); }\`], [gl.FRAGMENT_SHADER, \`#version 300 es
precision highp float; out vec4 o; void main() { o = vec4(${part(c[0])}, 1.); }\`]]) {
    const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('the program was refused: ' + gl.getProgramInfoLog(program));
  gl.useProgram(program); gl.clearColor(${part(c[1])}, 1);
  const turn = gl.getUniformLocation(program, 'turn'), point = new Uint8Array(4);
  const draw = () => {
    gl.viewport(0, 0, 1280, 720); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform1f(turn, scene.frames * .02); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(640, 360, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, point); scene.middle = [...point].slice(0, 3);
    scene.frames++; scene.state = 'drawn'; requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}`);
};

export const webgpu = t => {
  const c = colours(t);
  return page('WebGPU', `
if (!navigator.gpu) { scene.state = 'none'; scene.why = 'there is no navigator.gpu' } else {
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) { scene.state = 'none'; scene.why = 'requestAdapter() gives nothing' } else {
    const i = adapter.info ?? {};
    scene.by = [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' ') + (i.isFallbackAdapter || adapter.isFallbackAdapter ? ' (fallback adapter)' : '');
    const device = await adapter.requestDevice(), context = document.getElementById('view').getContext('webgpu'), format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'opaque' });
    const module = device.createShaderModule({ code: \`
@group(0) @binding(0) var<uniform> turn: vec4f;
@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  var p = array<vec2f, 3>(vec2f(0, .8), vec2f(-.7, -.5), vec2f(.7, -.5)); let s = sin(turn.x); let c = cos(turn.x); let q = mat2x2f(c, s, -s, c) * p[i];
  return vec4f(q.x * .5625, q.y, 0, 1); }
@fragment fn f() -> @location(0) vec4f { return vec4f(${part(c[0])}, 1); }\` });
    const make = f => device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'v' }, fragment: { module, entryPoint: 'f', targets: [{ format: f }] } });
    const pipeline = make(format), turn = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: turn } }] });
    const pass = (encoder, view, p, g) => { const r = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [${part(c[1])}, 1] }] }); r.setPipeline(p); r.setBindGroup(0, g); r.draw(3); r.end() };
    // Once beside the canvas, where the points can be read: whether it draws, apart from whether the picture arrives in the page.
    const aside = device.createTexture({ size: [64, 64], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }), own = make('rgba8unorm');
    const store = device.createBuffer({ size: 256 * 64, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), first = device.createCommandEncoder();
    pass(first, aside.createView(), own, device.createBindGroup({ layout: own.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: turn } }] }));
    first.copyTextureToBuffer({ texture: aside }, { buffer: store, bytesPerRow: 256 }, [64, 64]);
    device.queue.submit([first.finish()]);
    await store.mapAsync(GPUMapMode.READ);
    scene.middle = [...new Uint8Array(store.getMappedRange()).slice(32 * 256 + 128, 32 * 256 + 131)];
    const draw = async () => {
      device.queue.writeBuffer(turn, 0, new Float32Array([scene.frames * .02, 0, 0, 0]));
      const encoder = device.createCommandEncoder(); pass(encoder, context.getCurrentTexture().createView(), pipeline, group); device.queue.submit([encoder.finish()]);
      await device.queue.onSubmittedWorkDone();
      scene.frames++; scene.state = 'drawn'; requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }
}`, ' type="module"');
};

/** 60 knots with light and shadow around a ball: about 250,000 triangles, drawn twice because of the shadow. */
export const three = t => {
  const c = colours(t);
  return page('three.js', `
import * as THREE from '/three/three.module.js';
const canvas = document.getElementById('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }) } catch (e) { scene.state = 'none'; scene.why = String(e.message) }
if (renderer) {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  scene.by = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  renderer.setSize(1280, 720, false); renderer.shadowMap.enabled = true;
  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1280 / 720, .1, 100), colour = a => new THREE.Color().setRGB(a[0] / 255, a[1] / 255, a[2] / 255, THREE.SRGBColorSpace);
  world.background = colour([${c[1]}]); camera.position.set(0, 0, 12);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({ color: colour([${c[0]}]) }));
  const light = new THREE.DirectionalLight(0xffffff, 3); light.position.set(4, 6, 10); light.castShadow = true;
  const ring = new THREE.Group(), knot = new THREE.TorusKnotGeometry(.4, .14, 128, 16);
  for (let i = 0; i < 60; i++) {
    const m = new THREE.Mesh(knot, new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(i / 60, .7, .5), roughness: .35, metalness: .2 })), a = i / 60 * Math.PI * 2, r = 2.6 + (i % 3) * .8;
    m.position.set(Math.cos(a) * r, Math.sin(a) * r, 0); m.castShadow = m.receiveShadow = true; ring.add(m);
  }
  world.add(ball, light, new THREE.AmbientLight(0xffffff, .6), ring);
  const point = new Uint8Array(4);
  renderer.setAnimationLoop(() => {
    ring.rotation.z = scene.frames * .01; for (const m of ring.children) m.rotation.y = scene.frames * .03;
    renderer.render(world, camera);
    gl.readPixels(640, 360, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, point); scene.middle = [...point].slice(0, 3);
    scene.triangles = renderer.info.render.triangles; scene.frames++; scene.state = 'drawn';
  });
}`, ' type="module"');
};
