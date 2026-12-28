#!/usr/bin/env python3
"""known.py PROGRAM > ../js/known.js   writes down what WebGL and WebGPU say of themselves here, for pages that may not use the card yet.

PROGRAM: owl-stage. It runs with a copy of js/ whose answers from Rust are also printed.
"""
import json, os, pathlib, re, subprocess, sys, tempfile
here = pathlib.Path(__file__).resolve().parent.parent
PAGE = """<!DOCTYPE html><canvas id=a></canvas><canvas id=b></canvas><script>
for (const [id, kind] of [['a', 'webgl'], ['b', 'webgl2']]) { const g = document.getElementById(id).getContext(kind);
  const all = [...new Set(Object.values(Object.getOwnPropertyDescriptors(Object.getPrototypeOf(g))).map((d) => d.value).filter((v) => typeof v === 'number'))];
  for (const n of all) g.getParameter(n);
  for (const e of g.getSupportedExtensions()) { const x = g.getExtension(e); for (const n of Object.values(Object.getOwnPropertyDescriptors(x))) if (typeof n.value === 'number') g.getParameter(n.value); }
  for (const n of [...all, 37445, 37446]) g.getParameter(n);
  for (const n of [g.BLEND, g.CULL_FACE, g.DEPTH_TEST, g.DITHER, g.SCISSOR_TEST, g.STENCIL_TEST]) g.isEnabled(n);
  for (const s of [g.VERTEX_SHADER, g.FRAGMENT_SHADER]) for (let p = 0x8DF0; p <= 0x8DF5; p++) g.getShaderPrecisionFormat(s, p);
  if (kind === 'webgl2') for (const f of [0x8058, 0x8C43, 0x81A5, 0x81A6, 0x8CAC, 0x88F0, 0x8CAD, 0x8051, 0x8056, 0x8057, 0x8D62, 0x881A, 0x8814, 0x8D48]) try { g.getInternalformatParameter(g.RENDERBUFFER, f, g.SAMPLES); } catch {}
  g.checkFramebufferStatus(g.FRAMEBUFFER); while (g.getError()); }
navigator.gpu.requestAdapter().then(() => { document.title = 'done'; });
</script>"""
with tempfile.TemporaryDirectory() as d:
    for f in (here / "js").iterdir():
        pathlib.Path(d, f.name).write_text(f.read_text())
    w = pathlib.Path(d, "webgl.js"); s = w.read_text()
    s = s.replace("return JSON.parse(card.glAsk(this._c, what, a, b, c, d, e, text)); }", "const r = JSON.parse(card.glAsk(this._c, what, a, b, c, d, e, text)); native.log('known', JSON.stringify([this._version, what, a, b, r])); return r; }")
    s = s.replace("return this.#lost ? 0 : card.glNumber(this._c, what, a, b, 0, 0, 0);", "const r = card.glNumber(this._c, what, a, b, 0, 0, 0); native.log('known', JSON.stringify([this._version, what, a, b, r])); return r;")
    assert s.count("'known'") == 2, "webgl.js has changed"
    w.write_text(s)
    g = pathlib.Path(d, "webgpu.js"); s = g.read_text(); n = s.replace(": JSON.parse(native.adapter()); }", ": JSON.parse(native.adapter()); for (const t = JSON.stringify(a), o = { i: 0 }; o.i < t.length; o.i += 1000) native.log('adapter', '<' + t.slice(o.i, o.i + 1000) + '>'); }"); assert n != s; g.write_text(n)
    pathlib.Path(d, "page.html").write_text(PAGE)
    r = subprocess.run([sys.argv[1], "--js", d, os.path.join(d, "page.html")], capture_output=True, text=True, timeout=60)
first, second, adapter = {}, {}, ''
for l in (r.stdout + r.stderr).splitlines():
    if m := re.search(r"known\W+(\[.*\])", l):
        v, what, a, b, x = json.loads(m[1])
        if what not in ("request", "fault"): (first if v == 1 else second)[f"{what} {a} {b}"] = x
    elif m := re.search(r"adapter\W+?<(.*)>\s*$", l): adapter += m[1]  # long lines are cut
adapter = json.loads(adapter or "null")
if len(first) < 100 or len(second) < 150 or not adapter: sys.exit(f"too little: {len(first)}, {len(second)}\n{(r.stdout + r.stderr)[-2000:]}")
second = {k: v for k, v in second.items() if k not in first or first[k] != v}
print("// Written by checks/known.py from the real thing: what WebGL and WebGPU say of themselves. For closed.js.")
print("const cardFacts = " + json.dumps({"first": first, "second": second, "adapter": adapter}, separators=(",", ":")) + ";")
