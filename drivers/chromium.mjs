// The switches for 3D, the same for every program that drives Chromium, so that none looks better only because of a switch.
const MAC = process.platform === 'darwin';

const GL = MAC ? ['--use-angle=metal'] : ['--enable-unsafe-swiftshader'];
// On Linux without a graphics card WebGPU needs Vulkan in software. These are the switches that agent-browser documents for it,
// and the one for software, which Playwright gives by itself and others do not.
const GPU = MAC ? ['--use-angle=metal', '--enable-unsafe-webgpu'] : ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--enable-features=Vulkan', '--use-angle=vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--disable-vulkan-surface'];
/** Everything but 3D runs with the usual settings of each program. */
export const switches = block => block === 'webgl' ? GL : block === 'webgpu' ? GPU : [];
