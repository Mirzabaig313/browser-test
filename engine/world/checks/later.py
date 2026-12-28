#!/usr/bin/env python3
"""later.py KEEPER [NAMES]   parts of a page that come later: `<template for>` and the instructions that mark their place."""
import json, subprocess, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SETTER = """const at=(s)=>{const d=document.createElement('div');d.innerHTML=s;return d.innerHTML};const doc=(s)=>new DOMParser().parseFromString(s,'text/html').body.innerHTML;"""
CASES = [("start only", '<div><?start name="p">Old</div><template for="p">New</template>', "<div>New</div>"),
    ("start and end", '<div><?start name="p">Old<?end> x</div><template for="p">New</template>', "<div>New x</div>"),
    ("marker", '<div>a <?marker name="p"> b</div><template for="p">X</template>', "<div>a X b</div>"),
    ("the first of two", '<div><?marker name="a"> <?marker name="a"></div><template for="a">X</template>', '<div>X <?marker name="a"?></div>'),
    ("one after the other", '<div><?marker name="b"> c</div><template for="b">X<?marker name="b"></template><template for="b">Y</template>', "<div>XY c</div>"),
    ("the inner of two", '<div><?start name="a">N<?start name="b"> c <?end> d</div><template for="b">X</template>', '<div><?start name="a"?>NX d</div>'),
    ("nothing named", '<div><?marker name="">o</div><template for="">N</template>', '<div><?marker name=""?>o</div><template for="">N</template>'),
    ("left open", '<div><?start name="p">Old<?end></div><template for="p"><span>New</template>', "<div><span>New</span></div>"),
    ("twice the same name", '<div><?marker name="p" name="q"></div><template for="p">N</template>', '<div><?marker name="p" name="q"?></div><template for="p">N</template>'),
    ("SVG", '<svg><?marker name="s"></svg><template for="s"><circle/><rect/></template>', "<svg><circle></circle><rect></rect></svg>"),
    ("a table", '<table><tbody><?marker name="r"></tbody></table><template for="r"><tr><td>1</td></tr></template>', "<table><tbody><tr><td>1</td></tr></tbody></table>")]
P = {
    "made by scripts": (SETTER + f"const all_={json.dumps(CASES)};for(const [k,s,w] of all_)for(const [n,f] of [['inside',at],['document',doc]]){{const g=f(s);if(g!==w)log(k,n,g)}}log('end')".replace("</", "<\\/"), "end"),
    "in the page": ("""log(document.getElementById('one').innerHTML,ran,document.querySelectorAll('template').length,document.head.querySelector('meta[name=later]')!==null,document.querySelector('#two b').textContent)""",
        "<i>new</i>|1|0|true|deep",
        """<div id=one><?start name="one">old<?end></div><div id=two><?marker name="two"></div><script>window.ran=0</script><template for=one><i>new</i><script>ran++;document.currentScript.remove()</script></template><template for=two><p><?marker name="three"></p></template><template for=three><b>deep</b></template><template for=head><meta name=later></template>"""),
    "what an instruction says": ("""const d=document.createElement('div');d.innerHTML='<p><?marker name="x"><\\/p>';const p=d.firstChild.firstChild;log(p.getAttribute('name'));p.setAttribute('b','<"');log(p.data,p.getAttribute('b'),p.hasAttribute('c'),p.getAttributeNames().join());p.data='x';log(p.hasAttributes(),new ProcessingInstruction('a','b="c"').getAttribute('b'))""",
        """x|name="x" b="&lt;&quot;"|<"|false|name,b|false|c"""),
    "text for a place": ("""const d=document.createElement('div');d.innerHTML='<b>1<\\/b>';d.appendHTMLUnsafe('<i>2<\\/i>');d.prependHTMLUnsafe('0');const w=d.streamAppendHTMLUnsafe().getWriter();w.write('<u>');w.write('3<\\/u>');w.close().then(()=>log(d.innerHTML))""",
        "0<b>1</b><i>2</i><u>3</u>"),
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        k = P[self.path[1:].replace("%20", " ")]
        b = f"<!DOCTYPE html><head><?marker name=\"head\"><title>t</title></head><body>{k[2] if len(k) > 2 else ''}<pre id=out></pre><script>const all=[];const log=(...a)=>{{all.push(...a.map(String));out.textContent=all.join('|')}};{k[0]}</script>".encode()
        self.send_response(200); self.send_header("Content-Type", "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)


s = ThreadingHTTPServer(("127.0.0.1", 0), Handler); threading.Thread(target=s.serve_forever, daemon=True).start(); bad = 0
for name, (_, want, *_) in P.items():
    if sys.argv[2:] and name not in sys.argv[2:]: continue
    r = subprocess.run([sys.argv[1], "--log", "--script", "new Promise(y=>setTimeout(()=>y(document.getElementById('out').textContent),50))", f"http://127.0.0.1:{s.server_address[1]}/{name.replace(' ', '%20')}"], capture_output=True, text=True, timeout=40)
    ok = r.stdout.strip() == want; bad += not ok; print(f"{'ok  ' if ok else 'BAD '} {name}" + ("" if ok else f": {(r.stdout + r.stderr)[:900]!r}, wanted {want!r}"), flush=True)
s.shutdown(); print("all as wanted" if not bad else f"{bad} bad"); sys.exit(bool(bad))
