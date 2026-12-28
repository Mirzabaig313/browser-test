#!/usr/bin/env python3
"""The order of the code in the page process on Linux.

order.py cc|ld ARGUMENTS       clang and lld with the list in order.txt, for Blood: build.py puts them into its way with `tools`.
order.py make PROGRAM [OUT]    makes order.txt again. PROGRAM: built with OWL_NAMES=1, which leaves the names of the functions in it.

Without an order an empty page touches a few functions in nearly every part of 40 MB of code, and the system brings in what stands around each.
"""
import json, os, re, shutil, struct, subprocess, sys, tempfile

here = os.path.dirname(os.path.abspath(__file__))


def bare(name):
    """A name without what changes from build to build: the sums of Blood and the numbers of Rust's crates."""
    if name.startswith("blood$"): return re.sub(r"_[0-9a-f]{32,}", "", name.rsplit("$", 1)[0])
    if name.startswith("_R"): return re.sub(r"Cs[0-9A-Za-z]+_", "Cs_", name)
    return re.sub(r"17h[0-9a-f]{16}E", "", name)


def listed():
    return [l for l in open(here + "/order.txt").read().split("\n") if l and l[0] != "#"]


def ours(args):
    """The names in what Blood and Rust made. JavaScriptCore and ICU come in one exact version, their names stay."""
    files, dirs = [], [here + "/lib"]
    for a in args:
        for x in re.findall(r'"([^"]+)"|(\S+)', open(a[1:]).read()) if a[0] == "@" and os.path.exists(a[1:]) else [(a, "")]:
            x = x[0] or x[1]
            if x.endswith((".o", ".a")) and os.path.exists(x): files.append(x)
            elif x.startswith("-L"): dirs.append(x[2:])
    for d in dict.fromkeys(map(os.path.realpath, dirs)):
        if os.path.isdir(d): files += [f"{d}/{f}" for f in sorted(os.listdir(d)) if re.fullmatch(r"libowl_\w+\.a", f)]
    r = subprocess.run([shutil.which("llvm-nm-19") or "nm", "--defined-only", "--format=posix", *dict.fromkeys(files)], capture_output=True, text=True, errors="replace")
    return {x[0] for x in (l.split(" ") for l in r.stdout.split("\n")) if len(x) > 1 and x[1] in "tTwW"}


def order(args):
    have, near = ours(args), {}
    for n in sorted(have): near.setdefault(bare(n), []).append(n)
    out, moved, gone = [], 0, 0
    for n in listed():
        if n in have or not n.startswith(("blood$", "_R", "owl_")): out.append(n); continue
        # The same function with another sum. One that is there for many types would bring all of them.
        same = near.get(bare(n), []); out += same[:4]; moved += bool(same); gone += not same
    return list(dict.fromkeys(out)), moved, gone


def linker():
    for n in ("ld.lld-19", "ld.lld"):
        for d in ["/usr/lib/llvm-19/bin", *os.environ.get("PATH", "").split(":")]:
            f = f"{d}/{n}"
            if os.access(f, os.X_OK) and not os.path.exists(d + "/owl-tools"): return f
    return None


def cc(args):
    """Clang takes the linker beside itself, unless it is told of another one."""
    links = "-o" in args and not {"-c", "-S", "-E"} & set(args) and "--version" not in args and not any(a.startswith("-print") for a in args)
    if links and linker(): args = [a for a in args if not a.startswith(("-fuse-ld", "--ld-path"))] + ["--ld-path=" + os.environ["OWL_TOOLS"] + "/ld.lld"]
    real = shutil.which("clang-19"); os.execv(real, [real, *args])


def ld(args):
    real = linker()
    if "-o" in args and len(args) > 4:
        try:
            names, moved, gone = order(args); at = os.environ["OWL_TOOLS"] + "/list"
            with open(at, "w") as f: f.write("\n".join(names) + "\n")
            args = args + ["--symbol-ordering-file=" + at, "--no-warn-symbol-ordering"]
            with open(os.environ["OWL_TOOLS"] + "/said", "w") as f: f.write(f"{len(names)} functions in order, {moved} of them under a new name, {gone} are gone")
        except Exception as e: print("order of the code: left out:", e, file=sys.stderr)
        if os.environ.get("OWL_NAMES"): args = [a for a in args if a not in ("-s", "--strip-all")] + ["-S"]
    os.execv(real, [real, *args])


def tools(d):
    """Puts a `clang` and an `ld.lld` that lead here into a folder, and says with which settings Blood takes them."""
    shutil.rmtree(d, ignore_errors=True); os.makedirs(d); open(d + "/owl-tools", "w").close()
    for name, what in (("clang", "cc"), ("ld.lld", "ld")):
        if what == "ld" and not linker(): continue
        with open(f"{d}/{name}", "w") as f: f.write(f"#!/bin/sh\nexec python3 -I '{here}/order.py' {what} \"$@\"\n")
        os.chmod(f"{d}/{name}", 0o755)
    return {"BLOOD_CC": d + "/clang", "OWL_TOOLS": d, "PATH": d + ":" + os.environ["PATH"]}


EMPTY = "<!doctype html><p>nothing"
SMALL = "<!doctype html><div id=r></div><button onclick=\"r.textContent='x'\">b</button><script>class A extends HTMLElement{connectedCallback(){this.textContent='a'}};customElements.define('a-b',A);r.innerHTML='<a-b></a-b><p style=\"color:red\">x</p>';fetch('/x').catch(()=>0);const m=new Map([[1,2]]);JSON.parse(JSON.stringify({a:[1,2,{b:new Date()}]}));'abc'.replace(/b/g,'c');[3,1,2].sort();Promise.all([1,2]).then(()=>0);async function f(){for await(const x of [1])x}f();getComputedStyle(r).width;r.getBoundingClientRect();new URL('http://a.b/c?d=1').searchParams.get('d');new Intl.NumberFormat('en').format(1234.5);setTimeout(()=>r.append('t'),10);new Uint8Array(100).fill(1);structuredClone({a:1});new Worker(URL.createObjectURL(new Blob(['postMessage(1)'])))</script>"
LARGE = "<!doctype html><style>" + "".join(f".c{i}{{color:#{i:06x};margin:{i % 9}px}}" for i in range(3000)) + "</style>" + "".join(f"<div class='a c{i % 3000}' id=d{i} data-x='{i}'><span>text {i}</span><a href='/p{i}'>link {i}</a></div>" for i in range(12000)) + "<script>const keep = []; for (let i = 0; i < 60000; i++) keep.push({ a: i, b: 'x' + i, c: [i, i + 1], f: () => i }); for (const e of document.querySelectorAll('span')) e.textContent += '!'; let s = 0; for (let i = 0; i < 2e6; i++) s += keep[i % keep.length].a;</script>"


def make(program, out):
    t = tempfile.mkdtemp(); subprocess.run([shutil.which("clang-19") or "cc", "-O2", "-w", "-o", t + "/order", here + "/order.c"], check=True)
    rows, inner = [], [0, 0]
    for l in subprocess.run(["nm", "-n", "--defined-only", program], capture_output=True, text=True, check=True).stdout.split("\n"):
        x = l.split(" ", 2)
        if len(x) != 3 or x[1] not in "tTwW": continue
        if x[2] in ("llintPCRangeStart", "llintPCRangeEnd"): inner[x[2].endswith("End")] = int(x[0], 16)
        rows.append((int(x[0], 16), x[2]))
    # The interpreter is one piece with thousands of names in it.
    rows = [r for r in rows if not inner[0] <= r[0] <= inner[1] and r[1][0] not in ".$"]; assert len(rows) > 10000, "a program without names: build it with OWL_NAMES=1"
    with open(t + "/names", "w") as f: f.writelines(f"{a:x} t {n}\n" for a, n in rows)
    head = json.dumps({"do": "open", "url": "http://a.test/", "agent": "test", "status": 200, "head": [["content-type", "text/html"]], "store": None, "referrer": "", "cookies": "", "jump": True, "memory_mb": 900, "script_seconds": 20}).encode(); names = []
    for page, seconds in ((EMPTY, 12), (SMALL, 12), (LARGE, 25)):
        p = subprocess.Popen([t + "/order", program, t + "/names", t + "/ran", str(seconds)], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        p.stdin.write(struct.pack("<II", len(head), len(page)) + head + page.encode()); p.stdin.flush(); print(p.stderr.read().decode(errors="replace").strip())
        names += open(t + "/ran").read().split("\n")
    names = [n for n in dict.fromkeys(names) if n]; shutil.rmtree(t); assert len(names) > 3000, "too few functions ran"
    text = "".join(l + "\n" for l in open(here + "/order.txt").read().split("\n") if l.startswith("#"))
    with open(out, "w") as f: f.write(text + "\n".join(names) + "\n")
    print(len(names), "functions")


if __name__ == "__main__":
    if sys.argv[1:2] == ["cc"]: cc(sys.argv[2:])
    elif sys.argv[1:2] == ["ld"]: ld(sys.argv[2:])
    elif sys.argv[1:2] == ["make"]: make(os.path.abspath(sys.argv[2]), sys.argv[3] if len(sys.argv) > 3 else here + "/order.txt")
    else: sys.exit(__doc__)
