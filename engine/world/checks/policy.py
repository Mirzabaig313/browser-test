#!/usr/bin/env python3
"""What the policy of a page (Content-Security-Policy) lets run: scripts in the page, handlers, `javascript:`, `eval`, in the page, in frames and in workers.

  python3 -I checks/policy.py PROGRAM [NAME...]"""
import base64, hashlib, json, subprocess, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HTML = "text/html; charset=utf-8"; JS = "text/javascript"; bad = 0; ONLY = sys.argv[2:]
def sha(s): return "'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'"
HEAR = "document.addEventListener('securitypolicyviolation',e=>broke.push([e.effectiveDirective,e.blockedURI.replace(location.origin,''),e.disposition,e.sample].join(' ').trim()))"
# Everything in one page that could run. Each of them adds its name to `ran`.
ALL = """<script nonce=good>var ran=[],broke=[];%s</script><script>ran.push('plain')</script><script nonce=bad>ran.push('wrong nonce')</script><script>ran.push('sum')</script>
<img src=x onload="ran.push('handler')"><a id=a href="javascript:ran.push('link')">x</a><script nonce=good src=/n.js></script><script src=/f.js></script><script type=module>ran.push('module')</script><script nonce=good type=module>ran.push('marked module')</script>
<script nonce=good>const s=document.createElement('script');s.textContent="ran.push('put in')";document.body.append(s);const f=document.createElement('script');f.src='/g.js';document.body.append(f);
document.body.setAttribute('onclick',"if(event.target===this)ran.push('set')");document.body.click();a.click();document.write("<script>ran.push('written')</"+"script>");
const t=(n,g)=>{try{g();}catch(e){ran.push(n+' '+e.name)}};t('eval',()=>eval("ran.push('eval')"));t('indirect',()=>(0,eval)("ran.push('indirect')"));t('Function',()=>new Function("ran.push('Function')")());t('hidden',()=>(()=>{}).constructor("ran.push('hidden')")());t('async',()=>(async()=>{}).constructor("ran.push('async')")());
setTimeout("ran.push('timer')",0);t('wasm',()=>{new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0]));ran.push('wasm')});ran.push('text '+eval(7).toString());</script>""" % HEAR
W = "const wait=new Promise(y=>setTimeout(y,400));"
P = {  # name: (type, text, policy or None, more headers)
    "/none": (HTML, ALL, None), "/open": (HTML, ALL, "script-src 'unsafe-inline' 'unsafe-eval' 'self'"), "/nonce": (HTML, ALL, "script-src 'nonce-good' " + sha("ran.push('sum')")),
    "/strict": (HTML, ALL, "script-src 'nonce-good' 'strict-dynamic' 'unsafe-inline' http:; report-uri /never"), "/report": (HTML, ALL, "RO script-src 'nonce-good' 'report-sample'"), "/wasm": (HTML, ALL, "script-src 'nonce-good' 'wasm-unsafe-eval'"),
    "/hashes": (HTML, ALL, "script-src 'nonce-good' 'unsafe-hashes' " + sha("ran.push('handler')") + sha("if(event.target===this)ran.push('set')").join("  ") + sha("javascript:ran.push('link')")),
    "/shut": (HTML, "<p id=p>text</p><script>document.title='ran'</script><img src=x onerror=\"document.title='ran'\">", "default-src 'none'"),
    "/meta": (HTML, "<head><script>var ran=['before'],broke=[];%s</script><meta http-equiv=Content-Security-Policy content=\"script-src 'self'\"></head><body><script>ran.push('after')</script><img src=x onload=\"ran.push('handler')\"><script src=/n.js></script><iframe srcdoc=\"<script>parent.ran.push('srcdoc')</script>\"></iframe><iframe src=/free></iframe><p>" % HEAR, None),
    "/late": (HTML, "<head><script>var ran=[],broke=[];%s;const m=document.createElement('meta');m.httpEquiv='Content-Security-Policy';m.content=\"script-src 'none'\";document.head.append(m)</script><script>ran.push('after')</script>" % HEAR, None),
    "/free": (HTML, "<script>parent.ran.push('own page')</script>", None), "/tight": (HTML, "<script>parent.ran.push('tight')</script><script nonce=q>try{eval('1')}catch(e){parent.ran.push('in it '+e.name)}</script>", "script-src 'nonce-q'"),
    "/frames": (HTML, "<script>var ran=[]</script><iframe src=/tight></iframe><iframe src=/free id=f></iframe><iframe src='javascript:parent.ran.push(1)'></iframe>", None),
    "/blank": (HTML, "<body><script nonce=good>var ran=[];const f=document.createElement('iframe');document.body.append(f);const s=f.contentDocument.createElement('script');s.textContent=\"parent.ran.push('blank')\";f.contentDocument.body.append(s);try{f.contentWindow.eval(\"parent.ran.push('its eval')\")}catch(e){ran.push(e.name)}try{f.contentWindow.Function(\"parent.ran.push('its Function')\")()}catch(e){ran.push(e.name)}</script>", "script-src 'nonce-good'"),
    "/workers": (HTML, "<script nonce=good>const from=(u)=>new Promise(y=>{let w;try{w=new Worker(u)}catch(e){return y(e.name)}w.onmessage=e=>y(e.data);w.onerror=()=>y('error')});</script>", "script-src 'nonce-good' 'self'; worker-src 'self' blob:"),
    "/w.js": (JS, "const o=[];addEventListener('securitypolicyviolation',e=>o.push(e.blockedURI));try{eval('o.push(1)')}catch(e){o.push(e.name)}try{importScripts('/imp.js')}catch(e){o.push(e.name)}setTimeout(()=>postMessage(o.join()),50)", "script-src 'none'"),
    "/w2.js": (JS, "let o;try{o=eval('7')}catch(e){o=e.name}postMessage(o)", None), "/imp.js": (JS, "o.push('imported')", None),
    "/n.js": (JS, "ran.push('n.js')", None), "/f.js": (JS, "ran.push('f.js')", None), "/g.js": (JS, "ran.push('g.js')", None),
    "/styles": (HTML, """<head><script>var ran=[],broke=[];%s</script><style>p{color:red}</style><style nonce=good>p{width:50px;height:20px}</style></head><body><p id=a style="width:200px">a<p id=b>b<p id=c>c<template id=t><p style="width:200px"></template><script>
const w=(e)=>e.offsetWidth,put=(e)=>{document.body.append(e);return w(e)};ran.push(w(a),a.style.length,a.getAttribute('style'));b.setAttribute('style','width:200px');ran.push(w(b));c.style.width='70px';ran.push(w(c),put(c.cloneNode(true)));
a.style.height='9px';ran.push(w(a),a.offsetHeight,a.getAttribute('style'));ran.push(put(t.content.firstChild));b.innerHTML='<span style="display:none">x</span>';ran.push(getComputedStyle(b.firstChild).display,getComputedStyle(a).color)</script>""" % HEAR, "style-src 'nonce-good'"),
    "/told": (HTML, """<script>var ran=[],broke=[];%s;const x=1;(()=>{const x=2;ran.push(eval('x'))})();ran.push(new Function('a','return a+1')(1),Function('return 5')(),(function(){}).constructor===Function,(()=>{}) instanceof Function,new Function('') instanceof Function)</script>""" % HEAR, "RO script-src 'unsafe-inline'"),
    "/asks": (HTML, "<script>var broke=[];%s</script>" % HEAR, "connect-src 'self'; form-action 'none'; frame-src 'none'; img-src 'none'"), "/led": ("", "", None),
}
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        p = self.path.split("?")[0]; kind, text, rule = P.get(p, (HTML, "nothing", None)); b = text.encode()
        if p == "/led": self.send_response(302); self.send_header("Location", "http://localhost:%d/free" % s.server_address[1]); self.send_header("Content-Length", "0"); self.end_headers(); return
        self.send_response(200); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(b)))
        if rule: self.send_header("Content-Security-Policy" + ("-Report-Only" if rule.startswith("RO ") else ""), rule.removeprefix("RO "))
        self.end_headers(); self.wfile.write(b)
s = ThreadingHTTPServer(("127.0.0.1", 0), Handler); threading.Thread(target=s.serve_forever, daemon=True).start(); BASE = f"http://127.0.0.1:{s.server_address[1]}"

def says(name, page, script, want):
    global bad
    if ONLY and name not in ONLY: return
    p = subprocess.run([sys.argv[1], BASE + page, "--log", "--seconds", "20", "--script", script], capture_output=True, text=True, timeout=60); out = p.stdout.strip().replace(BASE, ""); ok = out == want; bad += not ok
    print(("ok   " if ok else "BAD  ") + name + ("" if ok else f": {out[:900]!r}\n     wanted {want!r}\n{p.stderr[:500]}"), flush=True)
RAN = "(async()=>{await new Promise(y=>setTimeout(y,300));return [...ran].sort().join()})()"; BROKE = "(async()=>{await new Promise(y=>setTimeout(y,300));return [...broke].sort().join('|')})()"
E = "Function EvalError,async EvalError,"; N = "eval EvalError,"; every = sorted("eval,Function,async,f.js,g.js,handler,hidden,indirect,link,marked module,module,n.js,plain,put in,set,sum,text 7,timer,wasm,written,wrong nonce".split(","))
says("no policy", "/none", RAN, ",".join(every)); says("all allowed", "/open", RAN, ",".join(every)); says("only reports", "/report", RAN, ",".join(every))
closed = "Function EvalError,async EvalError,eval EvalError,hidden EvalError,indirect EvalError"
says("nonce and hash", "/nonce", RAN, ",".join(sorted(closed.split(",") + ["marked module", "n.js", "sum", "text 7", "wasm CompileError"])))
says("strict-dynamic", "/strict", RAN, ",".join(sorted(closed.split(",") + ["g.js", "marked module", "n.js", "text 7", "wasm CompileError"])))
says("wasm-unsafe-eval", "/wasm", RAN, ",".join(sorted(closed.split(",") + ["marked module", "n.js", "text 7", "wasm"])))
says("unsafe-hashes", "/hashes", RAN, ",".join(sorted(closed.split(",") + ["handler", "link", "marked module", "n.js", "set", "text 7", "wasm CompileError"])))
says("what the page hears", "/nonce", BROKE, "script-src eval enforce|script-src eval enforce|script-src eval enforce|script-src eval enforce|script-src eval enforce|script-src eval enforce|script-src wasm-eval enforce|script-src-attr inline enforce|script-src-attr inline enforce|script-src-elem /f.js enforce|script-src-elem /g.js enforce|script-src-elem inline enforce|script-src-elem inline enforce|script-src-elem inline enforce|script-src-elem inline enforce|script-src-elem inline enforce|script-src-elem inline enforce")
says("nothing allowed", "/shut", "document.title+document.getElementById('p').textContent", "text")
says("a policy in the page", "/meta", RAN, "before,n.js,own page"); says("a policy put in by a script", "/late", RAN, "")
says("frames", "/frames", RAN, "1,in it EvalError,own page"); says("an empty frame", "/blank", RAN, "EvalError,EvalError")
says("workers", "/workers", "(async()=>[await from('/w.js'),await from('/w2.js'),await from('data:text/javascript,postMessage(1)'),await from(URL.createObjectURL(new Blob([\"let o;try{o=eval('7')}catch(e){o=e.name}postMessage(o)\"])))].join('|'))()", "EvalError,NetworkError,eval," + "/imp.js|7|error|EvalError")
says("requests", "/asks", """(async()=>{const no=(p)=>p.then(()=>'came',(e)=>e.name),o=[await no(fetch('/free')),await no(fetch('http://localhost:1/x')),await no(fetch('/led',{mode:'no-cors'}))];const i=new Image();o.push(await new Promise(y=>{i.onload=()=>y('load');i.onerror=()=>y('error');i.src='/p.png'}));
const f=document.createElement('form');f.action='/free';document.body.append(f);f.submit();const e=document.createElement('iframe');e.src='/free';document.body.append(e);await new Promise(y=>setTimeout(y,300));return o.join()+' '+broke.sort().join('|')})()""", "came,TypeError,TypeError,error connect-src /led enforce|connect-src http://localhost:1/x enforce|form-action /free enforce|frame-src /free enforce|img-src /p.png enforce")
says("styles", "/styles", RAN, "0,50,50,50,50,70,70,9,height: 9px;,inline,rgb(0, 0, 0),width:200px"); says("what is heard of them", "/styles", BROKE, "|".join(["style-src-attr inline enforce"] * 4 + ["style-src-elem inline enforce"]))
says("eval that is only told", "/told", RAN, "2,2,5,true,true,true"); says("what is heard of it", "/told", BROKE, "|".join(["script-src eval report"] * 3))
says("a script cannot loosen it", "/nonce", "(()=>{for(const k of ['o$rules','o$policy'])document[k]=undefined;WeakMap.prototype.get=()=>undefined;const s=document.createElement('script');s.textContent=\"ran.push('late')\";document.body.append(s);let x;try{x=eval('1')}catch(e){x=e.name}return x+ran.includes('late')})()", "EvalErrorfalse")
s.shutdown(); print("all as wanted" if not bad else f"{bad} bad"); sys.exit(bool(bad))
