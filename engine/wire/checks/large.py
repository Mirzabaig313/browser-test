#!/usr/bin/env python3
"""Large files: what fits, what is refused, and what the keeper holds meanwhile: python3 -I wire/checks/large.py PROGRAM [counted] [many] [page]

`page` takes the real page process, and the others one that only counts. `many` alone takes a minute and a half."""
import gzip, hashlib, json, os, random, struct, subprocess, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

if sys.argv[1:2] == ["--page"]:
    # Plays the page process: sends the orders that stand in the page, and tells what came of each.
    def get():
        a, b = struct.unpack("<II", sys.stdin.buffer.read(8)); return json.loads(sys.stdin.buffer.read(a)), sys.stdin.buffer.read(b)
    def put(j):
        t = json.dumps(j).encode(); sys.stdout.buffer.write(struct.pack("<II", len(t), 0) + t); sys.stdout.buffer.flush()
    _, page = get(); o = json.loads(page); left = {x["id"] for x in o["say"]}; r = {}
    for x in o["say"]: put({"do": "fetch", "method": "GET", "mode": "cors", **x})
    if o.get("deaf"): time.sleep(60)
    while left:
        j, b = get(); time.sleep(o.get("slow", 0))
        if j.get("n"): put({"do": "answer", "n": j["n"], "value": "{}"}); put({"do": "calm", "stats": {}})
        if j.get("do") != "got": continue
        x = r.setdefault(j["id"], {"size": 0, "most": 0, "sum": hashlib.sha256(), "status": j.get("status"), "times": 0}); x["size"] += len(b); x["most"] = max(x["most"], len(b)); x["sum"].update(b); x["times"] += 1
        if not j.get("more"): x["error"] = j.get("error"); left.discard(j["id"])
    for x in r.values(): x["sum"] = x["sum"].hexdigest()
    put({"do": "calm", "stats": {}})
    while True:
        j, _ = get()
        if j.get("n"): put({"do": "answer", "n": j["n"], "value": json.dumps(r)}); put({"do": "calm", "stats": {}})

MB = 1_000_000
R = random.Random(5); BLOCK = R.randbytes(MB)
def plain(n): return b"".join(struct.pack("<I", i) + BLOCK[4:] for i in range(n))
def tenth(n): return b"".join(struct.pack("<I", i) + R.randbytes(99_996) + bytes(900_000) for i in range(n))
FILES, sent = {}, {}
for n in (3, 7, 9, 20, 31, 33): FILES[f"/m{n}"] = (plain(n), None, "model/gltf-binary")
for n in (60, 66): b = tenth(n); FILES[f"/g{n}"] = (gzip.compress(b, 1), hashlib.sha256(b).hexdigest(), "application/wasm")
FILES["/zeros"] = (gzip.compress(bytes(900 * MB), 1), None, "application/octet-stream")
FILES["/js"] = (b"window.ran='yes';/*" + b"x" * (12 * MB) + b"*/", None, "text/javascript")
FILES["/no.js"] = (b"<!doctype html>" + b"x" * (12 * MB), None, "text/html")
FILES["/data.js"] = (b'{"a":"' + b"x" * (12 * MB) + b'"}', None, "text/plain")
FILES["/css"] = (b"/*" + b"x" * (12 * MB) + b"*/", None, "text/css")
FILES["/page"] = (b"<p>big" + b"x" * (12 * MB), None, "text/html")
PAGES = {}


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(s, *a): pass
    def do_GET(s):
        p = s.path.partition("?")[0]
        if p in PAGES: b, zipped, kind = PAGES[p].encode(), None, "text/html"
        elif p in FILES: b, zipped, kind = FILES[p]
        else: b, zipped, kind = b"no", None, "text/plain"
        s.send_response(200); s.send_header("content-type", kind); s.send_header("content-length", str(len(b))); s.send_header("access-control-allow-origin", "*"); s.send_header("cache-control", "no-store")
        if zipped or p == "/zeros": s.send_header("content-encoding", "gzip")
        s.end_headers(); sent[p] = 0
        try:
            for i in range(0, len(b), 65536): s.wfile.write(b[i:i + 65536]); sent[p] += 65536
        except OSError: s.close_connection = True


class Server(ThreadingHTTPServer):
    daemon_threads = True
    def handle_error(s, *a): pass


v = Server(("127.0.0.1", 0), H); threading.Thread(target=v.serve_forever, daemon=True).start(); A = f"http://127.0.0.1:{v.server_port}"; B = A.replace("127.0.0.1", "localhost")
D = tempfile.TemporaryDirectory(); FAKE = D.name + "/page"; open(FAKE, "w").write(f"#!/bin/sh\nexec {sys.executable} -I {os.path.abspath(__file__)} --page\n"); os.chmod(FAKE, 0o755)
bad = 0


class K:
    """`most`: the most memory of the keeper alone, in MB."""
    def __init__(s, *o):
        s.p = subprocess.Popen([sys.argv[1], *o], stdin=subprocess.PIPE, stdout=subprocess.PIPE); s.n = 0; s.most = 0; s.w = threading.Thread(target=s.watch); s.w.start()
    def watch(s):
        while s.p.poll() is None: s.most = max(s.most, int(subprocess.run(["ps", "-o", "rss=", "-p", str(s.p.pid)], capture_output=True, text=True).stdout or 0) / 1024); time.sleep(.03)
    def __call__(s, name, **a):
        s.n += 1; s.p.stdin.write((json.dumps({"jsonrpc": "2.0", "id": s.n, "method": "tools/call", "params": {"name": name, "arguments": a}}) + "\n").encode()); s.p.stdin.flush()
        return "\n".join(x.get("text", "") for x in json.loads(s.p.stdout.readline())["result"]["content"])
    def end(s): s.p.stdin.close(); s.p.wait(); s.w.join()


def check(name, ok, *w):
    global bad
    print("ok  " if ok else "BAD ", name, "" if ok else str(w)[:900], flush=True); bad += not ok


def run(say, *more, **o):
    PAGES["/orders"] = json.dumps({"say": say, **o}); k = K("--program", FAKE, *more); t = time.time(); text = k("open", url=A + "/orders"); took = time.time() - t
    r = k("script", code="1"); p = k("problems"); k.end()
    try: r = {int(a): b for a, b in json.loads(r.splitlines()[0]).items()}
    except (ValueError, AttributeError): r = {}
    return r, text, p, k.most, took


f = lambda i, u, **k: {"id": i, "url": A + u, "parts": True, **k}
right = lambda x, u: bool(x) and x["error"] is None and x["sum"] == (FILES[u][1] or hashlib.sha256(FILES[u][0]).hexdigest())


def counted():
    r, t, p, mb, took = run([f(1, "/m31"), f(2, "/g60"), f(3, "/m3")]); check("31 MB, and 60 MB unpacked, come whole", all(right(r.get(i), u) for i, u in ((1, "/m31"), (2, "/g60"), (3, "/m3"))), r, t, p)
    check("the large ones in pieces, the small one at once", r and r[1]["most"] < 5 * MB and r[2]["most"] < 5 * MB and r[3]["times"] == 1, r); check(f"the keeper took {mb:.0f} MB for that, in {took:.1f} s", mb < 60, mb); check("nothing is said about limits", "not loaded, because of" not in t, t)
    r, t, p, mb, _ = run([f(1, "/m33"), f(2, "/g66"), f(3, "/zeros"), f(4, "/m3")]); e = [r.get(i, {}).get("error") for i in (1, 2, 3)]; check("33 MB, 66 MB unpacked and 900 MB of zeros do not", all(e) and right(r.get(4), "/m3"), r)
    check("`open` says so", "3 files were not loaded" in t, t); check("`problems` says which and why", all(u in p for u in ("/m33", "/g66", "/zeros")) and p.count("32 MB, or 64 MB unpacked") == 2 and "a hundred times" in p, p)
    check("the zeros ended early", r and r[3]["size"] < 20 * MB, r); check(f"with {mb:.0f} MB", mb < 60, mb)
    r, t, p, _, _ = run([{**f(1, "/m9"), "parts": False}, {**f(2, "/m7"), "parts": False}, f(3, "/css", **{"for": "style", "mode": "no-cors"}), {**f(4, "/m9"), "parts": 1}]); check("8 MB, when nobody says that it takes pieces", r and right(r.get(2), "/m7") and r[1]["error"] and r[4]["error"], r); check("and for a sheet, whatever it says", r and r[3]["error"], r)
    r, _, _, _, _ = run([{**f(1, "/js"), "mode": "script"}, {**f(2, "/no.js"), "url": B + "/no.js", "mode": "script"}, {**f(3, "/data.js"), "url": B + "/data.js", "mode": "script"}, {**f(4, "/js"), "url": B + "/js", "mode": "script"}])
    check("a large script, also from elsewhere", right(r.get(1), "/js") and right(r.get(4), "/js"), r); check("no page and no data as a script, not a byte of it", r and all(r[i]["error"] and r[i]["size"] == 0 for i in (2, 3)), r)
    k = K("--program", FAKE); t = k("open", url=A + "/page"); k.end(); check("a page has the old limit", "more than 8 MB" in t, t[:300])


def many():
    for what, o in (("reads nothing", {"deaf": 1}), ("reads slowly", {"slow": .05}), ("reads", {})):
        r, t, p, mb, took = run([f(i, f"/m{(20, 31, 9, 7)[i % 4]}?{i}") for i in range(60)], "--seconds", "3", **o); check(f"60 large files at once, and a page that {what}: {mb:.0f} MB, {took:.1f} s", mb < 200 and "ended" not in t, mb, t, p[:300])
    PAGES["/orders"] = json.dumps({"say": [f(i, f"/m{(20, 31, 9, 7)[i % 4]}?{i}") for i in range(60)], "slow": .05}); k = K("--program", FAKE, "--seconds", "1.5"); t = [k("open", url=A + "/orders", new_tab=True) for _ in range(12)]; k("read"); n = k("tabs"); k.end()
    check(f"the same in 12 tabs: {k.most:.0f} MB", k.most < 300, k.most, n); check("no tab was ended for it", len(n.splitlines()) == 12 and not any("ended" in x for x in t), n, t[-1])
    r, t, p, mb, _ = run([f(i, f"/m31?{i}") for i in range(6)]); n = sum(right(x, "/m31") for x in r.values()); check("one page has 128 MB in all", 3 <= n <= 4 and "files were not loaded" in t, n, t, p)


def page():
    PAGES["/real"] = f"""<title>Real</title><p id=o>-</p><script src="{B}/js"></script><script>
const S=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');(async()=>{{const r=[window.ran];
r.push(await fetch('/m31').then(async x=>x.status+await S(await x.arrayBuffer())).catch(e=>'no '+e.name));
r.push(await new Promise(d=>{{const x=new XMLHttpRequest;let n=0;x.responseType='arraybuffer';x.onprogress=()=>n++;x.onload=async()=>d(x.status+await S(x.response)+(n>0));x.onerror=()=>d('no');x.open('GET','/g60');x.send()}}));
r.push(await fetch('/m33').then(x=>x.arrayBuffer()).then(x=>'came',e=>'no '+e.name));o.textContent=r.join(' ')}})()</script>"""
    PAGES["/work"] = """<title>Work</title><p id=o>-</p><script>const w=new Worker(URL.createObjectURL(new Blob([`fetch('ORIGIN/m31').then(x=>x.arrayBuffer()).then(x=>postMessage(x.byteLength),e=>postMessage('no '+e))`])));w.onmessage=e=>o.textContent='worker '+e.data</script>""".replace("ORIGIN", A)
    s = lambda u: FILES[u][1] or hashlib.sha256(FILES[u][0]).hexdigest()
    k = K(); t = k("open", url=A + "/real"); check("a page gets a large script, `fetch` and XHR, and an error for more than that", f"yes 200{s('/m31')} 200{s('/g60')}true no TypeError" in t, t); check("and `open` says that one is missing", "1 file was not loaded" in t, t)
    t = k("open", url=A + "/work"); check("so does a worker", "worker 31000000" in t, t); k.end(); check(f"the keeper took {k.most:.0f} MB", k.most < 80, k.most)


for part in sys.argv[2:] or ["counted", "many"]: {"counted": counted, "many": many, "page": page}[part]()
print("bad:", bad); v.shutdown(); sys.exit(bad > 0)
