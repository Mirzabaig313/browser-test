#!/usr/bin/env python3
"""Custom elements as shops and apps use them, registries for a part of a page, and style sheets in files that a script asks for.

  python3 -I checks/elements.py PROGRAM [NAME...]"""
import subprocess, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

FIELD = "class F extends HTMLElement{static formAssociated=true;static observedAttributes=['a'];constructor(){super();this.i=this.attachInternals();log('made',this.attributes.length,this.childNodes.length)}connectedCallback(){log('in',this.childNodes.length)}attributeChangedCallback(k,o,v){log(k,o,v)}formAssociatedCallback(f){log('form',f&&f.id)}formDisabledCallback(d){log('off',d)}formResetCallback(){log('reset')}}customElements.define('x-f',F);"
P = {
    # A field that the parser makes: first the constructor, then attributes, the document, the form; its children come last, and lists know them.
    "parser": (f"<script>{FIELD}</script><form id=f><x-f name=n a=1>one<b>two</b></x-f><button name=z>go</button></form><script>const e=document.querySelector('x-f');log(e.childNodes.length,f.elements.length);e.i.setFormValue('v\\nw');log(JSON.stringify([...new FormData(f)]));f.reset();e.remove()</script>",
               "made,0,0,a,,1,in,0,form,f,2,2,[[\"n\",\"v\\nw\"]],reset,form,"),
    "upgrade": (f"<form id=f><fieldset disabled><x-f a=1></x-f></fieldset></form><script>{FIELD}document.querySelector('fieldset').disabled=false;log(document.querySelector('x-f').matches(':defined'))</script>", "made,1,0,a,,1,in,0,form,f,off,true,off,false,true"),
    # What stands in a template is no element of the page yet.
    "template": ("<script>let n=0;customElements.define('x-t',class extends HTMLElement{constructor(){super();n++}})</script><template><x-t></x-t></template><script>const t=document.querySelector('template');log(n);t.content.cloneNode(true);log(n);document.importNode(t.content,true);log(n);document.body.append(t.content.cloneNode(true));log(n)</script>", "0,0,1,2"),
    "states": ("<style>x-s{color:red}x-s:state(on){color:lime}</style><x-s>a</x-s><script>customElements.define('x-s',class extends HTMLElement{constructor(){super();this.i=this.attachInternals()}});const e=document.querySelector('x-s'),c=()=>getComputedStyle(e).color;e.offsetWidth;log(c());e.i.states.add('on');log(c(),e.matches(':state(on)'));e.i.states.clear();log(c())</script>", "rgb(255, 0, 0),rgb(0, 255, 0),true,rgb(255, 0, 0)"),
    # Two registries know different classes by one name, also when one class is in both.
    "registry": ("<div id=h></div><script>class A extends HTMLElement{}class B extends HTMLElement{}customElements.define('x-r',A);const r=new CustomElementRegistry();r.define('x-r',B);r.define('x-q',A);const s=h.attachShadow({mode:'open',customElementRegistry:r});s.innerHTML='<x-r></x-r><x-q></x-q>';h.innerHTML='<x-r></x-r>';log(s.firstChild instanceof B,s.lastChild instanceof A,s.lastChild.localName,h.firstChild instanceof A,s.firstChild.customElementRegistry===r,h.customElementRegistry===customElements,new A().localName)</script>", "true,true,x-q,true,true,true,x-r"),
    "marked": ("<div id=d customelementregistry><x-m></x-m></div><script>let n=0;class M extends HTMLElement{constructor(){super();n++}}customElements.define('x-m',M);log(n,d.firstChild.customElementRegistry);customElements.initialize(d);log(n);log(d.outerHTML)</script>", "0,,1,<div id=\"d\" customelementregistry=\"\"><x-m></x-m></div>"),
    "closed": ("<script>customElements.define('x-w',class extends HTMLElement{constructor(){super();try{document.write('<i>bad</i>')}catch(e){log(e.name)}}})</script><x-w></x-w><script>log(document.querySelector('i'))</script>", "InvalidStateError,"),
    # Sheets in files: nobody fetches them before a script asks, and those of another website keep their rules for themselves.
    "sheet": ("<link rel=stylesheet href=/s.css><p id=p>a</p><script>log(getComputedStyle(p).color,getComputedStyle(p).getPropertyValue('--k'),document.styleSheets[0].cssRules.length,document.styleSheets[0].cssRules[0].selectorText);document.styleSheets[0].insertRule('p{color:blue}',2);log(getComputedStyle(p).color)</script>", "rgb(0, 128, 0),7,2,p,rgb(0, 0, 255)"),
    "foreign": ("<link rel=stylesheet href=http://localhost:PORT/s.css><p id=p>a</p><script>try{log(document.styleSheets[0].cssRules.length)}catch(e){log(e.name)}log(getComputedStyle(p).color)</script>", "SecurityError,rgb(0, 128, 0)"),
    "unasked": ("<link rel=stylesheet href=/never.css><p id=p>a</p><script>log(document.styleSheets.length)</script>", "1"),
}
asked = []
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        asked.append(self.path); css = self.path.endswith(".css")
        b = ("p{color:green;--k:7}\n@media print{p{color:red}}" if css else "<!DOCTYPE html><title>t</title><body><pre id=out></pre><script>const all=[];const log=(...a)=>{all.push(...a);out.textContent=all.join()}</script>" + P[self.path[1:]][0].replace("PORT", str(s.server_address[1]))).encode()
        self.send_response(200); self.send_header("Content-Type", "text/css" if css else "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
s = ThreadingHTTPServer(("127.0.0.1", 0), Handler); threading.Thread(target=s.serve_forever, daemon=True).start(); bad = 0
for name, (_, want) in P.items():
    if sys.argv[2:] and name not in sys.argv[2:]: continue
    r = subprocess.run([sys.argv[1], "--log", f"http://127.0.0.1:{s.server_address[1]}/{name}"], capture_output=True, text=True, timeout=40); got = r.stdout + r.stderr
    ok = want in r.stdout and not (name == "unasked" and "/never.css" in asked); bad += not ok; print(f"{'ok  ' if ok else 'BAD '} {name}" + ("" if ok else f": {got[:700]!r}, wanted {want!r}"), flush=True)
s.shutdown(); print("all as wanted" if not bad else f"{bad} bad"); sys.exit(bool(bad))
