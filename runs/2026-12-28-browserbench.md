# browserbench.org in light browsers, 28 December 2026

Speedometer 3.1, JetStream 3.0 and MotionMark 1.3.2, made by [this run](https://github.com/Mirzabaig313/browser-test/actions/runs/52295479506) on GitHub's Linux computers, one round. [How it is done, and what to know before comparing](../browserbench/README.md). The tables were written by the benchmark; only this text was added.

**Compare the percentages, not the points:** each program ran on a computer of its own, with Chromium before it on the same one. **And read them together with the number of parts that ran.** Who fails at the hard parts looks better than they are.

About single results:

- **Only two whole tests ended with a score** beside Chromium's: Lightpanda in Speedometer and MotionMark, Moli in JetStream.
- **The Owl engine is ours.** This is its state of the afternoon (commit 727b04c), without the compiler for scripts (JIT), which costs most in JetStream. It has no 2D canvas on Linux yet: **Charts-chartjs counts as finished there, but nothing was drawn, so its number means nothing**, and React-Stockcharts and Perf-Dashboard wait for ever. In MotionMark it stopped after 60 pictures because of a fault of its own, which this run found; it was repaired in the evening (commit edcf2bd). It is not measured again here.
- **Charts and drawing in programs that don't draw:** Lightpanda makes no pictures of pages (0 of 4 in the main benchmark), so its numbers for charts and for all of MotionMark are the time of the scripts alone. Obscura's very high numbers for editors and charts have not been looked into.
- **Blood Browser** ends scripts after some seconds ("Script execution timed out"), and many parts of JetStream take longer.

## Speedometer 3.1

Source at commit `1386415be8fef2f6b6bbdbe1828872471c5d802a`. Higher is better.

| Program | Score | Chromium on the same computer | Parts that ran | On these parts, Chromium = 100 % | Highest memory, MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Blood Browser | none | 22.8 | 18 of 20 | 16.2 % | 1553 |
| Lightpanda | 20.8 | 22.1 | 20 of 20 | 92 % | 1474 |
| Moli | none | 23.4 | 19 of 20 | 21.4 % | 1128 |
| Obscura | none | 23.1 | 16 of 20 | 25.6 % | 202 |
| Owl engine | none | 27.8 | 16 of 20 | 23.3 % | 286 |

Why there is no score of the whole test: Blood Browser: not finished after 720 s; Moli: not finished after 720 s; Obscura: not finished after 720 s; Owl engine: not finished after 720 s.

<details><summary>Every part, in percent of Chromium</summary>

| Part | Blood Browser | Lightpanda | Moli | Obscura | Owl engine |
| --- | ---: | ---: | ---: | ---: | ---: |
| TodoMVC-JavaScript-ES5 | 22.4 % | 52.2 % | 2.75 % | 13.7 % | 10.2 % |
| TodoMVC-JavaScript-ES6-Webpack-Complex-DOM | 7.05 % | 43.2 % | 8.7 % | 4.56 % | 7.88 % |
| TodoMVC-WebComponents | 19.5 % | 90.4 % | 8.8 % | too slow | broke off |
| TodoMVC-React-Complex-DOM | 17.6 % | 99.1 % | 22.2 % | 0.9 % | 22 % |
| TodoMVC-React-Redux | 16.2 % | 92.4 % | 31.5 % | 5.6 % | 20.2 % |
| TodoMVC-Backbone | 24.6 % | 77.8 % | 22.8 % | 28.3 % | 20.5 % |
| TodoMVC-Angular-Complex-DOM | 15.5 % | 93.4 % | 22.1 % | too slow | 17 % |
| TodoMVC-Vue | 3.98 % | 92.5 % | 25.3 % | 39 % | 21.9 % |
| TodoMVC-jQuery | too slow | 37.7 % | 7.98 % | 16 % | 4.78 % |
| TodoMVC-Preact-Complex-DOM | too slow | 103 % | 15.7 % | 3.54 % | 22.5 % |
| TodoMVC-Svelte-Complex-DOM | 4.34 % | 85.8 % | 11.3 % | 2.61 % | 20.4 % |
| TodoMVC-Lit-Complex-DOM | 7.91 % | 88.4 % | 13 % | too slow | wrong |
| NewsSite-Next | 32.1 % | 131 % | 24.6 % | 2.84 % | 35.3 % |
| NewsSite-Nuxt | 24.1 % | 123 % | 19.9 % | too slow | 27.9 % |
| Editor-CodeMirror | 31.7 % | 131 % | 87 % | 450 % | 44.4 % |
| Editor-TipTap | 39 % | 115 % | 78.9 % | 1353 % | 31.9 % |
| Charts-observable-plot | 26.1 % | 115 % | 23.9 % | 994 % | 31.9 % |
| Charts-chartjs | 23.7 % | 124 % | 207 % | 1371 % | 281 % |
| React-Stockcharts-SVG | 21.4 % | 101 % | too slow | 52 % | too slow |
| Perf-Dashboard | 10.4 % | 147 % | 31.6 % | 5.46 % | too slow |

</details>

<details><summary>What went wrong</summary>

- Blood Browser, TodoMVC-jQuery: too slow, not finished after 60 s
- Blood Browser, TodoMVC-Preact-Complex-DOM: too slow, not finished after 60 s
- Moli, React-Stockcharts-SVG: too slow, not finished after 60 s
- Obscura, TodoMVC-WebComponents: too slow, not finished after 60 s
- Obscura, TodoMVC-Angular-Complex-DOM: too slow, not finished after 60 s
- Obscura, TodoMVC-Lit-Complex-DOM: too slow, not finished after 60 s
- Obscura, NewsSite-Nuxt: too slow, not finished after 60 s
- Owl engine, TodoMVC-WebComponents: broke off, no result: 
- Owl engine, TodoMVC-Lit-Complex-DOM: wrong, the test broke off
- Owl engine, React-Stockcharts-SVG: too slow, not finished after 60 s
- Owl engine, Perf-Dashboard: too slow, not finished after 60 s

</details>

## JetStream 3.0

Source at commit `06785cf861ac44855f168cbbe829278c2802e6de`. Higher is better.

| Program | Score | Chromium on the same computer | Parts that ran | On these parts, Chromium = 100 % | Highest memory, MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Blood Browser | none | 227 | 10 of 77 | 27.7 % | 1581 |
| Lightpanda | none | 265 | 75 of 77 | 81.4 % | 1651 |
| Moli | 168 | 204 | 77 of 77 | 82.2 % | 786 |
| Obscura | none | 267 | 0 of 77 | – | 783 |
| Owl engine | none | 194 | 62 of 77 | 13.4 % | 1328 |

Why there is no score of the whole test: Blood Browser: not finished after 1200 s; Lightpanda: not finished after 1200 s; Obscura: not finished after 1200 s; Owl engine: not finished after 1200 s.

<details><summary>Every part, in percent of Chromium</summary>

| Part | Blood Browser | Lightpanda | Moli | Obscura | Owl engine |
| --- | ---: | ---: | ---: | ---: | ---: |
| 8bitbench-wasm | wrong | 90.5 % | 88.4 % | wrong | too slow |
| acorn-wtb | wrong | 88.8 % | 84 % | wrong | 9.39 % |
| ai-astar | wrong | 103 % | 80.9 % | too slow | 15.2 % |
| Air | wrong | 97.6 % | 77.8 % | too slow | 16.2 % |
| argon2-wasm | wrong | 98 % | 91.7 % | too slow | too slow |
| async-fs | wrong | 84.9 % | 90.5 % | wrong | 14.7 % |
| babel-minify-wtb | wrong | 97.2 % | 79.4 % | wrong | 19.3 % |
| babel-wtb | 15.2 % | 79.3 % | 87.6 % | wrong | 20.6 % |
| Babylon | wrong | 83.5 % | 92.4 % | wrong | 13.9 % |
| babylon-wtb | wrong | 81 % | 92.1 % | wrong | 9.76 % |
| babylonjs-scene-es6 | 19.4 % | 63.5 % | 73.5 % | wrong | 27.9 % |
| babylonjs-startup-es6 | 102 % | 74.6 % | 59.7 % | wrong | 85.9 % |
| Basic | wrong | 79.9 % | 138 % | too slow | 9.15 % |
| bigint-noble-ed25519 | wrong | 91.1 % | 80.5 % | wrong | 22 % |
| bomb-workers | wrong | too slow | 106 % | wrong | too slow |
| Box2D | wrong | 82.1 % | 83 % | too slow | 15.7 % |
| cdjs | wrong | 78.7 % | 85.9 % | too slow | 10.2 % |
| chai-wtb | 13.8 % | 84.3 % | 64.2 % | wrong | 23.2 % |
| crypto | wrong | 95.8 % | 98.1 % | too slow | 8.46 % |
| Dart-flute-todomvc-wasm | wrong | 101 % | 89 % | wrong | too slow |
| delta-blue | wrong | 82.6 % | 93.7 % | too slow | 4.4 % |
| dotnet-aot-wasm | wrong | 73.7 % | 83.6 % | wrong | too slow |
| dotnet-interp-wasm | wrong | 68.5 % | 74.6 % | wrong | too slow |
| doxbee-async | wrong | 55.8 % | 85.7 % | wrong | 11.1 % |
| doxbee-promise | wrong | 47.1 % | 78.1 % | wrong | 16.5 % |
| earley-boyer | wrong | 64.8 % | 114 % | too slow | 8.69 % |
| espree-wtb | wrong | 82.7 % | 81.6 % | wrong | 7.61 % |
| esprima-next-wtb | wrong | 83.5 % | 58.9 % | wrong | 9.9 % |
| first-inspector-code-load | too slow | 100 % | 83.7 % | wrong | 130 % |
| FlightPlanner | wrong | 113 % | 67.3 % | too slow | too slow |
| gaussian-blur | wrong | 113 % | 123 % | too slow | 6.03 % |
| gbemu | wrong | 97.3 % | 98.5 % | too slow | 12.4 % |
| hash-map | wrong | 75.8 % | 74.1 % | too slow | 4.17 % |
| j2cl-box2d-wasm | wrong | 89 % | 73.6 % | wrong | 3.1 % |
| js-tokens | wrong | 138 % | 52.2 % | too slow | 22.5 % |
| jsdom-d3-startup | wrong | 46.7 % | 50.5 % | wrong | 28.2 % |
| json-parse-inspector | 15.9 % | 54.9 % | 63.7 % | too slow | too slow |
| json-stringify-inspector | 31.5 % | 133 % | 96.3 % | too slow | too slow |
| Kotlin-compose-wasm | wrong | 78.4 % | 84.2 % | wrong | too slow |
| lazy-collections | wrong | 79 % | 75.9 % | too slow | 11 % |
| mandreel | wrong | 89 % | 84.8 % | too slow | too slow |
| ML | wrong | 83.3 % | 87.5 % | too slow | 5.82 % |
| mobx-startup | wrong | 66.9 % | 75.1 % | wrong | 18.8 % |
| multi-inspector-code-load | too slow | 88.8 % | 87.9 % | wrong | 127 % |
| navier-stokes | wrong | 91.6 % | 87.9 % | too slow | 10.3 % |
| octane-code-load | 91.6 % | 46.9 % | 48.1 % | too slow | 76.5 % |
| OfflineAssembler | wrong | 71.2 % | 106 % | too slow | 21.5 % |
| pdfjs | wrong | 94.8 % | 87.1 % | too slow | 19.4 % |
| postcss-wtb | wrong | 76.9 % | 88.5 % | wrong | 19.8 % |
| prettier-wtb | wrong | 86.3 % | 89.6 % | wrong | 16.2 % |
| prismjs-startup-es6 | 28 % | 66.7 % | 72.4 % | wrong | 59.6 % |
| proxy-mobx | wrong | 108 % | 77.4 % | wrong | 20.1 % |
| proxy-vue | 15 % | 65.7 % | 78.1 % | wrong | 24.6 % |
| raytrace | wrong | 80.1 % | 116 % | too slow | 4.56 % |
| raytrace-private-class-fields | wrong | 81.1 % | 102 % | too slow | 2.3 % |
| raytrace-public-class-fields | wrong | 76.5 % | 78.4 % | too slow | 3.95 % |
| regexp-octane | wrong | 73.1 % | 87.9 % | too slow | 17.9 % |
| richards | wrong | 101 % | 88.8 % | too slow | 5.56 % |
| richards-wasm | wrong | 73.6 % | 68.3 % | wrong | 3.91 % |
| segmentation | wrong | too slow | 94.4 % | wrong | too slow |
| source-map-wtb | wrong | 83 % | 102 % | wrong | 13.4 % |
| splay | wrong | 182 % | 135 % | too slow | 28.5 % |
| sqlite3-wasm | wrong | 81.2 % | 74.3 % | wrong | too slow |
| stanford-crypto-aes | wrong | 87 % | 104 % | too slow | 8.3 % |
| stanford-crypto-pbkdf2 | wrong | 57.1 % | 60.6 % | too slow | 5.72 % |
| stanford-crypto-sha256 | wrong | 51.3 % | 58.2 % | too slow | 4.51 % |
| Sunspider | wrong | 88.3 % | 90.4 % | too slow | too slow |
| sync-fs | wrong | 80.8 % | 62.6 % | too slow | 7.56 % |
| threejs | wrong | 89.4 % | 90.8 % | too slow | 11.4 % |
| transformersjs-bert-wasm | too slow | 98.6 % | 72.5 % | wrong | too slow |
| tsf-wasm | wrong | 96.6 % | 90.4 % | wrong | 4.26 % |
| typescript-lib | wrong | 76.6 % | 87.5 % | wrong | 18.3 % |
| UniPoker | wrong | 92.1 % | 99.8 % | too slow | 6.94 % |
| validatorjs | wrong | 73.2 % | 67.9 % | too slow | 29.3 % |
| web-ssr | 33.4 % | 37.4 % | 43.1 % | wrong | 49 % |
| WSL | wrong | 63.5 % | 79.7 % | too slow | 15.4 % |
| zlib-wasm | wrong | 99.1 % | 92.3 % | wrong | 9.74 % |

</details>

<details><summary>What went wrong</summary>

- Blood Browser, 8bitbench-wasm: wrong, 8bitbench-wasm: Uncaught RangeError: Script execution timed out
- Blood Browser, acorn-wtb: wrong, acorn-wtb: Uncaught RangeError: Script execution timed out
- Blood Browser, ai-astar: wrong, ai-astar: Uncaught RangeError: Script execution timed out
- Blood Browser, Air: wrong, Air: Uncaught RangeError: Script execution timed out
- Blood Browser, argon2-wasm: wrong, argon2-wasm: Uncaught RangeError: Script execution timed out
- Blood Browser, async-fs: wrong, async-fs: Uncaught RangeError: Script execution timed out
- Blood Browser, babel-minify-wtb: wrong, babel-minify-wtb: Uncaught RangeError: Script execution timed out
- Blood Browser, Babylon: wrong, Babylon: Uncaught RangeError: Script execution timed out
- Blood Browser, babylon-wtb: wrong, babylon-wtb: Uncaught RangeError: Script execution timed out
- Blood Browser, Basic: wrong, Basic: Uncaught RangeError: Script execution timed out
- Blood Browser, bigint-noble-ed25519: wrong, bigint-noble-ed25519: Uncaught RangeError: Script execution timed out
- Blood Browser, bomb-workers: wrong, bomb-workers: QuotaExceededError: Too many workers
- Blood Browser, Box2D: wrong, Box2D: Uncaught RangeError: Script execution timed out
- Blood Browser, cdjs: wrong, cdjs: Uncaught RangeError: Script execution timed out
- Blood Browser, crypto: wrong, crypto: Uncaught RangeError: Script execution timed out
- Blood Browser, Dart-flute-todomvc-wasm: wrong, Dart-flute-todomvc-wasm: CompileError: Invalid or unsupported WebAssembly module
- Blood Browser, delta-blue: wrong, delta-blue: Uncaught RangeError: Script execution timed out
- Blood Browser, dotnet-aot-wasm: wrong, dotnet-aot-wasm: Error: Assert failed: This browser/engine doesn't support WASM exception handling. Please use a modern version. See also https://aka.ms/dotnet-wasm-features
- Blood Browser, dotnet-interp-wasm: wrong, dotnet-interp-wasm: Error: Assert failed: This browser/engine doesn't support WASM exception handling. Please use a modern version. See also https://aka.ms/dotnet-wasm-features
- Blood Browser, doxbee-async: wrong, doxbee-async: Uncaught RangeError: Script execution timed out
- Blood Browser, doxbee-promise: wrong, doxbee-promise: Uncaught RangeError: Script execution timed out
- Blood Browser, earley-boyer: wrong, earley-boyer: Uncaught RangeError: Script execution timed out
- Blood Browser, espree-wtb: wrong, espree-wtb: Uncaught RangeError: Script execution timed out
- Blood Browser, esprima-next-wtb: wrong, esprima-next-wtb: Uncaught RangeError: Script execution timed out
- Blood Browser, first-inspector-code-load: too slow, not finished after 60 s
- Blood Browser, FlightPlanner: wrong, FlightPlanner: Uncaught RangeError: Script execution timed out
- Blood Browser, gaussian-blur: wrong, gaussian-blur: Uncaught RangeError: Script execution timed out
- Blood Browser, gbemu: wrong, gbemu: Uncaught RangeError: Script execution timed out
- Blood Browser, hash-map: wrong, hash-map: Uncaught RangeError: Script execution timed out
- Blood Browser, j2cl-box2d-wasm: wrong, j2cl-box2d-wasm: CompileError: Invalid or unsupported WebAssembly module
- Blood Browser, js-tokens: wrong, js-tokens: Uncaught RangeError: Script execution timed out
- Blood Browser, jsdom-d3-startup: wrong, jsdom-d3-startup: Uncaught RangeError: Script execution timed out
- Blood Browser, Kotlin-compose-wasm: wrong, Kotlin-compose-wasm: RuntimeError: Aborted(CompileError: Invalid or unsupported WebAssembly module). Build with -sASSERTIONS for more info.
- Blood Browser, lazy-collections: wrong, lazy-collections: Uncaught RangeError: Script execution timed out
- Blood Browser, mandreel: wrong, mandreel: Uncaught RangeError: Script execution timed out
- Blood Browser, ML: wrong, ML: Uncaught RangeError: Script execution timed out
- Blood Browser, mobx-startup: wrong, mobx-startup: Uncaught RangeError: Script execution timed out
- Blood Browser, multi-inspector-code-load: too slow, not finished after 60 s
- Blood Browser, navier-stokes: wrong, navier-stokes: Uncaught RangeError: Script execution timed out
- Blood Browser, OfflineAssembler: wrong, OfflineAssembler: Uncaught RangeError: Script execution timed out
- Blood Browser, pdfjs: wrong, pdfjs: Uncaught RangeError: Script execution timed out
- Blood Browser, postcss-wtb: wrong, postcss-wtb: Uncaught RangeError: Script execution timed out
- Blood Browser, prettier-wtb: wrong, prettier-wtb: Uncaught RangeError: Script execution timed out
- Blood Browser, proxy-mobx: wrong, proxy-mobx: Uncaught RangeError: Script execution timed out
- Blood Browser, raytrace: wrong, raytrace: Uncaught RangeError: Script execution timed out
- Blood Browser, raytrace-private-class-fields: wrong, raytrace-private-class-fields: Uncaught RangeError: Script execution timed out
- Blood Browser, raytrace-public-class-fields: wrong, raytrace-public-class-fields: Uncaught RangeError: Script execution timed out
- Blood Browser, regexp-octane: wrong, regexp-octane: Uncaught RangeError: Script execution timed out
- Blood Browser, richards: wrong, richards: Uncaught RangeError: Script execution timed out
- Blood Browser, richards-wasm: wrong, richards-wasm: Uncaught RangeError: Script execution timed out
- Blood Browser, segmentation: wrong, segmentation: QuotaExceededError: Too many workers
- Blood Browser, source-map-wtb: wrong, source-map-wtb: Uncaught RangeError: Script execution timed out
- Blood Browser, splay: wrong, splay: Uncaught RangeError: Script execution timed out
- Blood Browser, sqlite3-wasm: wrong, sqlite3-wasm: Uncaught RangeError: Script execution timed out
- Blood Browser, stanford-crypto-aes: wrong, stanford-crypto-aes: Uncaught RangeError: Script execution timed out
- Blood Browser, stanford-crypto-pbkdf2: wrong, stanford-crypto-pbkdf2: Uncaught RangeError: Script execution timed out
- Blood Browser, stanford-crypto-sha256: wrong, stanford-crypto-sha256: Uncaught RangeError: Script execution timed out
- Blood Browser, Sunspider: wrong, Sunspider: Uncaught RangeError: Script execution timed out
- Blood Browser, sync-fs: wrong, sync-fs: Uncaught RangeError: Script execution timed out
- Blood Browser, threejs: wrong, threejs: Uncaught RangeError: Script execution timed out
- Blood Browser, transformersjs-bert-wasm: too slow, not finished after 60 s
- Blood Browser, tsf-wasm: wrong, tsf-wasm: Uncaught RangeError: Script execution timed out
- Blood Browser, typescript-lib: wrong, typescript-lib: Uncaught RangeError: Script execution timed out
- Blood Browser, UniPoker: wrong, UniPoker: Uncaught RangeError: Script execution timed out
- Blood Browser, validatorjs: wrong, validatorjs: Uncaught RangeError: Script execution timed out
- Blood Browser, WSL: wrong, WSL: Uncaught RangeError: Script execution timed out
- Blood Browser, zlib-wasm: wrong, zlib-wasm: Uncaught RangeError: Script execution timed out
- Lightpanda, bomb-workers: too slow, not finished after 60 s
- Lightpanda, segmentation: too slow, not finished after 60 s
- Obscura, 8bitbench-wasm: wrong, 8bitbench-wasm: ReferenceError: Benchmark is not defined
- Obscura, acorn-wtb: wrong, acorn-wtb: ReferenceError: Benchmark is not defined
- Obscura, ai-astar: too slow, not finished after 60 s
- Obscura, Air: too slow, not finished after 60 s
- Obscura, argon2-wasm: too slow, not finished after 60 s
- Obscura, async-fs: wrong, async-fs: ReferenceError: Benchmark is not defined
- Obscura, babel-minify-wtb: wrong, babel-minify-wtb: ReferenceError: Benchmark is not defined
- Obscura, babel-wtb: wrong, babel-wtb: ReferenceError: Benchmark is not defined
- Obscura, Babylon: wrong, Babylon: ReferenceError: Benchmark is not defined
- Obscura, babylon-wtb: wrong, babylon-wtb: ReferenceError: Benchmark is not defined
- Obscura, babylonjs-scene-es6: wrong, babylonjs-scene-es6: ReferenceError: Benchmark is not defined
- Obscura, babylonjs-startup-es6: wrong, babylonjs-startup-es6: ReferenceError: Benchmark is not defined
- Obscura, Basic: too slow, not finished after 60 s
- Obscura, bigint-noble-ed25519: wrong, bigint-noble-ed25519: ReferenceError: Benchmark is not defined
- Obscura, bomb-workers: wrong, bomb-workers: ReferenceError: Benchmark is not defined
- Obscura, Box2D: too slow, not finished after 60 s
- Obscura, cdjs: too slow, not finished after 60 s
- Obscura, chai-wtb: wrong, chai-wtb: ReferenceError: Benchmark is not defined
- Obscura, crypto: too slow, not finished after 60 s
- Obscura, Dart-flute-todomvc-wasm: wrong, Dart-flute-todomvc-wasm: ReferenceError: Benchmark is not defined
- Obscura, delta-blue: too slow, not finished after 60 s
- Obscura, dotnet-aot-wasm: wrong, dotnet-aot-wasm: ReferenceError: Benchmark is not defined
- Obscura, dotnet-interp-wasm: wrong, dotnet-interp-wasm: ReferenceError: Benchmark is not defined
- Obscura, doxbee-async: wrong, doxbee-async: ReferenceError: Benchmark is not defined
- Obscura, doxbee-promise: wrong, doxbee-promise: ReferenceError: Benchmark is not defined
- Obscura, earley-boyer: too slow, not finished after 60 s
- Obscura, espree-wtb: wrong, espree-wtb: ReferenceError: Benchmark is not defined
- Obscura, esprima-next-wtb: wrong, esprima-next-wtb: ReferenceError: Benchmark is not defined
- Obscura, first-inspector-code-load: wrong, first-inspector-code-load: ReferenceError: Benchmark is not defined
- Obscura, FlightPlanner: too slow, not finished after 60 s
- Obscura, gaussian-blur: too slow, not finished after 60 s
- Obscura, gbemu: too slow, not finished after 60 s
- Obscura, hash-map: too slow, not finished after 60 s
- Obscura, j2cl-box2d-wasm: wrong, j2cl-box2d-wasm: ReferenceError: Benchmark is not defined
- Obscura, js-tokens: too slow, not finished after 60 s
- Obscura, jsdom-d3-startup: wrong, jsdom-d3-startup: ReferenceError: Benchmark is not defined
- Obscura, json-parse-inspector: too slow, not finished after 60 s
- Obscura, json-stringify-inspector: too slow, not finished after 60 s
- Obscura, Kotlin-compose-wasm: wrong, Kotlin-compose-wasm: ReferenceError: Benchmark is not defined
- Obscura, lazy-collections: too slow, not finished after 60 s
- Obscura, mandreel: too slow, not finished after 60 s
- Obscura, ML: too slow, not finished after 60 s
- Obscura, mobx-startup: wrong, mobx-startup: ReferenceError: Benchmark is not defined
- Obscura, multi-inspector-code-load: wrong, multi-inspector-code-load: ReferenceError: Benchmark is not defined
- Obscura, navier-stokes: too slow, not finished after 60 s
- Obscura, octane-code-load: too slow, not finished after 60 s
- Obscura, OfflineAssembler: too slow, not finished after 60 s
- Obscura, pdfjs: too slow, not finished after 60 s
- Obscura, postcss-wtb: wrong, postcss-wtb: ReferenceError: Benchmark is not defined
- Obscura, prettier-wtb: wrong, prettier-wtb: ReferenceError: Benchmark is not defined
- Obscura, prismjs-startup-es6: wrong, prismjs-startup-es6: ReferenceError: Benchmark is not defined
- Obscura, proxy-mobx: wrong, proxy-mobx: ReferenceError: Benchmark is not defined
- Obscura, proxy-vue: wrong, proxy-vue: ReferenceError: Benchmark is not defined
- Obscura, raytrace: too slow, not finished after 60 s
- Obscura, raytrace-private-class-fields: too slow, not finished after 60 s
- Obscura, raytrace-public-class-fields: too slow, not finished after 60 s
- Obscura, regexp-octane: too slow, not finished after 60 s
- Obscura, richards: too slow, not finished after 60 s
- Obscura, richards-wasm: wrong, richards-wasm: ReferenceError: Benchmark is not defined
- Obscura, segmentation: wrong, segmentation: ReferenceError: Benchmark is not defined
- Obscura, source-map-wtb: wrong, source-map-wtb: ReferenceError: Benchmark is not defined
- Obscura, splay: too slow, not finished after 60 s
- Obscura, sqlite3-wasm: wrong, sqlite3-wasm: ReferenceError: Benchmark is not defined
- Obscura, stanford-crypto-aes: too slow, not finished after 60 s
- Obscura, stanford-crypto-pbkdf2: too slow, not finished after 60 s
- Obscura, stanford-crypto-sha256: too slow, not finished after 60 s
- Obscura, Sunspider: too slow, not finished after 60 s
- Obscura, sync-fs: too slow, not finished after 60 s
- Obscura, threejs: too slow, not finished after 60 s
- Obscura, transformersjs-bert-wasm: wrong, transformersjs-bert-wasm: ReferenceError: Benchmark is not defined
- Obscura, tsf-wasm: wrong, tsf-wasm: ReferenceError: Benchmark is not defined
- Obscura, typescript-lib: wrong, typescript-lib: ReferenceError: Benchmark is not defined
- Obscura, UniPoker: too slow, not finished after 60 s
- Obscura, validatorjs: too slow, not finished after 60 s
- Obscura, web-ssr: wrong, web-ssr: ReferenceError: Benchmark is not defined
- Obscura, WSL: too slow, not finished after 60 s
- Obscura, zlib-wasm: wrong, zlib-wasm: ReferenceError: Benchmark is not defined
- Owl engine, 8bitbench-wasm: too slow, not finished after 60 s
- Owl engine, argon2-wasm: too slow, not finished after 60 s
- Owl engine, bomb-workers: too slow, not finished after 60 s
- Owl engine, Dart-flute-todomvc-wasm: too slow, not finished after 60 s
- Owl engine, dotnet-aot-wasm: too slow, not finished after 60 s
- Owl engine, dotnet-interp-wasm: too slow, not finished after 60 s
- Owl engine, FlightPlanner: too slow, not finished after 60 s
- Owl engine, json-parse-inspector: too slow, not finished after 60 s
- Owl engine, json-stringify-inspector: too slow, not finished after 60 s
- Owl engine, Kotlin-compose-wasm: too slow, not finished after 60 s
- Owl engine, mandreel: too slow, not finished after 60 s
- Owl engine, segmentation: too slow, not finished after 60 s
- Owl engine, sqlite3-wasm: too slow, not finished after 60 s
- Owl engine, Sunspider: too slow, not finished after 60 s
- Owl engine, transformersjs-bert-wasm: too slow, not finished after 60 s

</details>

## MotionMark 1.3.2

Source at commit `0e740d50f2321d255f6176e2f57493574c735996`. Higher is better.

| Program | Score | Chromium on the same computer | Parts that ran | On these parts, Chromium = 100 % | Highest memory, MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Blood Browser | none | 1088 | 0 of 8 | – | 888 |
| Lightpanda | 1185 | 1325 | 8 of 8 | 89.4 % | 4957 |
| Moli | none | 1754 | 8 of 8 | 23.1 % | 213 |
| Obscura | none | 1041 | 7 of 8 | 0.12 % | 231 |
| Owl engine | none | 1031 | 0 of 8 | – | 52 |

Why there is no score of the whole test: Blood Browser: not finished after 600 s; Moli: not finished after 600 s; Obscura: not finished after 600 s; Owl engine: not finished after 600 s.

<details><summary>Every part, in percent of Chromium</summary>

| Part | Blood Browser | Lightpanda | Moli | Obscura | Owl engine |
| --- | ---: | ---: | ---: | ---: | ---: |
| Multiply | too slow | 17.2 % | 9.1 % | 0.05 % | too slow |
| Canvas Arcs | too slow | 557 % | 17.6 % | 0.11 % | too slow |
| Leaves | too slow | 67.6 % | 20.2 % | 0.1 % | too slow |
| Paths | too slow | 273 % | 34 % | 0.21 % | too slow |
| Canvas Lines | too slow | 78.1 % | 15.2 % | 0.02 % | too slow |
| Images | too slow | 3.87 % | 5.31 % | 0.29 % | too slow |
| Design | too slow | 271 % | 79.4 % | 0.4 % | too slow |
| Suits | too slow | 283 % | 115 % | too slow | too slow |

</details>

<details><summary>What went wrong</summary>

- Blood Browser, Multiply: too slow, not finished after 80 s
- Blood Browser, Canvas Arcs: too slow, not finished after 80 s
- Blood Browser, Leaves: too slow, not finished after 80 s
- Blood Browser, Paths: too slow, not finished after 80 s
- Blood Browser, Canvas Lines: too slow, not finished after 80 s
- Blood Browser, Images: too slow, not finished after 80 s
- Blood Browser, Design: too slow, not finished after 80 s
- Blood Browser, Suits: too slow, not finished after 80 s
- Obscura, Suits: too slow, not finished after 80 s
- Owl engine, Multiply: too slow, not finished after 80 s
- Owl engine, Canvas Arcs: too slow, not finished after 80 s
- Owl engine, Leaves: too slow, not finished after 80 s
- Owl engine, Paths: too slow, not finished after 80 s
- Owl engine, Canvas Lines: too slow, not finished after 80 s
- Owl engine, Images: too slow, not finished after 80 s
- Owl engine, Design: too slow, not finished after 80 s
- Owl engine, Suits: too slow, not finished after 80 s

</details>

