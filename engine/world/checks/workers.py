#!/usr/bin/env python3
"""Workers: messages, modules, errors, shared ones, what they may not have, one that never ends, and the memory of a page that makes and drops them.

  python3 -I checks/workers.py PROGRAM"""
import json, subprocess, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

FILES = {
    "a.js": "let first=true;onmessage=e=>{const d=e.data;if(d.port){d.port.onmessage=x=>d.port.postMessage(x.data+\" pong \"+(x.data===\"ping\"));return}postMessage({keys:Object.keys(d),map:d.m instanceof Map&&d.m.get(1) instanceof Date,buf:d.buf instanceof ArrayBuffer&&new Uint8Array(d.buf).join(),f:d.big[0],name,arr:d.a instanceof Array,plain:Object.getPrototypeOf(d)===Object.prototype})}\n",
    "m.js": "import {five} from \"./p.js\";const r=await fetch(\"p.js\");postMessage([five,r.status,(await r.text()).length,typeof importScripts,import.meta.url.split(\"/\").pop(),(await import(\"./p.js\")).five])\n",
    "p.js": "export const five=5\n",
    "t.js": "importScripts(\"i.js\");setTimeout(()=>{throw new TypeError(\"oh \"+fromI)},5)\n",
    "i.js": "var fromI=7\n",
    "s.js": "let n=0;onconnect=e=>{const p=e.ports[0];n++;p.onmessage=()=>p.postMessage(name+n)}\n",
    "n.js": "onmessage=e=>{const k=new Worker(\"k.js\");k.onmessage=x=>{postMessage(x.data);close()};k.postMessage(e.data)}\n",
    "k.js": "onmessage=e=>postMessage(e.data*2)\n",
    "index.html": "<!doctype html><p>w</p><script>\nconst out={};window.done=(async()=>{\n const ask=(w,m,t)=>new Promise((y,n)=>{w.onmessage=e=>y(e.data);w.onerror=e=>{e.preventDefault();y('error '+e.message)};if(m!==undefined)w.postMessage(m,t)});\n const w=new Worker('a.js',{name:'n'});\n const buf=new Uint8Array([1,2,3]).buffer;\n out.echo=JSON.stringify(await ask(w,{a:[1,{b:2}],m:new Map([[1,new Date(5)]]),buf,big:new Float32Array([1.5])},[buf]));\n out.detached=buf.byteLength;\n const c=new MessageChannel();w.postMessage({port:c.port2},[c.port2]);out.port=await new Promise(y=>{c.port1.onmessage=e=>y(e.data);c.port1.postMessage('ping')});\n w.terminate();\n const b=new Worker(URL.createObjectURL(new Blob([\"onmessage=async e=>{const r=await WebAssembly.instantiate(e.data);postMessage([r.instance.exports.f(),self.location.href.slice(0,5),typeof document,typeof window,Object.prototype.toString.call(self),self instanceof DedicatedWorkerGlobalScope,self instanceof EventTarget])}\"])));\n out.blob=(await ask(b,new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,127,3,2,1,0,7,5,1,1,102,0,0,10,6,1,4,0,65,42,11]))).join();\n const m=new Worker('m.js',{type:'module'});out.module=(await ask(m)).join();\n const bad=new Worker('none.js');out.bad=await ask(bad);\n const thr=new Worker('t.js');out.throws=await ask(thr);\n const s1=new SharedWorker('s.js','x'),s2=new SharedWorker('s.js','x');out.shared=[await ask(s1.port,1),await ask(s2.port,1)].join();\n const n=new Worker('n.js');out.nested=await ask(n,3);\n const bc=new BroadcastChannel('z');const p=new Promise(y=>bc.onmessage=e=>y(e.data));new Worker(URL.createObjectURL(new Blob(['new BroadcastChannel(\"z\").postMessage(\"hello\")'])));out.bc=await p;\n return out})();\n</script>\n",
    "more.html": "<!doctype html><p>text</p><script>\nconst B=s=>new Worker(URL.createObjectURL(new Blob([s]))),D=s=>new Worker('data:text/javascript,'+encodeURIComponent(s)),ask=(w,m)=>new Promise(y=>{w.onmessage=e=>y(e.data);w.onerror=e=>{e.preventDefault();y('E '+e.message)};if(m!==undefined)w.postMessage(m)});\nwindow.done=(async()=>{const o={},page=location.origin;\n const mod=new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,127,3,2,1,0,7,5,1,1,102,0,0,10,6,1,4,0,65,42,11]));\n o.module=await ask(B('onmessage=async e=>postMessage([e.data instanceof WebAssembly.Module,(await WebAssembly.instantiate(e.data)).exports.f()].join())'),mod);\n o.dataFetch=await ask(D(`fetch(\"${page}/w/p.js\").then(r=>r.text()).then(postMessage,e=>postMessage(\"refused \"+location.origin+origin))`));\n o.dataNested=await ask(D(`try{const w=new Worker(\"${page}/w/k.js\");w.onmessage=()=>postMessage(\"RAN\");w.onerror=()=>postMessage(\"refused\");w.postMessage(2)}catch(e){postMessage(\"threw \"+e.name)}`));\n const u=URL.createObjectURL(new Blob(['secret']));o.dataBlob=await ask(D(`fetch(\"${u}\").then(()=>postMessage(\"GOT\"),()=>postMessage(\"refused\"))`));\n o.other=await ask(new Worker(page.replace('127.0.0.1','localhost')+'/w/k.js'));\n o.after=await ask(B('postMessage([typeof OffscreenCanvas,typeof localStorage,typeof SharedWorker,typeof Node,typeof HTMLElement,typeof MouseEvent].join())'));\n return JSON.stringify(o,null,1)})()</script>\n",
    "promises.html": "<!doctype html><p>text</p><script>window.done=new Promise(y=>{const w=new Worker(URL.createObjectURL(new Blob(['(async()=>{await 0;for(;;)await 0})()'])));w.onerror=e=>{e.preventDefault();y('E '+e.message)}})</script>\n",
    "long.html": "<!doctype html><p>text of the page</p><script>window.t=0;setInterval(()=>t++,50);const w=new Worker(URL.createObjectURL(new Blob(['postMessage(\"begun\");for(;;);'])));window.said=[];w.onmessage=e=>said.push(e.data);w.onerror=e=>{said.push('error '+e.message);e.preventDefault()}\nwindow.w2=new Worker(URL.createObjectURL(new Blob(['onmessage=e=>postMessage(e.data+1)'])));w2.onmessage=e=>said.push(e.data);setTimeout(()=>w2.postMessage(1),100)</script>\n",
    "many.html": "<!doctype html><p>m</p><script>window.ok=0;window.bad=0;for(let i=0;i<20;i++){const w=new Worker('k.js');w.onmessage=()=>ok++;w.onerror=()=>bad++;w.postMessage(1)}</script>\n",
    "loop.html": "<!doctype html><p>l</p><script>const n=+new URLSearchParams(location.search).get('n');const u=URL.createObjectURL(new Blob(['const x=new Uint8Array(20000);onmessage=e=>postMessage(x.length)']));\nwindow.done=(async()=>{for(let i=0;i<n;i++){const w=new Worker(u);w.postMessage(1);await new Promise(y=>w.onmessage=y);w.terminate()}return n})()</script>\n"
}
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        p = self.path.split("?")[0].rsplit("/", 1)[1]; b = FILES.get(p, "nothing here").encode(); self.send_response(200 if p in FILES else 404)
        self.send_header("Content-Type", "text/javascript" if p.endswith(".js") else "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
s = ThreadingHTTPServer(("127.0.0.1", 0), Handler); threading.Thread(target=s.serve_forever, daemon=True).start(); BASE = f"http://127.0.0.1:{s.server_address[1]}/w/"; bad = 0

def run(name, script, *more):
    p = subprocess.run([sys.argv[1], BASE + name, "--stats", "--log", "--seconds", "25", "--script", script, *more], capture_output=True, text=True, timeout=40)
    stats = next((json.loads(l) for l in p.stderr.splitlines() if l.startswith('{"ms"')), {}); return p.stdout.strip(), p.stderr, stats
def check(name, ok, seen=""):
    global bad; bad += not ok; print(("ok   " if ok else "BAD  ") + name + ("" if ok else f": {seen}"), flush=True)

out, _, _ = run("index.html", "done.then(x => JSON.stringify(x))")
want = {"detached": 0, "port": "ping pong true", "blob": "42,blob:,undefined,undefined,[object DedicatedWorkerGlobalScope],true,true", "module": "5,200,20,function,m.js,5", "bad": "error undefined", "throws": "error TypeError: oh 7", "shared": "x2,x2", "nested": 6, "bc": "hello"}
got = json.loads(out) if out.startswith("{") else {}
for k, v in want.items(): check(k, got.get(k) == v, got.get(k, out[:300]))
check("copies", '"map":true,"buf":"1,2,3","f":1.5' in got.get("echo", ""), got.get("echo"))
out, err, _ = run("more.html", "done", "--script-seconds", "1"); got = json.loads(out) if out.startswith("{") else {}
# On Linux a worker draws, as the graphics card is in a process of its own there.
canvas = "function" if sys.platform == "linux" else "undefined"
for k, v in {"module": "true,42", "dataFetch": "refused nullnull", "dataNested": "refused", "dataBlob": "refused", "other": "E undefined", "after": ",".join([canvas] + ["undefined"] * 5)}.items(): check(k, got.get(k) == v, got.get(k, out[:300]))
out, err, _ = run("promises.html", "done", "--script-seconds", "1")
# JavaScriptCore of macOS 15 counts the time of each promise for itself, so its limit never comes. As with WebAssembly the page ends then and says so.
check("endless promises", out.startswith("E a worker was ended because") or sys.platform == "darwin" and "a worker computes without an end and cannot be stopped" in err, out[:200] + err[-600:])
out, err, stats = run("long.html", "new Promise(y => setTimeout(() => y(JSON.stringify([said, t])), 1000))", "--script-seconds", "2")
check("endless loop: one line, and the page goes on", "a worker was ended because" in err and '"begun"' in out and '"begun",2,' in out and stats.get("ms", 99999) < 4000, out[:300])
out, err, _ = run("many.html", "new Promise(y => setTimeout(() => y([ok, bad].join()), 1000))"); check("at most 16", out == "16,4", out[:200])
sizes = [run(f"loop.html?n={n}", "done")[2].get("page_most_mb", 999) for n in (20, 600)]; check(f"made and dropped: 20 take {sizes[0]} MB, 600 take {sizes[1]} MB", 0 < sizes[1] < sizes[0] + 6)
sys.exit(bad > 0)
