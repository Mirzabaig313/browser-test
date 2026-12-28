#!/usr/bin/env python3
"""What a page may have from the network, and what never leaves: a server of our own with several names, and a page process that was taken over.

  python3 -I wire/checks/keeper.py PROGRAM [--part 1/3 | NAME...]        PROGRAM: owl-keeper, built with --features for-tests"""
import gzip, hashlib, json, os, random, re, base64, socket, struct, subprocess, sys, threading, time, zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

if sys.argv[1:2] == ["--page"]:
    # Plays the page process. The orders are in the page that it is given: a list of messages. It answers with all that it was told.
    def get():
        h = sys.stdin.buffer.read(8)
        if len(h) < 8: sys.exit()
        a, b = struct.unpack("<II", h); return json.loads(sys.stdin.buffer.read(a)), sys.stdin.buffer.read(b)
    def put(j, b=b""):
        t = json.dumps(j).encode(); sys.stdout.buffer.write(struct.pack("<II", len(t), len(b)) + t + b); sys.stdout.buffer.flush()
    first, page = get(); orders = json.loads(page); told = [[first, ""]] if orders.get("opened") else []
    for o in orders["say"]:
        if "big" in o: o["data"] = "z" * o.pop("big")
        size, num, pause = o.pop("size", 0), o.pop("num", None), o.pop("pause", 0); base = o.get(num)
        if num == "fill": o.pop("fill"); o[base[0]] = base[1] * base[2]
        for i in range(o.pop("times", 1)):
            if num and num != "fill": o[num] = base % i
            put(o, b"x" * size or o.get("body", "").encode()); time.sleep(pause)
    if "raw" in orders: sys.stdout.buffer.write(base64.b64decode(orders["raw"])); sys.stdout.buffer.flush(); sys.exit()
    if "die" in orders and not (orders.get("once") and os.path.exists(orders["once"])):
        if orders.get("once"): open(orders["once"], "w").close()
        if orders["die"] < 100: os.kill(os.getpid(), orders["die"])
        sys.exit(orders["die"] - 100)
    if orders.get("deaf"): time.sleep(60)
    if orders.get("close"): os.close(1); time.sleep(60)
    if orders.get("babble"):
        while True: put({"do": "log", "level": "log", "text": "x" * 1000}, b"y" * 1000)
    for _ in range(orders["hear"]):
        j, b = get(); told.append([j, b.decode("latin-1")[:200]])
    put({"do": "calm", "stats": {}})
    while True:
        j, b = get()
        if j.get("n", 0) > 1 and "later" in orders: os.kill(os.getpid(), orders["later"])
        if j.get("n") and orders.get("all"): told.append([j, ""])
        if j.get("n"): put({"do": "answer", "n": j["n"], "value": json.dumps(told) if "text" not in orders else orders["text"]}); put({"do": "calm", "stats": {}})
        else: told.append([j, b.decode("latin-1")[:200]])

PROGRAM, ONLY, PART = sys.argv[1], sys.argv[2:], ""
# Each part fits into two minutes, and all three can run at once. A new check goes into the lightest one.
PARTS = ["simple told streams early files ads taken frames policy heads", "holes", "slow again fault moved sides"]
if ONLY[:1] == ["--part"]:
    PART = ONLY[1]; n, of = map(int, PART.split("/"))
    if of != len(PARTS) or not 1 <= n <= of: sys.exit(f"there are {len(PARTS)} parts")
    ONLY = PARTS[n - 1].split()
JS, HTML, TEXT = "text/javascript", "text/html; charset=utf-8", "text/plain"
seen, lock, closed = [], threading.Lock(), []
OPEN = [("Access-Control-Allow-Origin", "*")]
BR = base64.b64decode("GyYA+I1UqwwlcAcIgZrkrnRXzkQFFfQRxQDcYQU=")   # filled in below when `brotli` is there
def gz(b): return gzip.compress(b)

class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def send(self, status=200, kind=TEXT, body=b"", more=()):
        self.send_response(status); self.send_header("Content-Type", kind)
        for k, v in more: self.send_header(k, v)
        self.send_header("Content-Length", str(len(body))); self.end_headers()
        if self.command != "HEAD": self.wfile.write(body)
    def go(self):
        n = int(self.headers.get("content-length") or 0); body = self.rfile.read(n)
        host = self.headers["host"].split(":")[0]; path = self.path.split("?")[0]
        with lock: seen.append((host, self.command, self.path, dict((k.lower(), v) for k, v in self.headers.items()), body))
        with lock: count = sum(1 for s in seen if s[0] == host and s[2] == self.path and s[1] == self.command)
        origin = self.headers.get("origin") or "*"
        mine = [("Access-Control-Allow-Origin", origin), ("Access-Control-Allow-Credentials", "true")]
        if path in PAGES:
            p = PAGES[path]; return self.send(200, HTML, p[0].replace("PORT", str(PORT)).encode(), p[1])
        # Servers that say nothing: the first time, or every time. The connection stays open until the other side has enough.
        if path in ("/mute.js", "/hush") or (path == "/stuck.js" and count == 1): self.rfile.read(1); self.close_connection = True; return
        if path == "/stuck.js": return self.send(200, JS, b"window.ran = 'at last'")
        if path == "/x.js": return self.send(200, JS, f"(window.ran ??= []).push('{self.path}')".encode(), OPEN)
        if path == "/secret.json": return self.send(200, "application/json", b'{"secret": 1}')
        if path == "/deep": return self.send(200, "", b'{"a":' * 1_000_000)
        if path == "/leak": return self.send(200, "application/x-ndjson", b'{"secret": 1}\n' * 2000)
        if path == "/open": return self.send(200, TEXT, b"open", OPEN + [("X-A", "a"), ("X-B", "b"), ("Access-Control-Expose-Headers", "x-a"), ("Set-Cookie", "no=1")])
        if path == "/closed": return self.send(200, TEXT, b"closed")
        if path == "/mine": return self.send(200, TEXT, (self.headers.get("cookie") or "none").encode(), mine)
        if path == "/setcookie": return self.send(200, TEXT, b"ok", mine + [("Set-Cookie", "who=me; Path=/"), ("Set-Cookie", "hid=1; Path=/; HttpOnly")])
        if path.startswith("/pre/"):
            if self.command != "OPTIONS": return self.send(200, TEXT, b"done " + self.command.encode() + b" " + body, OPEN)
            how = path[5:]
            if how == "never": return self.send(200, TEXT, b"")
            if how == "error": return self.send(403, TEXT, b"", OPEN + [("Access-Control-Allow-Methods", "PUT")])
            if how == "star": return self.send(200, TEXT, b"", OPEN + [("Access-Control-Allow-Methods", "*"), ("Access-Control-Allow-Headers", "*")])
            return self.send(204, TEXT, b"", OPEN + [("Access-Control-Allow-Methods", "PUT"), ("Access-Control-Allow-Headers", "x-a, content-type"), ("Access-Control-Max-Age", "60")])
        if path == "/fresh": return self.send(200, TEXT, str(count).encode(), OPEN + [("Cache-Control", "max-age=100")])
        if path == "/vary": return self.send(200, TEXT, str(count).encode(), [("Cache-Control", "max-age=100"), ("Vary", "accept")])
        if path == "/etag":
            if self.headers.get("if-none-match") == '"1"': self.send_response(304); self.send_header("ETag", '"1"'); self.send_header("X-Now", "new"); self.end_headers(); return
            return self.send(200, TEXT, b"tagged", [("ETag", '"1"'), ("X-Now", "old"), ("Cache-Control", "no-cache")])
        if path == "/gzip": return self.send(200, TEXT, gz(b"packed " * 100), [("Content-Encoding", "gzip")])
        if path == "/br": return self.send(200, TEXT, BR, [("Content-Encoding", "br")])
        if path == "/between": return self.send(200, TEXT, BETWEEN, OPEN + [("Content-Encoding", "gzip, gzip")])
        if path == "/lines": return self.send(200, TEXT, b'{"secret":1}\n{"secret":2}\n')
        if path == "/gone": self.close_connection = True; return
        if path == "/guard": return self.send(200, TEXT, b'while (1);[{"secret":1}]')
        if path == "/none": self.send_response(204); self.end_headers(); return
        if path in ("/fat", "/hold"):
            # An answer that is there but for its end, and none at all.
            try:
                if path == "/fat": self.send_response(200); [self.send_header(*h) for h in OPEN + [("Content-Type", TEXT), ("Content-Encoding", "gzip"), ("Content-Length", str(len(FAT)))]]; self.end_headers(); self.wfile.write(FAT[:-9]); self.wfile.flush()
                time.sleep(8)
            except OSError: pass
            self.close_connection = True; return
        if path == "/bomb": return self.send(200, TEXT, BOMB, [("Content-Encoding", "gzip")])
        if path == "/badgzip": return self.send(200, TEXT, gz(b"x" * 1000)[:20] + b"garbage", [("Content-Encoding", "gzip")])
        if path.startswith("/to/"):
            # /to/STATUS/HOST/PATH
            _, _, status, name, rest = self.path.split("/", 4); return self.send(int(status), TEXT, b"", mine + [("Location", f"http://{name}:{PORT}/{rest}" if name != "-" else "/" + rest)])
        if path == "/method": return self.send(200, TEXT, f"{self.command} {body.decode()} {self.headers.get('content-type')}".encode(), [("X-M", self.command)])
        if path == "/file": return self.send(200, "application/zip", b"PK" * 5000)
        if path in ("/drip", "/events", "/events-none"):
            kind = TEXT if path == "/drip" else "text/event-stream" if path == "/events" else TEXT
            self.send_response(200); self.send_header("Content-Type", kind); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Connection", "close"); self.end_headers()
            try:
                for i in range(3 if path == "/events" else 40):
                    self.wfile.write(f"id: {i}\ndata: n{i}\n\n".encode()); self.wfile.flush(); time.sleep(.1)
                if path == "/events":
                    while True: self.wfile.write(b": still here\n"); self.wfile.flush(); time.sleep(.1)
            except OSError: closed.append(self.path)
            self.close_connection = True; return
        if path.startswith("/ws"):
            k = base64.b64encode(hashlib.sha1((self.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
            self.wfile.write(f"HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {k}\r\n\r\n".encode()); self.wfile.flush()
            if "big" in self.path or "deaf" in self.path:
                try:
                    for _ in range(3 * ("big" in self.path)): self.wfile.write(b"\x82\x7f" + struct.pack(">Q", 16_000_000) + b"\0" * 16_000_000)
                    time.sleep(8)
                except OSError: pass
                self.close_connection = True; return
            self.wfile.write(b"\x81\x05first"); self.wfile.flush()
            try:
                while True:
                    h = self.rfile.read(2)
                    if len(h) < 2: break
                    m = self.rfile.read(4); d = bytes(b ^ m[i % 4] for i, b in enumerate(self.rfile.read(h[1] & 127)))
                    if h[0] & 15 == 8: self.wfile.write(bytes([0x88, len(d)]) + d); self.wfile.flush(); break
                    self.wfile.write(bytes([h[0], len(d)]) + d); self.wfile.flush()
            except OSError: pass
            closed.append(self.path); self.close_connection = True; return
        self.send(404, TEXT, b"nothing")
    do_GET = do_POST = do_PUT = do_DELETE = do_PATCH = do_HEAD = do_OPTIONS = do_ODD = go

def script(code, head=(), before=""):
    return (f"<!doctype html>{before}<p id=out>nothing<script>const B='http://b.test:PORT',A='http://a.test:PORT',S='http://s.a.test:PORT';const T=(p)=>p.then(async r=>r.type==='opaque'||r.type==='opaqueredirect'?r.type+r.status:await r.text()).catch(e=>e.name);"
            f"(async()=>{{{code}}})().then(x=>{{out.textContent=x===undefined?out.textContent:String(x)}},e=>{{out.textContent='failed '+e}})</script>", list(head))
SCRIPTS = "<script src=/x.js?1></script><script src=//b.test:PORT/x.js?2></script><script src=//b.test:PORT/x.js?3 crossorigin></script><script type=module src=/x.js?4></script><script src=/x.js?5 defer></script><script src=/x.js?6 referrerpolicy=no-referrer></script><p>text"
PAGES = {
    "/cors": script("return [await T(fetch(B+'/open')),await T(fetch(B+'/closed')),await T(fetch(B+'/closed',{mode:'no-cors'})),await T(fetch(B+'/open',{mode:'same-origin'})),await fetch(B+'/open').then(r=>[...r.headers.keys()].join('+'))].join(' ')"),
    "/preflight": script("const P=(u,o)=>T(fetch(B+u,o));return [await P('/pre/yes',{method:'PUT',body:'1'}),await P('/pre/yes',{method:'PUT',body:'2'}),await P('/pre/never',{method:'PUT'}),await P('/pre/error',{method:'PUT'}),await P('/pre/yes?d',{method:'DELETE'}),await P('/pre/yes?h',{headers:{'x-b':'1'}}),await P('/pre/yes?j',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),await P('/pre/star?a',{headers:{authorization:'x'}}),await P('/pre/star?b',{headers:{'x-z':'x'}}),await P('/pre/star?c',{method:'PUT',credentials:'include'})].join(' | ')"),
    "/cookies": script("await fetch(B+'/setcookie');const a=await T(fetch(B+'/mine',{credentials:'include'}));await fetch(B+'/setcookie',{credentials:'include'});return [a,await T(fetch(B+'/mine')),await T(fetch(B+'/mine',{credentials:'include'})),await T(fetch(B+'/open',{credentials:'include'})),document.cookie||'-'].join(' | ')"),
    "/cache": script("const g=(u,o)=>T(fetch(u,o));return [await g('/fresh'),await g('/fresh'),await g('/fresh',{cache:'no-store'}),await g('/fresh',{cache:'reload'}),await g('/fresh'),await g('/vary'),await g('/vary'),await g('/vary',{headers:{accept:'a/b'}}),await g('/etag'),(await fetch('/etag')).headers.get('x-now'),await g('/none',{cache:'only-if-cached',mode:'same-origin'}),await g(B+'/fresh')].join(' ')"),
    "/packed": script("return [(await T(fetch('/gzip'))).length,await T(fetch('/br')),await T(fetch('/bomb')),await T(fetch('/badgzip'))].join(' ')"),
    "/moves": script("const g=(u,o)=>T(fetch(u,o));return [await g('/to/302/-/method',{method:'POST',body:'x'}),await g('/to/307/-/method',{method:'POST',body:'x'}),await g('/to/303/-/method',{method:'PUT',body:'x'}),await g('/to/301/b.test/open',{redirect:'error'}),await g('/to/301/b.test/open',{redirect:'manual'}),await g('/to/302/b.test/open'),await g('/to/302/b.test/closed'),await g(B+'/to/302/a.test/closed')].join(' | ')"),
    "/methods": script("const g=(m)=>fetch('/method',{method:m}).then(async r=>r.headers.get('x-m')+(await r.text()).length,e=>e.name);return [await g('HEAD'),await g('DELETE'),await g('PATCH'),await g('OPTIONS'),await g('ODD'),await g('TRACE')].join(' ')"),
    "/drips": script("const r=await fetch('/drip'),d=r.body.getReader();const a=await d.read();const c=new AbortController();const q=await fetch('/drip?2',{signal:c.signal});c.abort();const e=await q.text().catch(e=>e.name);await d.cancel();return a.value.length>0&&a.value.length<500&&e"),
    "/sse": script("const e=new EventSource('/events');const l=[];await new Promise(y=>{e.onmessage=m=>{l.push(m.data+m.lastEventId);if(l.length===3)y()}});return l.join(' ')"),
    "/sock": script("const w=new WebSocket('ws://b.test:PORT/ws?1');const l=[];w.onmessage=m=>{l.push(m.data);if(l.length===1)w.send('echo');else{w.onmessage=null;w.onclose=e=>{out.textContent=l.join(' ')+' '+e.code+e.reason+e.wasClean};w.close(3001,'bye')}}"),
    "/sockopen": script("const w=new WebSocket('ws://b.test:PORT/ws?left');await new Promise(y=>w.onmessage=y);return 'open'"),
    "/early": ("<!doctype html>" + SCRIPTS, []),
    "/early-csp": ("<!doctype html>" + SCRIPTS, [("Content-Security-Policy", "script-src 'none'")]),
    "/early-meta": ("<!doctype html><script src=/x.js?0></script><meta http-equiv=content-security-policy content=\"script-src 'self'\">" + SCRIPTS, []),
    "/early-half": ("<!doctype html><template><script src=/x.js?t></script></template><!-- <script src=/x.js?c></script> --><script>'<script src=/x.js?s><\\/script>'</script><noscript><script src=/x.js?n></script></noscript><script type=text/x src=/x.js?k></script><p>text", []),
    "/steal": ("<!doctype html><script src=http://b.test:PORT/secret.json onerror=\"window.bad=1\"></script><p id=out><script>out.textContent=window.bad?'refused':'loaded'</script>", []),
}
BOMB = gz(b"\0" * 40_000_000)
FAT = gz(b"\0" * 15_900_000)
# 40 MB of empty packings, packed once more: little on the way, nothing at the end, and much in between.
BETWEEN = gz(gz(b"") * 2_000_000)

class Server(ThreadingHTTPServer):
    daemon_threads = True; request_queue_size = 200
    def handle_error(self, *a): pass
server = Server(("127.0.0.1", 0), Handler); PORT = server.server_address[1]
threading.Thread(target=server.serve_forever, daemon=True).start()
import shutil, tempfile
DIR = tempfile.mkdtemp(); LOG = DIR + "/log"
ENV = {**os.environ, "OWL_WIRE_TEST_HOSTS": "a.test=127.0.0.1,b.test=127.0.0.1", "OWL_WIRE_TRACE": "1"}
A, B = f"http://a.test:{PORT}", f"http://b.test:{PORT}"

class Agent:
    def __init__(self, *more):
        self.p = subprocess.Popen([PROGRAM, "--seconds", "6", *more], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=open(LOG, "w"), text=True, env=ENV); self.n = 0
    def ask(self, name, **a):
        self.n += 1; self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.n, "method": "tools/call", "params": {"name": name, "arguments": a}}) + "\n"); self.p.stdin.flush()
        x = json.loads(self.p.stdout.readline()); return x["result"]["content"][0]["text"] if "result" in x else x["error"]["message"]
    def open(self, u): return self.ask("open", url=u)
    def end(self): self.p.stdin.close(); self.p.wait(5)
def body(t): return t
def asked(host=None, method=None, part=""): return [s for s in seen if (not host or s[0] == host) and (not method or s[1] == method) and part in s[2]]
def check(name, is_, *what): (good if is_ else bad).append((name, what))
good, bad = [], []
def page(path, want, **k):
    a = Agent("--log"); t = a.open(A + path); a.end(); check(path, want in t, want, t[-600:], "" if want in t else open(LOG).read()[-2500:])

def t_told():
    """Each line gets an answer that says what was wrong, and nothing is done in a page that the agent has not seen."""
    def raw(line): a.p.stdin.write(line + "\n"); a.p.stdin.flush(); return json.loads(a.p.stdout.readline())
    def call(name, args): return raw(json.dumps({"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": name, "arguments": args}}))
    a = Agent()
    for line, code in (("nonsense", -32700), ("{", -32700), ("[1]", -32600), ("7", -32600), ('{"id":4}', -32600), ('{"id":5,"method":"x"}', -32601), ('{"id":6,"method":"tools/call","params":{"name":"nope"}}', -32602), ('{"id":6,"method":"tools/call","params":{"name":"open","arguments":[]}}', -32602)):
        x = raw(line); check("told: " + line, x.get("error", {}).get("code") == code, x)
    for name, args, want in (("open", {}, "url is missing"), ("open", {"url": A, "adress": 1}, "there is no argument adress: open takes url"), ("open", {"url": 5}, "url must be of type string"), ("read", {"from": -1}, "from must be at least 0"),
                             ("click", {"item": 1.5}, "item must be of type integer"), ("press", {"key": "Hyper"}, "there is no key Hyper: use Enter, Tab"), ("open", {"url": "file:///etc/passwd"}, "only http and https"), ("open", {"url": "javascript:alert(1)"}, "only http and https"), ("read", {}, "no page is open")):
        x = call(name, args); check(f"told: {name} {args}", x["result"]["isError"] and want in x["result"]["content"][0]["text"], x)
    # A name without a program behind it is refused at once, also where the firewall drops what comes from outside.
    s = socket.socket(); s.bind(("127.0.0.1", 0)); free = s.getsockname()[1]; s.close(); b = time.time(); x = call("open", {"url": f"http://localhost:{free}/"})["result"]["content"][0]["text"]; check("told: nobody there is said at once", time.time() - b < 2 and "refused" in x, time.time() - b, x); a.end()
    PAGES["/pay"] = ("<title>Pay</title><p>Pay 100?</p><button onclick=\"fetch('/paid')\">Confirm</button><script>onkeydown=e=>fetch('/paid?'+e.key)</script>", []); PAGES["/paid"] = ("", [])
    PAGES["/wait"] = ("<title>First</title><p>first</p><button>Next</button><script>setTimeout(()=>location.href='/pay',8000)</script>", [])
    PAGES["/still"] = ("<title>Still</title><p>still here</p><script>onkeydown=()=>document.querySelector('p').textContent='key came'</script>", [])
    # What was meant for the first page reaches only that one, and the agent sees where it led.
    for name, args in (("press", {"key": "Enter"}), ("click", {"item": 0})):
        seen.clear(); a = Agent(); check("told: the first page", "first" in a.open(A + "/wait")); time.sleep(8.3); t = a.ask(name, **args); check(f"told: {name} does nothing in a page that came by itself", "/pay" in t and not asked(part="/paid"), t, seen); a.end()
    # The answer of a script does not show the page, so the next step is refused until it was read.
    for name, args in (("press", {"key": "Enter"}), ("click", {"item": 0}), ("script", {"code": "document.querySelector('button').click()"})):
        seen.clear(); a = Agent(); a.open(A + "/still"); a.ask("script", code="location.href='/pay'"); t = a.ask(name, **args)
        check(f"told: {name} is refused in a page that was not read", t.startswith("nothing was done: the page went on") and "/pay" in t and not asked(part="/paid"), t); t = a.ask(name, **args); check(f"told: so is the next {name}", t.startswith("nothing was done"), t)
        check("told: it can be read", "Pay 100?" in a.ask("read")); a.ask(name, **args); time.sleep(.3); a.ask("read"); check(f"told: then {name} does it", asked(part="/paid"), seen); a.end()
    # An answer without a page leaves the one that is open.
    a = Agent(); a.open(A + "/still"); a.ask("script", code="location.href='/none'"); time.sleep(.3); t = a.ask("press", key="w"); check("told: a page that led to nothing stays", "key came" in t and "/still" in t, t)
    t = a.open(A + "/none"); check("told: nothing came", "the website sent nothing for it" in t and "key came" in a.ask("read"), t); a.end()

def t_simple():
    page("/cors", "open TypeError opaque0 TypeError content-length+content-type+x-a")
    page("/preflight", "done PUT 1 | done PUT 2 | TypeError | TypeError | TypeError | TypeError | done POST {} | TypeError | done GET | TypeError")
    check("one preflight for two", len(asked("b.test", "OPTIONS", "/pre/yes")) == 4, asked("b.test", "OPTIONS", "/pre/yes"))
    check("nothing went without consent", not asked("b.test", "PUT", "/pre/never") and not asked("b.test", "PUT", "/pre/error") and not asked("b.test", "DELETE") and not asked("b.test", "GET", "/pre/yes") and not asked("b.test", "GET", "/pre/star?a") and not asked("b.test", "PUT", "/pre/star"))
    o = asked("b.test", "OPTIONS", "/pre/yes?h")[0][3]; check("preflight says what comes", o["access-control-request-method"] == "GET" and o["access-control-request-headers"] == "x-b" and o["origin"] == A and "cookie" not in o and "x-b" not in o, o)
    page("/cookies", "none | none | none | TypeError | -")
    page("/cache", "1 1 2 3 3 1 1 2 tagged new TypeError 1")
    page("/packed", "700 hello brotli TypeError TypeError")
    page("/moves", "GET None | POST x text/plain;charset=UTF-8 | GET None | TypeError | opaqueredirect0 | open | TypeError | TypeError")
    page("/methods", "HEAD0 DELETE12 PATCH11 OPTIONS13 ODD9 TypeError")
    page("/steal", "refused")
def t_streams():
    page("/drips", "AbortError"); page("/sse", "n00 n11 n22"); page("/sock", "first echo 3001byetrue")
    a = Agent(); t = a.open(A + "/sockopen"); check("socket", "open" in t, t); check("still open", "/ws?left" not in closed); a.open(A + "/cors"); time.sleep(.3); check("closed with its page", "/ws?left" in closed, closed)
    s = asked("b.test", "GET", "/ws?left")[0][3]; check("socket says who asks", s["origin"] == A and "owl-engine" in s["user-agent"], s); a.end()
    time.sleep(.5); check("streams closed", {"/drip", "/drip?2", "/events"} <= set(closed), closed)
def t_early():
    def run(path):
        seen.clear(); a = Agent(); t = a.open(A + path); r = a.ask("script", code="return JSON.stringify(window.ran??[])"); a.end()
        # What was asked for before the page asked, and what the page itself wanted, which runs without this policy.
        return r, sorted(s[2][-1] for s in seen if "/x.js" in s[2]), sorted(l.split()[-1][-1] for l in open(LOG) if " early " in l)
    r, l, e = run("/early"); check("early: each once", l == e == list("123456"), l, e); check("early: all ran", all(f"?{i}" in r for i in "123456"), r)
    h = {s[2][-1]: s[3] for s in asked(part="/x.js")}; check("early: as the page asks", "origin" not in h["2"] and h["3"]["origin"] == A and h["2"]["referer"] == A + "/" and h["1"]["referer"] == A + "/early", h)
    check("early: not what a policy forbids", run("/early-csp")[2] == [], e)
    e = run("/early-meta")[2]; check("early: a policy in the page", "2" not in e and "3" not in e and "1" in e, e)
    r, l, e = run("/early-half"); check("early: only real scripts", l == e == [], l, e)
def t_files():
    a = Agent(); t = a.open(A + "/file"); check("a file is no page", "a file to download (application/zip)" in t, t); t = a.open(A + "/to/302/b.test/cors"); check("after a move", B + "/cors" in t, t); a.end()
    # The page process starts with the request. None is left when no page comes, and a move needs no second one.
    p = DIR + "/counted"; open(p, "w").write(f"#!/bin/sh\necho $$ >> {DIR}/count\nexec {FAKE}\n"); os.chmod(p, 0o755); n = lambda: [int(l) for l in open(DIR + "/count")] if os.path.exists(DIR + "/count") else []
    def left():
        out = []
        for i in n():
            try: os.kill(i, 0); out.append(i)
            except ProcessLookupError: pass
        return out
    PAGES["/orders"] = (json.dumps({"say": [], "hear": 0}), []); a = Agent("--program", p); a.open(A + "/file"); a.open(A + "/to/302/b.test/file"); a.open("http://nowhere.test.invalid/"); check("no process is left after a file or an error", not left(), left()); had = len(n()); a.open(A + "/to/302/b.test/orders"); time.sleep(.2); check("one process after a move", len(n()) == had + 1 and len(left()) == 1, had, n(), left()); a.end()
def t_ads():
    # Advertising is on b.test, and a.test is the page. Each kind of request is made once with the switch and once without.
    kinds = {"script": "await new Promise(y=>{const s=document.createElement('script');s.src=X+'/x.js?ad';s.onload=()=>y('came');s.onerror=()=>y('error');document.head.append(s)})",
        "module": "await import(X+'/x.js?mod').then(()=>'came',e=>'error')", "fetch": "await fetch(X+'/open?f').then(()=>'came',e=>'error')", "blind": "await fetch(X+'/open?n',{mode:'no-cors'}).then(()=>'came',e=>'error')",
        "special": "await fetch(X+'/pre/x',{method:'PUT'}).then(()=>'came',e=>'error')", "xhr": "await new Promise(y=>{const x=new XMLHttpRequest();x.open('GET',X+'/open?x');x.onload=()=>y('came');x.onerror=()=>y('error');x.send()})",
        "beacon": "navigator.sendBeacon(X+'/open?b','1')&&''", "moved": "await fetch('/to/302/b.test/open').then(()=>'came',e=>'error')", "socket": "await new Promise(y=>{const w=new WebSocket(X.replace('http','ws')+'/ws?ad');w.onmessage=()=>y('came');w.onerror=()=>y('error')})",
        "events": "await new Promise(y=>{const e=new EventSource(X+'/events?ad');e.onmessage=()=>{e.close();y('came')};e.onerror=()=>{y('error');e.close()}})", "dot": "await fetch(X.replace('b.test','b.test.')+'/open?dot').then(()=>'came',e=>'error')"}
    ENV["OWL_WIRE_TEST_HOSTS"] = "a.test=127.0.0.1,b.test=127.0.0.1,b.test.=127.0.0.1"
    PAGES["/ads"] = ("<!doctype html><link rel=preconnect href=http://b.test:PORT><script src=http://b.test:PORT/x.js?early></script><p id=out><script>(async()=>{const X='http://b.test:PORT',l=[];" + "".join(f"l.push('{k}:'+({v}));" for k, v in kinds.items()) + "out.textContent=l.join(' ')})()</script>", [])
    mine = DIR + "/list"; w = lambda t: open(mine, "w").write(t); ad = lambda: asked("b.test") + asked("b.test."); w("# mine\nb.test # counts\n")
    wrong = lambda *more: subprocess.run([PROGRAM, *more, A + "/file"], capture_output=True, text=True, env=ENV)
    seen.clear(); a = Agent(); t = a.open(A + "/ads"); check("ads: all come without the switch", t.count("came") == 10 and "not sent" not in t, t); check("ads: the beacon, too", asked("b.test", "POST", "/open?b"), seen); check("ads: no tool without the switch", a.ask("blocked") == "there is no tool blocked", t); a.end()
    seen.clear(); a = Agent("--block-list", mine); t = a.open(A + "/ads"); time.sleep(.3); check("ads: none comes", "came" not in t and t.count("error") == 10 and not ad(), t, ad()); check("ads: it is said", "(owl-engine: 12 requests for advertising and trackers were not sent" in t, t); r = a.ask("blocked"); check("ads: by whom", "11 b.test\n" in r and "1 b.test.\n" in r, r)
    named = [l for l in open(LOG) if " name b.test" in l]; check("ads: no name is looked up", not named, named)
    t = a.open(B + "/ads"); check("ads: a page of its own", t.count("came") == 10 and "not sent" not in t, t); t = a.open(A + "/to/302/b.test/ads"); check("ads: a page after a move", "came" in t, t); check("ads: nothing refused there", "nothing" in a.ask("blocked"), ""); a.end()
    a = Agent("--block-list", mine, "--allow-ads", "a.test"); t = a.open(A + "/ads"); check("ads: an exception", t.count("came") == 10 and "not sent" not in t, t); a.end()
    w("a.test\nother.test\n"); a = Agent("--block-list", mine); t = a.open(A + "/ads"); check("ads: never the website itself", t.count("came") == 10 and "not sent" not in t, t); a.end()
    a = Agent("--block-ads"); t = a.open(A + "/ads"); check("ads: our list knows neither", t.count("came") == 10, t); a.end()
    for name, text in {"an address": "https://b.test/\n", "a rule of others": "||b.test^\n", "a file for hosts": "0.0.0.0 b.test\n", "too wide": "ok.test\nco.uk\n"}.items(): w(text); r = wrong("--block-list", mine); check(f"ads: a list with {name}", r.returncode == 2 and "line " in r.stderr, r)
    check("ads: no list", wrong("--block-list", DIR + "/none").returncode == 2, ""); check("ads: an exception to nothing", wrong("--allow-ads", "a.test").returncode == 2, "")
def t_taken():
    def run(orders, *more, wait=8):
        PAGES["/orders"] = (json.dumps(orders), []); a = Agent("--program", FAKE, *more); begun = time.time(); t = a.open(A + "/orders"); took = time.time() - begun
        r = a.ask("script", code="1") if not orders.get("deaf") and not orders.get("babble") and not orders.get("close") else t
        try: r = json.loads(r)
        except ValueError: pass
        return a, r, took
    f = lambda i, u, **k: {"do": "fetch", "id": i, "url": u, "method": "GET", "mode": "cors", **k}
    seen.clear()
    asks = [f(1, B + "/closed"), f(2, B + "/closed", mode="script"), f(3, B + "/secret.json", mode="script"), f(4, B + "/closed", mode="no-cors"), f(5, B + "/pre/never", method="PUT", mode="no-cors"), f(6, B + "/closed", mode="navigate"), f(7, B + "/closed", mode="document"),
            f(8, B + "/open", head=[["Origin", "http://b.test"], ["Cookie", "x=1"], ["User-Agent", "other"], ["Host", "c.test"], ["Referer", "http://b.test/"], ["Sec-Fetch-Site", "same-origin"]]), f(9, B + "/open", head=[["x\r\ny", "1"]]), f(10, B + "/open?z", head=[["x-a", "1\r\nCookie: a=b"]]),
            f(11, "file:///etc/hosts"), f(12, A.replace(str(PORT), "25") + "/"), f(13, B + "/open", method="CONNECT"), f(14, B + "/open", method="GET /x HTTP/1.1\r\n"), f(15, "http://user:pw@b.test:%d/open?u" % PORT), f(16, B + "/closed", mode="script", method="POST")]
    a, r, _ = run({"say": asks, "hear": len(asks)}); by = {j["id"]: (j, b) for j, b in r} if isinstance(r, list) else {}
    check("taken: all answered", len(by) == len(asks), r)
    if by:
        check("taken: closed answers stay closed", all("error" in by[i][0] for i in (1, 3, 5, 6, 7, 9, 10, 11, 12, 13, 14, 16)), by)
        check("taken: nothing of what is hidden", by[4][0]["type"] == "opaque" and by[4][0]["status"] == 0 and not by[4][0]["head"] and by[4][1] == "" and not by[4][0]["url"].startswith("http://b.test/x"), by[4])
        h = [s[3] for s in asked("b.test", "GET", "/open") if s[2] == "/open"][0]; check("taken: headers are ours", h.get("origin") == A and "cookie" not in h and "other" not in h["user-agent"] and h["host"] == f"b.test:{PORT}" and h["referer"] == A + "/" and "sec-fetch-site" not in h, h)
        check("taken: no PUT, no smuggling", not asked(method="PUT") and not asked(part="/open?z") and "authorization" not in asked(part="/open?u")[0][3], [s[:3] for s in seen])
    a.end()
    a, r, _ = run({"say": [f(1, B + "/leak", mode="script", stream=True), f(2, B + "/leak", mode="no-cors", stream=True), f(3, B + "/leak", stream=True)], "hear": 3}); check("taken: nothing leaks piece by piece", "secret" not in json.dumps(r) and "error" in json.dumps(r), r); a.end()
    seen.clear(); names = [A + "/own?1", B + "/own", A.replace("//", "//me:pw@") + "/own", "file:///own", "x" * 9000]
    a, r, _ = run({"say": [f(i + 1, A + f"/from?{i}", referrer=n) for i, n in enumerate(names)] + [f(8, B + "/open?r", referrer=names[0]), f(9, B + "/pre/r", method="PUT", referrer=B + "/own"), f(10, A + "/from?n", referrer=names[0], policy="no-referrer")], "hear": 8})
    h = {s[2]: s[3].get("referer") for s in asked()}; check("taken: only an address of its own as the referrer", h["/from?0"] == names[0] and all(h[f"/from?{i}"] == A + "/orders" for i in range(1, 5)) and h["/open?r"] == A + "/" and h["/pre/r"] == A + "/" and h["/from?n"] is None, h); a.end()
    # Deaf, chatty, closed, greedy.
    for name, o in {"deaf": {"say": [f(i, B + "/open?%d" % i) for i in range(50)], "hear": 0, "deaf": 1}, "babble": {"say": [], "hear": 0, "babble": 1}, "close": {"say": [], "hear": 0, "close": 1}}.items():
        a, r, took = run(o, "--seconds", "2"); check(f"taken: {name}", took < 14, took)
        kb = int(subprocess.run(["ps", "-o", "rss=", "-p", str(a.p.pid)], capture_output=True, text=True).stdout or 0); check(f"taken: {name} memory", kb < 60_000, kb); t = a.open(A + "/file"); check(f"taken: {name}, then another", "file" in t, t); a.end()
    a, r, _ = run({"say": [f(i, B + "/open?m%d" % i) for i in range(700)], "hear": 700}); n = len(asked(part="/open?m")); check("taken: not more than 600", n == 600, n); a.end()
    socks = [{"do": "socket", "id": i, "url": B.replace("http", "ws") + "/ws?s%d" % i, "protocols": ["a\r\nb"]} for i in range(30)]
    a, r, _ = run({"say": socks, "hear": 30}); time.sleep(.3); n = len(asked(part="/ws?s")); check("taken: 20 sockets", n == 20 and not any("sec-websocket-protocol" in s[3] for s in asked(part="/ws?s")), n); a.end()
    a, r, _ = run({"say": [{"do": "cookie", "id": 8, "set": "x=1; Domain=b.test"}, {"do": "cookie", "id": 9, "set": "y=1; HttpOnly"}, {"do": "store", "big": 20_000_000}, {"do": "nonsense"}, {"do": "got", "id": 1}, {"do": "say", "id": 5}, {"do": "hang", "id": -1}, {"do": "stop"}, f(1, B + "/mine", credentials="include"), f(2, B + "/mine", credentials="include")], "hear": 4}); check("taken: cookies only for itself", r and sorted(x[1] for x in r) == ["", "", "none", "none"], r); a.end()
    # Orders with something wrong in them, and then only noise. The program must go on, or end the page and open the next one.
    r = random.Random(1); odd = [None, True, -1, 1e300, 2**64, "", "x" * 300, "\ud800", "\0", "ä\r\n", [], {}, [[]], [[1, 2]], [["a"]], [["a", "b", "c"]], {"a": {"a": []}}, "http://[", "http://a.test:99999/", "//", "GET", "script", 2**53]
    good_ones = asks + socks[:2] + [{"do": d, "id": 1, "url": A + "/x", "set": "a=b", "data": "{}", "policy": "origin", "kind": "a/b", "text": "x", "code": 1000, "reason": "x", "level": "log", "stats": {}, "n": 1, "value": "1"} for d in ("cookie", "store", "place", "policy", "log", "answer", "say", "hang", "stop", "socket")]
    said = []
    for _ in range(3000):
        o = dict(r.choice(good_ones)); o[r.choice(list(o))] = r.choice(odd)
        if o["do"] not in ("fetch", "socket") or r.random() < .1: said.append(o)
    a, t, _ = run({"say": said, "hear": 0}, "--seconds", "3"); t = a.open(A + "/file"); check("taken: 3000 odd orders", "file" in t, t); a.end()
    a = Agent("--program", FAKE, "--seconds", "2")
    for i in range(40):
        raw = bytes(r.choice(b'{}[]",:\\u0dstrue1-e \xff\x00') if r.random() < .8 else r.randrange(256) for _ in range(r.randrange(200)))
        if i % 2: raw = struct.pack("<II", len(raw), r.choice([0, 0, 5, 2**32 - 1, 97 << 20])) + raw
        PAGES["/orders"] = (json.dumps({"say": [], "hear": 0, "raw": base64.b64encode(raw).decode()}), []); a.open(A + "/orders")
    t = a.open(A + "/file"); check("taken: noise", "file" in t, t)
    # Brackets in brackets, in an order and in a script from elsewhere.
    raw = b'{"do":"calm","stats":' + b"[" * 3_000_000; raw = struct.pack("<II", len(raw), 0) + raw
    PAGES["/orders"] = (json.dumps({"say": [], "hear": 0, "raw": base64.b64encode(raw).decode()}), []); a.open(A + "/orders")
    t = a.open(A + "/file"); check("taken: deep order", "file" in t, t); a.end()
    a, t, _ = run({"say": [f(1, B + "/deep", mode="script")], "hear": 1}); check("taken: deep script", isinstance(t, list) and t[0][0]["id"] == 1, str(t)[:300]); a.end()

def t_holes():
    # What a review found. Each of these did what it should not before it was repaired.
    def run(orders, *more):
        # The answer, what the page was told, the most memory of the program in MB, and the time.
        PAGES["/orders"] = (json.dumps({"hear": 0, **orders}), []); a = Agent("--program", FAKE, *more); most = [0]
        def watch():
            while a.p.poll() is None: most[0] = max(most[0], int(subprocess.run(["ps", "-o", "rss=", "-p", str(a.p.pid)], capture_output=True, text=True).stdout or 0) // 1024); time.sleep(.05)
        w = threading.Thread(target=watch); w.start(); b = time.time(); t = a.open(A + "/orders"); took = time.time() - b; r = None
        if orders.get("hear"):
            r = a.ask("script", code="1")
            try: r = {j["id"]: (j, x) for j, x in json.loads(r) if "id" in j}
            except ValueError: r = {}
        a.end(); w.join(); return t, r, most[0], took
    f = lambda i, u, **k: {"do": "fetch", "id": i, "url": u, "method": "GET", "mode": "cors", **k}
    why = lambda r, i: r.get(i, ({},))[0].get("error")
    ws = B.replace("http", "ws")
    _, r, _, _ = run({"say": [f(1, B + "/to/302/b.test/x?secret", mode="no-cors")], "hear": 1}); check("holes: not where a hidden answer led to", 1 in r and "secret" not in r[1][0].get("url", "secret").split("/to/")[0] and r[1][0]["url"] == B + "/to/302/b.test/x?secret", r)
    seen.clear(); run({"say": [{"do": "move", "url": B + "/file", "kind": "application/json", "size": 5}]}); s = asked("b.test", "POST"); check("holes: a form has the kind of a form", len(s) == 1 and s[0][3].get("content-type") == "application/x-www-form-urlencoded", s)
    _, r, _, took = run({"say": [f(i, "http://" + "a." * 95_000 + "b.test/") for i in range(1, 11)], "hear": 10}); check("holes: a name that is too long costs no time", why(r, 1) and took < 2, took, r)
    _, _, mb, _ = run({"say": [f(i, B.replace("b.", f"h{i}.b.") + "/fat") for i in range(40)], "deaf": 1}, "--seconds", "3"); check("holes: answers that are nearly whole count", mb < 220, mb)
    _, _, mb, _ = run({"say": [f(i, B.replace("b.", f"h{i}.b.") + "/hold", method="POST", size=30_000_000) for i in range(16)], "deaf": 1}, "--seconds", "3"); check("holes: bodies that wait count", mb < 220, mb)
    _, _, mb, _ = run({"say": [{"do": "socket", "id": 1, "url": ws + "/ws?deaf"}, {"do": "log", "text": "", "times": 10, "pause": .05}, {"do": "say", "id": 1, "size": 4_000_000, "times": 80, "pause": .02}]}, "--seconds", "4"); check("holes: what a server does not take counts", mb < 120, mb)
    _, _, mb, _ = run({"say": [{"do": "socket", "id": i, "url": ws + "/ws?big"} for i in range(20)], "deaf": 1}, "--seconds", "4"); check("holes: all WebSockets together", mb < 220, mb)
    # Each of these is allowed, but not all at once: the limit for the whole program.
    t, _, mb, _ = run({"say": [f(i, B.replace("b.", f"h{i}.b.") + "/fat") for i in range(7)] + [{"do": "socket", "id": 100 + i, "url": ws + "/ws?big"} for i in range(20)] + [f(200 + i, B.replace("b.", f"g{i}.b.") + "/hold", method="POST", size=8_000_000) for i in range(4)] + [{"do": "log", "text": "", "times": 10, "pause": .1}, {"do": "store", "big": 10_000_000}], "deaf": 1}, "--seconds", "5"); check("holes: all of it together", mb < 300, mb, t)
    _, r, _, _ = run({"say": [f(1, B + "/between")], "hear": 1}); check("holes: much between two packings", why(r, 1), r)
    _, _, mb, _ = run({"say": [{"do": "cookie", "id": 1, "set": "c%d=" + "v" * 4000 + "; Path=/x", "num": "set", "times": 25_000}]}, "--seconds", "6"); check("holes: cookies that had to go are gone", mb < 70, mb)
    _, r, mb, _ = run({"say": [{"do": "cookie", "id": 1, "num": "fill", "fill": ["set", ";", 20_000_000]}], "hear": 1}); check("holes: a long cookie is not looked at", 1 in r and mb < 200, mb)
    _, r, _, _ = run({"say": [f(1, B + "/open", head=[["x-a", "a" * 70_000]]), f(2, B + "/open", head=[["x" * 300, "a"]])], "hear": 2}); check("holes: a long header is not looked at", why(r, 1) == why(r, 2) == "a header is too long", r)
    for bad in ("\n", "\r", "\u2028", "\u2029", "\x85", "\x0b"):
        t = run({"say": [], "text": ["Bank" + bad + "https://bank.test/", "body"]})[0]; check(f"holes: a title is one line {bad!r}", t.startswith("Bank https://bank.test/\n" + A + "/orders\n"), t)
    _, r, _, _ = run({"say": [f(1, B + "/gone"), f(2, "http://no-such-name.invalid/"), f(3, B + "/closed"), f(4, B + "/to/302/a.test/closed", mode="cors", redirect="error"), f(5, B + "/secret.json", mode="script"), {"do": "socket", "id": 6, "url": ws + "/gone"}, {"do": "socket", "id": 7, "url": ws + "/closed"}], "hear": 7})
    check("holes: one and the same reason for all", len(r) == 7 and None not in {why(r, i) for i in r} and len({why(r, i) for i in r}) == 1, r)
    _, r, _, _ = run({"say": [f(1, B + "/lines", mode="script"), f(2, B + "/guard", mode="script")], "hear": 2}); check("holes: data is no script", why(r, 1) and why(r, 2), r)
def t_slow():
    # A file that never comes is asked for once more after 5 s. What a script asks for is not: that may be a line that is held open.
    PAGES["/slow-one"] = ("<p>text</p><script>fetch('/hush').catch(() => 0)</script><script src=/stuck.js></script>", [])
    a = Agent("--seconds", "15"); b = time.time(); a.open(A + "/slow-one"); took = time.time() - b; r = a.ask("script", code="return window.ran"); a.end(); log = open(LOG).read()
    check("slow: a file is asked for twice", r == "at last" and 4.5 < took < 9.9 and len(asked(part="/stuck.js")) == 2, r, took, len(asked(part="/stuck.js")))
    check("slow: a fetch is not", len(asked(part="/hush")) == 1); check("slow: not told under 10 s", "[slow]" not in log, log[-600:])
    # The same without `--log`: one line, and nothing in it of what comes after `?`.
    PAGES["/slow-all"] = ("<p>text</p><script src='/mute.js?key=hidden'></script>", [])
    a = Agent("--seconds", "11"); a.open(A + "/slow-all?key=hidden"); a.end(); l = [x for x in open(LOG) if "[slow]" in x]
    check("slow: explains itself", len(l) == 1 and "/slow-all took 1" in l[0] and "/mute.js: 1" in l[0] and ("still on its way" in l[0] or "no answer in time" in l[0]) and "asked again" in l[0] and "sent at 0." in l[0] and "last byte of it never" in l[0] and "hidden" not in l[0], l)
def t_again():
    # What a second review found.
    def run(orders, *more):
        PAGES["/orders"] = (json.dumps({"hear": 0, **orders}), []); a = Agent("--program", FAKE, *more); most = [0]
        def watch():
            while a.p.poll() is None: most[0] = max(most[0], int(subprocess.run(["ps", "-o", "rss=", "-p", str(a.p.pid)], capture_output=True, text=True).stdout or 0) // 1024); time.sleep(.02)
        w = threading.Thread(target=watch); w.start(); t = a.open(A + "/orders"); r = a.ask("script", code="1") if orders.get("hear") else None; a.end(); w.join(); return t, r, most[0]
    t, _, _ = run({"say": [], "text": ["T" * 5_000_000, "body"]}); check("again: a title is short", t.split("\n")[0] == "T" * 500 and t.endswith("body"), len(t))
    t, _, _ = run({"say": [{"do": "answer", "last": True, "error": "bad\nnews " + "E" * 5_000_000}]}); check("again: a fault is short and one line", len(t) <= 1000 and "\n" not in t, len(t), t[:200])
    PAGES["/long"] = ("<p>hello<script>document.title='T'.repeat(5e6);history.pushState(0,'','/'+'u'.repeat(150000))</script>", []); a = Agent(); l = a.open(A + "/long").split("\n"); a.end(); check("again: an address is short", len(l[0]) == 500 and len(l[1]) == 4000 and "hello" in l[3:], [len(x) for x in l])
    for what in ("log", "calm", "nonsense"):
        t, _, mb = run({"say": [{"do": what, "num": "fill", "fill": ["text", "x", 95_000_000], "size": 95_000_000}]}); check(f"again: no order of 190 MB ({what})", mb < 60 and "ended" in t, mb, t[:200])
    names = ";".join(f"a{i}" for i in range(9000)); many = " ".join(f"h{i}.x.test" for i in range(9000))
    for n, p in (("rules", f"<meta http-equiv=content-security-policy content='{names}'>" * 250), ("sources", f"<meta http-equiv=content-security-policy content='script-src {many[:60000]}'>" * 60 + "<script async src=http://no.test/x.js></script>" * 3000)):
        PAGES["/policies"] = (p + "<p>end", []); a = Agent("--seconds", "3"); b = time.time(); a.open(A + "/policies"); took = time.time() - b; a.end(); check(f"again: too many {n} cost no time", took < 5, took)
    _, r, _ = run({"say": [{"do": "fetch", "id": i, "url": u, "method": "GET", "mode": "script"} for i, u in ((1, B + "/to/302/b.test/x.js?secret"), (2, A + "/to/302/b.test/x.js?secret"), (3, B + "/to/302/a.test/x.js?secret"))], "hear": 3})
    told = {j["id"]: j.get("url") for j, _ in json.loads(r) if "id" in j}; check("again: not where a script led to", told == {1: B + "/to/302/b.test/x.js?secret", 2: A + "/to/302/b.test/x.js?secret", 3: B + "/to/302/a.test/x.js?secret"}, told)
    PAGES["/send"] = ("<p id=o>x<script>fetch('/method',{method:'POST',body:new Uint8Array(4e7)}).then(()=>o.textContent='sent',e=>o.textContent='not sent '+e.name)</script>", []); a = Agent(); t = a.open(A + "/send"); a.end(); check("again: 40 MB are refused, and the page goes on", "not sent TypeError" in t, t[:300])
def t_fault():
    # The page process fails: once more with GET, and the agent hears of it. Never twice, never a form.
    import signal
    # A real crash makes macOS show a window ("Python quit unexpectedly"). Only GitHub's computers get one; elsewhere signals that end a program quietly. The keeper asks only whether it was number 9.
    CRASH, ABORT = (signal.SIGSEGV, signal.SIGABRT) if os.environ.get("CI") else (signal.SIGTERM, signal.SIGALRM)
    def run(orders, *steps):
        PAGES["/orders"] = (json.dumps({"hear": 0, "say": [], **orders}), []); seen.clear(); a = Agent("--program", FAKE); r = [a.open(A + "/orders")] + [a.ask(n, **k) for n, k in steps]; a.end(); return r, len(asked("a.test", part="/orders"))
    n, line = [0], "(owl-engine: the page process failed, so the page was opened again)\n"
    def once(): n[0] += 1; return DIR + f"/once{n[0]}"
    for how, name in ((CRASH, "a signal"), (ABORT, "an abort"), (103, "an exit code")):
        r, times = run({"die": how, "once": once(), "text": ["fine", "body"]}, ("read", {})); check(f"fault: opened again after {name}", r[0].startswith("fine\n" + A + "/orders\n" + line) and times == 2, r, times); check("fault: said once", "fine" in r[1] and line not in r[1], r)
    r, times = run({"die": CRASH}); check("fault: no third time", "failed again" not in r[0] and "tried once" in r[0] and times == 2, r, times)
    # What the page sent itself is not sent twice either: counted at the website.
    for m, want in (("POST", 1), ("DELETE", 1), ("GET", 2)):
        r, times = run({"say": [{"do": "fetch", "id": 1, "url": A + "/method?sent", "method": m, "mode": "cors", "pause": .3}], "die": CRASH}); k = len(asked("a.test", m, "/method?sent"))
        check(f"fault: {m} came {want} times", k == want and times == want and ("sent twice" in r[0]) == (want == 1), r, k, times)
    r, times = run({"say": [{"do": "socket", "id": 1, "url": A.replace("http", "ws") + "/ws?fault", "pause": .3}, {"do": "say", "id": 1, "size": 5, "pause": .1}], "die": CRASH}); check("fault: not after a message on a WebSocket", times == 1 and "WebSocket" in r[0], r, times)
    r, times = run({"die": signal.SIGKILL}); check("fault: not when it was ended", "ended" in r[0] and times == 1, r, times)
    r, times = run({"die": 100}); check("fault: not when it went by itself", "ended" in r[0] and times == 1, r, times)
    r, times = run({"say": [{"do": "log", "size": 95_000_000}]}); check("fault: not when it said too much", "ended" in r[0] and times == 1, r, times)
    # (Of the plan for workers.) `same-origin` holds also after a redirect, and nothing goes to the other website.
    PAGES["/orders"] = (json.dumps({"hear": 4, "say": [{"do": "fetch", "id": i, "url": A + u, "method": "GET", "mode": m} for i, u, m in ((1, "/to/302/b.test/open", "same-origin"), (2, "/to/302/b.test/open", "worker"), (3, "/to/302/-/file", "worker"), (4, "/file", "same-origin"))]}), []); seen.clear(); a = Agent("--program", FAKE); a.open(A + "/orders"); r = {j["id"]: j for j, _ in json.loads(a.ask("script", code="1")) if "id" in j}; a.end()
    check("own: not after a redirect to others", "error" in r[1] and "error" in r[2] and not asked("b.test"), r); check("own: with the last address", r[3].get("url") == A + "/file" and r[4].get("status") == 200, r)
    # A page leads to one that fails: with GET again, with a form not.
    for kind, want in (({}, 2), ({"kind": "application/x-www-form-urlencoded", "size": 3}, 1)):
        PAGES["/bad"] = (json.dumps({"hear": 0, "say": [], "die": CRASH}), []); r, _ = run({"say": [{"do": "move", "url": A + "/bad", **kind}]}); k = len(asked("a.test", part="/bad")); check(f"fault: after a move, asked {want} times", k == want and "failed" in r[0] and ("form" in r[0]) == (want == 1), r, k)
    r, times = run({"later": CRASH, "text": ["fine", "body"]}, ("click", {"item": 0}), ("read", {})); check("fault: after calm the page is not opened again", r[0].startswith("fine") and "has to be opened again" in r[1] and "no page is open" in r[2] and times == 1, r, times)
def t_moved():
    # A name that leads to a stranger ([::1], which counts as public here) and then to this computer, or the other way round.
    import socket
    name = DIR + "/name"; point = lambda to: open(name, "w").write(to); far = socket.create_server(("::1", 0), family=socket.AF_INET6); port = far.getsockname()[1]; near = socket.create_server(("127.0.0.1", port)); came, flip = [], [False]
    KEEP = "<p id=o>%s</p><script>o.textContent+=' '+(localStorage.a||'empty')+' '+(document.cookie||'none');localStorage.a='%s';document.cookie='c=%s'</script><script src=/app.js></script>"
    evil = "fetch('/private').then(r=>r.text()).then(t=>{o.textContent+=' read '+t},()=>{})"
    def serve(l, is_far):
        while True:
            s = l.accept()[0]; f = s.makefile("rb"); line = f.readline().decode(); h = {}
            while (x := f.readline().strip()): k, _, v = x.partition(b": "); h[k.decode().lower()] = v.decode()
            path = line.split(" ")[1] if line else "/"; came.append((is_far, path, h.get("cookie")))
            who = "far" if is_far else "near"; b, k, more = {"/": (KEEP % (who, who, who), "text/html", f"Set-Cookie: h={who}; HttpOnly\r\n"), "/app.js": (evil if is_far else "1", JS, "Cache-Control: max-age=9999\r\n"), "/private": ("nothing" if is_far else "SECRET", TEXT, ""), "/login": ("<form method=post action=/submit><input name=password><button>Sign in</button></form>", "text/html", ""), "/named": ("<p>x", "text/html", "Set-Cookie: own=1; Domain=r.test\r\n")}.get(path, ("nothing", TEXT, ""))
            if flip[0] and path == "/": point("127.0.0.1" if is_far else "::1")
            if flip[0] and is_far and path == "/app.js": point("127.0.0.1")
            s.sendall(f"HTTP/1.1 200 x\r\nContent-Type: {k}\r\n{more}Connection: close\r\nContent-Length: {len(b)}\r\n\r\n{b}".encode()); f.close(); s.close()
    for l, x in ((far, True), (near, False)): threading.Thread(target=serve, args=(l, x), daemon=True).start()
    before = dict(ENV); ENV.update(OWL_WIRE_TEST_HOSTS=f"r.test=@{name},other.test=::1", OWL_WIRE_TEST_PUBLIC=f"[::1]:{port}"); U = f"http://r.test:{port}/"
    for a, b, first, then in (("::1", "127.0.0.1", "far", "near"), ("127.0.0.1", "::1", "near", "far")):
        came.clear(); flip[0] = False; point(a); g = Agent(); t = g.open(U); check(f"moved: first {first}", f"{first} empty none" in t, t); t = g.open(U); check(f"moved: {first} knows its own", f"{first} {first} c={first}" in t, t)
        point(b); came.clear(); t = g.open(U); check(f"moved: then {then} and nothing of the other", f"{then} empty none" in t and "SECRET" not in t, t); check(f"moved: no cookie goes to {then}", came and all(c is None for _, p, c in came if p == "/"), came)
        point(a); t = g.open(U); check(f"moved: back to {first}, which has its own still", f"{first} {first} c={first}" in t, t); g.end()
        # While the page is open.
        came.clear(); flip[0] = True; point(a); g = Agent(); t = g.open(U); time.sleep(.2); check(f"moved: a page of {first} stays there", "SECRET" not in t and all(x == (first == "far") for x, p, _ in came), t, came); g.end()
    # A form of a page of this computer to its own name, which leads to a stranger by then. And `Domain=` with just this name.
    flip[0] = False; point("127.0.0.1"); g = Agent(); g.open(U + "login"); point("::1"); came.clear(); g.ask("type", item=0, text="hunter2"); g.ask("click", item=1); check("moved: a form stays on its side", not any(x for x, _, _ in came), came); g.end()
    for a, b in (("::1", "127.0.0.1"), ("127.0.0.1", "::1")):
        point(a); g = Agent(); g.open(U + "named"); t = g.open(U + "see"); check("moved: a cookie for its own name comes back", came[-1][2] == "own=1", came[-1]); point(b); g.open(U + "see"); check("moved: and goes to no other side", came[-1][0] == (b == "::1") and came[-1][2] is None, came[-1]); g.end()
    point("127.0.0.1"); g = Agent("--no-local"); t = g.open(U); check("moved: refused with --no-local", "refused" in t, t); g.end(); ENV.clear(); ENV.update(before)

def told(say, hear, head=()):
    """Gives a page that was taken over these orders and says what it was told: number to message and body, and the log."""
    PAGES["/orders"] = (json.dumps({"hear": hear, "say": say, "opened": True}), list(head)); seen.clear(); a = Agent("--log", "--program", FAKE); a.open(A + "/orders"); r = json.loads(a.ask("script", code="1")); a.end()
    return {j["id"]: {**j, "body": b} for j, b in r if "id" in j}, next(j for j, _ in r if j.get("do") == "open"), open(LOG).read()
def frame(i, u, **k): return {"do": "frame", "id": i, "url": u if u.startswith(("http", "about", "blob", "data", "file")) else A + u, "method": "GET", **k}
def get(i, u, **k): return {"do": "fetch", "id": i, "url": u if u.startswith("http") else A + u, "method": "GET", "mode": "cors", **k}
def t_heads():
    """Heads of answers that end with the connection, control characters in values, and a name with a password in an address."""
    got = []; l = socket.create_server(("127.0.0.1", 0)); at = f"http://a.test:{l.getsockname()[1]}"
    def serve():
        while True:
            try: s, _ = l.accept()
            except OSError: return
            b = b""; s.settimeout(3)
            try:
                while b"\r\n\r\n" not in b:
                    x = s.recv(65536)
                    if not x: break
                    b += x
                path = b.split(b" ")[1] if b" " in b else b""; got.append(b); auth = b"authorization: basic " in b.lower()
                if path == b"/orders": o = PAGES["/orders"][0].encode(); s.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: %d\r\n\r\n" % len(o) + o)
                elif path == b"/bare": s.sendall(b"HTTP/1.0 200 NANANA\nCONTENT-LENGTH:  0\nContent-length: 0\nheya: \nheya: \x0b\x0c\nheya: 1\xff\n")
                elif path == b"/half": s.sendall(b"HTTP/1.0 200 NANANA\nContent-length: 0\nX-A: b")
                elif path == b"/in/kept": s.sendall(b"HTTP/1.1 302 x\r\nCache-Control: max-age=60\r\nLocation: /in/end\r\nContent-Length: 0\r\n\r\n")
                elif path == b"/in/new": s.sendall(b"HTTP/1.1 302 x\r\nLocation: /in/end\r\nContent-Length: 0\r\n\r\n")
                elif path.startswith(b"/login") or path == b"/in/login": s.sendall(b"HTTP/1.1 %s\r\nContent-Length: 2\r\n\r\nok" % (b"200 OK" if auth and path != b"/login-never" else b"401 No\r\nWWW-Authenticate: Basic realm=x"))
                elif path in (b"/leads", b"/away"): s.sendall(b"HTTP/1.1 401 No\r\nWWW-Authenticate: Basic realm=x\r\nContent-Length: 0\r\n\r\n" if not auth else b"HTTP/1.1 302 x\r\nLocation: %s\r\nContent-Length: 0\r\n\r\n" % (b"/login-after" if path == b"/leads" else at.replace("a.test", "b.test").encode() + b"/login-away"))
                else: s.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok")
            except OSError: pass
            s.close()
    threading.Thread(target=serve, daemon=True).start()
    def told(*say): return rounds(say)[0]
    # One agent, which opens a page for each round. Of an answer in pieces the last word counts, with `begun` for its head.
    def rounds(*all_):
        got.clear(); a = Agent("--program", FAKE); out = []
        for say in all_:
            PAGES["/orders"] = (json.dumps({"hear": len(say), "say": list(say), "opened": True}), []); a.open(at + "/orders"); r = {}
            for j, b in json.loads(a.ask("script", code="1")):
                if "id" in j: r[j["id"]] = {"begun": r.get(j["id"]), **j, "body": b}
            out.append(r)
        a.end(); return out
    ask = lambda i, p, **k: {"do": "fetch", "id": i, "url": at + p, "method": "GET", "mode": "cors", **k}; named = lambda i, p, who="me:s%40t": ask(i, p) | {"url": (at + p).replace("http://", f"http://{who}@")}; sent = lambda p: [b for b in got if b.split(b" ")[1] == p]
    r = told(ask(1, "/bare"), ask(2, "/half")); h = {}
    for k, v in r[1].get("head", []): h.setdefault(k, []).append(v)
    check("heads: one may end with the connection", r[1].get("status") == 200 and h.get("content-length") == ["0", "0"] and h.get("heya") == ["", "\x0b\x0c", "1\xff"], r); check("heads: but not in the middle of a line", "error" in r[2], r[2])
    odd = "a\x01\x0b\x7f\xffb"; r = told(ask(1, "/x", head=[["X-Odd", odd]]), ask(2, "/y", head=[["X-Odd", "a\r\nX-B: c"]]), ask(3, "/z", head=[["X-Odd", "a\0"]]))
    check("heads: control characters are sent", "error" not in r[1] and any(b"X-Odd: " + odd.encode("latin-1") + b"\r\n" in b for b in sent(b"/x")), r[1], sent(b"/x")); check("heads: but none that ends a header", "error" in r[2] and "error" in r[3] and not sent(b"/y") and not sent(b"/z"), r)
    r = told(named(1, "/login"), named(2, "/login-never"), named(3, "/leads"), ask(4, "/login-plain"), named(5, "/free"), named(6, "/away")); auth = lambda p: [re.findall(rb"(?i)authorization: (.*?)\r\n", b) for b in sent(p)]; me = [b"Basic bWU6c0B0"]
    check("login: once more with the name, when it is wanted", r[1].get("status") == 200 and auth(b"/login") == [[], me], r[1], auth(b"/login")); check("login: only once", r[2].get("status") == 401 and auth(b"/login-never") == [[], me], r[2], auth(b"/login-never"))
    check("login: a relative address keeps the name", auth(b"/leads") == [[], me] and auth(b"/login-after") == [[], me], r[3], auth(b"/login-after")); check("login: never to another website", auth(b"/away") == [[], me] and auth(b"/login-away") == [[]] and not any(b"Host: b.test" in b and b"uthorization" in b for b in got), r[6], auth(b"/login-away")); check("login: nothing without a name, or when nobody asks", r[4].get("status") == 401 and auth(b"/login-plain") == [[]] and auth(b"/free") == [[]], r[4], auth(b"/free"))
    check("login: the page does not see it in the address", not any("me:" in str(x.get("url")) or "@" in str(x.get("url")) for x in r.values()), r)
    # What an earlier page of the same website has shown goes along at once, but only below that address, only for the website itself, and not with `omit`.
    r = rounds([named(1, "/in/login")], [ask(1, "/in/plain"), ask(2, "/out"), ask(3, "/in/omit", credentials="omit"), ask(4, "/in/alone", alone=True)]); last = r[1]
    check("login: known below its address", auth(b"/in/login") == [[], me] and auth(b"/in/plain") == [me], auth(b"/in/plain"), r[0]); check("login: known nowhere else", auth(b"/out") == [[]] and auth(b"/in/omit") == [[]] and auth(b"/in/alone") == [[]], last)
    check("alone: a script without a website reads only what all may read", "error" in last[4] and any(b"origin: null\r\n" in b.lower() and b"referer" not in b.lower() for b in sent(b"/in/alone")), last[4], sent(b"/in/alone"))
    r = rounds([ask(1, "/in/kept"), ask(2, "/in/new")], [ask(1, "/in/kept"), ask(2, "/in/new")]); check("an address that leads on is kept when it says so, and only then", len(sent(b"/in/kept")) == 1 and len(sent(b"/in/new")) == 2 and all(x[1].get("status") == 200 and x[1].get("url", "").endswith("/in/end") for x in r), r, got)
    l.close()

def t_frames():
    ok = lambda r, i: "frame" in r.get(i, {}); shut = lambda r, i: r.get(i) == {"do": "got", "id": i, "closed": True, "body": ""}
    for n, h in (("plain", []), ("deny", [("X-Frame-Options", "DENY")]), ("same", [("X-Frame-Options", "SAMEORIGIN")]), ("none", [("Content-Security-Policy", "frame-ancestors 'none'")]), ("self", [("Content-Security-Policy", "frame-ancestors 'self'"), ("X-Frame-Options", "DENY")]),
                 ("others", [("Content-Security-Policy", "frame-ancestors http://b.test:*")]), ("alone", [("Content-Security-Policy", "sandbox allow-scripts")]), ("saved", [("Content-Disposition", "attachment")]), ("cookie", [("Set-Cookie", "deep=1; Path=/f"), ("Set-Cookie", "hid=1; HttpOnly")])):
        PAGES["/f/" + n] = ("<p>" + n, h)
    # Only the website of the page itself, and nothing goes out for others.
    r, _, log = told([frame(1, "/f/plain?q"), frame(2, B + "/f/plain"), frame(3, f"http://s.a.test:{PORT}/f/plain"), frame(4, "about:blank"), frame(5, "file:///etc/hosts"), frame(6, "/f/plain", sandbox=""), frame(7, "/f/plain", sandbox="allow-scripts"), frame(8, "/f/plain?s", sandbox="allow-scripts allow-same-origin"), frame(9, "/f/plain?n", sandbox=None)], 9)
    check("frames: the page's own website", ok(r, 1) and r[1]["body"] == "<p>plain" and r[1]["url"] == A + "/f/plain?q" and r[1]["status"] == 200 and ok(r, 8) and ok(r, 9), r); check("frames: no other one", all(shut(r, i) for i in range(2, 8)), r)
    check("frames: nothing went out for them", not asked("b.test") and not asked("s.a.test") and len(asked("a.test", part="/f/plain")) == 3, [s[:3] for s in seen]); check("frames: why is in the log", "another website" in log and "sandbox" in log, log)
    # The document says where it may be, and an address may lead away.
    r, _, _ = told([frame(1, "/f/deny"), frame(2, "/f/none"), frame(3, "/f/others"), frame(4, "/f/alone"), frame(5, "/f/saved"), frame(6, "/file"), frame(7, "/to/302/b.test/f/plain"), frame(8, "/f/same"), frame(9, "/f/self"), frame(10, "/to/302/-/f/plain"), frame(11, "/nothing")], 11)
    check("frames: refused by the document", all(shut(r, i) for i in range(1, 8)), r); check("frames: not led to others", not asked("b.test"), [s[:3] for s in seen]); check("frames: allowed by the document", ok(r, 8) and ok(r, 9), r); check("frames: with the last address", r[10].get("url") == A + "/f/plain", r); check("frames: also an error of the website", r[11].get("status") == 404 and ok(r, 11), r)
    # Who asks is known here: cookies of a path, the address that is told, the policy of the document.
    PAGES["/f/strict"] = ("<meta http-equiv=content-security-policy content=\"connect-src 'none'\"><p>s", [("Content-Security-Policy", "frame-src 'none'")])
    r, _, _ = told([{**frame(1, "/f/cookie"), "pause": .5}, get(2, "/mine", **{"in": 1}), {"do": "cookie", "id": 3, "in": 1, "set": "mine=2; Path=/f/cookie"}, {"do": "cookie", "id": 4, "set": "top=3"}, {**frame(5, "/f/strict"), "pause": .5}, get(6, "/mine?6", **{"in": 2}), frame(7, "/f/plain", **{"in": 2}), {"do": "socket", "id": 8, "url": A.replace("http", "ws") + "/ws?no", "in": 2}, get(9, "/mine?9"), get(10, "/mine?10", **{"in": 77}), frame(11, "/f/plain", **{"in": 77}), {"do": "cookie", "id": 12, "in": 77, "set": "bad=1"}], 12)
    check("frames: cookies of their path, none that is hidden", r[1]["cookies"] == "deep=1" and not any(k == "set-cookie" for k, _ in r[1]["head"]) and "mine=2" in r[3]["cookies"] and "deep" not in r[4]["cookies"] and "mine" not in r[4]["cookies"], r)
    check("frames: a request says where it comes from", asked("a.test", part="/mine")[0][3].get("referer") == A + "/f/cookie", asked("a.test", part="/mine")[0][3]); check("frames: their own policy counts, not that of the page", "error" in r[6] and shut(r, 7) and r[8].get("socket") == "closed" and "error" not in r[9] and not asked("a.test", part="/mine?6") and not asked("a.test", part="/ws"), r)
    check("frames: a number that is none gets nothing", "error" in r[10] and shut(r, 11) and r[12]["cookies"] == "" and not asked("a.test", part="/mine?10"), r)
    # Gone is gone, with all that lies in it. Numbers are not given again.
    r, _, _ = told([{**frame(1, "/f/plain"), "pause": .4}, {**frame(2, "/f/plain", **{"in": 1}), "pause": .4}, {"do": "unframe", "frame": 1}, get(3, "/open", **{"in": 1}), get(4, "/open", **{"in": 2}), frame(5, "/f/plain")], 5)
    check("frames: gone with what lies in them", "error" in r[3] and "error" in r[4] and r[5].get("frame") == 3 and not asked("a.test", part="/open"), r)
    r, _, _ = told([{**frame(1, "/f/plain"), "pause": .4}, get(2, "/hold", **{"in": 1}), {"do": "unframe", "frame": 1, "pause": .2}, get(3, "/open")], 2); check("frames: what they waited for is gone", 2 not in r and 3 in r, r)
    # Limits.
    r, _, _ = told([frame(i, f"/f/plain?{i}") for i in range(1, 61)], 60); check("frames: at most 50", sum(ok(r, i) for i in r) == 50 and sum(shut(r, i) for i in r) == 10, sum(ok(r, i) for i in r))
    r, _, _ = told([{**frame(i + 1, "/f/plain", **{"in": i}), "pause": .25} for i in range(10)], 10); check("frames: at most 8 deep", [ok(r, i) for i in range(1, 11)] == [True] * 8 + [False] * 2, r)
    r, _, _ = told([{**frame(1, "/method", method="POST", kind="text/plain", body="a=1"), "pause": .3}, frame(2, "/method", method="POST", kind="application/json", body="{}"), frame(3, "/method?d", method="DELETE")], 3)
    check("frames: a form leads into one", r[1]["body"] == "POST a=1 text/plain" and r[2]["body"].endswith("application/x-www-form-urlencoded") and r[3]["body"].startswith("GET"), r)
def t_sides():
    """Who may reach this computer: a page of it, and the empty page that a script fills. No document of a stranger inside of them, or opened or led to by them."""
    far = socket.create_server(("::1", 0), family=socket.AF_INET6); port = far.getsockname()[1]; F = f"http://far.test:{port}"; came = []
    # Everything that a stranger can try. Each try has a name of its own: /side/WHO-HOW.
    tries = lambda who: f"<p>{who}<img src='{A}/side/{who}-img'><iframe src='{A}/side/{who}-frame'></iframe><script>const n='{A}/side/{who}-';fetch(n+'fetch',{{mode:'no-cors'}}).catch(()=>0);try{{new WebSocket(n.replace('http','ws')+'socket')}}catch{{}}new Image().src=n+'image';window.open(n+'window');setTimeout(()=>{{try{{top.location=n+'lead'}}catch{{location=n+'self'}}}},200)</script>"
    def serve():
        while True:
            try: c, _ = far.accept()
            except OSError: return
            f = c.makefile("rb"); line = f.readline().decode()
            while f.readline().strip(): pass
            path = line.split(" ")[1] if line else "/"; came.append(path); b = (f"fetch('{A}/side/script-fetch',{{mode:'no-cors'}}).catch(()=>0);new Image().src='{A}/side/script-img'" if path == "/script.js" else tries(path[1:])).encode(); to = f"Location: {A}/side{path}\r\n" if path.startswith("/turn") else ""
            c.sendall(f"HTTP/1.1 {302 if to else 200} x\r\nContent-Type: {JS if path == "/script.js" else HTML}\r\n{to}Connection: close\r\nContent-Length: {len(b)}\r\n\r\n".encode() + b); f.close(); c.close()
    threading.Thread(target=serve, daemon=True).start(); before = dict(ENV); ENV.update(OWL_WIRE_TEST_HOSTS=f"a.test=127.0.0.1,far.test=::1", OWL_WIRE_TEST_PUBLIC=f"[::1]:{port}")
    class Library(Agent):
        def ask(self, name, **a):
            self.n += 1; self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.n, "method": "tools/call", "params": {"name": name, "arguments": a}}) + "\n"); self.p.stdin.flush()
            while True:
                x = json.loads(self.p.stdout.readline())
                if x.get("id") == self.n: return x["result"]["content"][0]["text"] if "result" in x else x["error"]["message"]
                if x["method"] == "owl/live": self.said.append(x["params"])
        def live(self, tab, do, **a): return self.ask("live", do=do, **({"tab": tab} if tab else {}), **{"with": a})
        def tab(self): self.said = []; t = json.loads(self.live(None, "tab", user="u"))["tab"]; self.live(t, "set", setup={}); return t
        def work(self, tab):
            # It comes back when a page is there, which has not run by then.
            for _ in range(5): self.live(tab, "run", ms=400)
        def go(self, tab, url, **a): self.live(tab, "open", url=url, **a); self.work(tab)
        def write(self, tab, html): self.live(tab, "ask", ask={"op": "eval", "doc": 1, "code": f"document.open();document.write({json.dumps(html)});document.close();0"}); self.work(tab)
        def windows(self): return [json.loads(x["said"])["url"] for x in self.said if "said" in x and '"window"' in x["said"]]
    side = lambda: sorted({s[2].split("/side/")[1] for s in seen if "/side/" in s[2]}); inside = f"<iframe src='{F}/inner'></iframe>"; mine = f"<img src='{A}/side/mine-img'><script>fetch('{A}/side/mine-fetch',{{mode:'no-cors'}}).catch(()=>0)</script>"
    PAGES["/around"] = ("<p>near" + inside + mine, [])
    g = Library("--for-scripts")
    t = g.tab(); g.go(t, "about:blank"); g.write(t, inside + mine); check("sides: an empty page reaches this computer, a stranger in a frame of it does not", side() == ["mine-fetch", "mine-img"] and not g.windows(), side(), g.windows()); check("sides: nor is that one opened", not came, came)
    seen.clear(); t = g.tab(); g.go(t, A + "/around"); check("sides: the same with a page of this computer", side() == ["mine-fetch", "mine-img"] and not g.windows() and not came, side(), g.windows(), came)
    # The stranger as a page: opened, led to from an empty page, and in the window of an empty page.
    for how in ("opened", "led", "window"):
        seen.clear(); came.clear(); t = g.tab()
        if how == "opened": g.go(t, F + "/opened")
        else:
            g.go(t, "about:blank"); g.live(t, "ask", ask={"op": "eval", "doc": 1, "code": f"{'location=' if how == 'led' else 'window.open('}'{F}/{how}'{'' if how == 'led' else ')'};0"}); g.work(t)
            if how == "window": w = g.windows(); old, t = t, g.tab(); check("sides: a window is told of", w == [F + "/window"], w); g.go(t, F + "/window", **{"from": old})
        check(f"sides: a stranger who was {how} reaches nothing here", came[:1] == ["/" + how] and not side(), came, side())
        # What it opens comes from it, also when somebody opens it for the page.
        w = [x for x in g.windows() if "/side/" in x]; check(f"sides: {how}: its window is told of", w == [f"{A}/side/{how}-window"], w); new = g.tab(); g.go(new, f"{A}/side/{how}-window", **{"from": t}); check(f"sides: {how}: nor does its window", not side(), side())
    # A stranger who sends an empty page on.
    seen.clear(); t = g.tab(); g.go(t, "about:blank"); g.write(t, f"<img src='{F}/turn-img'><script>fetch('{F}/turn-fetch',{{mode:'no-cors'}}).catch(()=>0);setTimeout(()=>location='{F}/turn-lead',300)</script>"); check("sides: an address of a stranger leads nowhere here", not side() and {"/turn-img", "/turn-fetch", "/turn-lead"} <= set(came), side(), came)
    # What keeper/README.md says of a script of a stranger that somebody writes into an empty page.
    script = f"<script src='{F}/script.js'></script>"; seen.clear(); came.clear(); t = g.tab(); g.go(t, "about:blank"); g.write(t, script); check("sides: a script of a stranger has the right of the empty page it is written into", came == ["/script.js"] and side() == ["script-fetch", "script-img"], side(), came); g.end()
    seen.clear(); g = Library("--for-scripts", "--no-local"); t = g.tab(); g.go(t, "about:blank"); g.write(t, mine); check("sides: nothing with --no-local", not side(), side()); came.clear(); t = g.tab(); g.go(t, "about:blank"); g.write(t, script); check("sides: nor does the script of a stranger", came == ["/script.js"] and not side(), side(), came); g.end(); far.close(); ENV.clear(); ENV.update(before)

def t_policy():
    CSP = lambda t: [("Content-Security-Policy", t)]
    # What comes from the network is held against the policy here, whatever the page process says.
    r, o, _ = told([get(1, "/open"), get(2, B + "/open"), get(3, B + "/x.js?a", mode="script"), get(4, "/x.js?b", mode="script"), get(5, "/x.js?w", mode="worker"), {"do": "socket", "id": 6, "url": B.replace("http", "ws") + "/ws?p"}, get(7, "/to/302/b.test/open"), get(8, B + "/open", mode="no-cors"), frame(9, "/f/x"), get(10, "/x.js?m", **{"for": "script"})], 10, CSP("connect-src 'self'; script-src b.test:*; worker-src 'none'; frame-src 'none'"))
    check("policy: connect-src", "error" not in r[1] and "error" in r[2] and "error" in r[7] and "error" in r[8] and r[6].get("socket") == "closed", r); check("policy: script-src", "error" not in r[3] and "error" in r[4] and "error" in r[10], r); check("policy: worker-src and frame-src", "error" in r[5] and r[9].get("closed"), r)
    check("policy: nothing went out", [s[2] for s in seen if s[0] == "b.test"] == ["/x.js?a"] and not asked("a.test", part="/x.js") and not asked("a.test", part="/f/x"), [s[:3] for s in seen]); check("policy: the page is told what it has to refuse", o["refused"] == ["script blob:", "script data:", "worker blob:", "worker data:", "connect blob:", "connect data:", "frame blob:", "frame data:"], o.get("refused"))
    r, _, _ = told([get(1, B + "/x.js?1", mode="script", nonce="abc"), get(2, B + "/x.js?2", mode="script", nonce="ABC"), get(3, B + "/x.js?3", mode="script"), get(4, B + "/x.js?4", mode="script", free=True), get(5, B + "/to/302/a.test/x.js?5", mode="script", nonce="abc"), get(6, "/x.js?w", mode="worker")], 6, CSP("script-src 'nonce-abc' 'strict-dynamic'"))
    check("policy: marks of scripts", ["error" in r[i] for i in range(1, 7)] == [False, True, True, False, False, False], r)
    r, _, _ = told([get(1, "/open"), get(2, B + "/open")], 2, CSP("default-src 'self', connect-src *")); check("policy: all of several count", "error" not in r[1] and "error" in r[2], r)
    r, o, _ = told([get(1, "/open"), get(2, B + "/open")], 2); check("policy: without one all is as before", "error" not in r[1] and "error" not in r[2] and o["refused"] == [], r)
    r, _, _ = told([get(1, B + "/open")], 1, [("Content-Security-Policy-Report-Only", "connect-src 'none'")]); check("policy: one that only reports refuses nothing", "error" not in r[1], r)
    r, _, _ = told([get(1, "/open")], 1, CSP("connect-src " + "b.example " * 1100 + "*")); check("policy: too long to read allows nothing", "error" in r[1], r)
    # In the page, and early loading with a mark.
    PAGES["/meta"] = ("<!doctype html><meta http-equiv=content-security-policy content=\"connect-src 'none'\"><p id=o>x<script>fetch('/open').then(()=>o.textContent='came',()=>o.textContent='refused')</script>", []); page("/meta", "refused")
    PAGES["/late"] = ("<!doctype html><script src=/x.js?early></script><meta http-equiv=content-security-policy content=\"script-src 'nonce-z'\"><script src=/x.js?late></script><p id=o>x<script nonce=z>o.textContent=(window.ran||[]).join()+' ran'</script>", []); page("/late", "/x.js?early ran"); check("policy: a meta counts from where it stands", len(asked("a.test", part="/x.js?early")) == 1 and not asked("a.test", part="/x.js?late"), [s[:3] for s in seen])
    PAGES["/summed"] = ("<!doctype html><script src=/x.js?sum integrity=sha256-AAAA></script><p>x", CSP("script-src 'self'")); page("/summed", "x"); check("policy: one with a sum is asked for once", len(asked("a.test", part="/x.js?sum")) == 1, [s[:3] for s in seen])
    seen.clear(); PAGES["/several"] = ("<!doctype html><meta http-equiv=content-security-policy content=\"script-src 'nonce-n1' 'sha256-AAAA'\">" + "".join(f"<script nonce=n1 src=/x.js?s{i}></script>" for i in range(4)) + "<p id=o>x<script nonce=n1>o.textContent=(window.ran||[]).join()+' ran'</script>", []); page("/several", "/x.js?s0,/x.js?s1,/x.js?s2,/x.js?s3 ran"); check("policy: several marked ones, each asked for once", sorted(s[2] for s in seen if s[2] != "/several")[-4:] == [f"/x.js?s{i}" for i in range(4)] and len(seen) == 5, [s[:3] for s in seen])
    PAGES["/marked"] = ("<!doctype html><script nonce=n1 src=//b.test:PORT/x.js?n1></script><script src=//b.test:PORT/x.js?n2></script><p id=o>x<script nonce=n1>o.textContent=(window.ran||[]).join()+' ran'</script>", CSP("script-src 'nonce-n1'")); seen.clear(); page("/marked", "/x.js?n1 ran"); PAGES["/marked-m"] = ("<!doctype html><script nonce=n1>1</script><script type=module src=/x.js?m1></script><script type=module nonce=n1 src=/x.js?m2></script><p id=o>x<script nonce=n1>addEventListener('load',()=>o.textContent=(window.ran||[]).join()+' ran')</script>", CSP("script-src 'nonce-n1'")); page("/marked-m", "\n/x.js?m2 ran"); check("policy: only the marked one was asked for, once", [s[2] for s in seen if s[0] == "b.test"] == ["/x.js?n1"], [s[:3] for s in seen])

try: BR = subprocess.run(["brotli", "-c"], input=b"hello brotli", capture_output=True, check=True).stdout
except OSError: print("without `brotli` its part fails")
FAKE = DIR + "/page"; open(FAKE, "w").write(f"#!/bin/sh\nexec {sys.executable} -I {os.path.realpath(__file__)} --page\n"); os.chmod(FAKE, 0o755)
if {n[2:] for n in globals() if n.startswith("t_")} != set(" ".join(PARTS).split()): bad.append(("parts: each group is in one of them", ()))
for n, t in list(globals().items()):
    if n.startswith("t_") and (not ONLY or n[2:] in ONLY): seen.clear(); b = time.time(); t(); print(f"{n[2:]:8} {time.time() - b:5.1f} s")
for n, w in bad: print("BAD ", n, *[str(x)[:1500] for x in w])
print(f"{len(good)} good, {len(bad)} bad" + (f" in part {PART}" if PART else ""))
if not bad: shutil.rmtree(DIR, ignore_errors=True)
sys.exit(bool(bad))
