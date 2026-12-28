#!/usr/bin/env python3
"""Uses small applications of the frameworks as an agent does, only through the text of the page.

  python3 -I checks/frameworks.py FILES PROGRAM [NAME...]      FILES: what `frameworks-fetch.sh` got

Each application gets a list from a server, adds a thing through a form with a button that is only enabled with text, and changes all with a
checkbox. A second thing is added with Return."""
import json, os, re, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
FILES, PROGRAM = os.path.realpath(sys.argv[1]), sys.argv[2]
NAMES = sys.argv[3:] or ["react18", "react19", "preact", "vue", "vue-module", "svelte", "lit", "alpine", "htmx"]
things = []

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def answer(self, kind, body, status=200):
        self.send_response(status); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u = urlsplit(self.path); q = parse_qs(u.query)
        body = self.rfile.read(int(self.headers.get("content-length") or 0))
        if u.path in ("/api/items", "/html/items"): pass
        elif u.path == "/api/add": things.append({"id": len(things) + 1, "name": json.loads(body)["name"]}); return self.answer("application/json", json.dumps(things[-1]).encode())
        elif u.path == "/html/add": things.append({"id": len(things) + 1, "name": parse_qs(body.decode())["name"][0]})
        else:
            base, rest = (FILES, u.path[4:]) if u.path.startswith("/fw/") else (HERE, u.path[1:])
            p = os.path.realpath(os.path.join(base, rest))
            if not p.startswith(base + "/") or not os.path.isfile(p): return self.answer("text/plain", b"not found", 404)
            return self.answer({"js": "text/javascript", "html": "text/html; charset=utf-8"}.get(p.rsplit(".", 1)[-1], "text/plain"), open(p, "rb").read())
        if u.path.startswith("/api"): return self.answer("application/json", json.dumps(things).encode())
        self.answer("text/html", ("<ul>" + "".join(f"<li>{t['name'].upper() if 'big' in q else t['name']}</li>" for t in things) + f"</ul><p>{len(things)} things</p>").encode())
    do_POST = do_GET

class Agent:
    def __init__(self):
        self.p = subprocess.Popen([PROGRAM, "--log"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True); self.n = 0
    def __call__(self, name, **a):
        self.n += 1; self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.n, "method": "tools/call", "params": {"name": name, "arguments": a}}) + "\n"); self.p.stdin.flush()
        r = json.loads(self.p.stdout.readline())["result"]; t = r["content"][0]["text"]
        if r["isError"]: raise AssertionError(t)
        return t

def number(text, what):
    m = re.search(r"\[(\d+) " + what, text)
    assert m, f"there is no {what} in:\n{text}"
    return int(m[1])

def main():
    s = ThreadingHTTPServer(("127.0.0.1", 0), Handler); threading.Thread(target=s.serve_forever, daemon=True).start()
    bad = 0
    for name in NAMES:
        things[:] = [{"id": 1, "name": "bread"}, {"id": 2, "name": "milk"}]
        a = Agent(); begun = time.time(); t = ""
        try:
            t = a("open", url=f"http://127.0.0.1:{s.server_address[1]}/apps/{name}.html"); opened = time.time() - begun
            assert "# Shopping" in t and "- bread\n- milk" in t and "2 things" in t, t
            if name != "htmx": assert re.search(r'button "Add" disabled', t), "the button is not disabled:\n" + t
            a("type", item=number(t, 'field "New thing'), text="green tea"); t = a("read")
            assert '= "green tea"' in t and 'button "Add"]' in t, t
            t = a("click", item=number(t, 'button "Add"'))
            assert "- milk\n- green tea" in t and "3 things" in t and "= \"green tea\"" not in t, t
            t = a("click", item=number(t, "checkbox")); assert "- GREEN TEA" in t and '" on]' in t, t
            t = a("type", item=number(t, 'field "New thing'), text="salt", submit=True); assert "4 things" in t and re.search("(?i)- salt", t), t
            mb = float(a("script", code="return 1") and 0); print(f"{name:12} works    {opened * 1000:5.0f} ms to open")
        except (AssertionError, ValueError, KeyError) as e:
            bad += 1; a.p.stdin.close(); a.p.terminate(); print(f"{name:12} FAILS\n{str(e)[:1500]}\n--- log\n{a.p.stderr.read()[:1500]}")
        a.p.terminate()
    sys.exit(bad > 0)
main()
