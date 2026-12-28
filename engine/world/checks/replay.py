#!/usr/bin/env python3
"""Records what websites send and plays it again without the network, to compare two versions of the page process.

    replay.py record DIR KEEPER ADDRESS...       each page once, into DIR (never into the project: the pages belong to others).
                                                 KEEPER: owl-keeper, with owl-world beside it
    replay.py play DIR PROGRAM[,PROGRAM...] [--runs 3] [--delay 20] [--only 2,4] [--json FILE] [--log] [--after COMMAND] [--env NAME=VALUE ...]

`play` takes the place of the keeper: it gives the page process the recorded page and answers its requests after --delay ms.
The programs take turns, so that they share the good and the bad moments of the computer. A program can have variables of its
own, before its path: NAME=VALUE:path. Shown for each page: the middle of the runs for seconds, processor time and memory
(highest, and 0.3 s after the page stands still), requests that were not in the record, and the words of the text, beside
those that the first program gave. --after runs a command such as "footprint {pid}" when a page stands still.
"""
import ctypes, hashlib, heapq, json, os, re, select, statistics, struct, subprocess, sys, tempfile, time
from urllib.parse import urlsplit

lib = ctypes.CDLL("/usr/lib/libproc.dylib")


def usage(pid):
    """(processor time in s, memory in MB, the highest memory in MB) of one process."""
    room = (ctypes.c_uint64 * 64)()
    if lib.proc_pid_rusage(pid, 4, room) != 0:
        return None
    return (room[2] + room[3]) * 125 / 3 / 1e9, room[9] / 1048576, room[30] / 1048576


def resident(pid):
    """Memory in MB with the pages that were given back and used again: macOS goes on to leave many of them out of the footprint."""
    room = (ctypes.c_uint64 * 64)()
    return room[8] / 1048576 if lib.proc_pid_rusage(pid, 4, room) == 0 else 0.0


def frame(head, body=b""):
    head = head if isinstance(head, bytes) else json.dumps(head).encode()
    return struct.pack("<II", len(head), len(body)) + head + body


def frames(buffer):
    """Takes the whole messages out of a bytearray."""
    while len(buffer) >= 8:
        a, b = struct.unpack_from("<II", buffer)
        if len(buffer) < 8 + a + b:
            return
        head, body = bytes(buffer[8:8 + a]), bytes(buffer[8 + a:8 + a + b])
        del buffer[:8 + a + b]
        yield head, body


def key(j, body):
    return f"{j.get('method', 'GET')} {j['url']} {hashlib.sha1(body).hexdigest() if body else ''}"


# ---- Recording: this program stands between the keeper and the page process and writes down both sides.

def between(program, folder):
    page = subprocess.Popen([program, "--page"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    ends = {0: (bytearray(), page.stdin.fileno()), page.stdout.fileno(): (bytearray(), 1)}
    asked, first, got = {}, None, []

    def save():
        if first is None:
            return
        path = os.path.join(folder, str(os.getpid()))
        with open(path + ".new", "wb") as f:
            f.write(frame({"open": json.loads(first[0])}, first[1]))
            for k, h, b in got:
                f.write(frame({"key": k, "got": h}, b))
        os.rename(path + ".new", path + ".rec")

    while True:
        for fd in select.select(list(ends), [], [])[0]:
            data = os.read(fd, 1 << 20)
            buffer, to = ends[fd]
            if not data:
                save()
                page.kill()
                return
            buffer += data
            for head, body in frames(buffer):
                j = json.loads(head)
                if fd == 0 and j["do"] == "open":
                    first = (head, body)
                elif fd == 0 and j["do"] == "got" and j.get("id") in asked:
                    got.append((asked.pop(j["id"]), j, body))
                elif fd != 0 and j["do"] in ("fetch", "frame"):
                    asked[j["id"]] = key(j, body)
                elif fd != 0 and j["do"] == "calm":
                    save()
            rest = memoryview(data)
            while rest:
                rest = rest[os.write(to, rest):]


def record(folder, program, addresses):
    os.makedirs(folder, exist_ok=True)
    folder, keeper = os.path.abspath(folder), os.path.abspath(program)
    program = os.path.join(os.path.dirname(keeper), "owl-world")
    for address in addresses:
        with tempfile.TemporaryDirectory(dir=folder) as d:
            shim = os.path.join(d, "shim")
            with open(shim, "w") as f:
                f.write(f"#!{sys.executable} -I\nimport runpy\nrunpy.run_path({os.path.abspath(__file__)!r})['between']({program!r}, {d!r})\n")
            os.chmod(shim, 0o755)
            r = subprocess.run([keeper, "--program", shim, "--stats", address], capture_output=True, text=True, timeout=60)
            made = sorted((x for x in os.scandir(d) if x.name.endswith(".rec")), key=lambda x: x.stat().st_mtime)
            if not made:
                print(f"{address}: nothing recorded {r.stderr[-300:]}", flush=True)
                continue
            # When a page led on to another one, the last one counts.
            path = os.path.join(folder, re.sub(r"\W+", "-", address.split("://")[-1])[:50].strip("-") + ".rec")
            os.rename(made[-1].path, path)
            print(f"{address}: {os.path.getsize(path) / 1e6:.1f} MB, {len(r.stdout)} letters of text", flush=True)


# ---- Playing

class Record:
    def __init__(self, path):
        self.all, self.loose = {}, {}
        with open(path, "rb") as f:
            parts = list(frames(bytearray(f.read())))
        for i, (head, body) in enumerate(parts):
            j = json.loads(head)
            if i == 0:
                self.open, self.page = j["open"], body
                continue
            self.all.setdefault(j["key"], []).append((j["got"], body))
            self.loose.setdefault(self.bare(j["key"]), []).append((j["got"], body))

    @staticmethod
    def bare(k):
        method, url = k.split(" ")[:2]
        u = urlsplit(url)
        return f"{method} {u.netloc}{re.sub(r'[0-9a-f-]{16,}|[0-9]+', '#', u.path)}"

    def find(self, k, used):
        """The recorded answer. For an address with a time or a random number in it: the next one with the same path."""
        for table, k in ((self.all, k), (self.loose, self.bare(k))):
            if k in table:
                n = used.get(k, 0)
                used[k] = n + 1
                return table[k][min(n, len(table[k]) - 1)]
        return None


def words(t):
    return set(re.findall(r"[^\W\d_]{3,}", re.sub(r"\]\([^)]*\)", "]", t).lower()))


def play(r, program, delay, env, log, after="", seconds=20):
    t0 = time.time()
    p = subprocess.Popen([program, "--page"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, env=dict(env, JSC_usePollingTraps="1", MallocSpaceEfficient=os.environ.get("MallocSpaceEfficient", "1")))
    out, buffer, used, due, cookies = p.stdout.fileno(), bytearray(), {}, [], r.open.get("cookies", "")
    row = {"calm": False, "missing": 0, "logs": [], "asked": []}

    def tell(j, body=b""):
        p.stdin.write(frame(j, body))
        p.stdin.flush()

    def until(done, end):
        nonlocal cookies
        while time.time() < end:
            while due and due[0][0] <= time.time():
                _, _, j, body = heapq.heappop(due)
                tell(dict(j, cookies=cookies), body)
            wait = min(end, due[0][0] if due else end) - time.time()
            if not select.select([out], [], [], max(0, wait))[0]:
                continue
            data = os.read(out, 1 << 20)
            if not data:
                raise EOFError("the page process ended")
            buffer.extend(data)
            for head, body in list(frames(buffer)):
                j = json.loads(head)
                if j["do"] == "fetch":
                    row["asked"].append(j["url"])
                    host = urlsplit(j["url"]).hostname or ""
                    if any(host == h or host.endswith("." + h) for h in env.get("REFUSE", "").split(",") if h):
                        a = ({"do": "got", "error": "refused"}, b"")
                    else:
                        a = r.find(key(j, body), used)
                    if a is None:
                        row["missing"] += 1
                        a = ({"do": "got", "error": "not in the record"}, b"")
                    heapq.heappush(due, (time.time() + delay / 1000, j["id"], dict(a[0], id=j["id"]), a[1]))
                elif j["do"] == "frame":
                    # Records from before frames were read have none of their documents: such a frame stays closed.
                    a = r.find(key(j, body), used) or ({"do": "got", "closed": True}, b"")
                    heapq.heappush(due, (time.time() + delay / 1000, j["id"], dict(a[0], id=j["id"]), a[1]))
                elif j["do"] == "cookie":
                    c = dict(x.split("=", 1) for x in cookies.split("; ") if "=" in x)
                    k, _, v = j["set"].split(";")[0].partition("=")
                    c[k.strip()] = v.strip()
                    cookies = "; ".join(f"{k}={v}" for k, v in c.items())
                    tell({"do": "got", "id": j["id"], "cookies": cookies})
                elif j["do"] == "log":
                    row["logs"].append(f"[{j['level']}] {j['text']}")
                elif j["do"] == "calm":
                    row.update(calm=True, stats=j["stats"])
                elif j["do"] == "answer" and j.get("last"):
                    raise EOFError(j["error"])
                if done(j):
                    return j
        return None

    try:
        tell(r.open, r.page)
        until(lambda j: j["do"] == "calm", t0 + seconds)
        row["s"] = time.time() - t0
        tell({"do": "text", "n": 1})
        a = until(lambda j: j["do"] == "answer", time.time() + 10)
        row["text"] = a["value"][1] if a else ""
        row["cpu"], _, row["peak"] = usage(p.pid)
        time.sleep(0.3)
        row["now"], row["resident"] = usage(p.pid)[1], resident(p.pid)
        if after:
            row["after"] = subprocess.run(after.replace("{pid}", str(p.pid)), shell=True, capture_output=True, text=True).stdout
        tell({"do": "script", "n": 2, "code": "document.body ? document.body.innerText : ''"})
        a = until(lambda j: j["do"] == "answer" and j.get("n") == 2, time.time() + 10)
        row["words"] = sorted(words(row["text"]) | words(str(a.get("value", "")) if a else ""))
    except (EOFError, BrokenPipeError) as e:
        row["error"] = str(e) or type(e).__name__
    p.kill()
    p.wait()
    return row


def main():
    a = sys.argv[1:]
    if len(a) >= 4 and a[0] == "record":
        return record(a[1], a[2], a[3:])
    if len(a) < 3 or a[0] != "play":
        sys.exit(__doc__)
    opts, env, log, i = {"--runs": "3", "--delay": "20", "--only": "", "--json": "", "--after": ""}, {}, subprocess.DEVNULL, 3
    while i < len(a):
        if a[i] == "--log":
            log = None
            i += 1
            continue
        if a[i] == "--env":
            k, v = a[i + 1].split("=", 1)
            env[k] = v
        else:
            opts[a[i]] = a[i + 1]
        i += 2
    only = [x for x in opts["--only"].split(",") if x]
    names = [n for i, n in enumerate(sorted(x for x in os.listdir(a[1]) if x.endswith(".rec")))
             if not only or str(i) in only or any(o in n for o in only if not o.isdigit())]
    programs = a[2].split(",")
    everything, total, peaks = {}, {p: [0, 0] for p in programs}, {p: [] for p in programs}
    for name in names:
        r, rows, first = Record(os.path.join(a[1], name)), {p: [] for p in programs}, None
        for _ in range(int(opts["--runs"])):
            for p in programs:
                *own, path = p.split(":")
                rows[p].append(play(r, path, float(opts["--delay"]), {**env, **dict(x.split("=", 1) for x in own)}, log, opts["--after"]))
        for p in programs:
            good = [x for x in rows[p] if "error" not in x]
            if not good:
                print(f"{name[:32]:32} {p[-28:]:28} BAD {rows[p][0]['error']}", flush=True)
                continue
            mid = lambda k: statistics.median(x[k] for x in good)
            w = set(good[0]["words"])
            first = first or w
            total[p][0] += mid("cpu")
            total[p][1] += mid("s")
            peaks[p].append(mid("peak"))
            note = "" if all(x["calm"] for x in good) else "  NOT CALM"
            note += f"  {len(rows[p]) - len(good)} BAD" if len(good) < len(rows[p]) else ""
            print(f"{name[:32]:32} {p[-28:]:28} {mid('s'):5.2f} s  cpu {mid('cpu'):5.2f} s  peak {mid('peak'):6.1f} MB  now {mid('now'):6.1f} MB  missing {good[0]['missing']:3}"
                  f"  nodes {good[0].get('stats', {}).get('nodes', 0):6}  words {100 * len(first & w) / max(1, len(first)):4.0f} % of {len(first)}{note}", flush=True)
            if opts["--after"]:
                print(good[0]["after"])
            if log is None:
                for l in good[0]["logs"]:
                    print("   ", l[:4000])
        everything[name] = rows
    for p in programs:
        if peaks[p]:
            print(f"{'all':32} {p[-28:]:28} {total[p][1]:5.1f} s  cpu {total[p][0]:5.2f} s  peak middle {statistics.median(peaks[p]):.1f}, highest {max(peaks[p]):.1f} MB")
    if opts["--json"]:
        with open(opts["--json"], "w") as f:
            json.dump(everything, f)


if __name__ == "__main__":
    main()
