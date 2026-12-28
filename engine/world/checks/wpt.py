#!/usr/bin/env python3
"""Runs web-platform-tests in owl-world and counts.

  python3 -I checks/wpt.py WPT PROGRAM RESULTS.json [--seconds 82] [--again] [--variants] [--show N] FOLDER...

WPT: what `wpt-fetch.sh` got. The server is ours and small: files, `.headers`, `.sub.`, pages around `.any.js` and `.window.js`, and in place of
the tests' own Python programs, which are not run, the few answers in `HANDLERS`. Tests that need workers, https, a person or pictures are left
out and counted as such. A run ends after `--seconds` and goes on where it stopped when it is started again with the same results file."""
import json, os, re, socketserver, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, unquote, urlsplit

TYPES = {"html": "text/html", "htm": "text/html", "xhtml": "application/xhtml+xml", "xht": "application/xhtml+xml", "xml": "text/xml", "svg": "image/svg+xml", "js": "text/javascript", "mjs": "text/javascript", "json": "application/json", "css": "text/css", "txt": "text/plain", "png": "image/png"}
REPORT = b"""setup({output: false});
add_completion_callback(function (tests, status) {
  var r = {status: status.status, message: status.message, tests: tests.map(function (t) { return [t.name, t.status, t.message]; })};
  window.__done = r; if (window.__tell) window.__tell(r);
});"""
WAIT = "new Promise(y => { if (window.__done) y(window.__done); else if (!window.add_completion_callback) y({status: -1, message: 'no harness', tests: []}); else window.__tell = y; })"

class Server(socketserver.ThreadingTCPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 100

class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"
    root = ""
    def log_message(self, *a): pass
    def do_GET(self): self.go()
    do_POST = do_GET

    def answer(self, status, head, body):
        self.send_response(status)
        names = {k.lower() for k, _ in head}
        for k, v in head: self.send_header(k, v)
        if "content-length" not in names: self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try: self.wfile.write(body)
        except OSError: pass

    def go(self):
        body = self.rfile.read(int(self.headers.get("content-length") or 0))
        u = urlsplit(self.path); path = unquote(u.path); q = {k: v[0] for k, v in parse_qs(u.query, keep_blank_values=True).items()}
        name = os.path.basename(path)
        if name == "testharnessreport.js": return self.answer(200, [("Content-Type", "text/javascript")], REPORT)
        full = os.path.normpath(self.root + path)
        if not full.startswith(self.root + "/"): return self.answer(404, [], b"")
        made = self.wrap(full)
        if made is not None: return self.answer(200, [("Content-Type", "text/html; charset=utf-8")], made.encode())
        if name.endswith(".py"):
            f = HANDLERS.get(name)
            return f(self, q, body) if f else self.answer(404, [("Content-Type", "text/plain")], b"this program is not run")
        try: data = open(full, "rb").read()
        except OSError: return self.answer(404, [("Content-Type", "text/plain")], b"not found")
        head = [("Content-Type", TYPES.get(full.rsplit(".", 1)[-1], "application/octet-stream"))]; status = 200
        for h in (os.path.join(os.path.dirname(full), "__dir__.headers"), full + ".headers"):
            if os.path.exists(h):
                for l in self.sub(open(h, "rb").read(), q).decode("latin-1").splitlines():
                    if ":" in l:
                        k, v = l.split(":", 1); head = [x for x in head if k.lower() != "content-type" or x[0].lower() != "content-type"] + [(k, v.strip())]
        if ".sub." in name: data = self.sub(data, q)
        self.answer(status, head, data)

    def sub(self, data, q):
        port = str(self.server.server_address[1]).encode()
        def one(m):
            t = m[1].decode().strip()
            if t.startswith("GET["): return q.get(t[4:-1], "").encode()
            if t.startswith("ports"): return port
            if t in ("host", "domains[]"): return b"127.0.0.1"
            if t.startswith(("domains", "hosts")): return b"localhost"
            if t == "location[server]": return b"http://127.0.0.1:" + port
            return m[0]
        return re.sub(rb"\{\{([^}]*)\}\}", one, data)

    def wrap(self, full):
        m = re.match(r"(.*)\.(any|window)\.html$", full)
        if not m: return None
        js = f"{m[1]}.{m[2]}.js"
        try: text = open(js, encoding="utf-8", errors="replace").read()
        except OSError: return None
        metas = re.findall(r"^//\s*META:\s*(\w+)=(.*)$", text, re.M)
        out = "<!doctype html>\n<meta charset=utf-8>\n"
        out += "".join(f"<title>{v}</title>" for k, v in metas if k == "title")
        out += "<script src=/resources/testharness.js></script><script src=/resources/testharnessreport.js></script>\n"
        if m[2] == "any": out += "<script>self.GLOBAL = {isWindow: () => true, isWorker: () => false, isShadowRealm: () => false};</script>"
        out += "".join(f'<script src="{v.strip()}"></script>' for k, v in metas if k == "script")
        return out + f'<div id=log></div><script src="{os.path.basename(js)}"></script>'

def cors(h): return [("Access-Control-Allow-Origin", h.headers.get("origin") or "*"), ("Access-Control-Allow-Credentials", "true")]
def text(h, body, more=[]): h.answer(200, [("Content-Type", "text/plain")] + cors(h) + more, body)
def redirect(h, q, b):
    h.answer(int(q.get("redirect_status", q.get("status", 302))), cors(h) + ([("Location", q["location"])] if "location" in q else []), b"")
def inspect(h, q, b):
    text(h, b"", [("Access-Control-Expose-Headers", ", ".join("x-request-" + k for k in q.get("headers", "").split("|")))] + [("x-request-" + k, h.headers[k]) for k in q.get("headers", "").split("|") if h.headers.get(k) is not None])
HANDLERS = {
    "redirect.py": redirect, "inspect-headers.py": inspect,
    "status.py": lambda h, q, b: h.answer(int(q.get("code", 200)), [("Content-Type", q.get("type", "")), ("X-Request-Method", h.command)] + cors(h), q.get("content", "").encode()),
    "method.py": lambda h, q, b: text(h, b, [("x-request-method", h.command), ("Access-Control-Expose-Headers", "x-request-method")]),
    "echo-content.py": lambda h, q, b: text(h, b, [("X-Request-Method", h.command), ("X-Request-Content-Length", h.headers.get("content-length") or "NO"), ("X-Request-Content-Type", h.headers.get("content-type") or "NO")]),
    "echo-method.py": lambda h, q, b: text(h, h.command.encode()), "echo-headers.py": lambda h, q, b: text(h, str(h.headers).encode()),
    "content.py": lambda h, q, b: h.answer(200, [("Content-Type", q.get("response_charset_label") and "text/html;charset=" + q["response_charset_label"] or "text/plain"), ("X-Request-Method", h.command), ("X-Request-Query", urlsplit(h.path).query or "NO"), ("X-Request-Content-Length", h.headers.get("content-length") or "NO"), ("X-Request-Content-Type", h.headers.get("content-type") or "NO")] + cors(h), q.get("content", "").encode() or b),
    "delay.py": lambda h, q, b: (time.sleep(min(float(q.get("ms", 500)) / 1000, 3)), text(h, b"TEST_DELAY")),
    "trickle.py": lambda h, q, b: text(h, b"TEST_TRICKLE\n" * int(q.get("count", 50))),
}

VARIANTS = False
def find(root, folders):
    out, left = [], []
    for folder in folders:
        for d, _, files in os.walk(os.path.join(root, folder)):
            if re.search(r"/(resources|support|tools)(/|$)", d): continue
            for f in sorted(files):
                p = os.path.relpath(os.path.join(d, f), root)
                if not re.search(r"\.(html|htm|xhtml|xht|svg|xml)$|\.(any|window|worker)\.js$", f): continue
                t = open(os.path.join(d, f), encoding="utf-8", errors="replace").read()
                js = f.endswith(".js")
                if not js and "testharness.js" not in t: continue
                why = ("https" if ".https." in f or ".h2." in f else "a person" if "-manual" in f or "testdriver" in t else
                       "workers" if f.endswith(".worker.js") or re.search(r"new (Shared)?Worker\(|serviceWorker", t) else "not for a window" if js and (g := re.search(r"META: global=(.*)", t)) and "window" not in g[1] and ".any." in f else
                       "a later standard" if ".tentative" in f or "/tentative" in d else "")
                p = re.sub(r"\.(any|window)\.js$", r".\1.html", p)
                more = re.findall(r"^// META: variant=(\S+)", t, re.M) if js else re.findall(r"""name=["']?variant["']? content=["'](\?[^"']*)""", t)
                for v in more if VARIANTS and more else [""]: (left if why else out).append((p + v, why))
    return [p for p, _ in out], left

def main():
    global VARIANTS
    a = sys.argv[1:]; seconds, again, shown, only = 82.0, False, 0, None; rest = []
    while a:
        x = a.pop(0)
        if x == "--seconds": seconds = float(a.pop(0))
        elif x == "--variants": VARIANTS = True
        elif x == "--again": again = True
        elif x == "--show": shown = int(a.pop(0))
        elif x == "--only": only = a.pop(0)
        else: rest.append(x)
    root, program, results, *folders = rest
    root = os.path.realpath(root); Handler.root = root
    tests, left = find(root, folders)
    if only: tests = [t for t in tests if only in t]
    have = {} if again or not os.path.exists(results) else json.load(open(results))
    todo = [t for t in tests if t not in have]
    server = Server(("127.0.0.1", 0), Handler); port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    end = time.time() + seconds
    def one(t):
        if time.time() > end: return
        begun = time.time()
        try:
            r = subprocess.run([program, f"http://127.0.0.1:{port}/{t}", "--seconds", "12", "--script-seconds", "10", "--memory", "900", "--script", WAIT] + (["--log"] if only else []), capture_output=True, timeout=30)
            try: have[t] = json.loads(r.stdout)
            except ValueError: have[t] = {"status": -2, "message": r.stderr.decode(errors="replace")[-500:], "tests": []}
            if only: print(r.stderr.decode(errors="replace")[:3000])
        except subprocess.TimeoutExpired: have[t] = {"status": -2, "message": "no answer in 30 s", "tests": []}
        have[t]["seconds"] = round(time.time() - begun, 2)
    with ThreadPoolExecutor(5) as pool: list(pool.map(one, todo))
    json.dump(have, open(results, "w"))
    slow = sorted(((have[t].get('seconds', 0), t) for t in tests if t in have), reverse=True)[:6]
    if shown: print('slowest:', slow)
    by = {}
    for t in tests:
        r = have.get(t); d = by.setdefault(next(f for f in folders if t.startswith(f.rstrip("/") + "/") or t == f), [0, 0, 0, 0, 0])
        if r is None: d[4] += 1; continue
        ok = sum(1 for x in r["tests"] if x[1] == 0); n = len(r["tests"]) + (r["status"] != 0)
        d[0] += ok; d[1] += n; d[2] += ok == n and n > 0; d[3] += 1
    for f, (ok, n, good, files, missing) in by.items():
        out = sum(1 for p, _ in left if p.startswith(f.rstrip("/") + "/"))
        print(f"{f:32} {ok:6} of {n:6} tests ({100 * ok / max(n, 1):5.1f} %)   {good:4} of {files:4} files whole   {out} files left out" + (f"   {missing} not run yet" if missing else ""))
    if shown:
        k = 0
        for t in tests:
            r = have.get(t)
            if not r: continue
            bad = [x for x in r["tests"] if x[1] != 0]
            if r["status"] != 0: print(f"{t}: status {r['status']} {str(r['message'])[:300]}"); k += 1
            for x in bad[:3 if not only else 200]: print(f"{t}: {x[0][:120]}: {str(x[2])[:200]}"); k += 1
            if k > shown: break
main()
