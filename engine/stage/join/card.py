#!/usr/bin/env python3
"""card.py DIR   3D through the keeper, with the card in a process of its own (stage/program/card.rs).

DIR has owl-keeper, owl-world and owl-card. It needs a driver for Vulkan, one that works in software is enough. When it starts and ends, what a page
sees when that process dies or hangs, and that nothing is left behind. It ends with 1 when something is BAD."""
import ctypes, http.server, json, os, re, signal, subprocess, sys, tempfile, threading, time

K, HERE = os.path.abspath(sys.argv[1]), os.path.dirname(os.path.abspath(__file__))
MAC = sys.platform == "darwin"
KEEPER = [K + "/owl-keeper", *(["--card-beside"] if MAC else [])]
GL = re.search(r"<script>(.*)</script>", open(HERE + "/gl.html").read(), re.S)[1].replace("document.title = 'gl ' + [...b]", "document.body.append('GL ' + [...b])")
GPU = open(HERE + "/gpu.html").read().replace("document.title = 'gpu ' + format", "document.body.append('GPU ' + format)")
SAY = "const say = (t) => { const p = document.createElement('p'); p.textContent = t; document.body.append(p); };"
# So many pieces of 8 MB in the page, and so many on the card, a few at a time.
BOTH = """<body><p>page</p><script type=module>const d = await (await navigator.gpu.requestAdapter()).requestDevice(), here = [], there = [], b = new Uint8Array(8e6).fill(7);
  const go = () => { for (let i = 0; i < 4; i++) { if (here.length < %d) here.push(new Uint8Array(8e6).fill(7));
      if (there.length < %d) { const x = d.createBuffer({ size: 8e6, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(x, 0, b); there.push(x); } }
    if (here.length < %d || there.length < %d) setTimeout(go, 20); else d.queue.onSubmittedWorkDone().then(() => document.body.append('all is there')); }; go();</script>"""
P = {
    # One thing that is larger than all that a page may have on the card: an error, and nothing is taken.
    "/one": """<body><script type=module>const a = await navigator.gpu.requestAdapter(), most = a.limits.maxBufferSize, d = await a.requestDevice({ requiredLimits: { maxBufferSize: most } }), say = (t) => document.body.append(t + '; ');
  const one = async (f) => { d.pushErrorScope('out-of-memory'); d.pushErrorScope('validation'); f(); const v = await d.popErrorScope(), m = await d.popErrorScope(); return (v ?? m)?.constructor.name; };
  say('at most ' + (most <= 512 * 1048576)); say('buffer ' + await one(() => d.createBuffer({ size: most + 4, usage: 8 }))); say('texture ' + await one(() => d.createTexture({ size: [8192, 8192], format: 'rgba32float', usage: 4 })));
  say('small ' + await one(() => d.createBuffer({ size: 1e6, usage: 8 }))); say('all is there');</script>""",
    # Many in one task, without a pause in which the page could look.
    "/task": """<body><script type=module>const d = await (await navigator.gpu.requestAdapter()).requestDevice(), b = new Uint8Array(8e6).fill(7), there = []; d.onuncapturederror = () => {};
  for (let i = 0; i < 200; i++) { const x = d.createBuffer({ size: 8e6, usage: 8 }); d.queue.writeBuffer(x, 0, b); there.push(x); } await d.queue.onSubmittedWorkDone(); document.body.append('all is there');</script>""",
    "/much": BOTH % (40, 48, 40, 48), "/less": BOTH % (16, 16, 16, 16),
    "/none": "<body><p>nothing to draw</p><canvas id=c></canvas>",
    # Asks, but draws nothing that needs the card.
    "/flat": f"<body><script>{SAY} say('2d ' + document.createElement('canvas').getContext('2d'));</script>",
    "/gl": f"<body><canvas id=c width=200 height=120></canvas><script>{GL}</script>",
    "/gpu": GPU,
    "/late": f"<body><canvas id=c width=200 height=120></canvas><button onclick=go()>View</button><script>{SAY} let n = 0; say('loaded'); function go() {{ {GL} }}</script>",
    # What was wrong with a call that nobody waited for still reaches the page.
    "/wrong": f"""<body><script type=module>{SAY}
      const d = await (await navigator.gpu.requestAdapter()).requestDevice(); d.pushErrorScope('validation');
      const b = d.createBuffer({{ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }}); d.queue.writeBuffer(b, 0, new Uint8Array(32));
      const e = await d.popErrorScope(); say('scope ' + (e?.constructor.name ?? 'nothing'));
      const u = d.createBuffer({{ size: 16, usage: GPUBufferUsage.UNIFORM }}), l = d.createBindGroupLayout({{ entries: [{{ binding: 0, visibility: 1, buffer: {{}} }}] }});
      d.pushErrorScope('validation'); d.createBindGroup({{ layout: l, entries: [{{ binding: 0, resource: {{ buffer: u, offset: 3 }} }}] }}); const f = await d.popErrorScope();
      d.pushErrorScope('validation'); let h, k; try {{ d.createBindGroup({{ layout: l, entries: [{{ binding: 0, resource: {{ buffer: u, size: -5 }} }}] }}); }} catch (e) {{ k = e; }} h = await d.popErrorScope() ?? k; say('groups ' + (f?.constructor.name) + ' ' + (h?.constructor.name));
      const m = d.createShaderModule({{ code: '@fragment fn f() -> @location(0) vec4f {{ let a = mix( 0.05, 0.16, 0.0 ); const b = smoothstep(0, 2, 1.0); return vec4f(a, b, 0, 1); }}' }}); say('plain numbers ' + (await m.getCompilationInfo()).messages.length);
      d.queue.writeBuffer(b, 0, new Uint8Array([1, 2, 3, 4])); await b.mapAsync(GPUMapMode.READ); say('read ' + new Uint8Array(b.getMappedRange()).slice(0, 4)); </script>""",
    # A function that gets a storage texture, called from another one: naga does not write to it there, see direct in ../src/shade.rs.
    "/into": f"""<body><script type=module>{SAY}
      const d = await (await navigator.gpu.requestAdapter()).requestDevice(), use = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC;
      const [a, b] = [0, 1].map(() => d.createTexture({{ size: [2, 1], format: 'r32uint', usage: use }}));
      const p = d.createComputePipeline({{ layout: 'auto', compute: {{ module: d.createShaderModule({{ code: `@group(0) @binding(0) var a: texture_storage_2d<r32uint, write>; @group(0) @binding(1) var b: texture_storage_2d<r32uint, write>;
        fn put(n: u32, t: texture_storage_2d<r32uint, write>, x: u32) -> u32 {{ textureStore(t, vec2u(x, 0), vec4u(n)); return n + 1; }}
        fn both(t: texture_storage_2d<r32uint, write>, n: u32) {{ let m = put(n, t, 0); _ = put(m, t, 1); }}
        @compute @workgroup_size(1) fn main() {{ both(a, 5); both(b, 8); }}` }}) }} }});
      const g = d.createBindGroup({{ layout: p.getBindGroupLayout(0), entries: [a, b].map((t, binding) => ({{ binding, resource: t.createView() }})) }}), out = d.createBuffer({{ size: 512, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }});
      const e = d.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(p); c.setBindGroup(0, g); c.dispatchWorkgroups(1); c.end();
      [a, b].forEach((texture, i) => e.copyTextureToBuffer({{ texture }}, {{ buffer: out, offset: i * 256, bytesPerRow: 256 }}, [2, 1])); d.queue.submit([e.finish()]);
      await out.mapAsync(GPUMapMode.READ); const r = new Uint32Array(out.getMappedRange()); say('into ' + [r[0], r[1], r[64], r[65]]); </script>""",
    # Every buffer is one that no script can reach any more.
    "/drop": f"""<body><button onclick=go()>Go</button><script>{SAY} let d; async function go() {{
      d ??= await (await navigator.gpu.requestAdapter()).requestDevice();
      for (let i = 0; i < 300; i++) {{ const b = d.createBuffer({{ size: 1 << 20, usage: GPUBufferUsage.COPY_DST }}); d.queue.writeBuffer(b, 0, new Uint8Array(1 << 20).fill(7)); }}
      await d.queue.onSubmittedWorkDone(); say('made'); }}</script>""",
    # A script that waits for the card, once or without an end.
    "/slow": f"""<body><canvas id=c></canvas><button onclick=once()>Once</button><button onclick=ever()>Ever</button><script>{SAY}
      const g = c.getContext('webgl'), b = new Uint8Array(4), read = () => {{ g.clearColor(0, 0, 1, 1); g.clear(16384); g.readPixels(0, 0, 1, 1, 6408, 5121, b); }}; read(); say('ready');
      const once = () => {{ read(); say('waited, and read ' + b); }}, ever = () => {{ for (;;) read(); }}; </script>""",
    # A 2D canvas is in the page's own process: its picture goes to the card for a texture, and what the card drew comes back for `drawImage`.
    "/lent": f"""<body><canvas id=c width=8 height=8></canvas><script type=module>{SAY} try {{
      const f = document.createElement('canvas'); f.width = f.height = 8; const x = f.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 4, 8); x.fillStyle = '#0000ff'; x.fillRect(4, 0, 4, 8);
      const g = c.getContext('webgl2', {{ preserveDrawingBuffer: true }}), t = g.createTexture(), b = new Uint8Array(4), at = (i) => {{ g.readPixels(i, 4, 1, 1, 6408, 5121, b); return b.join(); }};
      g.bindTexture(3553, t); g.texImage2D(3553, 0, 6408, 6408, 5121, f); g.bindFramebuffer(36160, g.createFramebuffer()); g.framebufferTexture2D(36160, 36064, 3553, t, 0); say('to WebGL ' + at(1) + ' ' + at(6));
      g.bindFramebuffer(36160, null); g.clearColor(0, 1, 0, 1); g.clear(16384); x.drawImage(c, 0, 0); say('from WebGL ' + x.getImageData(2, 2, 1, 1).data.join());
      x.fillStyle = '#ff0000'; x.fillRect(0, 0, 8, 8); const d = await (await navigator.gpu.requestAdapter()).requestDevice(), T = d.createTexture({{ size: [8, 8], format: 'rgba8unorm', usage: 19 }}), r = d.createBuffer({{ size: 2048, usage: 9 }}), e = d.createCommandEncoder();
      d.queue.copyExternalImageToTexture({{ source: f }}, {{ texture: T }}, [8, 8]); e.copyTextureToBuffer({{ texture: T }}, {{ buffer: r, bytesPerRow: 256 }}, [8, 8]); d.queue.submit([e.finish()]); await r.mapAsync(1); say('to WebGPU ' + new Uint8Array(r.getMappedRange()).slice(0, 4).join());
      const p = await createImageBitmap(f); d.queue.copyExternalImageToTexture({{ source: p }}, {{ texture: T }}, [8, 8]); say('a bitmap ' + p.width); }} catch (e) {{ say('threw ' + e); }}</script>""",
    # Half of the picture cut away by the vertex shader.
    "/clip": f"""<body><canvas id=c width=20 height=10></canvas><script>{SAY}
      const g = c.getContext('webgl2'), x = g.getExtension('WEBGL_clip_cull_distance'), p = g.createProgram(), b = new Uint8Array(8);
      for (const [k, t] of [[35633, '#extension GL_ANGLE_clip_cull_distance : require\\nout highp float gl_ClipDistance[1]; void main() {{ vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1.; gl_Position = vec4(q, 0, 1); gl_ClipDistance[0] = q.x; }}'], [35632, 'precision highp float; out vec4 o; void main() {{ o = vec4(1); }}']]) {{
        const s = g.createShader(k); g.shaderSource(s, '#version 300 es\\n' + t); g.compileShader(s); if (!g.getShaderParameter(s, 35713)) say(g.getShaderInfoLog(s)); g.attachShader(p, s); }}
      g.linkProgram(p); g.useProgram(p); if (x) g.enable(x.CLIP_DISTANCE0_WEBGL); g.drawArrays(4, 0, 3); g.readPixels(2, 5, 1, 1, 6408, 5121, b); g.readPixels(17, 5, 1, 1, 6408, 5121, b, 4); say('clip ' + b + ' error ' + g.getError()); </script>""",
    "/gone": f"""<body><canvas id=c></canvas><button onclick=more()>More</button><script type=module>{SAY}
      const g = c.getContext('webgl2'); c.addEventListener('webglcontextlost', () => say('context lost')); g.clearColor(1, 0, 0, 1); g.clear(16384);
      const a = await navigator.gpu.requestAdapter(), d = await a.requestDevice(); d.lost.then((l) => say('device lost: ' + l.reason)); say('ready');
      window.more = async () => {{ try {{ g.readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4)); say('is lost: ' + g.isContextLost()); d.queue.submit([]);
        say('again ' + document.createElement('canvas').getContext('webgl') + ' ' + await navigator.gpu.requestAdapter()); }} catch (e) {{ say('threw ' + e); }} }}; </script>""",
    # A canvas of the page that a worker draws, and an ImageBitmap that comes back from it.
    "/worker": f"""<body style="margin:0"><canvas id=c width=200 height=120></canvas><canvas id=b width=20 height=20></canvas><script>{SAY}
      const w = new Worker('/worker.js'); w.onmessage = (e) => {{ if (e.data.say) return say(e.data.say); say('picture ' + e.data.picture.width); document.getElementById('b').getContext('bitmaprenderer').transferFromImageBitmap(e.data.picture); }};
      w.onerror = (e) => say('failed ' + e.message); const o = document.getElementById('c').transferControlToOffscreen(); w.postMessage({{ o }}, [o]); </script>""",
    "/worker.js": """onmessage = async (e) => { try {
      const g = e.data.o.getContext('webgl2'); let n = 0; const draw = () => { g.clearColor(0, 1, 0, 1); g.clear(16384); if (++n < 3) requestAnimationFrame(draw); else done(); }; draw();
      async function done() { const p = new Uint8Array(4); g.clear(16384); g.readPixels(0, 0, 1, 1, 6408, 5121, p); postMessage({ say: 'worker drew ' + p });
        const s = new OffscreenCanvas(20, 20), h = s.getContext('webgl'); h.clearColor(0, 0, 1, 1); h.clear(16384); const picture = s.transferToImageBitmap(); postMessage({ picture }, [picture]);
        const d = await (await navigator.gpu.requestAdapter()).requestDevice(); postMessage({ say: 'worker has ' + d.constructor.name }); }
      } catch (x) { postMessage({ say: 'threw ' + x }); } };""",
}
bad = 0


def say(name, ok, more=""):
    global bad
    bad += not ok
    print("ok  " if ok else "BAD ", name, "" if ok else str(more)[:600], flush=True)


class H(http.server.BaseHTTPRequestHandler):
    def log_message(s, *a): pass
    def do_GET(s): s.send_response(200); s.send_header("Content-Type", "text/javascript" if s.path.endswith(".js") else "text/html"); s.end_headers(); s.wfile.write(P.get(s.path, "none").encode())


sys.path.insert(0, HERE)
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=server.serve_forever, daemon=True).start()
U = f"http://127.0.0.1:{server.server_port}"


class Agent:
    def __init__(s, *a): s.p = subprocess.Popen([*KEEPER, *a], stdin=-1, stdout=-1, stderr=subprocess.DEVNULL, text=True); s.n = 0
    def tool(s, name, **a):
        s.n += 1; s.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": s.n, "method": "tools/call", "params": {"name": name, "arguments": a}}) + "\n"); s.p.stdin.flush()
        r = json.loads(s.p.stdout.readline())["result"]
        return ("ERROR " if r.get("isError") else "") + "\n".join(x.get("text", "a picture") for x in r["content"])
    def children(s):
        """Name, state and number of each process that this keeper started."""
        out = []
        if MAC:
            for l in subprocess.run(["ps", "-axo", "pid=,ppid=,stat=,comm="], capture_output=True, text=True).stdout.splitlines():
                pid, parent, state, name = l.split(None, 3)
                if int(parent) == s.p.pid: out.append((os.path.basename(name), state[0], int(pid)))
            return out
        for d in filter(str.isdigit, os.listdir("/proc")):
            try: t = open(f"/proc/{d}/stat").read()
            except OSError: continue
            name, rest = t[t.index("(") + 1:t.rindex(")")], t[t.rindex(")") + 2:].split()
            if int(rest[1]) == s.p.pid: out.append((name, rest[0], int(d)))
        return out
    def cards(s): return [c for c in s.children() if c[0] == "owl-card"]
    def files(s):
        if MAC: return len(subprocess.run(["lsof", "-nP", "-p", str(s.p.pid)], capture_output=True, text=True).stdout.splitlines())
        return len(os.listdir(f"/proc/{s.p.pid}/fd"))
    def end(s): s.p.stdin.close(); s.p.wait(timeout=20)


def own(pid):
    """Memory of its own in MB."""
    if MAC:
        r = (ctypes.c_uint64 * 64)()
        return r[9] / 1048576 if ctypes.CDLL("/usr/lib/libproc.dylib").proc_pid_rusage(pid, 4, r) == 0 else 0
    return sum(int(l.split()[1]) for l in open(f"/proc/{pid}/status") if l.startswith(("RssAnon", "RssShmem"))) / 1024


# The 2D canvas of a Mac is Core Graphics, and lies in the process of the card too.
for path, n in ("/none", 0), ("/flat", int(MAC)):
    g = Agent(); t = g.tool("open", url=U + path); say(f"{path}: {n} processes for the card", not t.startswith("ERROR") and len(g.cards()) == n, (t, g.children())); g.end()
for path, want in ("/gl", "GL 128"), ("/clip", "clip 0,0,0,0,255,255,255,255 error 0"), *(("/lent", w) for w in ("to WebGL 255,0,0,255 0,0,255,255", "from WebGL 0,255,0,255", "to WebGPU 255,0,0,255", "a bitmap 8")), ("/gpu", "GPU "), ("/wrong", "read 1,2,3,4"), ("/wrong", "scope GPUValidationError"), ("/wrong", "plain numbers 0"), ("/into", "into 5,6,8,9"), ("/wrong", "groups GPUValidationError GPUValidationError"):
    g = Agent(); t = g.tool("open", url=U + path); say(f"{path}: {want.strip()}", want in t, t); say(f"{path}: one process for the card", len(g.cards()) == 1, g.children()); g.end()
with tempfile.TemporaryDirectory() as d:
    g = Agent(); t = g.tool("open", url=U + "/worker") + g.tool("read")
    for want in "worker drew 0,255,0,255", "picture 20", "worker has GPUDevice": say(f"/worker: {want}", want in t, t)
    if "GPUDevice" not in t: print(subprocess.run([*KEEPER, "--log", U + "/worker"], capture_output=True, text=True).stderr[:1500])
    say("/worker: one process for the card", len(g.cards()) == 1, g.children()); g.end()
    r = subprocess.run([*KEEPER, "--picture", d + "/p.png", U + "/worker"], capture_output=True, text=True)
    from scene import points
    p = points(d + "/p.png") if os.path.exists(d + "/p.png") else None
    say("/worker: the page shows both canvases", p and p(50, 50) == (0, 255, 0) and p(210, 110) == (0, 0, 255), (p and (p(50, 50), p(210, 110)), r.stderr))
# Page and card have one limit together, here 50 + 512 MB. 320 MB in the page and 384 on the card are too much, though neither is so alone.
for path in "/much", "/less":
    g = Agent("--memory", "50"); t = g.tool("open", url=U + path); end = time.time() + 15
    while "Limit:" not in t and "all is there" not in t and time.time() < end: time.sleep(.2); t += g.tool("read")
    if path == "/less": say("a page and its card that take 256 MB together go on", "all is there" in t and "Limit:" not in t, t)
    else: say("a page and its card that take 704 MB together are ended", "with its process for the graphics card, took more than 562 MB. owl-keeper --memory 612 allows" in t and not g.cards(), (t, g.children()))
    if path == "/much": t = g.tool("open", url=U + "/less"); end = time.time() + 15
    while path == "/much" and "Limit:" not in t and "all is there" not in t and time.time() < end: time.sleep(.2); t += g.tool("read")
    if path == "/much": say("the next page begins without what the last one took", "all is there" in t and "Limit:" not in t, t)
    g.end()
g = Agent("--memory", "50"); t = g.tool("open", url=U + "/one") + g.tool("read"); say("one thing that is larger than the limit is refused, and the page goes on", "at most true; buffer GPUValidationError; texture GPUOutOfMemoryError; small undefined; all is there" in t, t); g.end()
g = Agent("--memory", "50"); most, over = [0], threading.Event()
def weigh():
    while not over.is_set():
        mb = 0
        for name, _, pid in g.children():
            try: mb += own(pid)
            except OSError: pass
        most[0] = max(most[0], mb); time.sleep(.01)
w = threading.Thread(target=weigh); w.start(); t = g.tool("open", url=U + "/task") + g.tool("read"); over.set(); w.join()
say(f"many things in one task end near the limit of 562 MB, at most a quarter over it (most: {most[0]:.0f} MB)", ("Limit:" in t or "all is there" in t) and most[0] < 562 * 1.25, t); g.end()
g = Agent("--no-3d"); t = g.tool("open", url=U + "/gl"); say("--no-3d starts nothing", "GL 128" not in t and not g.cards(), (t, g.children())); g.end()
g = Agent(); g.tool("open", url=U + "/late"); before = g.cards(); t = g.tool("click", item=0) + g.tool("read")
say("a page that draws after a click has it then, and is not opened again", not before and "GL 128" in t and len(g.cards()) == 1, (before, t)); g.end()

g = Agent(); g.tool("open", url=U + "/drop"); g.tool("click", item=0)
first = own(g.cards()[0][2]) if g.cards() else 0
for _ in range(5): g.tool("click", item=0)
time.sleep(1); last = own(g.cards()[0][2]) if g.cards() else 9999
say("what no script can reach is given back", last < first + 400, f"{first:.0f} MB after 300 of 1 MB, {last:.0f} MB after 1800"); print(f"     {first:.0f} MB after 300 buffers of 1 MB, {last:.0f} MB after 1800"); g.end()

g = Agent("--script-seconds", "1"); g.tool("open", url=U + "/slow")
if g.cards():
    card = g.cards()[0][2]; os.kill(card, signal.SIGSTOP); threading.Timer(4, os.kill, (card, signal.SIGCONT)).start()
    t = g.tool("click", item=0) + g.tool("read"); say("a script that waits 4 s for the card is not ended after 1 s", "waited, and read 0,0,255,255" in t, t)
    since = time.time(); t = g.tool("click", item=1) + g.tool("read"); took = time.time() - since
    say("one that asks the card without an end is ended", "was ended" in t and took < 30, (took, t)); print(f"     after {took:.0f} s")
else: say("/slow has a card", False)
g.end()

g = Agent(); t = g.tool("open", url=U + "/gone"); say("/gone: ready", "ready" in t and len(g.cards()) == 1, t)
if g.cards():
    os.kill(g.cards()[0][2], signal.SIGKILL); time.sleep(.3); t = g.tool("click", item=0) + g.tool("read")
    for want in "context lost", "device lost: unknown", "is lost: true", "again null null": say(f"the card's process died: {want}", want in t, t)
g.end()

g = Agent(); g.tool("open", url=U + "/gl"); time.sleep(.3); files = g.files()
for i in range(25): g.tool("open", url=U + ("/gl" if i % 3 else "/none"))
g.tool("open", url=U + "/gl"); time.sleep(.3)
say("26 pages later as many files are open as before", g.files() == files, (files, g.files()))
say("and no process is left of them", len(g.cards()) == 1 and not [c for c in g.children() if c[1] == "Z"], g.children())
# One that hangs in a driver.
card = g.cards()[0][2]; os.kill(card, signal.SIGSTOP); since = time.time(); t = g.tool("open", url=U + "/none"); took = time.time() - since
say("a card that hangs holds up nobody", "nothing to draw" in t and took < 5 and not g.cards(), (t, took, g.children()))
keeper = g.p.pid; g.tool("open", url=U + "/gl"); card = g.cards()[0][2]; os.kill(keeper, signal.SIGKILL); g.p.wait(); time.sleep(.5)
say("nothing is left when the keeper is killed", subprocess.run(["ps", "-p", str(card)], capture_output=True).returncode != 0)
print("BAD" if bad else "good", bad)
sys.exit(bool(bad))
