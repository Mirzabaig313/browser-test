// The three tests of browserbench.org, in the versions that are on that website, as fixed commits of their public source. Nothing in them is changed.
// `ready`, `start` and `done` are run in the page. `done` gives nothing as long as the test runs, and then its own result.
const wrong = 'e => String(e && e.message || e).slice(0, 200)';

export const TESTS = {
  // Interactive websites with the usual frameworks. A part is measured in milliseconds, 10 times.
  speedometer: {
    title: 'Speedometer 3.1', repo: 'Speedometer', commit: '1386415be8fef2f6b6bbdbe1828872471c5d802a', page: 'index.html', less: true, minutes: 12, seconds: 60,
    ready: 'globalThis.benchmarkClient && document.readyState === "complete"', start: 'void benchmarkClient.start()', one: name => ({ query: '?suites=' + encodeURIComponent(name) }),
    done: `(c => c._hasResults ? { score: c.metrics.Score?.mean ?? null, parts: Object.fromEntries(Object.values(c.metrics).filter(m => !m.parent && m.children.length).map(m => [m.name, m.mean])), wrong: c.metrics.Score ? [] : ['the test broke off'] } : null)(benchmarkClient)`,
    parts: [
    'TodoMVC-JavaScript-ES5', 'TodoMVC-JavaScript-ES6-Webpack-Complex-DOM', 'TodoMVC-WebComponents', 'TodoMVC-React-Complex-DOM', 'TodoMVC-React-Redux',
    'TodoMVC-Backbone', 'TodoMVC-Angular-Complex-DOM', 'TodoMVC-Vue', 'TodoMVC-jQuery', 'TodoMVC-Preact-Complex-DOM', 'TodoMVC-Svelte-Complex-DOM',
    'TodoMVC-Lit-Complex-DOM', 'NewsSite-Next', 'NewsSite-Nuxt', 'Editor-CodeMirror', 'Editor-TipTap', 'Charts-observable-plot', 'Charts-chartjs',
    'React-Stockcharts-SVG', 'Perf-Dashboard',
    ],
  },
  // Scripts and WebAssembly alone. A part has points. The test as a whole stops at the first part that fails.
  jetstream: {
    title: 'JetStream 3.0', repo: 'JetStream', commit: '06785cf861ac44855f168cbbe829278c2802e6de', page: 'index.html', minutes: 20, seconds: 60,
    ready: 'globalThis.JetStream && JetStream.isReady', start: 'void JetStream.start().catch(() => {})', one: name => ({ query: '?test=' + encodeURIComponent(name) }),
    done: `(d => d.isDone || d.errors.length ? { score: d.isDone && !d.errors.length ? Math.exp(d.benchmarks.reduce((a, b) => a + Math.log(b.score), 0) / d.benchmarks.length) : null, parts: Object.fromEntries(d.benchmarks.filter(b => b.isDone && b.score > 0).map(b => [b.name, b.score])), wrong: d.errors.map(e => e.benchmark + ': ' + (${wrong})(e.error)) } : null)(JetStream)`,
    parts: [
    '8bitbench-wasm', 'acorn-wtb', 'ai-astar', 'Air', 'argon2-wasm', 'async-fs', 'babel-minify-wtb', 'babel-wtb', 'Babylon', 'babylon-wtb',
    'babylonjs-scene-es6', 'babylonjs-startup-es6', 'Basic', 'bigint-noble-ed25519', 'bomb-workers', 'Box2D', 'cdjs', 'chai-wtb', 'crypto',
    'Dart-flute-todomvc-wasm', 'delta-blue', 'dotnet-aot-wasm', 'dotnet-interp-wasm', 'doxbee-async', 'doxbee-promise', 'earley-boyer', 'espree-wtb',
    'esprima-next-wtb', 'first-inspector-code-load', 'FlightPlanner', 'gaussian-blur', 'gbemu', 'hash-map', 'j2cl-box2d-wasm', 'js-tokens',
    'jsdom-d3-startup', 'json-parse-inspector', 'json-stringify-inspector', 'Kotlin-compose-wasm', 'lazy-collections', 'mandreel', 'ML', 'mobx-startup',
    'multi-inspector-code-load', 'navier-stokes', 'octane-code-load', 'OfflineAssembler', 'pdfjs', 'postcss-wtb', 'prettier-wtb', 'prismjs-startup-es6',
    'proxy-mobx', 'proxy-vue', 'raytrace', 'raytrace-private-class-fields', 'raytrace-public-class-fields', 'regexp-octane', 'richards', 'richards-wasm',
    'segmentation', 'source-map-wtb', 'splay', 'sqlite3-wasm', 'stanford-crypto-aes', 'stanford-crypto-pbkdf2', 'stanford-crypto-sha256', 'Sunspider',
    'sync-fs', 'threejs', 'transformersjs-bert-wasm', 'tsf-wasm', 'typescript-lib', 'UniPoker', 'validatorjs', 'web-ssr', 'WSL', 'zlib-wasm',
    ],
  },
  // How much can be drawn at 60 pictures a second. A part has points.
  motionmark: {
    title: 'MotionMark 1.3.2', repo: 'MotionMark', commit: '0e740d50f2321d255f6176e2f57493574c735996', page: 'MotionMark/index.html', minutes: 10, seconds: 80,
    ready: 'globalThis.benchmarkController && document.getElementById("start-button") && !document.getElementById("start-button").disabled', start: 'void benchmarkController.startBenchmark()',
    one: name => ({ query: '', before: `Suites[0].tests = Suites[0].tests.filter(t => t.name === ${JSON.stringify(name)})` }),
    done: `(r => document.getElementById('results').classList.contains('selected') ? { score: r.score, parts: Object.fromEntries(Object.entries(Object.values(r.results[0].testsResults)[0]).map(([k, v]) => [k, v.score])), wrong: [] } : null)(benchmarkRunnerClient.results)`,
    parts: ['Multiply', 'Canvas Arcs', 'Leaves', 'Paths', 'Canvas Lines', 'Images', 'Design', 'Suits'],
  },
};

/** Starts the test when it is ready, and gives its result as text. The same for every browser. `limit`: after so many seconds it is stopped from outside.
 * A test whose own script throws often never says that it is over. Shortly before the limit, and not sooner, such an error becomes the reason. */
export const play = (t, before = '', limit = Infinity) => `new Promise(yes => {
  let begun = false, threw = '';
  const why = ${wrong}, late = ${Number.isFinite(limit) ? (limit - 4) * 1000 : 'Infinity'};
  addEventListener('unhandledrejection', e => { threw ||= why(e.reason) || 'an error without a text' });
  addEventListener('error', e => { if (e.message) threw ||= why(e.error ?? e.message) });
  const say = v => yes(JSON.stringify(v)), look = () => {
    try { if (!begun) { if (${t.ready}) { begun = true; ${before}; ${t.start} } } else { const v = ${t.done}; if (v) return say(v) } }
    catch (e) { return say({ score: null, parts: {}, wrong: [why(e)] }) }
    if (threw && performance.now() > late) return say({ score: null, parts: {}, wrong: ['not finished, and a script threw: ' + threw] });
    setTimeout(look, 500);
  };
  look();
})`;
