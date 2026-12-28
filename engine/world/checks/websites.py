#!/usr/bin/env python3
"""Real websites, as an agent opens them: how much of the text that Chrome shows arrives, and what it costs.

  python3 -I websites.py KEEPER CHROME OUT.json [--beside LIGHTPANDA] [--from 0] [--to 20] [--rounds 2] [--only TEXT]

Every website is opened once in Chrome for Testing, and then in turns by a new process of each program. Websites change, and they may refuse a
computer of a data centre: where Chrome itself gets fewer than 60 different words, the website is not counted. The words of a page are not kept."""
import ctypes, json, os, re, select, statistics, struct, subprocess, sys, tempfile, threading, time

SITES = """https://en.wikipedia.org/wiki/WebGPU https://news.ycombinator.com/ https://github.com/lightpanda-io/browser
https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API https://www.bbc.com/news https://www.theguardian.com/international
https://docs.python.org/3/library/asyncio-task.html https://react.dev/ https://nodejs.org/en https://www.rust-lang.org/ https://vercel.com/
https://stripe.com/ https://www.apple.com/ https://www.nasa.gov/ https://arxiv.org/abs/1706.03762 https://www.npr.org/ https://lobste.rs/
https://tailwindcss.com/ https://threejs.org/examples/webgl_animation_keyframes.html https://webgpu.github.io/webgpu-samples/?sample=rotatingCube
https://www.rottentomatoes.com/ https://www.nasdaq.com/ https://www.homedepot.com/ https://www.vox.com/ https://www.coingecko.com/
https://www.sofascore.com/ https://www.theverge.com/ https://www.coursera.org/""".split()
INNER = "document.body ? document.body.innerText : ''"


def words(text): return set(re.findall(r"[^\W\d_]{3,}", re.sub(r"\]\([^)]*\)", "]", text).lower()))


# Processor time and memory of a process and all its children, as macOS counts them.
lib = ctypes.CDLL("/usr/lib/libproc.dylib"); room, pids = ctypes.create_string_buffer(512), (ctypes.c_int * 1024)()
class Base(ctypes.Structure): _fields_ = [("numer", ctypes.c_uint32), ("denom", ctypes.c_uint32)]
base = Base(); ctypes.CDLL("/usr/lib/libSystem.dylib").mach_timebase_info(ctypes.byref(base))
class Meter(threading.Thread):
    def __init__(self, root):
        super().__init__(daemon=True); self.root, self.cpu, self.peak, self.on = root, {}, 0, True; self.start()
    def once(self):
        todo, total = [self.root], 0
        while todo:
            p = todo.pop(); n = lib.proc_listpids(6, p, pids, ctypes.sizeof(pids)); todo += [x for x in pids[:max(0, n) // 4] if x]
            if lib.proc_pid_rusage(p, 2, room) == 0:
                user, system = struct.unpack_from("<QQ", room, 16); memory, begun = struct.unpack_from("<QQ", room, 72)
                self.cpu[p, begun] = (user + system) * base.numer / base.denom / 1e9; total += memory / 1048576
        self.peak = max(self.peak, total)
    def run(self):
        while self.on: self.once(); time.sleep(.02)


class Agent:
    """A program that speaks MCP on its standard input and output."""
    def __init__(self, command, light):
        env = dict(os.environ, LIGHTPANDA_DISABLE_TELEMETRY="true", LIGHTPANDA_DISABLE_CORE_DUMP="1")
        self.light, self.n, self.rest = light, 0, b""
        self.p = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env); self.meter = Meter(self.p.pid)
        self.ask("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "websites", "version": "1"}})
        self.say({"jsonrpc": "2.0", "method": "notifications/initialized"})
    def say(self, message): self.p.stdin.write((json.dumps(message) + "\n").encode()); self.p.stdin.flush()
    def ask(self, method, params):
        self.n += 1; self.say({"jsonrpc": "2.0", "id": self.n, "method": method, "params": params}); end = time.time() + 45
        while True:
            while b"\n" in self.rest:
                line, self.rest = self.rest.split(b"\n", 1)
                if line.strip() and json.loads(line).get("id") == self.n: return json.loads(line)
            if not select.select([self.p.stdout], [], [], max(0, end - time.time()))[0]: raise TimeoutError("no answer in 45 s")
            data = os.read(self.p.stdout.fileno(), 1 << 20)
            if not data: raise EOFError("the program ended")
            self.rest += data
    def tool(self, name, **args):
        r = self.ask("tools/call", {"name": name, "arguments": args})
        if "error" in r: return r["error"]["message"], False
        return "".join(c.get("text", "") for c in r["result"]["content"]), not r["result"].get("isError")
    def open(self, url):
        if not self.light: return self.tool("open", url=url)
        text, ok = self.tool("goto", url=url, waitUntil="load")
        return self.tool("markdown") if ok else (text, ok)
    def inner(self):
        text, ok = self.tool("evaluate", script=INNER) if self.light else self.tool("script", code="return " + INNER)
        return text if ok else ""
    def end(self):
        self.meter.on = False
        try: self.p.stdin.close(); self.p.wait(6)
        except (OSError, subprocess.TimeoutExpired): self.p.kill()


class Chrome:
    """Chrome for Testing over its pipe. One process for all websites, a new tab for each."""
    def __init__(self, program):
        self.home = tempfile.TemporaryDirectory(ignore_cleanup_errors=True); a, b = os.pipe(), os.pipe(); self.n, self.rest = 0, b""
        def fds(): os.dup2(a[0], 13); os.dup2(b[1], 14); os.dup2(13, 3); os.dup2(14, 4)
        self.p = subprocess.Popen([program, "--headless", "--remote-debugging-pipe", "--no-first-run", "--user-data-dir=" + self.home.name, "--window-size=1280,720", "about:blank"],
                                  preexec_fn=fds, close_fds=False, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        os.close(a[0]); os.close(b[1]); self.to, self.back = a[1], b[0]
    def ask(self, method, session=None, wait=30, **params):
        self.n += 1; m = {"id": self.n, "method": method, "params": params}
        if session: m["sessionId"] = session
        os.write(self.to, json.dumps(m).encode() + b"\0"); end = time.time() + wait
        while True:
            while b"\0" in self.rest:
                line, self.rest = self.rest.split(b"\0", 1); r = json.loads(line)
                if r.get("id") == self.n:
                    if "error" in r: raise RuntimeError(r["error"]["message"])
                    return r["result"]
            if not select.select([self.back], [], [], max(0, end - time.time()))[0]: raise TimeoutError(method)
            data = os.read(self.back, 1 << 20)
            if not data: raise EOFError("Chrome ended")
            self.rest += data
    def text(self, url):
        tab = self.ask("Target.createTarget", url="about:blank")["targetId"]; s = self.ask("Target.attachToTarget", targetId=tab, flatten=True)["sessionId"]
        look = lambda what: self.ask("Runtime.evaluate", session=s, expression=what, returnByValue=True)["result"].get("value")
        try:
            self.ask("Page.navigate", session=s, url=url); last, still, end = None, 0, time.time() + 25
            # Loaded, and the same text for two seconds.
            while time.time() < end and still < 8:
                time.sleep(.25); now = look("document.readyState == 'complete' ? (%s) : null" % INNER); still = still + 1 if now and now == last else 0; last = now
            return last or look(INNER) or ""
        finally: self.ask("Target.closeTarget", targetId=tab)
    def end(self): self.p.kill(); self.p.wait(); self.home.cleanup()


def main():
    args, o = sys.argv[1:], {"beside": None, "from": "0", "to": str(len(SITES)), "rounds": "2", "only": ""}
    for k in list(o):
        if "--" + k in args: i = args.index("--" + k); o[k] = args[i + 1]; del args[i:i + 2]
    keeper, chrome, out = args; programs = [("owl", [keeper], False)] + ([("lightpanda", [o["beside"], "mcp"], True)] if o["beside"] else [])
    c = Chrome(chrome); rows = []
    for url in [u for u in SITES[int(o["from"]):int(o["to"])] if o["only"] in u]:
        try: want = words(c.text(url))
        except Exception as e: want = set(); print(f"{url[8:50]:43} Chrome: {type(e).__name__} {e}", flush=True)
        if len(want) < 60: print(f"{url[8:50]:43} not counted: Chrome shows {len(want)} words", flush=True); continue
        for turn in range(int(o["rounds"])):
            for name, command, light in programs if turn % 2 == 0 else programs[::-1]:
                a = Agent(command, light); begun = time.time(); given = inner = ""
                try: given, ok = a.open(url)
                except Exception as e: given, ok = f"{type(e).__name__} {e}", False
                seconds = time.time() - begun
                try: a.meter.once(); inner = a.inner() if ok else ""
                except Exception: pass
                a.end(); have = words(given) | words(inner) if ok else set()
                r = {"url": url, "program": name, "turn": turn, "ok": ok, "seconds": round(seconds, 2), "processor": round(sum(a.meter.cpu.values()), 2), "memory": round(a.meter.peak, 1),
                     "share": round(100 * len(want & have) / len(want), 1), "words": len(want), "missing": sorted(want - have)[:40], "said": "" if ok else given[:200]}
                rows.append(r); json.dump(rows, open(out, "w"), indent=1)
                print(f"{url[8:50]:43} {name:11} {'ok ' if ok else 'BAD'} {r['seconds']:5.1f} s  processor {r['processor']:5.2f} s  {r['memory']:6.1f} MB  text {r['share']:5.1f} % of {len(want)}  {r['said'][:120]}", flush=True)
    c.end()
    for name, *_ in programs:
        for turn in range(int(o["rounds"])):
            d = [r for r in rows if r["program"] == name and r["turn"] == turn]
            if d: print(f"{name} {turn + 1}: {len(d)} websites, {sum(r['seconds'] for r in d):.1f} s, processor {sum(r['processor'] for r in d):.1f} s, memory middle {statistics.median(r['memory'] for r in d):.1f} highest {max(r['memory'] for r in d):.1f} MB, "
                        f"at least 95 % of the text on {sum(r['share'] >= 95 for r in d)}; below: {[(r['url'][8:30], r['share']) for r in d if r['share'] < 95]}")
main()
