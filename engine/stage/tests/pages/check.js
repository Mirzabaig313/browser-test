// For the pages here: `check(what, right)` and `same(what, a, b)`; `end()` gives the list to the program.
const checks = [];
globalThis.check = (what, right) => checks.push([what, right === true]);
globalThis.same = (what, a, b) => { const [x, y] = [JSON.stringify(a), JSON.stringify(b)]; checks.push([x === y ? what : `${what}: ${x}, not ${y}`, x === y]); };
globalThis.throws = (what, f, name) => { let e; try { f(); } catch (x) { e = x; } same(what, e?.name, name); };
globalThis.end = () => { globalThis.done = { checks }; };
globalThis.addEventListener('error', (e) => check(`error: ${e.message}`, false));
