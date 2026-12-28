#!/usr/bin/env python3
"""Where the time of an agent's work goes: small pages of our own, each opened and used several times, over MCP as an agent does.

  python3 -I world/checks/speed.py KEEPER [--rounds 12] [--marks] [--sample PAGE_PROGRAM_FOR_TESTS]

Each line: what was done, the middle and the best time in ms, and the time of the processor in the page process. JavaScriptCore runs without its
compiler, as it does on the Mac of a person. --marks: an engine with time marks tells what each step took. --sample: what the scripts were doing."""
import argparse, collections, http.server, json, os, re, statistics, subprocess, sys, threading, time

A = argparse.ArgumentParser(); A.add_argument("keeper"); A.add_argument("--rounds", type=int, default=12); A.add_argument("--marks", action="store_true"); A.add_argument("--sample"); A = A.parse_args()
HEAD = "<!doctype html><meta charset=utf-8><title>%s</title><style>body{font:16px/1.5 sans-serif;margin:0;padding:20px}article{border:1px solid #ccc;padding:8px}</style>"
row = lambda i: f"<tr><td>{i}</td><td>Article {i * 7919 % 10007}</td><td>{i * 31 % 97}</td></tr>"
PAGES = {
    "small": HEAD % "Small" + "<h1 id=ready>ready</h1><script>document.title = 'Small and ready'</script>",
    "products": HEAD % "Products" + "".join(f"<article data-id={i}><h2><a href=/p/{i}>Product {i}</a></h2><p class=price><b>{i * 37 % 100}.50</b> euros</p><p>Good for many things, {i} of them.</p></article>" for i in range(60)),
    "requests": HEAD % "Requests" + "<ul id=list></ul><script>Promise.all(Array.from({length: 30}, (_, i) => fetch('/part/' + i).then(r => r.json()))).then(all => { for (const x of all) { const li = document.createElement('li'); li.textContent = x.name; list.append(li) } list.dataset.state = 'done' })</script>",
    "frame": HEAD % "Outside" + "<h1>Outside</h1><iframe id=inside src=/inside width=600 height=300></iframe>",
    "inside": HEAD % "Inside" + "<ul id=list></ul><script>for (let i = 0; i < 20; i++) { const li = document.createElement('li'); li.textContent = 'line ' + i; list.append(li) }</script>",
    "form": HEAD % "Form" + "<form method=post action=/sent><label>Name <input id=name name=name></label><label>Message <textarea id=message name=message></textarea></label><label><input type=checkbox name=copy> A copy</label><button>Send</button></form>",
    "sent": HEAD % "Sent" + "<p id=sent>Thank you</p>",
    "table": HEAD % "Table" + "<p><button id=sort>Sort by price</button> <label><input type=checkbox id=stock> Only in stock</label></p><table><tbody id=rows></tbody></table><script>const all = Array.from({length: 2000}, (_, i) => [i, i * 7919 % 10007, i % 3 > 0]), rows = document.getElementById('rows'), stock = document.getElementById('stock'); let by = false; function draw() { const list = all.filter(r => !stock.checked || r[2]); if (by) list.sort((a, b) => a[1] - b[1]); rows.replaceChildren(...list.map(r => { const tr = document.createElement('tr'); for (const v of r.slice(0, 2)) { const td = document.createElement('td'); td.textContent = v; tr.append(td) } return tr })) } document.getElementById('sort').addEventListener('click', () => { by = true; draw() }); stock.addEventListener('change', draw); draw();</script>",
    "long": HEAD % "Long" + "<table><tbody id=rows>" + "".join(map(row, range(10000))) + "</tbody></table>",
}
class Site(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True   # else Linux waits 40 to 200 ms between the head and the body
    def do_POST(self): self.rfile.read(int(self.headers.get("content-length") or 0)); self.do_GET()
    def do_GET(self):
        if (g := GONE.get(self.path.strip("/"))):
            self.send_response(g[0]); [self.send_header(*h) for h in g[1]]; self.send_header("content-length", "0" if g[0] != 200 else "3"); self.end_headers()
            if g[0] == 200: self.wfile.write(b"abc")
            return
        n = self.path.strip("/").split("?")[0]; b, kind = (json.dumps({"name": n}), "application/json") if n.startswith("part/") else (PAGES.get(n, ""), "text/html"); b = b.encode()
        self.send_response(200 if b else 404); self.send_header("content-type", kind); self.send_header("content-length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def log_message(self, *a): pass
GONE = {"file": (200, [("content-type", "application/zip")]), "nothing": (204, []), "away": (302, [("location", "/small")]), "broken": (404, [("content-type", "text/html")])}
class Server(http.server.ThreadingHTTPServer): request_queue_size = 128; daemon_threads = True
S = Server(("127.0.0.1", 0), Site); threading.Thread(target=S.serve_forever, daemon=True).start(); URL = f"http://127.0.0.1:{S.server_port}/"

class Agent:
    def __init__(self, env={}, more=[]):
        self.said = []; self.n = 0; self.begun = time.perf_counter()
        self.p = subprocess.Popen([A.keeper, "--size", "1280x720", *more], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1, env={**os.environ, "JSC_useJIT": "0", **env})
        threading.Thread(target=lambda: [self.said.append(l) for l in self.p.stderr], daemon=True).start()
        self.call("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "speed", "version": "1"}}); self.start = (time.perf_counter() - self.begun) * 1000
    def call(self, method, params):
        self.n += 1; self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.n, "method": method, "params": params}) + "\n"); return json.loads(self.p.stdout.readline())["result"]
    def tool(self, name, **a):
        r = self.call("tools/call", {"name": name, "arguments": a}); assert not r.get("isError"), r; return r["content"][0]["text"]
    def end(self): self.p.stdin.close(); self.p.wait(20)

item = lambda text, name: int(re.search(r"\[(\d+)[^\]]*" + name, text).group(1))
def fill(a): t = a.tool("open", url=URL + "form"); t = a.tool("type", item=item(t, "Name"), text="someone"); t = a.tool("type", item=item(t, "Message"), text="a few words"); return a.tool("click", item=item(t, "Send"))
def sort(a): t = a.tool("open", url=URL + "table"); t = a.tool("click", item=item(t, "Sort by price")); return a.tool("click", item=item(t, "Only in stock"))
WORK = {n: (lambda a, n=n: a.tool("open", url=URL + n)) for n in ("small", "products", "requests", "frame", "long")}
WORK["form"], WORK["table"] = fill, sort
RIGHT = {"small": "ready", "products": "Product 59", "requests": "part/29", "frame": "line 19", "long": "Article", "form": "Thank you", "table": "Only in stock"}

def steps(said):
    """What each step of the last call took: from one mark to the next, in the order of the clock."""
    m = sorted((int(x[1]), x[2].strip()) for l in said if (x := re.search(r"\[t\] (\d+) (.*)", l)))
    return [(b[1], (b[0] - a[0]) / 1e6) for a, b in zip(m, m[1:])]
bad = 0
# For a trial: a keeper with the switch --late starts the page process only with the answer.
has = open(A.keeper, "rb").read(); MODES = [[]] + ([["--late"]] if A.marks and b"--late" in has else []) + ([["--spare", "30"]] if b"--spare" in has else [])
def under(a): return [l.split()[1] for l in subprocess.run(["ps", "-axo", "ppid=,pid=,stat="], capture_output=True, text=True).stdout.splitlines() if l.split()[0] == str(a.p.pid) and "Z" not in l.split()[2]]
a = Agent()
for name, want in (("file", 0), ("nothing", 0), ("small", 1), ("away", 1), ("file", 1), ("nothing", 1), ("broken", 1)):
    said = json.dumps(a.call("tools/call", {"name": "open", "arguments": {"url": URL + name}})); n = len(under(a)); good = n == want and (want == 0 or name in ("file", "nothing", "broken") or "ready" in said)
    bad += not good; print(f"{'ok ' if good else 'BAD'} after {name}: {n} page processes, {want} are right{'' if good else ': ' + said[:200]}")
a.end()
a = [Agent() for _ in range(5)]; print(f"start of the keeper until it answers: {statistics.median(x.start for x in a):.1f} ms"); [x.end() for x in a]
def first(m):
    a = Agent(more=m); t = a.tool("open", url=URL + "small"); ms = (time.perf_counter() - a.begun) * 1000; a.end(); assert "ready" in t; return ms
f = [[first(m) for m in MODES] for _ in range(A.rounds)]
for i, m in enumerate(MODES): print(f"start and the first small page {' '.join(m)}: middle {statistics.median(x[i] for x in f):.1f} ms, best {min(x[i] for x in f):.1f}")
for name, work in WORK.items():
    agents = [Agent(more=m) for m in MODES]; [work(a) for a in agents]; all_ = [[] for _ in MODES]
    # In turns, so that what else the computer does is the same for both.
    for _ in range(A.rounds):
        for a, l in zip(agents, all_):
            t0 = time.perf_counter(); t = work(a); l.append((time.perf_counter() - t0) * 1000)
            if RIGHT[name] not in t: bad += 1; print("BAD", name, t[:200])
            time.sleep(.02)
    # The agent thinks before it goes on: only then a process that was made ahead is ready.
    slow = []
    if "--spare" in MODES[-1]:
        for _ in range(A.rounds): time.sleep(.3); t0 = time.perf_counter(); work(agents[-1]); slow.append((time.perf_counter() - t0) * 1000)
        print(f"ok  {name} {' '.join(MODES[-1])}, after a pause: middle {statistics.median(slow):.1f} ms, best {min(slow):.1f}")
    for m, l in zip(MODES, all_): print(f"ok  {name} {' '.join(m)}: middle {statistics.median(l):.1f} ms, best {min(l):.1f}, all {' '.join(f'{x:.0f}' for x in l)}")
    [a.end() for a in agents]
def crowd(n, m, seconds=3):
    """n agents, each with its own keeper, open pages one after the other."""
    all_ = [Agent(more=m) for _ in range(n)]; [x.tool("open", url=URL + "small") for x in all_]; done = [0] * n; end = time.time() + seconds
    def go(i):
        while time.time() < end: all_[i].tool("open", url=URL + "products"); done[i] += 1
    t = [threading.Thread(target=go, args=(i,)) for i in range(n)]; [x.start() for x in t]; [x.join() for x in t]; [x.end() for x in all_]; return sum(done) / seconds
for m in MODES + MODES: print(f"8 agents at once {' '.join(m)}: {crowd(8, m):.1f} pages a second")
if A.marks:
    for name, work in WORK.items():
        a = Agent({"OWL_WORLD_TIMES": "1"}, ["--log"]); work(a); rounds = []
        for _ in range(5): time.sleep(.05); a.said.clear(); work(a); time.sleep(.05); rounds.append(steps(a.said))
        # The rounds have the same steps, or nearly: the one in the middle by its sum stands for all.
        rounds.sort(key=lambda r: sum(x[1] for x in r)); r = rounds[2]; print(f"\n-- {name}: {sum(x[1] for x in r):.1f} ms by the marks")
        for w, ms in r:
            if ms >= .3 or not w.startswith("page in"): print(f"   {ms:7.2f}  until {w}")
        a.end()
if A.sample:
    for name, work in WORK.items():
        a = Agent({"OWL_WORLD_SAMPLE": "1"}, ["--program", A.sample]); work(a); a.said.clear(); [work(a) for _ in range(6)]; time.sleep(.1); a.end()
        got = [l.split("[sample] ", 1)[1].strip() for l in a.said if "[sample] " in l]; top, within = collections.Counter(), collections.Counter()
        for l in got:
            names = [x.strip()[:60] for x in l.split(" < ")]; top[names[0]] += 1
            for x in dict.fromkeys(x.split("@")[0] for x in names): within[x] += 1
        print(f"\n-- {name}: {len(got)} looks at the scripts\n   at the top: " + " | ".join(f"{k} {v}" for k, v in top.most_common(14)) + "\n   within: " + " | ".join(f"{k} {v}" for k, v in within.most_common(30)))
print(f"{bad} bad"); sys.exit(bad > 0)
