"""Memory and processor time of a tested program, with all processes it has started. One line of JSON in, one out.

    {"not": [124, 125], "also": [200], "watch": true, "fresh": true, "list": true}
        everything that the caller has started, without 124 and 125 and what is below them, and 200 too; "fresh" starts counting anew
    {"mib": now, "peak": highest since the last line with "watch", "cpu": seconds, "n": processes, "list": [[number, name], ...]}

Mac:   the footprint, which Activity Monitor shows as "Memory". It contains graphics memory and compressed memory.
Linux: the PSS: memory that several processes share is divided between them. It does not contain memory of a graphics card.
        A process in a sandbox may hide it. Then it is read with `sudo`, where that needs no password, as on computers of GitHub.
        "rough" is the number of processes whose PSS could not be read in that way either; their whole resident memory counts instead.
The two are different things: compare a Mac with a Mac and Linux with Linux.
"""
import json, os, select, struct, subprocess, sys, time

MAC = sys.platform == "darwin"
if MAC:
    import ctypes
    lib = ctypes.CDLL("/usr/lib/libproc.dylib")
    room, pids = ctypes.create_string_buffer(512), (ctypes.c_int * 4096)()
    class Base(ctypes.Structure): _fields_ = [("n", ctypes.c_uint32), ("d", ctypes.c_uint32)]
    base = Base(); ctypes.CDLL("/usr/lib/libSystem.dylib").mach_timebase_info(ctypes.byref(base))
    SECOND = 1e9 * base.d / base.n
else:
    TICK = os.sysconf("SC_CLK_TCK")


def below(roots, no):
    out, todo = [], list(roots)
    if MAC:
        while todo:
            n = lib.proc_listpids(6, todo.pop(), pids, ctypes.sizeof(pids))  # 6: all with this parent
            new = [p for p in pids[:max(0, n) // 4] if p and p not in no]
            out += new; todo += new
        return out
    tree = {}
    for p in os.listdir("/proc"):
        if p.isdigit():
            try: tree.setdefault(int(open(f"/proc/{p}/stat").read().rsplit(")", 1)[1].split()[1]), []).append(int(p))
            except OSError: pass
    while todo:
        new = [p for p in tree.get(todo.pop(), []) if p not in no]
        out += new; todo += new
    return out


HELP = """import sys
for l in iter(sys.stdin.readline, ""):
    v = "-"
    try: v = next(x.split()[1] for x in open(f"/proc/{int(l)}/smaps_rollup") if x.startswith("Pss:"))
    except (OSError, StopIteration): pass
    print(v, flush=True)
"""
helper = None


def hidden(p):
    """The PSS of a process that hides it, in KiB, or nothing. The helper is started when it is needed for the first time."""
    global helper
    try:
        if helper is None: helper = subprocess.Popen(["sudo", "-n", sys.executable, "-I", "-S", "-c", HELP], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        if helper: helper.stdin.write(f"{p}\n"); helper.stdin.flush(); v = helper.stdout.readline(); return int(v) if v.strip().isdigit() else None if v else fail()
    except OSError: return fail()


def fail():
    global helper
    helper = False


def look(p, memory):
    """(when it started, seconds of processor, seconds of its ended children, MiB)"""
    if MAC:
        if lib.proc_pid_rusage(p, 2, room): return None
        user, system = struct.unpack_from("<QQ", room, 16); foot, start = struct.unpack_from("<QQ", room, 72); cu, cs = struct.unpack_from("<QQ", room, 96)
        return start, (user + system) / SECOND, (cu + cs) / SECOND, foot / 1048576
    try:
        f = open(f"/proc/{p}/stat").read().rsplit(")", 1)[1].split()
        mib = 0
        if memory:
            try:
                for line in open(f"/proc/{p}/smaps_rollup"):
                    if line.startswith("Pss:"): mib = int(line.split()[1]) / 1024; break
            except OSError:
                v = hidden(p)
                if v is not None: mib = v / 1024
                # Else all its memory counts, the shared part too: rather too much than too little.
                elif os.path.exists(f"/proc/{p}"): mib = int(open(f"/proc/{p}/statm").read().split()[1]) * os.sysconf("SC_PAGE_SIZE") / 1048576; rough.add(p)
        return f[19], (int(f[11]) + int(f[12])) / TICK, (int(f[13]) + int(f[14])) / TICK, mib
    except (OSError, IndexError): return None


def name(p):
    if MAC:
        lib.proc_name(p, room, 256); return room.value.decode(errors="replace")
    try: return open(f"/proc/{p}/comm").read().strip()
    except OSError: return "?"


rough = set()
root, no, also, watch, peak, seen, start = os.getppid(), {os.getpid()}, [], False, 0, {}, 0


def once(memory):
    global peak
    mib = n = 0
    for p in set(below([root], no) + also + below(also, no)):
        v = look(p, memory)
        if v: seen[(p, v[0])] = v[1]; mib += v[3]; n += 1
    if memory: peak = max(peak, mib)
    return mib, n


while True:
    # Between the questions it keeps looking, for the highest memory and for the time of processes that end. Reading the memory of
    # many processes costs time on Linux, so it does that only when it is asked to watch.
    if select.select([sys.stdin], [], [], .05 if watch else .25)[0]:
        line = sys.stdin.readline()
        if not line: break
        q = json.loads(line)
        no, also = {os.getpid(), *q.get("not", [])}, q.get("also", [])
        if q.get("fresh"): seen.clear(); rough.clear(); start = (look(root, False) or (0, 0, 0, 0))[2]
        if q.get("watch") and not watch or q.get("fresh"): peak = 0
        watch = bool(q.get("watch")); mib, n = once(True)
        # Commands that ran only for a moment were perhaps never seen; the system adds their time to their parent.
        short = max(0, (look(root, False) or (0, 0, start, 0))[2] - start)
        print(json.dumps({"mib": round(mib, 1), "peak": round(peak, 1), "cpu": round(sum(seen.values()) + short, 3), "n": n, **({"rough": len(rough)} if rough else {}), "list": [[p, name(p)] for p in set(below([root], no) + also + below(also, no))] if q.get("list") else []}), flush=True)
    else: once(watch)
