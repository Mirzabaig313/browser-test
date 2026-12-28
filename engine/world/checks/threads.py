#!/usr/bin/env python3
"""Workers on threads of their own: what goes between them and the page, and pages that mean harm.

  python3 -I checks/threads.py PROGRAM [name]"""
import json, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

B = "const B=s=>new Worker(URL.createObjectURL(new Blob([s]))),one=(w,m,t)=>new Promise(y=>{w.onmessage=e=>y(e.data);w.onerror=e=>{e.preventDefault();y('E '+e.message)};if(m!==undefined)w.postMessage(m,t)}),nap=n=>new Promise(y=>setTimeout(y,n));"
# name: (script, what has to come out or a function of it, options, most seconds, most MB)
PAGES = {
    "values": ("const v={n:NaN,z:-0,i:-Infinity,u:undefined,b:12345678901234567890n,s:'\\ud800x\\n\\u2028',d:new Date(NaN),e:new RangeError('r'),l:[1,,3],r:/a/gi,o:Object(-0)};v.self=v;Array.prototype.toJSON=function(){return 'bad'};Object.prototype.toJSON=function(){return 'bad'};const w=B('onmessage=e=>postMessage(e.data)');const x=await one(w,v);return [x.n!==x.n,Object.is(x.z,-0),x.i,'u' in x&&x.u===undefined,x.b===v.b,x.s===v.s,isNaN(x.d),x.e instanceof RangeError,x.l.length+' '+(1 in x.l),x.r.flags,x.self===x,Object.is(x.o.valueOf(),-0)].join()", "true,true,-Infinity,true,true,true,true,true,3 false,gi,true,true", [], 5, 99),
    "bytes": ("const a=new Uint8Array(3e7).fill(7),b=new Uint16Array([1,2,3]);const w=B('onmessage=e=>{const [a,b]=e.data;a[0]=9;postMessage([a,b,e.data[2]],[a.buffer])}');const r=await one(w,[a,b,new Blob(['hi'])],[a.buffer]);return [a.length,r[0].length,r[0][0],r[0][1],r[1].join('-'),b.length,await r[2].text()].join()", "0,30000000,9,7,1-2-3,3,hi", [], 6, 200),
    "ports": ("const c=new MessageChannel(),a=B('onmessage=e=>{const p=e.data;p.postMessage(\"from a\");setTimeout(()=>postMessage(p,[p]),20)}'),b=B('onmessage=e=>{const p=e.data,l=[];p.onmessage=x=>{l.push(x.data);if(l.length===6)postMessage(l.join())}}');const got=[];c.port1.onmessage=e=>got.push(e.data);c.port1.postMessage(0);const back=one(a,c.port2,[c.port2]);for(let i=1;i<4;i++)c.port1.postMessage(i);const p=await back;c.port1.postMessage(4);const l=one(b,p,[p]);c.port1.postMessage(5);return [await l,got.join()].join('|')", "0,1,2,3,4,5|from a", [], 5, 99),
    "between": ("const c=new MessageChannel(),a=B('onmessage=e=>{e.data.onmessage=x=>e.data.postMessage(x.data+1)}'),b=B('onmessage=e=>{const p=e.data;let n=0;p.onmessage=x=>{if(x.data>=200)postMessage(x.data);else p.postMessage(x.data+1)};p.postMessage(0)}');a.postMessage(c.port1,[c.port1]);return String(await one(b,c.port2,[c.port2]))", lambda s: int(s) >= 200, [], 5, 99),
    "streams": ("const w=B('onmessage=async e=>{const {r,w}=e.data;let s=\"\";for await(const x of r)s+=x;const k=w.getWriter();await k.write(s+\"!\");await k.close();postMessage(1)}');let out='';const r=new ReadableStream({start(c){c.enqueue('a');c.enqueue('b');c.close()}}),k=new WritableStream({write(x){out+=x},close(){out+='.'}});await one(w,{r,w:k},[r,k]);return out", "ab!.", [], 5, 99),
    "clock": ("const t=performance.now(),w=B('onmessage=()=>setTimeout(()=>postMessage(performance.now()),2500)');await one(w,1);return String(performance.now()-t>=2500)", "true", [], 1.5, 99),
    "together": ("const s='onmessage=()=>{const t=Date.now();let n=0;while(Date.now()-t<400)n++;postMessage(n)}';const t=Date.now();const l=await Promise.all([1,2,3,4].map(()=>one(B(s),1)));return String(Date.now()-t<1100)", "true", [], 3, 99),
    "interval": ("B('setInterval(()=>postMessage(1),10)').onmessage=()=>{};return 'page'", "page", [], 6, 99),
    "drop": ("let n=0;for(let i=0;i<1500;i++){const w=B('for(;;);');if(i%3===0)await nap(0);w.terminate();n++}const w=B('postMessage(5)');return n+' '+await one(w)", "1500 5", ["--seconds", "25"], 15, 60),
    "eight": ("const s='onmessage=()=>{const t=Date.now();while(Date.now()-t<1000);postMessage(1)}';const l=await Promise.all(Array.from({length:8},()=>one(B(s),1)));return l.join('')", "11111111", ["--script-seconds", "5"], 5, 99),
    "endless": ("const l=[];for(let i=0;i<16;i++)l.push(one(B('for(;;);')));await nap(50);const r=await Promise.all(l);return String(r.filter(x=>/ran too long/.test(x)).length)", "16", ["--script-seconds", "2"], 8, 150),
    "wasm": ("const m=new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,3,2,0,0,7,5,1,1,102,0,0,10,14,2,9,0,3,64,16,1,12,0,11,11,2,0,11]);const w=B('onmessage=e=>{new WebAssembly.Instance(new WebAssembly.Module(e.data)).exports.f()}');w.postMessage(m);await nap(300);w.terminate();const x=B('onmessage=e=>{new WebAssembly.Instance(new WebAssembly.Module(e.data)).exports.f()}');return (await one(x,m)).slice(0,20)", lambda s: s.startswith("E a worker was ended"), ["--script-seconds", "1"], 5, 99),
    "wasm alone": ("const m=new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,7,5,1,1,102,0,0,10,9,1,7,0,3,64,12,0,11,11]);const w=B('onmessage=e=>{new WebAssembly.Instance(new WebAssembly.Module(e.data)).exports.f()}');w.postMessage(m);await nap(300);w.terminate();const x=B('onmessage=e=>{new WebAssembly.Instance(new WebAssembly.Module(e.data)).exports.f()}');return (await one(x,m)).slice(0,20)", None, ["--script-seconds", "1"], 5, 99),
    "flood": ("const w=B('for(;;)postMessage(\"x\".repeat(1000))');let n=0;return await new Promise(y=>{w.onerror=e=>{e.preventDefault();y('ended')};w.onmessage=()=>{n++}})", "ended", ["--script-seconds", "2"], 15, 520),
    "huge": ("const w=B('for(;;);');await nap(20);const b=new Uint8Array(5e7);for(let i=0;i<100;i++)w.postMessage(b);return 'alive'", None, ["--script-seconds", "4"], 12, 700),
    "huge back": ("const w=B('const b=new Uint8Array(5e7);for(;;)postMessage(b)');return await one(w)&&await new Promise(y=>{w.onerror=e=>{e.preventDefault();y('ended')};w.onmessage=()=>{}})", None, ["--script-seconds", "4"], 12, 700),
    "memory": ("return await one(B('const l=[];for(;;)l.push(new Uint8Array(1e6).fill(1))'))", lambda s: s.startswith("E a worker was ended because the page took more memory"), [], 8, 1200),
    "memory of 16": ("const l=[];for(let i=0;i<16;i++)l.push(one(B('const l=[];for(;;)l.push(new Uint8Array(1e6).fill(1))')));const r=await Promise.all(l);return String(r.filter(x=>/more memory/.test(x)).length>0)", None, [], 8, 1000),
    "bomb": ("globalThis.s='const s='+JSON.stringify('S')+';';const w=new Worker('bomb.js');await nap(1500);return 'page'", "page", [], 10, 200),
    "self": ("const w=B('onmessage=()=>postMessage(1);const c=new MessageChannel();c.port1.onmessage=()=>c.port2.postMessage(1);c.port2.onmessage=()=>c.port1.postMessage(1);c.port1.postMessage(1)');return String(await one(w,1))", "1", [], 14, 99),
    "waits": ("const w=B('try{importScripts(\"'+location.origin+'/slow.js\")}catch(e){}for(;;);');await nap(100);w.terminate();const x=B('postMessage(3)');return String(await one(x))", "3", [], 5, 99),
    "after end": ("const c=new MessageChannel(),w=B('onmessage=e=>{e.data.postMessage(1)}');const p=new Promise(y=>c.port1.onmessage=y);w.postMessage(c.port2,[c.port2]);await p;w.terminate();for(let i=0;i<1000;i++)c.port1.postMessage(new Uint8Array(1e5));await nap(50);return 'ok'", "ok", [], 5, 60),
    "none": ("return 'no worker'", "no worker", [], 3, 60),
}
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        p = self.path[1:].split("?")[0]; kind = "text/html"
        if p == "bomb.js": b = "for(let i=0;i<4;i++)new Worker('bomb.js')"; kind = "text/javascript"
        elif p == "slow.js": time.sleep(3); b = ""; kind = "text/javascript"
        else: b = f"<!doctype html><p>t</p><script>{B}window.done=(async()=>{{{PAGES[p.replace('%20', ' ')][0]}}})().catch(e=>'threw '+e)</script>" if p.replace("%20", " ") in PAGES else ""
        b = b.encode()
        try: self.send_response(200); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
        except OSError: pass
# On Linux the allocator of the engine keeps more ready for each thread, and a buffer that was given away is let go a little later. Measured there:
# 223, 145 and 175 MB. Three limits of their own, with a sixth more; all others are the same on both systems.
if sys.platform == "linux":
    for name, size in (("bytes", 260), ("drop", 170), ("endless", 205)): PAGES[name] = PAGES[name][:4] + (size,)
# No function of a Mac's JavaScriptCore ends WebAssembly that computes, also when it calls something: there the page ends and says so.
if sys.platform == "darwin": PAGES["wasm"] = PAGES["wasm"][:1] + (None,) + PAGES["wasm"][2:]
s = ThreadingHTTPServer(("127.0.0.1", 0), Handler); threading.Thread(target=s.serve_forever, daemon=True).start(); bad = 0
for name, (_, want, more, most, size) in PAGES.items():
    if len(sys.argv) > 2 and name not in sys.argv[2:]: continue
    t = time.time()
    try: p = subprocess.run([sys.argv[1], f"http://127.0.0.1:{s.server_address[1]}/{name.replace(' ', '%20')}", "--stats", "--seconds", "20", "--script", "done", *more], capture_output=True, text=True, timeout=40)
    except subprocess.TimeoutExpired: print("BAD  " + name + ": it hangs", flush=True); bad += 1; continue
    t = time.time() - t; out = p.stdout.strip(); stats = next((json.loads(l) for l in p.stderr.splitlines() if l.startswith('{"ms"')), {}); mb = stats.get("page_most_mb", 0)
    # Too much memory may also end the page, and then that is said.
    right = (out in ("alive", "ended", "true") or any(x in out + p.stderr for x in ("more memory than it may", "more than it may", "cannot be stopped"))) if want is None else want(out) if callable(want) else out == want
    ok = right and t < most and mb < size and "SIG" not in p.stderr; bad += not ok
    print(f"{'ok   ' if ok else 'BAD  '}{name}: {t:.1f} s, {mb} MB{'' if ok else ' ' + repr(out[:300]) + ' ' + p.stderr[-500:]}", flush=True)
sys.exit(bad > 0)
