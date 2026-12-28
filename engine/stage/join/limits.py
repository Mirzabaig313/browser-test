#!/usr/bin/env python3
"""limits.py DIR   Every limit of owl-keeper that can end something: the agent reads which one it was and which switch gives more, once, and all else goes on.

DIR has owl-keeper, owl-world and libowl_stage.dylib. The limits are set low, so nothing here takes much. It ends with 1 when something is BAD."""
import http.server, json, os, subprocess, sys, threading, time

# `--card-beside` behind DIR: the card has a process of its own, as always on Linux.
BESIDE = ["--card-beside"] if "--card-beside" in sys.argv or sys.platform == "linux" else []
K = os.path.abspath(sys.argv[1]); bad = 0; LOW = ("--memory", "150", "--script-seconds", "1")
# 80 MB at a time, as the limit is looked at between two tasks. 400 MB at most, should the limit not work.
EAT = "const all = []; const eat = () => { if (all.length < 50) { for (let i = 0; i < 10; i++) all.push(new Uint8Array(8e6).fill(7)); setTimeout(eat, 5); } }; "
WORKER = "<p>page</p><script>const w = new Worker('/%s.js'); w.onmessage = (m) => { document.querySelector('p').append(' ' + m.data); }; w.onerror = (e) => { document.querySelector('p').append(' error'); };</script>"
FILES = {
    "/plain.html": "<p>plain", "/eat.html": f"<p>page</p><script>{EAT}eat()</script>", "/spin.html": "<p>before</p><script>for (;;);</script><script>document.body.append('after')</script>",
    "/frame-eat.html": "<p>page</p><iframe src=eat.html></iframe>", "/frame-spin.html": "<p>page</p><iframe src=spin.html></iframe>",
    "/worker-spin.html": WORKER % "spin", "/worker-eat.html": WORKER % "eat", "/worker-fat.html": WORKER % "fat", "/fat.js": "postMessage('began'); setTimeout(() => { self.all = []; for (let i = 0; i < 30; i++) all.push(new Uint8Array(8e6).fill(7)); }, 50)",
    "/both.html": WORKER % "calm" + "<script>setTimeout(() => { window.all = []; for (let i = 0; i < 30; i++) all.push(new Uint8Array(8e6).fill(7)); }, 300)</script>", "/calm.js": "postMessage('began')", "/spin.js": "postMessage('began'); setTimeout(() => { for (;;); }, 50)", "/eat.js": f"postMessage('began'); {EAT}setTimeout(eat, 50)",
}
class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def do_GET(self):
        b = FILES.get(self.path, "nothing").encode(); self.send_response(200); self.send_header("Content-Type", "text/javascript" if self.path.endswith(".js") else "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler); threading.Thread(target=server.serve_forever, daemon=True).start(); U = f"http://127.0.0.1:{server.server_port}"

class Agent:
    def __init__(self, *a): self.p = subprocess.Popen([K + "/owl-keeper", *BESIDE, *a], stdin=-1, stdout=-1, stderr=subprocess.DEVNULL, text=True); self.n = 0
    def tool(self, name, **a):
        """All texts of the answer, as an agent gets them."""
        self.n += 1; self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.n, "method": "tools/call", "params": {"name": name, "arguments": a}}) + "\n"); self.p.stdin.flush()
        return "\n".join(c.get("text", "") for c in json.loads(self.p.stdout.readline())["result"]["content"])
    def until(self, seconds=8):
        """Reads until a limit is told, or the time is over: a worker ends when the page has been given already."""
        end = time.time() + seconds; t = ""
        while "Limit:" not in t and time.time() < end: time.sleep(.2); t += self.tool("read") + "\n"
        return t
    def end(self): self.p.stdin.close(); self.p.wait(15)
def check(what, got, *want):
    global bad; miss = [w for w in want if not (w(got) if callable(w) else w in got)]; bad += bool(miss); print("ok " if not miss else "BAD", what, "" if not miss else f"\n    missing {[w for w in miss if isinstance(w, str)] or 'a condition'} in {got[:600]!r}", flush=True)
MEMORY = "took more than 150 MB. owl-keeper --memory 300 allows twice as much; what would be enough is not known."
TIME = "ran for more than 1 s without a pause"; MORE = "owl-keeper --script-seconds 4 allows four times as much; what would be enough is not known."
once = lambda t: t.count("Limit:") == 1

for path, who in (("/eat.html", "the page"), ("/frame-eat.html", "a frame")):
    a = Agent(*LOW); t = a.tool("open", url=U + path); t = t if "Limit:" in t else t + a.until(); check(f"memory, {who}: the page is ended", t, "Limit: the page was ended", MEMORY, once)
    check(f"memory, {who}: the next page opens, and nothing is said twice", a.tool("open", url=U + "/plain.html"), "plain", lambda t: "Limit:" not in t); a.end()
for path, who in (("/spin.html", "a page"), ("/frame-spin.html", "a frame")):
    a = Agent(*LOW); t = a.tool("open", url=U + path); t = t if "Limit:" in t else t + a.until(); check(f"time, {who}: the script is ended, and the rest of it is there", t, "Limit: a script of the page was ended", TIME, MORE, once, "before", "after")
    check(f"time, {who}: it is not said twice", a.tool("read"), "before", lambda t: "Limit:" not in t); a.end()
a = Agent(*LOW); a.tool("open", url=U + "/plain.html"); check("time, tool script: it is ended and answered", a.tool("script", code="for (;;);"), "Limit: a script of the page was ended", TIME, MORE, once)
check("time, tool script: the page goes on", a.tool("script", code="return document.querySelector('p').textContent + 1 + 1"), "plain11", lambda t: "Limit:" not in t); a.end()
a = Agent(*LOW); t = a.tool("open", url=U + "/worker-spin.html"); t = t if "Limit:" in t else t + a.until(); check("time, a worker: it is ended", t, "Limit: a worker of the page was ended", TIME, MORE, "began", once)
check("time, a worker: the page goes on", a.tool("script", code="return document.querySelector('p').textContent + 1"), "page began", lambda t: "Limit:" not in t); a.end()
a = Agent(*LOW); t = a.tool("open", url=U + "/worker-eat.html"); t = t if "Limit:" in t else t + a.until(); check("memory, a worker: it is ended", t, "Limit: a worker of the page was ended", MEMORY, "began", once)
check("memory, a worker: the page goes on", a.tool("script", code="return document.querySelector('p').textContent + 1"), "page began", lambda t: "Limit:" not in t); a.end()
a = Agent(*LOW); t = a.tool("open", url=U + "/worker-fat.html"); t = t if "Limit:" in t else t + a.until(); check("memory, a worker that took it in one go and waits: it is ended, the page goes on", t + a.tool("read"), "Limit: a worker of the page was ended", MEMORY, "began", once); a.end()
a = Agent(*LOW); t = a.tool("open", url=U + "/both.html"); end = time.time() + 8
while "Limit: the page was ended" not in t and time.time() < end: time.sleep(.2); t += a.tool("read")
check("memory, a page that takes it itself: the worker goes first, then the page", t, "Limit: a worker of the page was ended", "Limit: the page was ended"); a.end()
# With the card a page has 512 MB more, and the line counts them. It draws first: where the card has a process of its own, that starts then.
FILES["/much.html"] = "<p>page</p><script>const g = document.createElement('canvas').getContext('webgl2'); g.clear(16384); g.finish(); window.all = []; for (let i = 0; i < 80; i++) all.push(new Uint8Array(8e6).fill(7));</script>"
a = Agent("--memory", "50", "--with-3d"); t = a.tool("open", url=U + "/much.html"); t = t if "Limit:" in t else t + a.until(); check("memory, with the card: the numbers are right", t, "took more than 562 MB. owl-keeper --memory 612 allows twice as much", once); a.end()
# Making shaders is not the time of the script, wherever the card is. The page does it for two and a half seconds and may run for one.
FILES["/shaders.html"] = """<p>page</p><script>(async () => { const d = await (await navigator.gpu.requestAdapter()).requestDevice(); const end = performance.now() + 2500; let n = 0;
while (performance.now() < end) { n++; const lines = Array.from({ length: 60 }, (_, i) => `x = x * ${n + i}.5 + sin(x + ${i}.0) * o[${i}];`).join(' ');
  d.createComputePipeline({ layout: 'auto', compute: { module: d.createShaderModule({ code: `@group(0) @binding(0) var<storage, read_write> o: array<f32>; @compute @workgroup_size(1) fn main() { var x = o[0]; ${lines} o[0] = x; }` }) } }); }
document.querySelector('p').textContent = n > 1 ? 'made' : 'too few'; })().catch((e) => { document.querySelector('p').textContent = e.message; });</script>"""
a = Agent("--script-seconds", "1", "--with-3d"); t = a.tool("open", url=U + "/shaders.html"); t += a.tool("read") if "made" in t or "Limit:" in t else a.until(); check("time, making shaders: it is not the script's", t + a.tool("read"), "made", lambda t: "Limit:" not in t); a.end()
# Without a conversation the line goes to the errors, so that the text stays clean.
r = subprocess.run([K + "/owl-keeper", *BESIDE, *LOW, U + "/spin.html"], capture_output=True, text=True, timeout=30); check("time, one page as text: the line is among the errors", r.stderr, "Limit: a script of the page was ended"); check("time, one page as text: not in the text", r.stdout, "after", lambda t: "Limit:" not in t)
print("BAD" if bad else "good", bad); sys.exit(bad > 0)
