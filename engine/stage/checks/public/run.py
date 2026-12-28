#!/usr/bin/env python3
"""Opens public 3D pages, each once, in the engine and in Chrome, and says how far the pictures differ.

    run.py KEEPER OUT [PAGES] [--chrome CHROME] [--free] [--pictures N] [--show SELECTOR] [--other-first] [-- options for the keeper]

KEEPER: the folder with owl-keeper, owl-world and libowl_stage.dylib. PAGES: numbers of pages.json such as 0-39 or 1,3,5; none: 0-39, never the unseen ones by accident.
--free: without the fixed clock, for pages that show nothing with it. The pages were chosen by a rule before anybody opened them, see README.md.
--pictures N: no picture follows after N, in both, to tell movement from a fault.
--show SELECTOR: this element is brought into the window first.
Ours and Chrome take turns in who opens a page first; --other-first: the other way round.
--kind gl or gpu: with --three only the examples with WebGL or WebGPU, counted for themselves.
--three FOLDER: not pages.json, but the examples of three.js from this copy of its repository, served by this program: see `examples`.
OUT gets ours/N.json and N.png, chrome/N.json and N.png. `look.mjs OUT` compares, writes table.json and makes sheets to look at: whether a scene
is there is for eyes to say, not for this program. One page after the other, so that no website has more of it than of one visitor.
"""
import base64, ctypes, functools, http.server, json, math, os, re, subprocess, sys, threading, time

HERE = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[1:]
more = args[args.index("--") + 1:] if "--" in args else []
args = args[:args.index("--")] if "--" in args else args
free = "--free" in args
args = [a for a in args if a != "--free"]
turn = int("--other-first" in args)
args = [a for a in args if a != "--other-first"]
show = ""
if "--show" in args:
    i = args.index("--show")
    show = args[i + 1]
    del args[i:i + 2]
stop = 0
if "--pictures" in args:
    i = args.index("--pictures")
    stop = int(args[i + 1])
    del args[i:i + 2]
chrome = None
if "--chrome" in args:
    i = args.index("--chrome")
    chrome = args[i + 1]
    del args[i:i + 2]
kind = ""
if "--kind" in args:
    i = args.index("--kind")
    kind = args[i + 1]
    del args[i:i + 2]
three = None
if "--three" in args:
    i = args.index("--three")
    three = args[i + 1]
    del args[i:i + 2]
keeper, out = args[0], args[1]
pages = json.load(open(HERE + "/pages.json"))


def examples(folder):
    """The rule, written down before any was opened: all examples with WebGL and WebGPU in the order of the website, without those of pages.json and
    those that by their name need a camera, a microphone, a headset or a video. Number k is the one at k * s, round and round, where s is the
    first number from 0.618 of their count on that leaves none out. So any 20 in a row are spread over all of them."""
    class Files(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Files, directory=folder))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    known = {x["name"] for x in pages}
    l = [n for names in json.load(open(folder + "/examples/files.json")).values() for n in names]
    l = [n for n in dict.fromkeys(l) if re.match("webgl|webgpu", n) and n not in known and not re.search("webcam|audio|xr|_vr|_ar|video", n)]
    step = next(s for s in range(int(len(l) * .618), 2 * len(l)) if math.gcd(s, len(l)) == 1)
    names = [l[k * step % len(l)] for k in range(len(l))]
    print(len(l), "examples", flush=True)
    return [{"n": k, "kind": "three-gpu" if n.startswith("webgpu") else "three-gl", "name": n, "url": f"http://127.0.0.1:{s.server_port}/examples/{n}.html"} for k, n in enumerate(n for n in names if n.startswith("web" + kind))]


if three:
    pages = examples(os.path.abspath(three))
    json.dump(pages, open(os.path.join(os.makedirs(out, exist_ok=True) or out, "pages.json"), "w"), indent=0)
numbers = []
for part in (args[2] if len(args) > 2 else "0-39").split(","):
    # With --three also by its name, chosen by hand then.
    if not part[0].isdigit():
        pages.append({"n": len(pages), "kind": "three", "name": part, "url": pages[0]["url"].rsplit("/", 1)[0] + f"/{part}.html"})
        json.dump(pages, open(out + "/pages.json", "w"), indent=0)
        part = str(len(pages) - 1)
    a, _, b = part.partition("-")
    numbers += range(int(a), int(b or a) + 1)
for d in ("ours", "chrome"):
    os.makedirs(f"{out}/{d}", exist_ok=True)

first = os.path.abspath(out + "/first.js")
open(first, "w").write(open(HERE + "/first.js").read().replace("const STOP = 0;", f"const STOP = {stop};").replace("const SHOW = '';", f"const SHOW = {json.dumps(show)};"))

lib = ctypes.CDLL("/usr/lib/libproc.dylib") if sys.platform == "darwin" else None


def footprint(pid):
    if not lib:
        # Its own memory and what it shares without a file. What two share counts twice.
        try:
            return sum(int(l.split()[1]) for l in open(f"/proc/{pid}/status") if l.startswith(("RssAnon", "RssShmem"))) / 1024
        except OSError:
            return 0
    r = (ctypes.c_uint64 * 64)()
    return r[9] / 1048576 if lib.proc_pid_rusage(pid, 4, r) == 0 else 0


def short():
    """What this Mac has too little of to go on: 2 GB of memory and of disk have to be free, or as much disk as DISK_GB says."""
    disk = os.statvfs(out)
    ask = lambda name: int(subprocess.run(["sysctl", "-n", name], capture_output=True, text=True).stdout)
    if disk.f_bavail * disk.f_frsize < float(os.environ.get("DISK_GB", 2)) * 1e9:
        return "disk"
    if not lib:
        return "memory" if int(re.search(r"MemAvailable: +(\d+)", open("/proc/meminfo").read())[1]) < 2e6 else ""
    return "memory" if ask("kern.memorystatus_level") / 100 * ask("hw.memsize") < 2e9 else ""


def family(pid):
    kids = {}
    for line in subprocess.run(["ps", "-axo", "pid=,ppid="], capture_output=True, text=True).stdout.splitlines():
        a, b = map(int, line.split())
        kids.setdefault(b, []).append(a)
    found, todo = [], [pid]
    while todo:
        x = todo.pop()
        found.append(x)
        todo += kids.get(x, [])
    return found


class Memory:
    """The most memory that a program and its children had together, in MB."""
    def __init__(self, pid, skip):
        self.most, self.on, self.pid, self.skip = 0, True, pid, skip
        self.thread = threading.Thread(target=self.watch, daemon=True)
        self.thread.start()

    def watch(self):
        while self.on:
            self.most = max(self.most, sum(footprint(p) for p in family(self.pid)[self.skip:]))
            time.sleep(.1)

    def end(self):
        self.on = False
        self.thread.join()
        return round(self.most)


STEP = ("globalThis.__show?.();await Promise.race([new Promise(r=>{const ask=globalThis.__raf??requestAnimationFrame;let n=0;const f=()=>++n<6?ask(f):r();f()}),new Promise(r=>setTimeout(r,400))]);"
        "return JSON.stringify([document.readyState,performance.getEntriesByType('resource').length,globalThis.__f??0])")


def ours(x):
    errors = open(f"{out}/ours/{x['n']}.err", "w")
    g = subprocess.Popen([keeper + "/owl-keeper", "--seconds", "40", "--log", *more], stdin=-1, stdout=-1, stderr=errors, text=True)
    memory, count, said = Memory(g.pid, 0), 0, []

    def tool(name, **a):
        nonlocal count
        count += 1
        g.stdin.write(json.dumps({"jsonrpc": "2.0", "id": count, "method": "tools/call", "params": {"name": name, "arguments": a}}) + "\n")
        g.stdin.flush()
        line = g.stdout.readline()
        if not line:
            return True, [{"text": "the keeper ended"}]
        r = json.loads(line)["result"]
        said.extend(t[:400] for c in r["content"] for t in c.get("text", "").splitlines() if t.startswith("(owl-engine:") or r.get("isError"))
        return r.get("isError", False), r["content"]

    if not free:
        tool("before", code=open(first).read())
    begun = time.time()
    bad, c = tool("open", url=x["url"])
    opened = time.time() - begun
    text = c[0].get("text", "")
    fail, state, same = text[:300] if bad else "", "", time.time()
    while time.time() - begun < 65 and not bad:
        bad, q = tool("script", code=STEP)
        q = q[0].get("text", "")
        if bad:
            fail = q[:300]
        elif q != state:
            state, same = q, time.time()
        elif time.time() - same > 3.5 and "complete" in q:
            break
        time.sleep(.2)
    shot = time.time()
    _, p = tool("screenshot", png=True)
    shot = time.time() - shot
    if "data" in p[0]:
        open(f"{out}/ours/{x['n']}.png", "wb").write(base64.b64decode(p[0]["data"]))
    else:
        fail = fail or "picture: " + p[0].get("text", "")[:300]
    _, trouble = tool("problems")
    most = memory.end()
    g.stdin.close()
    try:
        g.wait(10)
    except subprocess.TimeoutExpired:
        g.kill()
    lines = [e for e in trouble[0].get("text", "").splitlines() if e != "none"]
    return dict(openMs=round(opened * 1000), calmMs=round((same - begun) * 1000), shotMs=round(shot * 1000), state=state, fail=fail,
                said=list(dict.fromkeys(said)), errors=list(dict.fromkeys(e[:300] for e in lines))[:12], most=most, text=text[:2000])


def theirs(x):
    g = subprocess.Popen(["node", HERE + "/chrome.mjs", chrome, x["url"], f"{out}/chrome/{x['n']}.png", *([] if free else [first])], stdout=-1, text=True)
    # Its first process is the one of node.
    memory = Memory(g.pid, 1)
    try:
        said, _ = g.communicate(timeout=110)
    finally:
        g.kill()
        most = memory.end()
    return {**json.loads(said.splitlines()[-1]), "most": most}


for n in numbers:
    x = pages[n]
    if short():
        sys.exit(f"stopped before page {n}: too little {short()} is free")
    # The first one of the two may have to wait until the website has fetched its files from far away. So they take turns.
    for d, f in (("ours", ours), ("chrome", theirs))[::-1 if (n // 2 + turn) % 2 else 1]:
        if d == "chrome" and not chrome:
            continue
        try:
            r = f(x)
        except Exception as e:
            r = {"fail": "this check: " + repr(e)[:300]}
        json.dump(r, open(f"{out}/{d}/{n}.json", "w"), indent=1)
        print(n, x["name"], d, {k: r[k] for k in ("openMs", "calmMs", "most", "fail", "said", "card") if r.get(k)}, flush=True)
        time.sleep(1)
