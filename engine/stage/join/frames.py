#!/usr/bin/env python3
"""frames.py DIR   3D in the frames of a page: each has classes of its own, all share one device and one limit, and what goes takes everything with it.

DIR has owl-keeper, owl-world and libowl_stage.dylib. A line for each check; it ends with 1 when something is BAD."""
import base64, http.server, json, os, struct, subprocess, sys, threading, time, zlib

# `--card-beside` behind DIR: the card has a process of its own, as always on Linux.
BESIDE = ["--card-beside"] if "--card-beside" in sys.argv or sys.platform == "linux" else []
K = os.path.abspath(sys.argv[1]); bad = 0
DRAW = """
const read = (g) => { const b = new Uint8Array(4); g.readPixels(3, 3, 1, 1, g.RGBA, g.UNSIGNED_BYTE, b); return [...b].join(); };
const canvas = (w = 40, h = 30) => { const c = document.createElement('canvas'); c.width = w; c.height = h; document.body.append(c); return c; };
const gl = (r, g, b) => { const x = canvas().getContext('webgl2', { preserveDrawingBuffer: true }); x.clearColor(r, g, b, 1); x.clear(x.COLOR_BUFFER_BIT); return x; };
let device; const gpu = async (r, g, b) => {
  device ??= await (await navigator.gpu.requestAdapter()).requestDevice(); const c = canvas(), x = c.getContext('webgpu'); x.configure({ device, format: 'bgra8unorm' });
  const e = device.createCommandEncoder(); e.beginRenderPass({ colorAttachments: [{ view: x.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [r, g, b, 1] }] }).end(); device.queue.submit([e.finish()]); return c;
};
const flat = (color) => { const x = canvas().getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, 40, 30); return x; };
"""
def page(code, body=""): return f"<!doctype html><title>t</title><style>body{{margin:0}}canvas{{display:block}}iframe{{border:0;width:300px;height:200px;display:block}}</style><body>{body}<script>{DRAW}{code}</script>"
FILES = {
    "/in.html": page("""const g = gl(1, 0, 0), f = flat('#00f'); let frames = 0; const go = () => { if (++frames < 5) requestAnimationFrame(go); else parent.moved = frames; }; requestAnimationFrame(go);
        const done = gpu(0, 1, 0).then((c) => { parent.seen = [g instanceof WebGL2RenderingContext, g instanceof parent.WebGL2RenderingContext, WebGL2RenderingContext === parent.WebGL2RenderingContext, device instanceof GPUDevice, device instanceof parent.GPUDevice,
          f.getImageData(0, 0, 1, 1).data instanceof Uint8ClampedArray, g.canvas instanceof HTMLCanvasElement, navigator.gpu === parent.navigator.gpu].join(); return c; });"""),
    "/two.html": page("window.g = gl(1, 1, 0); onload = async () => { await document.querySelector('iframe').contentWindow.done; window.ready = 1; }", "<iframe src=in.html></iframe>"),
    "/only.html": "<!doctype html><p>nothing of my own</p><iframe src=in.html></iframe>",
    # 40 MB of points that are shown small, and a canvas behind them.
    "/large.html": "<!doctype html><style>*{margin:0;display:block}</style>" + "<canvas width=2300 height=2200 style='width:100px;height:100px'></canvas>" * 2 + "<canvas width=100 height=100></canvas><script>document.querySelectorAll('canvas').forEach((c,i)=>{const x=c.getContext('2d');x.fillStyle=['red','lime','blue'][i];x.fillRect(0,0,9999,9999)})</script>",
    "/lazy.html": "<!doctype html><p>lazy<iframe src=button.html></iframe>", "/button.html": page("", "<button onclick=\"window.g = gl(1, 0, 0); document.body.append(read(g))\">Show</button>"),
    "/plain.html": page("", "<p>plain</p><iframe src=text.html></iframe>"), "/text.html": "<p>text only<script>parent.text = 1</script>",
    "/many.html": page("""window.g = gl(0, 1, 1); const wait = (f) => new Promise((y) => { f.onload = y; });
        window.all = (async () => { for (let i = 0; i < 24; i++) { const f = document.createElement('iframe'); f.src = 'in.html?' + i; const w = wait(f); document.body.append(f); await w; await f.contentWindow.done; f.contentWindow.big = new Array(2e6).fill(1.5); if (i === 0) window.old = f.contentWindow.device; f.remove(); await new Promise((r) => setTimeout(r, 20)); } return 'made'; })();"""),
    "/fill.html": page("""const g = document.createElement('canvas').getContext('webgl2'); window.fill = (mb) => { let n = 0; for (; n < mb / 16; n++) { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA8, 2048, 2048); (window.kept ??= []).push(t); if (g.getError()) break; } return n * 16; };"""),
    "/sum.html": page("", "<iframe src=fill.html></iframe><iframe src=fill.html></iframe>"),
    "/other.html": page("", "<iframe src='http://localhost:PORT/in.html'></iframe>"),
}
class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def do_GET(self):
        b = FILES.get(self.path.split("?")[0], "nothing").replace("PORT", str(server.server_port)).encode(); self.send_response(200); self.send_header("Content-Type", "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler); threading.Thread(target=server.serve_forever, daemon=True).start(); U = f"http://127.0.0.1:{server.server_port}"

class Agent:
    def __init__(self, *a): self.p = subprocess.Popen([K + "/owl-keeper", *BESIDE, *a], stdin=-1, stdout=-1, stderr=subprocess.DEVNULL, text=True); self.n = 0
    def tool(self, name, **a):
        self.n += 1; self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.n, "method": "tools/call", "params": {"name": name, "arguments": a}}) + "\n"); self.p.stdin.flush(); r = json.loads(self.p.stdout.readline())["result"]
        return r["content"][0].get("text") or r["content"][0]["data"]
    def ask(self, code): return self.tool("script", code=code)
    def memory(self):
        """MB of the page process, from outside."""
        l = subprocess.run(["pgrep", "-P", str(self.p.pid)], capture_output=True, text=True).stdout.split(); out = subprocess.run(["footprint", *sum((["-p", x] for x in l), [])], capture_output=True, text=True).stdout
        n = [float(a[a.index("Footprint:") + 1]) * {"KB": 1 / 1024, "MB": 1, "GB": 1024}[a[a.index("Footprint:") + 2]] for a in (x.split() for x in out.splitlines()) if "Footprint:" in a]; return round(max(n, default=0))
    def end(self): self.p.stdin.close(); self.p.wait(15)
def check(what, got, want):
    global bad; ok = want(got) if callable(want) else got == want; bad += not ok; print("ok " if ok else "BAD", what, "" if ok else f"\n    got  {str(got)[:400]}", flush=True)
def points(png):
    """(width, height, f(x, y)) of a PNG with 8 bits and no interlacing."""
    b = base64.b64decode(png); i, data = 8, b""
    while i < len(b):
        n, k = struct.unpack(">I4s", b[i:i + 8]); d = b[i + 8:i + 8 + n]; i += n + 12
        if k == b"IHDR": w, h, _, kind = struct.unpack(">IIBB", d[:10]); size = {2: 3, 6: 4}[kind]
        if k == b"IDAT": data += d
    raw, last, rows = zlib.decompress(data), bytes(w * size), []
    for y in range(h):
        f, r = raw[y * (w * size + 1)], bytearray(raw[y * (w * size + 1) + 1:(y + 1) * (w * size + 1)])
        for x in range(len(r)):
            a, u, c = (r[x - size] if x >= size else 0), last[x], (last[x - size] if x >= size else 0); p = a + u - c
            r[x] = r[x] + (0, a, u, (a + u) // 2, a if abs(p - a) <= abs(p - u) and abs(p - a) <= abs(p - c) else u if abs(p - u) <= abs(p - c) else c)[f] & 255
        rows.append(r); last = r
    return w, h, lambda x, y: tuple(rows[y][x * size:x * size + 3])
FRAME = "const w = document.querySelector('iframe').contentWindow; "

a = Agent(); t = a.tool("open", url=U + "/two.html"); check("two: opened with 3D", t, lambda t: "without" not in t and "rror" not in t)
check("two: the frame has classes of its own", a.ask("while (!window.ready) await new Promise((r) => setTimeout(r, 10)); return seen"), "true,false,false,true,false,true,true,false")
check("two: its animation runs", a.ask("while (!window.moved) await new Promise((r) => setTimeout(r, 10)); return moved"), "5")
check("two: both have their own colours", a.ask(FRAME + "return read(g) + ' ' + w.eval('read(g)')"), "255,255,0,255 255,0,0,255")
check("two: the page draws canvases of the frame", a.ask(FRAME + "const x = flat('#000'), l = []; for (const c of w.document.querySelectorAll('canvas')) { x.drawImage(c, 0, 0); l.push([...x.getImageData(3, 3, 1, 1).data].join()); } x.canvas.remove(); return l.join(' ')"), "255,0,0,255 0,0,255,255 0,255,0,255")
check("two: and a bitmap of it", a.ask(FRAME + "const b = await w.createImageBitmap(w.document.querySelector('canvas')), x = flat('#000'); x.drawImage(b, 0, 0); const r = [...x.getImageData(3, 3, 1, 1).data].join(); x.canvas.remove(); return r"), "255,0,0,255")
check("two: a wrong thing is still an error", a.ask("try { flat('#000').drawImage({}, 0, 0); return 'drawn'; } catch (e) { document.querySelector('canvas:last-of-type').remove(); return e.name; }"), "TypeError")
w, h, at = points(a.tool("screenshot", png=True)); check("two: all of it is in the picture of the page", sorted({at(5, y) for y in range(2, min(h, 330), 7)} & {(255, 255, 0), (255, 0, 0), (0, 255, 0), (0, 0, 255)}), [(0, 0, 255), (0, 255, 0), (255, 0, 0), (255, 255, 0)])
check("two: a frame that goes loses its 3D, the page keeps its own", a.ask(FRAME + "const x = w.eval('g'), d = w.eval('device'); document.querySelector('iframe').remove(); await new Promise((r) => setTimeout(r, 50)); let e = 'no error'; try { d.createBuffer({ size: 16, usage: 8 }); } catch (y) { e = y.message; } g.clearColor(0, 0, 1, 1); g.clear(g.COLOR_BUFFER_BIT); return [x.isContextLost(), e, read(g)].join(' ')"), "true no such GPU device 0,0,255,255")
a.end()
a = Agent(); check("only: a page whose frame alone draws", a.tool("open", url=U + "/only.html"), lambda t: "nothing of my own" in t and "without" not in t); check("only: it drew", a.ask(FRAME + "await w.done; return w.eval('read(g)')"), "255,0,0,255"); a.end()
a = Agent(); a.tool("open", url=U + "/large.html"); w, h, at = points(a.tool("screenshot", png=True)); check("large: canvases that are shown small leave room for the others", [at(50, y) for y in (50, 150, 250)], [(255, 0, 0), (0, 255, 0), (0, 0, 255)]); a.end()
a = Agent("--no-3d"); a.tool("open", url=U + "/lazy.html"); check("lazy: with --no-3d the frame has none either", a.ask(FRAME + "const c = w.document.createElement('canvas'); return c.getContext('webgl2') + ' ' + await w.navigator.gpu.requestAdapter() + ' ' + (c.cloneNode().getContext('2d') !== null)"), "null null true"); a.end()
a = Agent(); a.tool("open", url=U + "/lazy.html"); t = a.tool("click", item=0)
if BESIDE: check("lazy: 3D after a click in a frame draws", t + a.tool("read"), lambda t: "255,0,0,255" in t and "Limit" not in t)
else: check("lazy: 3D after a click in a frame says that it is too late", t, lambda t: "3D" in t)
a.end()
a = Agent("--with-3d"); a.tool("open", url=U + "/lazy.html"); t = a.tool("click", item=0); check("lazy: with the card it draws", t + a.tool("read"), lambda t: "255,0,0,255" in t); a.end()
a = Agent("--with-3d"); a.tool("open", url=U + "/sum.html"); check("sum: the limit counts for all frames together", a.ask("const [a, b] = [...document.querySelectorAll('iframe')].map((f) => f.contentWindow); const x = a.fill(320), y = b.fill(320); return x + ' ' + (y > 100 && y < 200)"), "320 true")
check("sum: what goes makes room", a.ask("const [a, b] = document.querySelectorAll('iframe'), w = b.contentWindow; a.remove(); await new Promise((r) => setTimeout(r, 50)); return w.fill(256)"), "256"); a.end()
a = Agent(); a.tool("open", url=U + "/other.html"); check("other: a frame of another website stays closed", a.ask("const f = document.querySelector('iframe'); return f.contentDocument === null && window.seen === undefined"), "true"); a.end()
a = Agent("--with-3d"); a.tool("open", url=U + "/many.html"); check("many: more frames, one after the other, than there may be devices or contexts", a.ask("return await all + ' ' + read(g) + ' ' + g.isContextLost()"), "made 0,255,255,255 false")
m = a.memory(); check("many: 24 frames that went leave little", m, lambda m: 0 < m < 200); print("    ", m, "MB"); a.end()
print("BAD" if bad else "good", bad); sys.exit(bad > 0)
