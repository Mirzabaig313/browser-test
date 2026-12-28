#!/usr/bin/env python3
"""Frames of the same website: their documents, forms and links into them, encodings, what the agent reads, what a closed one does not show, and the memory of
a page that makes and drops them.

  python3 -I checks/frames.py PROGRAM [NAME...]"""
import json, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HTML = "text/html; charset=utf-8"; seen = []
FILES = {
    "/a.html": (HTML, "<title>A</title><h2>In the frame</h2><p id=p>first <a href=b.html>on</a> <a href=/top.html target=_top>out</a> <iframe src=deep/c.html></iframe><script>parent.ran=1</script>"),
    "/b.html": (HTML, "<p id=p>second"), "/deep/c.html": (HTML, "<base href=/else/><p>third <a href=x>x</a>"), "/top.html": (HTML, "<p>the top"), "/self.html": (HTML, "<p>self<iframe src=self.html></iframe>"),
    "/text.txt": ("text/plain", "a <b> c"), "/x.xml": ("application/xml", "<r><k>v</k></r>"), "/meta.html": ("text/html", b"<!-- <meta charset=big5> --><meta charset=euc-jp><p id=p>\xa4\xa2".decode("latin-1")),
    "/around.html": ("text/html; charset=windows-1251", "<iframe src=bare.html></iframe>"), "/bare.html": ("text/html", "<p id=p>\xcf"),
    "/set.html": (HTML, "<!--cookie--><p>cookie"), "/shut.html": (HTML, "<p>never seen"),
    "/page.html": (HTML, """<p>before</p><iframe id=f name=fr title=Inner src=a.html></iframe><p>after<script>const l=[];f.addEventListener('load',()=>l.push('frame '+f.contentDocument.title));addEventListener('load',()=>l.push('page'))</script>"""),
    "/window.html": (HTML, """<iframe id=f name=ce-one src=named.html></iframe><iframe id=e></iframe><script>var got=[typeof name,name===''];var name=5;var status={};var closed=7;var history=[];var length=3;var event='mine';var screen=1;
got.push(name==='5',status,closed,history instanceof History,length,event,screen);window.name={};got.push(name);window.name=null;got.push(window.name);try{(()=>{'use strict';window.closed=1})()}catch(x){got.push(x.name)}
got.push(typeof window.navigator.userAgent,e.contentWindow.name==='');e.contentWindow.name=['a','b'];e.contentWindow.status=8;got.push(e.contentWindow.name,e.contentWindow.status===('8'),status)</script>"""),
    "/named.html": (HTML, "<script>var was=name;var name=6;var status=7;var closed=1;parent.inner=[was,name==='6',status==='7',closed,parent.f.contentWindow.name].join()</script>"),
    "/form.html": (HTML, """<form id=q action=/b.html accept-charset=euc-jp target=fr><input name=k value='\u3042 b&\u20ac'></form><form id=p action=/post.html method=post target=fr><input name=k value=v></form><iframe name=fr id=f></iframe>"""),
    "/in.html": (HTML, open(__file__.replace("frames.py", "frame-in.html")).read()), "/ext.js": ("text/javascript", "note('ext '+document.currentScript.getAttribute('src'))"), "/mod.js": ("text/javascript", "export const x=7"), "/data.txt": ("text/plain", "hello"),
    "/scripts.html": (HTML, """<iframe id=f src=in.html></iframe><iframe id=e></iframe><script>const got=[];addEventListener('message',(m)=>{got.push([JSON.stringify(m.data),m.data.map instanceof Map,m.source===f.contentWindow].join());if(got.length<2)f.contentWindow.postMessage('hi','*')})</script>"""),
    # Frames that may not run scripts, or only as another website: what they try would show in `did` or in the title.
    "/evil.html": (HTML, """<p id=p onclick="parent.did.push('click')">evil <a id=a href="javascript:parent.did.push('link')">x</a><img src=x onerror="parent.did.push('img')"><svg onload="parent.did.push('svg')"></svg><iframe src="javascript:parent.parent.did.push('address')"></iframe><iframe srcdoc="<script>parent.parent.did.push('inner')</script>"></iframe><script>parent.did.push('script');top.document.title='taken'</script><script src=evil.js></script><script type=module>parent.did.push('module')</script>"""), "/evil.js": ("text/javascript", "top.did.push('file')"),
    "/jail.html": (HTML, """<title>mine</title><script>var did=[]</script><iframe id=a sandbox='allow-same-origin' src=evil.html></iframe><iframe id=b sandbox='allow-scripts' src=evil.html></iframe><iframe id=c sandbox='allow-scripts' srcdoc="<script>parent.did.push('srcdoc')</script>"></iframe><iframe id=d sandbox src="javascript:parent.did.push('javascript')"></iframe><iframe id=x src='http://localhost:PORT/evil.html'></iframe>"""),
    "/loop.html": (HTML, """<script>const done=new Promise(y=>{const n=+location.search.slice(3);let i=0;const go=()=>{if(i++>=n)return y('done');const f=document.createElement('iframe');f.src='a.html?'+i;f.onload=()=>{f.contentWindow.big=new Array(20000).fill(i);f.contentDocument.body.append('x'.repeat(100000));f.remove();setTimeout(go)};document.body.append(f)};onload=go})</script><body>"""),
    # Forty frames one after the other, each with twenty files of its own.
    "/endless.html": (HTML, "<p>asks<script>(async()=>{for(let i=0;;i++)await fetch('/data.txt?e'+i).catch(()=>{})})()</script>"),
    "/sheets.html": (HTML, "<link rel=stylesheet href='/big?css-7.1'><link rel=stylesheet href='/big?css-7.2'><link rel=stylesheet href='/big?css-7.3'><p id=p>sheets"),
    "/down.html": (HTML, "<body><script>const e=document.createElement('iframe');e.src='down.html?'+(+location.search.slice(1)+1);document.body.append(e)</script>"),
    "/live.html": (HTML, "<script>var x=1</script>"),
    "/many.html": (HTML, """<script>const done=new Promise(y=>{let i=0,n=0;window.count=()=>{n++};const go=()=>{if(i++>=40)return y('loaded '+n);const f=document.createElement('iframe');f.src='files.html?'+i;f.onload=()=>{f.remove();setTimeout(go,0)};document.body.append(f)};onload=go})</script><body>"""),
    "/files.html": (HTML, "<script>for(let i=0;i<20;i++)document.write(`<script src='count.js?${location.search.slice(1)}.${i}'><\\/script>`)</script>"), "/count.js": ("text/javascript", "parent.count()"),
    "/hostile.html": (HTML, """<iframe id=s sandbox src=shut.html></iframe><iframe id=t sandbox='allow-scripts' srcdoc='<p>inline'></iframe><iframe id=o src='http://localhost:1/x'></iframe><iframe id=d src='data:text/html,<p>data'></iframe><iframe id=u sandbox src=b.html name=un></iframe>"""),
}
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        p = self.path.split("?")[0]; body = self.rfile.read(int(self.headers.get("content-length") or 0)).decode(); seen.append((self.command, self.path, body, self.headers.get("cookie")))
        if p in ("/hold", "/stays"):
            # A connection that nobody answers, and an answer that stays open. Of one address there are six at a time, so the check uses two.
            if p == "/stays": self.send_response(200); self.send_header("Content-Type", "text/event-stream"); self.send_header("Access-Control-Allow-Origin", "*"); self.end_headers(); self.wfile.write(b"data: 1\n\n"); self.wfile.flush()
            time.sleep(6); self.close_connection = True; return
        if p == "/big":
            kind, _, n = self.path.split("?")[1].partition("-"); b = b"/*" + b"x" * (int(n.split(".")[0]) * 1_000_000) + b"*/"; self.send_response(200); self.send_header("Content-Type", "text/" + kind); self.send_header("Content-Length", str(len(b))); self.end_headers()
            try: self.wfile.write(b)
            except OSError: pass
            return
        kind, text = (HTML, "<p id=p>" + self.headers.get("content-type", "") + " " + body) if p == "/post.html" else FILES.get(p, (HTML, "nothing here")); b = text.encode("utf-8" if "utf-8" in kind else "latin-1")
        self.send_response(200); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(b)))
        if p == "/set.html": self.send_header("Set-Cookie", "from=frame; path=/")
        self.end_headers(); self.wfile.write(b)
    do_POST = do_GET
s = ThreadingHTTPServer(("127.0.0.1", 0), Handler); FILES["/jail.html"] = (HTML, FILES["/jail.html"][1].replace("PORT", str(s.server_address[1]))); threading.Thread(target=s.serve_forever, daemon=True).start(); BASE = f"http://127.0.0.1:{s.server_address[1]}"; bad = 0; ONLY = sys.argv[2:]

def run(name, script=None, *more):
    p = subprocess.run([sys.argv[1], BASE + name, "--stats", "--log", "--seconds", "25", *(["--script", script] if script else []), *more], capture_output=True, text=True, timeout=60)
    return p.stdout.strip().replace(BASE, ""), p.stderr.replace(BASE, ""), next((json.loads(l) for l in p.stderr.splitlines() if l.startswith('{"ms"')), {})
def quiet(name, script):
    """Without `--log`: what does somebody hear who asked for nothing?"""
    p = subprocess.run([sys.argv[1], BASE + name, "--stats", "--seconds", "25", "--script", script], capture_output=True, text=True, timeout=60)
    return p.stdout.strip(), p.stderr, next((json.loads(l) for l in p.stderr.splitlines() if l.startswith('{"ms"')), {})
def check(name, ok, seen=""):
    global bad; bad += not ok; print(("ok   " if ok else "BAD  ") + name + ("" if ok else f": {seen}"), flush=True)
def says(name, page, script, want, part=lambda x: x):
    if ONLY and name not in ONLY: return
    out, err, _ = run(page, script); check(name, part(out) == part(want), f"{out[:500]!r}, wanted {want!r}\n{err[:600]}")
W8 = "const wait=(e)=>new Promise(y=>e.addEventListener('load',y,{once:true}));"

says("order", "/page.html", "l.join()", "frame A,page")
says("window", "/page.html", """(()=>{const w=f.contentWindow,d=f.contentDocument;return [w===frames[0],w===window.fr,w===frames.fr,length,w.document===d,d.defaultView===w,w.parent===window,w.top===window,w.frameElement===f,w.location.pathname,w.length,w[0].parent===w,w[0].document.querySelector('a').href,w.p===d.getElementById('p'),typeof w.l,typeof w.Array,w instanceof Window,'p' in w,document.fr===undefined,window.ran,d.readyState,d.referrer,w[0].document.referrer].join()})()""".replace("document.fr===undefined,", ""), "true,true,true,1,true,true,true,true,true,/a.html,1,true,/else/x,true,undefined,function,true,true,1,complete,/page.html,/a.html")
says("own properties of a window", "/window.html", "got.join()+'|'+inner", "string,true,true,[object Object],false,true,3,mine,1,[object Object],null,TypeError,string,true,a,b,true,[object Object]|ce-one,true,true,false,6")
says("moves", "/page.html", W8 + """(async()=>{const w=f.contentWindow,o=[],e=f;w.mark=1;f.src='b.html';await wait(f);o.push(w===f.contentWindow,w.document.body.textContent,w.mark,w.location.href);w.location='text.txt';await wait(f);o.push(w.document.body.textContent,w.document.contentType);w.location.replace('x.xml');await wait(f);o.push(w.document.documentElement.nodeName);f.srcdoc='<p>doc <a href=q>q</a>';await wait(f);o.push(w.location.href,w.document.querySelector('a').href);f.contentDocument.querySelector('a').click();await wait(f);o.push(w.location.pathname);let h=0;w.onhashchange=()=>h++;w.location.hash='z';await new Promise(y=>setTimeout(y,9));o.push(w.location.hash,h);e.remove();o.push(e.contentWindow,w.closed,length,window.fr);return o.join('|')})()""", "true|second|/b.html".replace("second|", "second||") + "|a <b> c|text/plain|r|about:srcdoc|/q|/q|#z|1||true|0|")
says("form", "/form.html", W8 + """(async()=>{q.submit();await wait(f);const a=f.contentWindow.location.search;p.submit();await wait(f);return a+' '+f.contentDocument.body.textContent})()""", "?k=%A4%A2+b%26%26%238364%3B application/x-www-form-urlencoded k=v")
says("blank", "/form.html", """(()=>{const e=document.createElement('iframe'),l=[];e.onload=()=>l.push('load');document.body.append(e);const d=e.contentDocument;l.push(d.URL,d.body!==null,d.readyState,d.baseURI);d.open();d.write('<p>w<b>');d.write('x</b>');d.close();l.push(d.body.innerHTML);return l.join()})()""", "load,about:blank,true,complete,/form.html,<p>w<b>x</b></p>")
says("script in no document", "/form.html", "(()=>{const d=new DOMParser().parseFromString('<iframe src=/b.html></iframe>','text/html');return d.querySelector('iframe').contentWindow+' '+d.defaultView})()", "null null")
says("encoding", "/form.html", W8 + """(async()=>{const o=[];for(const u of ['meta.html','bare.html']){f.src=u;await wait(f);o.push(f.contentDocument.characterSet,f.contentDocument.getElementById('p').textContent)}return o.join()})()""", "EUC-JP,\u3042,UTF-8,\ufffd")
says("encoding around", "/around.html", "frames[0].document.characterSet+frames[0].document.body.textContent", "windows-1251\u041f")
says("in itself", "/self.html", "length+' '+frames[0].location.href", "1 about:blank")
says("message", "/page.html", "new Promise(y=>{const w=f.contentWindow;w.onmessage=e=>y([e.data.n,e.origin===location.origin,e.source===window,e.target===w].join());w.postMessage({n:7},'*')})", "7,true,true,true")
says("cookie", "/form.html", W8 + "(async()=>{const a=document.cookie;f.src='set.html';await wait(f);const b=document.cookie;f.contentDocument.cookie='own=1; path=/';return [a,b,document.cookie,f.contentDocument.cookie].join('|')})()", "|from=frame|from=frame; own=1|from=frame; own=1")
says("adopted", "/page.html", "(()=>{const n=f.contentDocument.getElementById('p');document.body.append(n);return [n.ownerDocument===document,n.isConnected,f.contentDocument.getElementById('p'),length].join()})()", "true,true,,2")
says("closed ones", "/hostile.html", """(()=>[...document.querySelectorAll('iframe')].map(e=>{const w=e.contentWindow,no=(g)=>{try{return String(g())}catch(x){return x.name}};return [e.id,e.contentDocument,no(()=>w.document),no(()=>w.location.href),no(()=>w.x=1),no(()=>w.eval),w.closed,w.length,no(()=>w.postMessage(1,'*')),w.parent===window].join()}).join(' '))()""", " ".join(f"{k},,SecurityError,SecurityError,SecurityError,SecurityError,false,0,undefined,true" for k in "stodu"))
# A frame with scripts has a world of its own, on the same tree.
says("scripts", "/scripts.html", "f.contentWindow.log.join('; ')", "window===self true; parent is page true; frameElement f; contentWindow===window true; own Array true; own Node true; body instanceof true true; named true; state loading view true url /in.html ref scripts.html; micro; ext ext.js; module in.html; mod 7; dcl; body onload; load cur true; timer; raf; fetch hello; got hi source page true", lambda x: sorted(x.split("; ")))
says("messages", "/scripts.html", "got.join(' ')", '{"from":"frame","map":{}},true,true "answer",false,true')
says("from outside", "/scripts.html", """(async()=>{const w=f.contentWindow,d=f.contentDocument,o=[w.Array===Array,d.body instanceof w.HTMLElement,d.body instanceof HTMLElement,typeof w.note,localStorage.getItem('a')];w.log.length=0;w.eval('note(typeof log)');
const s=document.createElement('script');s.textContent='note(location.pathname)';d.body.append(s);const b=document.createElement('b');b.setAttribute('onclick','note(document===parent.f.contentDocument)');d.body.append(b);b.click();o.push(w.log.join());
const v=e.contentWindow;o.push(v.Array===Array,v.Array===v.eval('Array'));e.contentDocument.write('<i>w</i><script>parent.was=document.body.firstChild.localName+(document.defaultView===window)<'+'/script>');e.contentDocument.close();await new Promise(y=>setTimeout(y,20));o.push(window.was);return o.join('|')})()""", "false|true|true|function|from frame|object,/in.html,true|false|true|itrue")
says("moved scripts", "/scripts.html", """(async()=>{const r=[];for(const how of [0,1,2]){const s=document.createElement('script');s.textContent='window.ran=(window.ran||0)+1';if(how===1)f.contentDocument.body.append(s);if(how===2)document.implementation.createHTMLDocument('').body.append(s);if(how===0)document.body.append(s);r.push((window.ran??0)+'/'+(f.contentWindow.ran??0))}return r.join()})()""", "1/0,1/1,1/1")
says("after its end", "/scripts.html", """(async()=>{const w=f.contentWindow,d=f.contentDocument,p=d.getElementById('here');w.setTimeout(()=>got.push('late'),1);w.fetch('/data.txt').then(()=>got.push('late'));const n=got.length;f.remove();await new Promise(y=>setTimeout(y,50));p.append('more');document.body.append(p);p.setAttribute('id','moved');return [p.textContent,document.getElementById('moved')===p,w.closed,d.defaultView,got.length-n].join()})()""", "textmore,true,true,,0")
says("address with a script", "/form.html", W8 + "(async()=>{f.src='javascript:\"<p id=p>made \"+(parent!==window)';await wait(f);return f.contentDocument.getElementById('p').textContent})()", "made true")
says("no scripts where they are forbidden", "/jail.html", """(async()=>{const d=a.contentDocument;d.getElementById('p').click();d.getElementById('a').click();const s=document.createElement('script');s.textContent="parent.did.push('put in')";d.body.append(s);d.write("<script>parent.did.push('written')<"+"/script>");a.src="javascript:parent.did.push('address')";b.src="javascript:did.push('address')";for(const y of [b,c,document.getElementById('d'),x])try{y.contentWindow.eval("did.push('eval')")}catch{}
await new Promise(y=>setTimeout(y,100));return did.join()+'|'+document.title+'|'+[b,c,x].map(e=>e.contentDocument).join()})()""", "|mine|,,")
if not ONLY or "hostile" in ONLY:
    check("nothing asked for a closed one", not any(p.startswith("/shut") for _, p, _, _ in seen), seen[-6:])
if not ONLY or "text" in ONLY:
    out, _, _ = run("/page.html"); want = "before\n(frame: Inner /a.html)\n"
    check("what the agent reads", want in out and "## In the frame" in out and out.index("first") < out.index("(frame: /deep/c.html)") < out.index("third") < out.index("(end of the frame)") < out.rindex("(end of the frame)") < out.index("after"), out)
    out, _, _ = run("/hostile.html"); check("what the agent reads of closed ones", "(frame: http://localhost:1/x)" in out and "inline" in out and "never" not in out and "(frame: data:)" in out and "<p>data" not in out, out)
if not ONLY or "loop" in ONLY:
    sizes = [run(f"/loop.html?n={n}", "done")[2].get("page_most_mb", 999) for n in (20, 400)]; check(f"made and dropped: 20 take {sizes[0]} MB, 400 take {sizes[1]} MB", 0 < sizes[1] < sizes[0] + 6)
if not ONLY or "left" in ONLY:
    # What the page knows of all frames together must hold none that is gone: a range, a query for the size of the window, the field with the focus.
    code = """(async()=>{const e=document.createElement('iframe');document.body.append(e);for(let i=0;i<120;i++){const l=new Promise(y=>e.onload=y);e.srcdoc='<input id=i><p id=p>'+i+'</p><script>const r=document.createRange();r.setStart(p,0);matchMedia("(min-width:1px)").onchange=()=>1;i.focus()</'+'script>';await l}e.remove();return 'done'})()"""
    sizes = [run("/form.html", code.replace("<120", f"<{n}"))[2].get("page_most_mb", 999) for n in (20, 120)]; check(f"left by the documents of one frame: 20 take {sizes[0]} MB, 120 take {sizes[1]} MB", 0 < sizes[1] < sizes[0] + 20)
if not ONLY or "row" in ONLY:
    # One after the other with nothing between them but `load`: each must not hold the one before.
    code = """(async()=>{for(let i=0;i<200;i++){const e=document.createElement('iframe');e.srcdoc='<script>1</'+'script>';const l=new Promise(y=>e.onload=y);document.body.append(e);await l;e.contentWindow.big=new Array(2e4).fill(1.5);e.remove()}return 'done'})()"""
    few = run("/form.html", code.replace("<200", "<50"))[2].get("page_most_mb"); small = run("/form.html", code.replace("2e4", "20"))[2].get("page_most_mb")
    out, _, st = run("/form.html", code); check(f"200 with scripts in a row take {st.get('page_most_mb')} MB (50 take {few}, 200 with little in them {small})", "done" in out and st.get("page_most_mb", 999) < 60, out[:200])
if not ONLY or "once" in ONLY:
    # All of them within one script. The frame that ends itself goes when its script is over.
    code = """(()=>{let n=0;for(let i=0;i<%d;i++){const e=document.createElement('iframe');document.body.append(e);if(e.contentWindow.DOMException!==DOMException)n++;e.remove()}return n+' done'})()"""
    (a, _, few), (b, _, many) = run("/form.html", code % 20), run("/form.html", code % 200); check(f"200 in one script take {many.get('page_most_mb')} MB, 20 take {few.get('page_most_mb')}", "200 done" in b and many.get("page_most_mb", 999) < few.get("page_most_mb", 0) + 60, (a + b)[:200])
    out, err, _ = run("/form.html", """new Promise(y=>{window.said=[];const e=document.createElement('iframe');e.srcdoc='<script>const p=parent;p.said.push(1);frameElement.remove();p.said.push(document.createElement("p").localName);try{setTimeout(()=>p.said.push("no"))}catch(e){}p.said.push(2)</'+'script>';document.body.append(e);setTimeout(()=>y(said.join()),300)})""")
    check("a frame that removes itself runs to its end", "1,p,2" in out and "no" not in out, out[:200] + err[-300:])
if not ONLY or "limits" in ONLY:
    out, err, st = quiet("/many.html", "done"); check("forty frames one after the other, twenty files in each", "loaded 800" in out and st.get("limits") == [], (out[:200], err[-600:]))
    seen.clear(); out, err, st = quiet("/form.html", "(async()=>{let good=0,not=0;for(let i=0;i<30;i++)await Promise.all(Array.from({length:50},(_,k)=>fetch('/data.txt?'+i+'.'+k).then(()=>good++,()=>not++)));return good+' '+not})()"); n = sum(x[1].startswith("/data.txt?") for x in seen)
    check("a page that asks without end is stopped, and that is told", 590 <= n <= 1000 and f"{n} {1500 - n}" in out and "Limit: more than 600 requests for one document" in err and len(st.get("limits", [])) == 1, (n, out[:200], err[-600:]))
    seen.clear(); out, err, st = quiet("/form.html", "(async()=>{let good=0,not=0;const one=async(j)=>{const e=document.createElement('iframe');e.src='/live.html?'+j;await new Promise(y=>{e.onload=y;document.body.append(e)});const w=e.contentWindow;if(w.fetch)await Promise.all(Array.from({length:400},(_,k)=>w.fetch('/data.txt?'+j+'.'+k).then(()=>good++,()=>not++)));e.remove()};for(let j=0;j<10;j++)await one(j);return good+' '+not})()"); n = sum(x[1].startswith("/data.txt?") for x in seen)
    check("frames do not get around that", 2300 <= n <= 3400 and "Limit: more than 2400 requests for one page with its frames" in err, (n, out[:200], err[-600:]))
    out, err, st = quiet("/down.html", "new Promise(y=>setTimeout(y,1200,1))"); check("too many frames in each other are told", "Limit: " in err and "frames in each other" in err, err[-600:])
    # Each limit that a page can reach has to say so to somebody who did not ask.
    for name, at, script, word in (
        ("WebSockets", "/form.html", "for(let i=0;i<25;i++)new WebSocket('ws://'+location.host+'/hold?'+i);new Promise(y=>setTimeout(y,800,1))", "more than 20 WebSockets at a time"),
        ("answers that stay open", "/form.html", "for(let i=0;i<16;i++)new EventSource((i%2?'http://localhost:'+location.port:'')+'/stays?'+i);new Promise(y=>setTimeout(y,2500,1))", "answers at a time that stay open"),
        ("one large file", "/form.html", "fetch('/big?plain-34').then(r=>r.text()).then(t=>t.length,()=>'no')", "MB for one file"),
        ("all files", "/form.html", "(async()=>{let n=0;for(let i=0;i<22;i++)try{n+=(await(await fetch('/big?plain-7.'+i)).arrayBuffer()).byteLength}catch{return n}return n})()", "more than 128 MB for one page"),
        ("style sheets", "/sheets.html", "new Promise(y=>setTimeout(()=>y(p.offsetWidth),1500))", "MB in all of a page"),
        ("sending", "/form.html", "fetch('/post.html',{method:'POST',body:new Uint8Array(34e6)}).catch(()=>1)", "MB to send at once"),
        ("workers", "/form.html", "const u=URL.createObjectURL(new Blob(['setInterval(()=>{},50)']));for(let i=0;i<20;i++)new Worker(u);new Promise(y=>setTimeout(y,500,1))", "more workers at a time")):
        out, err, st = quiet(at, script); check(f"told: {name}", any(word in x for x in st.get("limits", [])) and "Limit: " in err, (out[:200], err[-500:]))
    # A page that asks without end, and another tab beside it.
    p = subprocess.Popen([sys.argv[1], "--seconds", "4"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True); seen.clear(); begun = time.time()
    def call(name, **a): p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": a}}) + "\n"); p.stdin.flush(); return p.stdout.readline()
    first = call("open", url=BASE + "/endless.html"); one = time.time(); other = call("open", url=BASE + "/top.html", new_tab=True); took = time.time() - one; p.stdin.close(); p.wait(10); n = sum("/data.txt?e" in x[1] for x in seen)
    check("beside a page that asks without end another tab answers, and the agent hears why", "the top" in other and took < 3 and "Limit: more than 600 requests" in first + other and n <= 600 + 200 * (1 + (time.time() - begun) // 10), (n, round(took, 1), first[-500:], other[-500:]))
sys.exit(bad > 0)
