#!/usr/bin/env python3
"""A script that the time limit ends takes the stack with it. The page and the agent have to go on.

  python3 -I checks/ended.py PROGRAM [NAME...]"""
import json, re, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

L = "for(;;);"; HEAD = "<!DOCTYPE html><script>window.o=[];addEventListener('DOMContentLoaded',()=>o.push('ready'));addEventListener('load',()=>o.push('load'))</script>"
P = {
    "/plain": f"{HEAD}<p>x<script>{L}</script><p>after<script>o.push(1,document.currentScript!==null)</script>",
    "/file": f"{HEAD}<script src=/loop.js></script><script>o.push(1)</script>", "/defer": f"{HEAD}<script defer src=/loop.js></script><script defer src=/one.js></script>",
    "/module": f"{HEAD}<script type=module>{L}</script><script type=module>o.push(1)</script>", "/async": f"{HEAD}<script async src=/loop.js></script><script>o.push(1)</script>",
    "/order": f"{HEAD}<script>for(const u of ['/loop.js','/one.js']){{const s=document.createElement('script');s.async=false;s.src=u;document.head.append(s)}}</script>",
    "/write": f"{HEAD}<script>document.write('<p>one<script>{L}<\\/script><p>two');o.push('never')</script><script>o.push(1)</script>",
    "/ready": f"<!DOCTYPE html><script>window.o=[];document.addEventListener('DOMContentLoaded',()=>{{{L}}});addEventListener('load',()=>o.push('load'))</script>",
    "/seen": f"{HEAD}<body><script>new MutationObserver((l)=>o.push('saw')).observe(document.body,{{childList:true}});document.body.append('x');{L}</script><script>o.push(1)</script>",
    "/frame": f"{HEAD}<iframe src=/inner></iframe><p>around", "/inner": f"<script>{L}</script><script>parent.o.push('inner')</script>",
    "/free": f"{HEAD}<button onclick=\"{L}\">loop</button><button onclick=\"document.title='was pressed'\">good</button>", "/loop.js": L, "/one.js": "o.push(1)",
}
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        b = P.get(self.path, "").encode(); self.send_response(200); self.send_header("Content-Type", "text/javascript" if self.path.endswith(".js") else "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
s = ThreadingHTTPServer(("127.0.0.1", 0), Handler); threading.Thread(target=s.serve_forever, daemon=True).start(); BASE = f"http://127.0.0.1:{s.server_address[1]}"
p = subprocess.Popen([sys.argv[1], "--script-seconds", "1", "--seconds", "12"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True); n = bad = 0
def ask(method, **a):
    global n; n += 1; p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": n, "method": method, "params": a}) + "\n"); p.stdin.flush()
    while True:
        r = json.loads(p.stdout.readline())
        if r.get("id") == n: return r
def call(name, **a): t = time.time(); r = ask("tools/call", name=name, arguments=a); return "\n".join(c.get("text", "") for c in r["result"]["content"]), time.time() - t
def says(name, got, want, took, most=4):
    global bad; ok = want in got and took < most; bad += not ok; print(f"{'ok  ' if ok else 'BAD '} {name} ({took:.1f} s)" + ("" if ok else f": {got[:500]!r}, wanted {want!r}"), flush=True)
ask("initialize", protocolVersion="2024-11-05", capabilities={}, clientInfo={"name": "check", "version": "0"})
for name, path, want in (("a script in the page", "/plain", "1,true,ready,load"), ("a file", "/file", "1,ready,load"), ("a later file", "/defer", "1,ready,load"), ("a module", "/module", "1,ready,load"), ("an async file", "/async", "load"),
                         ("files in order", "/order", "load"), ("within document.write", "/write", "1,ready,load"), ("at DOMContentLoaded", "/ready", "load"), ("with changes to tell", "/seen", "saw,1,ready,load"), ("in a frame", "/frame", "inner,load")):
    if sys.argv[2:] and name not in sys.argv[2:]: continue
    _, t = call("open", url=BASE + path); got = call("script", code="return o.join()")[0]; says(name, got, want, t)
    if path in ("/async", "/order"): says("  and the other one", got, "1", 0)
for name, tool, a, want in (("a script of the agent", "script", {"code": L}, "too long"), ("one that waited", "script", {"code": "await new Promise(y=>setTimeout(y,50));for(;;);"}, "too long"), ("a click", "click", {}, "loop")):
    if sys.argv[2:] and name not in sys.argv[2:]: continue
    item = {w: int(k) for k, w in re.findall(r"\[(\d+)[^\]]*?(loop|good)", call("open", url=BASE + "/free")[0])}; a = {"item": item["loop"]} if tool == "click" else a; got, t = call(tool, **a); says(name, got, want, t)
    after = call("click", item=item["good"])[0]; says("  and what follows", call("script", code="return document.title+6*7")[0] + " " + after, "was pressed42", 0)
p.stdin.close(); p.wait(10); s.shutdown(); print("all as wanted" if not bad else f"{bad} bad"); sys.exit(bool(bad))
