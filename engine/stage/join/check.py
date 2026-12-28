#!/usr/bin/env python3
"""check.py DIR   3D through the keeper: opening again, what must not be sent twice, the answers without the card, and 3D after a click.

DIR has owl-keeper, owl-world and libowl_stage.dylib. It prints what came; `different` must be 0, and each address is asked for once. It ends with 1 when something is BAD."""
import http.server,threading,subprocess,time,json,os,sys,signal,re
# `--card-beside` behind DIR: the card has a process of its own, as always on Linux.
BESIDE=["--card-beside"] if "--card-beside" in sys.argv or sys.platform=="linux" else []
K=os.path.abspath(sys.argv.pop(1)); HERE=os.path.dirname(os.path.abspath(__file__)); G=open(HERE+"/gl.html").read(); GP=open(HERE+"/gpu.html").read()
gl=re.search(r"<script>(.*)</script>",G,re.S)[1].replace("document.title = 'gl ' + [...b]","document.body.append('GL ' + [...b])")
dump="""const out = {}; for (const k of ['webgl', 'webgl2']) { const g = document.createElement('canvas').getContext(k), o = out[k] = {}; const all = {}; for (let p = g; p; p = Object.getPrototypeOf(p)) for (const n of Object.getOwnPropertyNames(p)) { let v; try { v = g[n]; } catch { continue; } if (typeof v === 'number') all[n] = v; }
const ex = g.getSupportedExtensions(); o.ex = ex; for (const e of ex) { const x = g.getExtension(e); for (const n in x) if (typeof x[n] === 'number') all[e + n] = x[n]; } const show = (v) => v && typeof v === 'object' ? (v.length !== undefined ? [...v] : String(v)) : v;
for (const n in all) o[n] = show(g.getParameter(all[n])); o.un = show(g.getParameter(37446)); o.at = g.getContextAttributes(); for (const s of [35632, 35633]) for (let p = 0x8DF0; p <= 0x8DF5; p++) { const f = g.getShaderPrecisionFormat(s, p); o['p' + s + p] = [f.rangeMin, f.rangeMax, f.precision]; } o.err = g.getError(); o.lost = g.isContextLost(); }
"""
P={"/gl":f"<body><canvas id=c width=200 height=120></canvas><script>{gl}</script>",
"/gpu":re.sub("document.title = 'gpu ' \\+ format","document.body.append('GPU ' + format)",GP),
"/ask":f"<body><script>{dump} navigator.gpu.requestAdapter().then((a) => {{ out.a = [[...a.features], a.info.vendor, a.info.architecture, a.info.description]; for (const k in a.limits) out['l' + k] = a.limits[k]; const p = document.createElement('p'); p.textContent = JSON.stringify(out); document.body.append(p); }});</script>",
"/post":f"<body><canvas id=c width=200 height=120></canvas><script>fetch('/api', {{ method: 'POST', body: 'same' }}).then((r) => r.text()).then((t) => {{ document.body.append('answer ' + t + ' '); {gl} }});</script>",
"/other":f"<body><canvas id=c width=200 height=120></canvas><script>fetch('/api', {{ method: 'POST', body: 'x' + Math.random() }}).then((r) => r.text()).then((t) => {{ {gl} }});</script>",
"/both":f"<body><canvas id=c width=200 height=120></canvas><script>const post = (u, b) => fetch(u, {{ method: 'POST', body: b }}).then((r) => r.text(), () => 'no answer').then((t) => document.body.append(u + ' ' + t + ' ')); post('/a', 'x' + Math.random()).then(() => {{ {gl} }}).then(() => {{ post('/b', 'y'); document.body.append('text of the page '); }});</script>",
"/fly":f"<body><canvas id=c width=200 height=120></canvas><script>fetch('/slow', {{ method: 'POST', body: 'a' }}).then((r) => r.text()).then((t) => document.body.append('slow ' + t)); {gl}</script>",
"/late":f"<body><canvas id=c width=200 height=120></canvas><button onclick=\"go()\">View in 3D</button><script>function go() {{ document.body.append('clicked '); {gl} }}</script>",
"/late2":f"<body><canvas id=c width=200 height=120></canvas><button onclick=\"go()\">View in 3D</button><script>const g0 = document.getElementById('c').getContext('webgl2'); document.body.append(g0.getParameter(7938)); function go() {{ const p = g0.createProgram(); document.body.append('clicked ' + p + g0.isContextLost()); }}</script>",
"/form":"<body><form method=post action=/formed><input name=a value=1><button>Send</button></form>"}
# The same with the name of the function put together from pieces: the keeper cannot see before that these want the card.
for p in ("/other","/both"): P[p+"-hidden"]=re.sub(r"\.getContext\(", "['get' + 'Context'](", P[p]); assert P[p+"-hidden"]!=P[p]
log=[]; n=[0]; bad=[0]
def tell(first,*x):
    bad[0]+=first=="BAD"; print(first,*x,flush=True)
class H(http.server.BaseHTTPRequestHandler):
    protocol_version="HTTP/1.1"
    def log_message(s,*a): pass
    def out(s,b,t="text/html"): b=b.encode(); s.send_response(200); s.send_header("Content-Type",t); s.send_header("Content-Length",str(len(b))); s.end_headers(); s.wfile.write(b)
    def do_GET(s): log.append("GET "+s.path); s.out(P.get(s.path,"none"))
    def do_POST(s):
        b=s.rfile.read(int(s.headers.get("Content-Length",0))); log.append("POST "+s.path); n[0]+=1
        if s.path=="/slow": time.sleep(.5)
        s.out(P["/gl"]+"<p>formed "+b.decode() if s.path=="/formed" else f"number {n[0]}")
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); U=f"http://127.0.0.1:{srv.server_port}"
def run(path,*a):
    log.clear(); t=time.time(); r=subprocess.run([K+"/owl-keeper",*BESIDE,*a,U+path],capture_output=True,text=True,timeout=40); return round((time.time()-t)*1000),r.stdout.strip().split("\n\n",1)[-1],[l for l in r.stderr.splitlines() if "sandbox_ext" not in l and l],list(log)
class Agent:
    def __init__(s,*a): s.p=subprocess.Popen([K+"/owl-keeper",*BESIDE,*a],stdin=-1,stdout=-1,stderr=subprocess.DEVNULL,text=True); s.n=0
    def tool(s,name,**a):
        s.n+=1; s.p.stdin.write(json.dumps({"jsonrpc":"2.0","id":s.n,"method":"tools/call","params":{"name":name,"arguments":a}})+"\n"); s.p.stdin.flush(); r=json.loads(s.p.stdout.readline())["result"]; return ("ERROR " if r["isError"] else "")+r["content"][0]["text"].replace("\n"," | ")[:420]
if __name__=="__main__":
    for p in () if "short" in sys.argv else ("/gl","/gpu","/post","/other","/fly"):
        for a in ([],["--with-3d"]): print(p,a,*[str(x)[:330] for x in run(p,*a)],flush=True)
    x,y=[json.loads(run("/ask",*a,"--script","document.querySelector('p').textContent")[1]) for a in ([],["--with-3d"])]
    d=[(k,q,x[k].get(q),y[k].get(q)) for k in ("webgl","webgl2") for q in y[k] if x[k].get(q)!=y[k][q]]+[(q,x.get(q),y[q]) for q in y if not q.startswith("webgl") and x.get(q)!=y[q]]
    print("ask: values",sum(len(y[k]) for k in ("webgl","webgl2"))+len(y)-2,"different",len(d),d[:8]); bad[0]+=bool(d); print("GETs for ask:",log)
    for page in ("/late","/late2"):
        g=Agent(); print(g.tool("open",url=U+page)); print(" click:",g.tool("click",item=0)); print(" read:",g.tool("read")); print(" open again:",g.tool("open",url=U+page)); print(" click:",g.tool("click",item=0)); g.p.stdin.close(); g.p.wait()
    # Another body each time. The scripts of these pages say that they draw in 3D, so they have it from the start and nothing is opened again.
    for page,sent in (("/other",{"/api":1}),("/both",{"/a":1,"/b":1})):
        g=Agent(); log.clear(); t=g.tool("open",url=U+page); time.sleep(.3); got={u:log.count("POST "+u) for u in sent}
        tell("with 3D at once" if "GL 128" in t and "without" not in t and got==sent and log.count("GET "+page)==1 else "BAD",page,t,log); g.p.stdin.close(); g.p.wait()
    # Here nobody can know it before: the page stays readable without 3D, and the website gets each request once. A card with a process of its own can come
    # at any time, so there the page draws at once.
    for page,sent in (("/other-hidden",{"/api":1}),("/both-hidden",{"/a":1,"/b":1})):
        g=Agent(); log.clear(); t=g.tool("open",url=U+page); time.sleep(.3); got={u:log.count("POST "+u) for u in sent}; tell("with 3D at once" if BESIDE and "GL 128" in t and "without" not in t and got==sent and log.count("GET "+page)==1 else "without 3D" if not BESIDE and "is shown without it" in t and got==sent and log.count("GET "+page)==1 else "BAD",page,t,log)
        t=g.tool("open",url=U+page); tell(" open again: with 3D" if "GL 128" in t and "without" not in t else "BAD",t); g.p.stdin.close(); g.p.wait()
    g=Agent(); print(g.tool("open",url=U+"/form")); log.clear(); print(" send:",g.tool("click",item=1),log); g.p.stdin.close(); g.p.wait()
    print("BAD" if bad[0] else "good",bad[0]); sys.exit(bad[0]>0)
