"""What a page costs in memory on Linux, keeper and page process together, as PSS (a page of memory that several share counts in parts).

cost.py KEEPER [ADDRESS...]   an empty page of this computer first. Needs `sudo`: nobody else may look into the page process.
"""
import json, os, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
class Empty(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self): b = b"<!doctype html><title>Empty</title>"; self.send_response(200); self.send_header("Content-Type", "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
s = ThreadingHTTPServer(("127.0.0.1", 0), Empty); threading.Thread(target=s.serve_forever, daemon=True).start()
LOOK = r"""
import os, sys, time
def under(p):
    out = [p]
    try:
        for t in os.listdir(f"/proc/{p}/task"):
            for c in open(f"/proc/{p}/task/{t}/children").read().split(): out += under(int(c))
    except OSError: pass
    return out
while os.path.exists(f"/proc/{sys.argv[1]}/exe"):
    got = {}
    for p in under(int(sys.argv[1])):
        try: v = [int(l.split()[1]) for l in open(f"/proc/{p}/smaps_rollup") if l.startswith("Pss:")][0]; n = open(f"/proc/{p}/comm").read().strip().replace(" ", "_")
        except (OSError, IndexError): continue
        got[n] = got.get(n, 0) + v
    print(" ".join(f"{k}={v}" for k, v in got.items()), flush=True); time.sleep(0.05)
"""
MAPS = r"""
import re, subprocess, sys
got = {}
for pid in subprocess.run(["pgrep", "-x", "owl-world"], capture_output=True, text=True).stdout.split():
    for l in open(f"/proc/{pid}/smaps"):
        if re.match(r"[0-9a-f]+-[0-9a-f]+ ", l): x = l.split(None, 5); name = x[1] + " " + (x[5].strip().rsplit("/", 1)[-1] if len(x) > 5 else "without a name"); got.setdefault(name, [0, 0, 0])
        elif l.startswith("Size:"): got[name][0] += int(l.split()[1])
        elif l.startswith("Pss:"): got[name][1] += int(l.split()[1])
        elif l.startswith("Private_Dirty:"): got[name][2] += int(l.split()[1])
for k, v in sorted(got.items(), key=lambda x: -x[1][1])[:14]: print(f"       {v[1] / 1024:6.1f} MiB PSS, {v[2] / 1024:6.1f} of it written, of {v[0] / 1024:8.1f}: {k}")
"""
bad = 0
for url in [f"http://127.0.0.1:{s.server_address[1]}/", *sys.argv[2:]]:
    p = subprocess.Popen([sys.argv[1]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    look = subprocess.Popen(["sudo", "-n", sys.executable, "-I", "-c", LOOK, str(p.pid)], stdout=subprocess.PIPE, text=True); lines = []
    read = threading.Thread(target=lambda: lines.extend(iter(look.stdout.readline, "")), daemon=True); read.start(); time.sleep(0.5)
    t = time.time(); p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "open", "arguments": {"url": url}}}) + "\n"); p.stdin.flush()
    r = json.loads(p.stdout.readline())["result"]["content"][0]["text"]; t = time.time() - t; time.sleep(2); rest = len(lines); maps = subprocess.run(["sudo", "-n", sys.executable, "-I", "-c", MAPS], capture_output=True, text=True).stdout
    p.stdin.close(); p.wait(10); look.wait(10); read.join(5)
    seen = [{k: int(v) / 1024 for k, v in (x.split("=") for x in l.split())} for l in lines[:rest] if "=" in l]
    if len(seen) < 5 or len(seen[-1]) < 2: print(f"BAD  {url}: the page process was not measured", len(seen), seen[-1:], r[:200]); bad = 1; continue
    print(f"ok   {'empty page' if '127.0.0.1' in url else url}: {t * 1000:.0f} ms, highest {max(sum(x.values()) for x in seen):.1f} MiB, at rest {sum(seen[-1].values()):.1f} MiB ({', '.join(f'{k} {v:.1f}' for k, v in seen[-1].items())}); {len(r)} letters\n{maps}", end="", flush=True)
sys.exit(bad)
