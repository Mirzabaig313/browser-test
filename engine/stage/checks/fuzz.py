"""Runs the pages of tests/fuzz many times, each time with another seed, and tells which runs ended badly.

    fuzz.py PROGRAM gl|gpu|worker FROM TO [--seconds 2] [--cut] [--keep DIR]

The scripts of the stage are copied and get one more line, which gives the page the functions of Rust that pages never see: the worst page there
can be. PROGRAM should be built with the address checker (NOTES.md says how). Every second pair of seeds sends all to the drivers' own threads.
--cut ends pages at a moment they do not expect: while lists wait and the other thread works."""
import os, random, re, shutil, signal, subprocess, sys, tempfile

here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
arguments = sys.argv[1:]
def option(name, usual, value=True):
    if name not in arguments:
        return usual
    i = arguments.index(name)
    return arguments.pop(i) and (arguments.pop(i) if value else True)
seconds, cut, keep = float(option("--seconds", 2)), option("--cut", False, False), option("--keep", None)
program, kind, first, last = arguments[0], arguments[1], int(arguments[2]), int(arguments[3])
d = tempfile.mkdtemp(prefix="owl-fuzz-")
shutil.copytree(os.path.join(here, "js"), d + "/js")
with open(d + "/js/base.js", "a") as f:
    f.write("\nW.__native = native; W.__stage = stage;\n")
text = lambda name: open(os.path.join(here, "tests/fuzz", name)).read()
bad = 0
for seed in range(first, last + 1):
    with open(d + "/common.js", "w") as f:
        f.write(text("common.js").replace("START", str(seed)).replace("TIME", str(seconds * 1000)))
    with open(d + "/page.html", "w") as f:
        f.write(text(kind + ".html").replace("START", str(seed)))
    if kind == "worker":
        # The page for WebGPU in two workers.
        body = re.search(r'<script type="module">(.*)</script>', text("gpu.html"), re.S).group(1)
        with open(d + "/worker.js", "w") as f:
            f.write(open(d + "/common.js").read() + "(async () => {" + body.replace("START", str(seed)) + "postMessage(globalThis.done); })();")
    env = {**os.environ, "ASAN_OPTIONS": "detect_leaks=0:allocator_may_return_null=1:exitcode=99:handle_abort=1"}
    if seed // 2 % 2:
        env["OWL_STAGE_FAR"] = "1"
    chance = random.Random(seed)
    long = chance.uniform(0.15, seconds) if cut else 30
    p = subprocess.Popen([program, "--js", d + "/js", "--graphics", "128", "--memory", "2500", "--gpu", "2", "--seconds", str(long), d + "/page.html"], env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors="replace")
    try:
        out, err = p.communicate(timeout=25)
    except subprocess.TimeoutExpired:
        p.send_signal(signal.SIGKILL)
        out, err = p.communicate()
        err += "\nHANGS"
    fine = p.returncode == 0 and '"fault"' not in out and "AddressSanitizer" not in err and "panicked" not in err and "HANGS" not in err and (cut or '"counts"' in out)
    if not fine:
        bad += 1
        print(f"seed {seed}: code {p.returncode}\n  {out.strip()[:900]}")
        lines = [l for l in err.splitlines() if not l.startswith("[log]")]
        at = next((i for i, l in enumerate(lines) if "AddressSanitizer" in l or "panicked" in l), max(0, len(lines) - 12))
        print("  " + "\n  ".join(l[:240] for l in lines[at:at + 24]), flush=True)
        if keep:
            shutil.copytree(d, f"{keep}/{kind}-{seed}", dirs_exist_ok=True)
    elif seed == first:
        print(out.strip()[:1500], flush=True)
print(f"{kind}: {last - first + 1} runs, {bad} bad")
shutil.rmtree(d)
sys.exit(bad > 0)
