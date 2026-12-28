// Runs before a WebGL conformance test and counts what it says. Tests of the Khronos group look for this object in `parent`.
(() => {
  const r = { pass: 0, fail: 0, skip: 0, says: [] };
  Object.defineProperty(globalThis, 'parent', { configurable: true, value: { webglTestHarness: {
    reportResults(url, ok, text, skipped) { if (skipped) r.skip++; else if (ok) r.pass++; else { r.fail++; if (r.says.length < 6) r.says.push(String(text).slice(0, 160)); } },
    notifyFinished() { globalThis.done = r; },
  } } });
})();
