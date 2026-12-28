// Before the web-platform-tests: gives their result to our program. testharness.js has a function of the name `done` too; no test here calls it.
let result; Object.defineProperty(globalThis, 'done', { get: () => result, set() {}, configurable: false });
addEventListener('load', () => { setup({ output: false }); });
addEventListener('load', () => add_completion_callback((all) => { result = { pass: all.filter((t) => t.status === 0).length, fail: all.filter((t) => t.status !== 0).length, says: all.filter((t) => t.status !== 0).slice(0, 4).map((t) => `${t.name}: ${t.message}`.slice(0, 300)) }; }));
