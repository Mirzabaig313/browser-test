"""WebGL conformance tests of the Khronos group, each in a program of its own. Goes on where it stopped; start it through a guard.
   python3 -I conformance.py PROGRAM TESTS_FOLDER LIST OUT.json [--js DIR] [--angle DIR] [--only TEXT] [--again]   (--again: those that failed)"""
import argparse, concurrent.futures, json, os, subprocess, threading, time
a = argparse.ArgumentParser()
for n in ("program", "root", "list", "out"): a.add_argument(n)
for n in ("--js", "--angle", "--only", "--before"): a.add_argument(n)
a.add_argument("--again", action="store_true"); a.add_argument("--room", type=float, default=95); a.add_argument("--jobs", type=int, default=3); a.add_argument("--most", type=int, default=14)
a = a.parse_args()
here = os.path.dirname(os.path.abspath(__file__))
known = json.load(open(a.out)) if os.path.exists(a.out) else {}
end, lock = time.time() + a.room, threading.Lock()
good = lambda r: r.get("pass", 0) and not r.get("fail")
tests = [t for t in open(a.list).read().split("\n") if t]
todo = [t for t in tests if (a.only in t if a.only else t not in known or a.again and not good(known[t]) and known[t].get("round") != os.environ.get("ROUND"))]
def one(t):
    if time.time() > end: return
    extra = [x for n in ("js", "angle") if getattr(a, n) for x in ("--" + n, getattr(a, n))]
    try:
        p = subprocess.run([a.program, *extra, "--root", a.root, "--before", a.before or here + "/harness.js", "--seconds", str(a.most + 2), "--script", str(a.most), f"{a.root}/{t}"], capture_output=True, text=True, timeout=a.most + 8, errors="replace")
        line = (p.stdout.strip().split("\n") or [""])[-1]
        r = json.loads(line) if line.startswith("{") else {"end": f"exit {p.returncode}"}
        if not good(r): r["log"] = [x[:300] for x in p.stderr.strip().split("\n")[:5]]
    except subprocess.TimeoutExpired:
        r = {"end": "hung"}
    r["round"] = os.environ.get("ROUND")
    with lock:
        known[t] = r; json.dump(known, open(a.out, "w"), indent=0)
with concurrent.futures.ThreadPoolExecutor(a.jobs) as pool: list(pool.map(one, todo))
seen = [t for t in tests if t in known]
print(len(seen), "of", len(tests), "run,", sum(1 for t in seen if good(known[t])), "without a fault;", sum(known[t].get("pass", 0) for t in seen), "checks pass,", sum(known[t].get("fail", 0) for t in seen), "fail")
