#!/usr/bin/env python3
"""What scripts do with pages: elements by selectors, waiting, requests that are stopped, answered or changed, and what a page writes.

  python3 -I checks/scripts.py PROGRAM [NAME...]          the engine, with --for-scripts
  python3 -I checks/scripts.py --playwright [CHROME]      the same steps with Playwright, which must give the same answers"""
import base64, json, os, re, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LIST = """<!DOCTYPE html><title>List</title><h1>Things</h1>
<ul><li class=a data-n=1>One <b>bold</b></li><li class=a data-n=2>Two</li><li class="a last" data-n=3 style="display:none">Three</li></ul>
<label for=n>Your name</label><input id=n placeholder="Name here" value=old><label><input type=checkbox id=c> Agree</label>
<input id=ro readonly value=fixed><textarea id=t></textarea>
<select id=s><option value=r>Red<option value=g>Green</select>
<button id=save onclick="o.push('save')">Save</button><button aria-label="Save all" onclick="o.push('all')">x</button><button disabled id=off>Off</button>
<a href=/other title="Go there">Other page</a><img alt="A tree" src="data:,"><p data-testid=info>Info <span>text</span></p>
<div id=host></div><iframe src=/inner></iframe>
<script>window.o=[];const r=host.attachShadow({mode:'open'});r.innerHTML='<button onclick="o.push(1)">In the shadow</button>';
for(const k of ['keydown','input','change'])n.addEventListener(k,(e)=>o.push(k+(e.key?':'+e.key:'')));</script>"""
LATE = """<!DOCTYPE html><title>Late</title><div id=box></div><div id=gone>going</div><button id=b disabled onclick="document.title='clicked'">Later</button>
<div id=cover style="position:fixed;inset:0;background:#fffa">cover</div><button id=u onclick="document.title='under'">Under</button>
<script>let n=0;setTimeout(()=>{box.innerHTML='<p id=came>came</p>'},300);setTimeout(()=>gone.remove(),400);setTimeout(()=>{b.disabled=false},500);setTimeout(()=>cover.remove(),600);
setInterval(()=>{window.count=++n},100)</script>"""
SEEN = """<!DOCTYPE html><title>Seen</title><style>body{margin:0}.a{height:200px}.b{height:100px}#bt:hover{width:200px}#bt:hover+p{display:none}#bt,input{width:100px;height:20px;border:1px solid;padding:0;box-sizing:content-box}
:root{--m:1in}@page{size:640px 480px;margin:var(--m) 0}</style><div class=a><button id=bt>x</button><p id=para>para</p><input id=in></div><div style="height:2000px"></div><div class=b id=t></div><div style="overflow:auto;height:50px" id=s><div style="height:80px"></div><div id=u style="height:20px"></div></div>
<img id=i src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 20' width='80'/%3E"><img id=g src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"><img id=x src="data:image/png;base64,AAAA">
<script>window.l=[];const w=new IntersectionObserver((x)=>{for(const e of x)l.push(e.target.id+e.isIntersecting+e.intersectionRatio)},{threshold:[0,1]});w.observe(t);w.observe(u);
(async()=>{const o=[],rest=()=>new Promise((d)=>setTimeout(()=>{o.push(l.splice(0).sort().join());d()},150));await rest();scrollTo(0,9999);await rest();s.scrollTop=50;await rest();scrollTo(0,0);await rest();s.scrollTop=0;console.log('saw '+o.join(' | '))})()</script>"""
DRAWN = """<!DOCTYPE html><title>Drawn</title><body style="margin:0"><svg id=v width=400 height=200 viewBox="0 0 200 100" style="display:block"><g id=g transform="translate(10 20)"><rect id=r x=1 y=2 width=30 height=10 /></g>
<path id=p d="M0 0H30V40" /><circle id=c cx=5 cy=5 r=5 /><polygon id=o points="0,0 12,0 10,10" /></svg>"""
MOVES = """<!DOCTYPE html><title>Moves</title><button id=m style="position:absolute;left:0;top:50px">Moving</button><script>let x=0;m.onclick=()=>{document.title='at '+x};
(function go(){m.style.left=(x+=10)+'px';if(x<300)requestAnimationFrame(go)})()</script>"""
ASKS = """<!DOCTYPE html><title>Asks</title><p id=p>nothing</p><script>
const get=(u,o)=>fetch(u,o).then(async r=>r.status+' '+(await r.text())+' '+(r.headers.get('x-own')??''),e=>'failed');window.get=get;
console.log('hello',{a:1});console.warn('careful');setTimeout(()=>{throw new Error('broken')});
Promise.all([get('/data?x=1'),get('/data?x=2',{method:'POST',body:'sent'})]).then(l=>{p.textContent=l.join('|')})</script>"""
FILES = """<!DOCTYPE html><input type=file id=one onchange="o.push('change '+this.files.length)" oninput="o.push('input')"><input type=file id=many multiple><input id=text><script>window.o=[]</script>"""
PLAIN = """<!DOCTYPE html><title>Plain</title><p id=p onclick="this.textContent='clicked'">as it came</p><noscript><b>no scripts here</b></noscript><script>p.textContent='changed'</script><style>@media print{h1{display:none}}@media screen{h2{display:none}}</style><h1>screen</h1><h2>print</h2>"""
SENT = []
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        n = int(self.headers.get("Content-Length") or 0); body = self.rfile.read(n).decode(); path = self.path.split("?")[0]; SENT.append((self.command, self.path, body, self.headers.get("x-more")))
        p = {"/list": LIST, "/late": LATE, "/moves": MOVES, "/seen": SEEN, "/drawn": DRAWN, "/asks": ASKS, "/cookie": self.headers.get("Cookie", "none"), "/inner": "<button>In the frame</button>", "/tongue": self.headers.get("Accept-Language", ""), "/plain": PLAIN, "/files": FILES, "/other": "<title>Other</title><h1>Other</h1>", "/data": f"{self.command} {self.path} {body}{self.headers.get('x-more') or ''}"}.get(path)
        b = (p or "none").encode(); self.send_response(200 if p else 404); self.send_header("Content-Type", "text/plain" if path == "/data" else "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    do_POST = do_PUT = do_GET
s = ThreadingHTTPServer(("127.0.0.1", 0), Handler); threading.Thread(target=s.serve_forever, daemon=True).start(); BASE = f"http://127.0.0.1:{s.server_address[1]}"
class Wrong(Exception): pass

class Engine:
    """Speaks with the program. Lines without a number go to `lines`, and `owl/decide` is answered by `decide`."""
    def __init__(self, program, *more):
        self.p = subprocess.Popen([program, "--for-scripts", *more], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True); self.n = 0; self.lines = []; self.decide = None
        self.ask("initialize", protocolVersion="2025-06-18", capabilities={}, clientInfo={"name": "check", "version": "0"})
    def put(self, j): self.p.stdin.write(json.dumps(j, separators=(",", ":")) + "\n"); self.p.stdin.flush()
    def ask(self, method, **a):
        self.n += 1; self.put({"jsonrpc": "2.0", "id": self.n, "method": method, "params": a})
        while True:
            l = self.p.stdout.readline()
            if not l: raise SystemExit("the program has ended")
            r = json.loads(l)
            if r.get("id") == self.n: return r
            q = {**r["params"], "what": r["method"][4:]}; self.lines.append(q)
            if q["what"] == "decide": self.put({"jsonrpc": "2.0", "method": "owl/decide", "params": {"n": q["n"], **self.decide(q)}})
    def call(self, name, **a):
        r = self.ask("tools/call", name=name, arguments={k: v for k, v in a.items() if v is not None})
        if "error" in r: raise Wrong(r["error"]["message"])
        t = r["result"]["content"][0].get("text", "")
        if r["result"]["isError"]: raise Wrong(t)
        return t
    def open(self, path): return json.loads(self.call("open", url=BASE + path))["status"]
    def get(self, on, what, **a): return json.loads(self.call("find", on=on, get=what, **a))["found"][0][what]
    def many(self, on, what): return [x[what] for x in json.loads(self.call("find", on=on, get=what, many=100))["found"]]
    def count(self, on): return json.loads(self.call("find", on=on, many=1))["count"]
    def visible(self, on): return (self.many(on, "visible") or [False])[0]
    def click(self, on, **a): self.call("click", on=on, **a)
    def check(self, on, yes): self.call("click", on=on, set=yes)
    def fill(self, on, t, **a): self.call("type", on=on, text=t, **a)
    def type(self, on, t): self.call("type", on=on, text=t, each=True)
    def press(self, on, k): self.call("press", on=on, key=k)
    def over(self, on): self.call("mouse", on=on)
    def away(self): self.call("mouse", x=300, y=180)
    def in_life(self, path):
        """Opens a page as a library does, with `live`, and gives the first thing that it writes."""
        live = lambda tab, do, **a: json.loads(self.call("live", tab=tab, do=do, **{"with": a}))
        tab = live(None, "tab", user="one")["tab"]; live(tab, "set", setup={}); self.lines.clear(); live(tab, "open", url=BASE + path)
        for _ in range(100):
            live(tab, "run", ms=100)
            for x in self.lines:
                if x["what"] == "live" and "saw " in x.get("said", ""): self.call("close", tab=tab); return re.search(r"saw ([\w., |]*)", x["said"])[1]
    def script(self, code): t = self.call("script", code=f"return JSON.stringify(await(async()=>{{{code}}})())"); return json.loads(t) if t else None
    def with_it(self, on, code, many=None): return json.loads(self.call('script', on=on, many=many, code=f'return JSON.stringify({code})'))
    def wait(self, on, state, **a): self.call("wait", on=on, state=state, **a)
    def until(self, code, **a): self.call("wait", code="return " + code, **a)
    def sleep(self, ms): self.call("wait", ms=ms)
    def title(self): return self.script("return document.title")
    def url(self): return self.script("return location.pathname")
    def content(self, html): self.call("content", html=html)
    def route(self, url, do, **a): self.call("route", url=url, do=do, **a)
    def route_by(self, url, f): self.decide = f; self.call("route", url=url, do="ask")
    def unroute(self): self.call("route")
    def state(self): return json.loads(self.call("state"))
    def fresh(self, state): self.call("state", clear=True, **state)
    def pdf(self, **a): return base64.b64decode(json.loads(self.call("pdf", **a))["base64"])
    def upload(self, on, *files): self.call("upload", on=on, files=[{"name": n, "type": t, "base64": base64.b64encode(b).decode()} for n, t, b in files])
    def request(self, path, **a): r = json.loads(self.call("request", url=BASE + path, **a)); return r["status"], base64.b64decode(r["base64"]).decode()
    def media(self, m): self.call("look", media=m)
    def page_as(self, **a): self.call("look", language=a.get("language", ""), zone=a.get("zone", ""), scripts=a.get("scripts", True))
    def listen(self): self.call("listen", requests=True, console=True, bodies="**/data?x=2"); self.lines.clear()
    def heard(self):
        out = {"console": [(x["level"], x["text"].split("\n")[0]) for x in self.lines if x["what"] == "console"], "requests": [], "bodies": []}; by = {}
        for x in self.lines:
            if x["what"] == "request": by[x["n"]] = x; out["requests"].append((x["method"], x["url"][len(BASE):], x["kind"]))
            if x["what"] == "done" and "text" in x: out["bodies"].append(x["text"])
        out["statuses"] = sorted((x["url"][len(BASE):], x["status"]) for x in self.lines if x["what"] == "answer"); return out
    def end(self): self.p.stdin.close(); self.p.wait(20)

class Play:
    """The same with Playwright, whose words for some selectors are others."""
    def __init__(self, chrome=None):
        from playwright.sync_api import sync_playwright
        self.w = sync_playwright().start(); self.b = self.w.chromium.launch(executable_path=chrome or None); self.g = self.b.new_page(); self.l = []
    def on(self, s): s = re.sub(r"label=([^>]+?)(?= >>|$)", r'internal:label="\1"i', s); s = re.sub(r"testid=([^>]+?)(?= >>|$)", r'data-testid=\1', s); return self.g.locator(re.sub(r"(placeholder|alt|title)=([^>]+?)(?= >>|$)", r'internal:attr=[\1="\2"i]', s))
    def do(self, f):
        from playwright.sync_api import Error
        try: return f()
        except Error as e: raise Wrong(str(e))
    def open(self, path): return self.do(lambda: self.g.goto(BASE + path, wait_until="networkidle" if path != "/late" and path != "/moves" else "load").status)
    def one(self, l, what, **a):
        if what[0] == "@": return l.get_attribute(what[1:], **a)
        if what == "box": return l.bounding_box(**a)
        return {"text": l.text_content, "inner": l.inner_text, "html": l.inner_html, "value": l.input_value, "enabled": l.is_enabled, "editable": l.is_editable, "checked": l.is_checked}[what](**a)
    def get(self, on, what, time=None): return self.do(lambda: self.one(self.on(on), what, timeout=time))
    def many(self, on, what): return self.do(lambda: [self.one(l, what) for l in self.on(on).all()])
    def count(self, on): return self.on(on).count()
    def visible(self, on): return self.on(on).first.is_visible()
    def click(self, on, time=None, double=None): self.do(lambda: (self.on(on).dblclick if double else self.on(on).click)(timeout=time))
    def check(self, on, yes): self.on(on).set_checked(yes)
    def fill(self, on, t, time=None): self.do(lambda: self.on(on).select_option(label=t) if on == "#s" else self.on(on).fill(t, timeout=time))
    def type(self, on, t): self.on(on).press_sequentially(t)
    def press(self, on, k): self.on(on).press(k)
    def over(self, on): self.on(on).hover()
    def in_life(self, path):
        with self.g.expect_console_message() as m: self.g.goto(BASE + path)
        return m.value.text[4:]
    def away(self): self.g.mouse.move(300, 180)
    def script(self, code): return self.do(lambda: self.g.evaluate(f"async()=>{{{code}}}"))
    def with_it(self, on, code, many=None): return (self.on(on).evaluate_all if many else self.on(on).evaluate)(f'(e)=>{code}')
    def wait(self, on, state, time=None): self.do(lambda: self.on(on).first.wait_for(state=state, timeout=time))
    def until(self, code, time=None): self.do(lambda: self.g.wait_for_function(f"()=>{code}", timeout=time))
    def sleep(self, ms): self.g.wait_for_timeout(ms)
    def title(self): return self.g.title()
    def url(self): return self.g.url[len(BASE):]
    def content(self, html): self.g.set_content(html)
    def rule(self, r, do, **a):
        if do == "stop": r.abort()
        elif do == "answer": r.fulfill(status=a.get("status", 200), headers=a.get("head"), body=a.get("text", ""))
        else: r.continue_(headers={**r.request.headers, **a["head"]} if "head" in a else None, method=a.get("method"), post_data=a.get("text"))
    def route(self, url, do, **a): self.g.route(url, lambda r: self.rule(r, do, **a))
    def route_by(self, url, f): self.g.route(url, lambda r: self.rule(r, **f({"url": r.request.url, "method": r.request.method, "kind": r.request.resource_type})))
    def unroute(self): self.g.unroute_all()
    def state(self): return self.g.context.storage_state()
    def fresh(self, state): self.g = self.b.new_context(storage_state=state).new_page()
    def pdf(self, paper=None, margins=None, landscape=None, own=None):
        m = (margins or "0").split(); m = m if len(m) == 4 else m * 4
        size = {"width": paper.split()[0], "height": paper.split()[1]} if " " in (paper or "") else {"format": paper or "A4"}
        return self.g.pdf(**size, margin=dict(zip(("top", "right", "bottom", "left"), m)), landscape=landscape, prefer_css_page_size=own, print_background=True)
    def upload(self, on, *files): self.do(lambda: self.on(on).set_input_files([{"name": n, "mimeType": t, "buffer": b} for n, t, b in files]))
    def request(self, path, method="GET", head=None, text=None): r = self.g.context.request.fetch(BASE + path, method=method, headers=head, data=text); return r.status, r.text()
    def media(self, m): self.g.emulate_media(media=m or 'null')
    def page_as(self, **a): self.g = self.b.new_context(locale=a.get("language"), timezone_id=a.get("zone"), java_script_enabled=a.get("scripts", True)).new_page()
    def listen(self):
        self.l = {"console": [], "requests": [], "bodies": [], "statuses": []}; l = self.l
        self.g.on("console", lambda m: l["console"].append(({"warning": "warn"}.get(m.type, m.type), m.text))); self.g.on("pageerror", lambda e: l["console"].append(("uncaught", str(e))))
        self.g.on("request", lambda r: l["requests"].append((r.method, r.url[len(BASE):], r.resource_type)))
        def answer(r):
            l["statuses"].append((r.url[len(BASE):], r.status))
            if r.url.endswith("x=2"): self.late = r
        self.g.on("response", answer)
    def heard(self): self.l["bodies"].append(self.late.text()); self.l["statuses"].sort(); return self.l
    def end(self): self.b.close(); self.w.stop()

bad = 0; play = sys.argv[1] == "--playwright"; only = [] if play else sys.argv[2:]
b = Play(*sys.argv[2:3]) if play else Engine(sys.argv[1])
def says(name, f, want):
    global bad
    try: got = f()
    except Exception as e: got = f"wrong: {e}"
    ok = want(got) if callable(want) else got == want; bad += not ok; print(f"{'ok  ' if ok else 'BAD '} {name}" + ("" if ok else f": {got!r}, wanted {want if not callable(want) else 'something else'!r}")[:700], flush=True)
def part(name): return not only or name in only
fails = lambda *w: lambda got: isinstance(got, str) and got.startswith("wrong: ") and all(x in got for x in w)
def took(f, a, z): t = time.time(); f(); t = time.time() - t; return True if a <= t <= z else f"{t:.2f} s"

if part("find"):
    says("a page opens", lambda: b.open("/list"), 200)
    for on, n in (("li", 3), ("ul >> li.a", 3), ("li:visible", 2), ("li >> visible=true", 2), ("text=two", 1), ("text=\"Two\"", 1), ("text=\"two\"", 0), ("text=/^t(wo|hree)$/i", 2), ("li:has(b)", 1), ("li:has-text('bold')", 1), ("role=button", 4),
                  ("role=button[name=\"save\"i]", 1), ("internal:role=button[name=\"save\"i]", 2), ("role=button[name=\"Save\"]", 1), ("role=button[disabled]", 1), ("role=heading[level=1]", 1), ("role=listitem", 2), ("label=your name", 1), ("placeholder=name", 1), ("alt=tree", 1), ("title=go", 1), ("testid=info", 1),
                  ("//li[2]", 1), ("xpath=//b/..", 1), ("li >> nth=-1", 1), ("#nothing", 0), ("text=In the shadow", 1), ("iframe >> internal:control=enter-frame >> button", 1), ("li:nth-child(2), h1", 2), ("button:text-is('Save')", 1)):
        says(f"{on}: {n}", lambda: b.count(on), n)
    says("its text", lambda: b.get("li >> nth=0", "text"), "One bold"); says("as it is seen", lambda: b.get("testid=info", "inner"), "Info text"); says("its HTML", lambda: b.get("li >> nth=0", "html"), "One <b>bold</b>")
    says("texts of all", lambda: b.many("li", "text"), ["One bold", "Two", "Three"]); says("an attribute", lambda: b.get("a", "@href"), "/other"); says("one that is not there", lambda: b.get("a", "@rel"), None)
    says("a value", lambda: b.get("#n", "value"), "old"); says("visible", lambda: [b.visible(x) for x in ("#n", "li.last", "#nothing")], [True, False, False]); says("enabled", lambda: [b.get(x, "enabled") for x in ("#n", "#off")], [True, False])
    says("editable", lambda: [b.get(x, "editable") for x in ("#n", "#ro")], [True, False]); says("a place", lambda: sorted(b.get("#save", "box")), ["height", "width", "x", "y"])
    says("a script with an element", lambda: b.with_it("#save", "e.id+e.tagName"), "saveBUTTON"); says("with all that fit", lambda: b.with_it("li", "e.map(x=>x.dataset.n)", True), ["1", "2", "3"]); says("with one of a frame", lambda: b.with_it("iframe >> internal:control=enter-frame >> button", "[e.textContent,e.ownerDocument.defaultView===window]"), ["In the frame", True])
    says("several are a mistake", lambda: b.get("li", "text"), fails("strict mode violation", "3 elements")); says("a selector that is none", lambda: b.count("li["), fails("li["))
    says("nothing is waited for", lambda: b.get("#nothing", "text", time=300), lambda g: isinstance(g, str) and g.startswith("wrong: "))
if part("act"):
    b.open("/list")
    says("a click by role", lambda: (b.click("role=button[name=\"Save\"]"), b.script("return o"))[1], ["save"]); says("in a shadow root", lambda: (b.click("text=In the shadow"), b.script("return o"))[1], ["save", 1])
    says("a click on one of several", lambda: b.click("button"), fails("strict mode violation"))
    says("fill", lambda: (b.script("o.length=0"), b.fill("label=your name", "new"), b.get("#n", "value"), "input" in b.script("return o"))[2:], ("new", True))
    says("key by key", lambda: (b.script("o.length=0"), b.type("#n", "er"), b.get("#n", "value"), b.script("return o"))[2:], ("newer", ["keydown:e", "input", "keydown:r", "input"]))
    says("keys that take away", lambda: (b.press("#n", "Backspace"), b.press("#n", "Home"), b.press("#n", "Delete"), b.get("#n", "value"))[3], "ewe")
    says("the caret and what is chosen", lambda: (b.press("#n", "ArrowLeft"), b.type("#n", "-"), b.press("#n", "End"), b.press("#n", "Shift+ArrowLeft"), b.type("#n", "!"), b.press("#n", "Shift+a"), b.get("#n", "value"))[-1], "-ew!a")
    says("select all and write over it", lambda: (b.press("#n", "Control+a"), b.type("#n", "X"), b.get("#n", "value"))[2], "X"); says("a box", lambda: (b.check("#c", True), b.check("#c", True), b.get("#c", "checked"), b.check("#c", False), b.get("#c", "checked"))[2::2], (True, False))
    says("a choice", lambda: (b.fill("#s", "Green"), b.get("#s", "value"))[1], "g"); says("a text of lines", lambda: (b.fill("#t", "a\nb"), b.get("#t", "value"))[1], "a\nb")
    says("one that is off", lambda: b.click("#off", time=400), lambda g: isinstance(g, str) and g.startswith("wrong: ")); says("one that cannot be seen", lambda: b.click("li.last", time=400), lambda g: isinstance(g, str) and g.startswith("wrong: "))
    says("one that is read only", lambda: b.fill("#ro", "x", time=400), lambda g: isinstance(g, str) and g.startswith("wrong: ")); says("a link", lambda: (b.click("text=Other page"), b.wait("h1", "visible"), b.url(), b.title())[2:], ("/other", "Other"))
if part("wait"):
    for name, on, state in (("until it is there", "#came", "visible"), ("until it is gone", "#gone", "hidden"), ("until it is out of the page", "#gone", "detached")): b.open("/late"); says(name, lambda: b.wait(on, state), None)
    says("until something is true", lambda: b.until("window.count>=5"), None); says("a promise", lambda: b.until("Promise.resolve(window.count>=7)"), None); says("a time", lambda: took(lambda: b.sleep(500), 0.5, 0.9), True)
    says("the page goes on meanwhile", lambda: (lambda a: (b.sleep(350), b.script("return count") - a >= 3)[1])(b.script("return count")), True); says("not longer than allowed", lambda: took(lambda: says("  and it says so", lambda: b.wait("#never", "visible", time=500), fails("Timeout 500ms exceeded")), 0.48, 1), True)
    says("a script that fails", lambda: b.until("nothing.here", time=500), fails("nothing")); b.open("/late"); says("a click waits until it is enabled", lambda: (b.click("#b"), b.title())[1], "clicked"); b.open("/late"); says("and until nothing lies over it", lambda: (b.click("#u"), b.title())[1], "under")
    b.open("/moves"); says("and until it stands still", lambda: (b.click("#m"), b.title())[1], "at 300")
if part("content"):
    says("HTML of its own", lambda: (b.content("<title>Own</title><p>mine</p><script>document.title+=1</script>"), b.get("p", "text"), b.title())[1:], ("mine", "Own1"))
if part("route"):
    b.open("/list"); b.route("**/data*", "answer", status=201, head={"x-own": "yes", "content-type": "text/plain"}, text="mine")
    says("an answer of the script", lambda: (b.open("/asks"), b.wait("text=|", "visible"), b.get("#p", "text"))[2], "201 mine yes|201 mine yes"); says("nothing was sent", lambda: [x for x in SENT if x[1].startswith("/data")], [])
    b.route("**/data?x=1", "stop"); says("the newest rule counts", lambda: (b.open("/asks"), b.wait("text=|", "visible"), b.get("#p", "text"))[2], "failed|201 mine yes"); b.unroute()
    b.route("**/*x=2", "send", head={"x-more": "more"}); says("a request that is changed", lambda: (b.open("/asks"), b.wait("text=|", "visible"), b.get("#p", "text"))[2], "200 GET /data?x=1  |200 POST /data?x=2 sentmore "); b.unroute()
    b.route_by("**/data*", lambda r: {"do": "stop"} if r["method"] == "POST" else {"do": "answer", "status": 200, "text": r["kind"]}); says("the script decides", lambda: (b.open("/asks"), b.wait("text=|", "visible"), b.get("#p", "text"))[2], "200 fetch |failed"); b.unroute()
    b.route("http://nowhere.example/**", "answer", head={"content-type": "text/html"}, text="<title>Made up</title><p>page"); says("a page without a server", lambda: ((b.call("open", url="http://nowhere.example/a/b") if not play else b.g.goto("http://nowhere.example/a/b")), b.title())[1], "Made up"); b.unroute()
    says("without rules all is as before", lambda: (b.open("/asks"), b.wait("text=|", "visible"), b.get("#p", "text"))[2], "200 GET /data?x=1  |200 POST /data?x=2 sent ")
if part("listen"):
    b.listen(); b.open("/asks"); b.wait("text=|", "visible"); h = b.heard()
    says("what the page writes", lambda: [x[0] for x in h["console"]], ["log", "warn", "uncaught"]); says("in words", lambda: [w in t for w, (_, t) in zip(("hello", "careful", "broken"), h["console"])], [True] * 3)
    says("its requests", lambda: [tuple(x) for x in h["requests"] if "favicon" not in x[1]], [("GET", "/asks", "document"), ("GET", "/data?x=1", "fetch"), ("POST", "/data?x=2", "fetch")])
    says("the answers", lambda: [tuple(x) for x in h["statuses"] if "favicon" not in x[0]], [("/asks", 200), ("/data?x=1", 200), ("/data?x=2", 200)]); says("and one of them whole", lambda: h["bodies"], ["POST /data?x=2 sent"])
if part("state"):
    b.open("/list"); b.script("document.cookie='a=1; path=/';document.cookie='b=2; path=/; max-age=9000; SameSite=Strict';localStorage.setItem('k','v \\x22é');localStorage.setItem('l','2')"); b.script("return 1"); st = b.state()
    says("cookies come out", lambda: sorted((c["name"], c["value"], c["domain"], c["path"], c["httpOnly"], c["secure"], c["sameSite"], c["expires"] > time.time()) for c in st["cookies"]), [("a", "1", "127.0.0.1", "/", False, False, "Lax", False), ("b", "2", "127.0.0.1", "/", False, False, "Strict", True)])
    says("and what pages keep", lambda: [(o["origin"] == BASE, sorted((x["name"], x["value"]) for x in o["localStorage"])) for o in st["origins"]], [(True, [("k", 'v "é'), ("l", "2")])])
    st["cookies"][0]["value"] = "new"; b.fresh(st); b.open("/list"); says("they go in again", lambda: b.script("return [document.cookie.split('; ').sort().join(),localStorage.k,localStorage.length]"), [",".join(sorted(f"{c['name']}={c['value']}" for c in st["cookies"])), 'v "é', 2])
    b.fresh({"cookies": [], "origins": []}); b.open("/list"); says("and are gone in a fresh one", lambda: b.script("return [document.cookie,localStorage.length]"), ["", 0])
if part("upload"):
    b.open("/files"); text = "async()=>{const l=[];for(const f of %s.files)l.push([f.name,f.type,await f.text()]);return l}"
    says("a file", lambda: (b.upload("#one", ("a.txt", "text/plain", "é1".encode())), b.script("return (" + text % "one" + ")()"), b.script("return o"))[1:], ([["a.txt", "text/plain", "é1"]], ["input", "change 1"]))
    says("two of them", lambda: (b.upload("#many", ("a", "", b"1"), ("b.png", "image/png", b"2")), b.script("return (" + text % "many" + ")()"))[1], lambda g: isinstance(g, list) and [[x[0], x[2]] for x in g] == [["a", "1"], ["b.png", "2"]]); says("none any more", lambda: (b.upload("#one"), b.script("return one.files.length"))[1], 0)
    says("two for one", lambda: b.upload("#one", ("a", "", b"1"), ("b", "", b"2")), fails("wrong")); play or says("a field that takes none", lambda: b.upload("#text", ("a", "", b"1")), fails("wrong"))
if part("request"):
    b.open("/list"); b.script("document.cookie='who=me; path=/'")
    says("a request of its own", lambda: b.request("/data?y=1"), (200, "GET /data?y=1 ")); says("with more", lambda: b.request("/data", method="PUT", head={"x-more": "!"}, text="body"), (200, "PUT /data body!")); says("one that finds nothing", lambda: b.request("/nothing"), (404, "none"))
    says("a cookie goes along", lambda: b.request("/cookie"), lambda g: "who=me" in g[1])
if part("media"):
    b.open("/plain"); seen = lambda: [b.visible("h1"), b.visible("h2"), b.script("return matchMedia('print').matches")]
    says("as on a screen", seen, [True, False, False]); b.media("print"); says("as on paper", seen, [False, True, True]); b.media(""); says("and back", seen, [True, False, False])
if part("seen"):
    b.open("/seen")
    wide = lambda: b.script("return [bt.offsetWidth,para.offsetHeight>0]")
    says("before the mouse is there", wide, [102, True]); says("when it is", lambda: (b.over("#bt"), wide())[1], [202, False]); says("and gone again", lambda: (b.away(), wide())[1], [102, True])
    says("a click shows no focus", lambda: (b.click("#bt"), b.script("return [document.activeElement.id,bt.matches(':focus-visible')]"))[1], ["bt", False]); says("a key does", lambda: (b.away(), b.click("#in"), b.press("#in", "Shift+Tab"), b.script("return [document.activeElement.id,bt.matches(':focus-visible')]"))[3], ["bt", True])
    says("sizes of pictures in the page itself", lambda: b.script("return [i.naturalWidth,i.naturalHeight,g.naturalWidth,x.naturalWidth,await i.decode().then(()=>'ok'),await x.decode().catch((e)=>e.name)]"), [80, 40, 1, 0, "ok", "EncodingError"])
if part("drawn"):
    b.open("/drawn")
    says("elements of drawings", lambda: b.script("return [r instanceof SVGRectElement,r instanceof SVGGeometryElement,v.createSVGPoint().constructor.name,r.ownerSVGElement===v,g.nearestViewportElement===v]"), [True, True, "SVGPoint", True, True])
    says("lengths", lambda: b.script("r.width.baseVal.valueAsString='5';return [r.x.baseVal.value,r.getAttribute('width'),v.viewBox.baseVal.width,c.r.baseVal.value]"), [1, "5", 200, 5])
    says("where they lie", lambda: b.script("const f=(m)=>[m.a,m.d,m.e,m.f];return [f(r.getCTM()),f(r.getScreenCTM()),f(g.transform.baseVal.getItem(0).matrix)]"), [[2, 2, 20, 40], [2, 2, 20, 40], [1, 1, 10, 20]])
    says("along a line", lambda: b.script("const q=p.getPointAtLength(50);return [p.getTotalLength(),q.x,q.y,o.points.numberOfItems,c.isPointInFill(new DOMPoint(5,5)),c.isPointInFill(new DOMPoint(11,5))]"), [70, 30, 20, 3, True, False])
if part("life"): says("what comes into sight and goes", lambda: b.in_life("/seen"), "tfalse0,ufalse0 | ttrue1 | utrue1 | tfalse0,ufalse0")
if part("tongue"):
    b.page_as(language="de-DE", zone="Asia/Tokyo"); b.open("/list")
    says("the language", lambda: b.script("return [navigator.language,navigator.languages.join(),(1234.5).toLocaleString(),new Intl.NumberFormat().format(0.5),new Intl.DateTimeFormat().resolvedOptions().locale,new Date(0).toLocaleDateString()]"), ["de-DE", "de-DE", "1.234,5", "0,5", "de-DE", "1.1.1970"])
    says("the time zone", lambda: b.script("return [new Date(0).getHours(),Intl.DateTimeFormat().resolvedOptions().timeZone]"), [9, "Asia/Tokyo"]); b.open("/tongue"); says("what the website is told", lambda: b.get("body", "text"), lambda g: g.startswith("de-DE")); b.page_as()
if part("plain"):
    b.page_as(scripts=False); b.open("/plain"); says("scripts that do not run", lambda: b.get("#p", "text"), "as it came"); says("nor those of attributes", lambda: (b.click("#p"), b.get("#p", "text"))[1], "as it came"); says("what is there in their place", lambda: b.count("noscript >> b"), 1)
    says("those of the script itself do", lambda: b.script("return 1+1"), 2); b.page_as(); b.open("/plain"); says("they run again", lambda: b.get("#p", "text"), "changed")
def boxes(p): return [tuple(round(float(x) / 4) for x in m.split()[2:4]) for m in re.findall(rb"/MediaBox\s*\[([^\]]*)\]", p)]
if part("pdf"):
    b.content("<style>body{margin:0}div{height:1100px;background:#cde}</style><div>one</div>")
    says("a sheet without margins", lambda: boxes(b.pdf()), [(149, 211)]); says("margins leave less room", lambda: len(boxes(b.pdf(margins="2cm"))), 2); says("four of them", lambda: len(boxes(b.pdf(margins="1cm 2cm 0.5in 40px"))), 2)
    says("on its side", lambda: boxes(b.pdf(landscape=True)), [(211, 149)] * 2); says("a size of one's own", lambda: boxes(b.pdf(paper="400px 960px")), [(75, 180)] * 2)
    b.open("/seen"); says("a margin with a name", lambda: len(boxes(b.pdf(own=True))), 9)
    b.content("<style>@page{size:640px 480px;margin:0}@media print{p{display:none}}body{margin:0}div{height:900px}</style><p>on the screen</p><div>one</div>")
    says("the size of the page's own", lambda: boxes(b.pdf(own=True)), [(120, 90)] * 2); says("otherwise only how it lies counts", lambda: boxes(b.pdf(paper="Letter")), [(198, 153)] * 2)
b.end(); s.shutdown(); print("all as wanted" if not bad else f"{bad} bad"); sys.exit(bool(bad))
