#!/usr/bin/env python3
"""./build.py [-t] FILE   builds the page process. -t: for tests, which can take the JavaScript from a folder (OWL_WORLD_JS) and see where time goes.

Blood cannot take a file into a program, so the JavaScript of ../world/js is written into code.blood first.
"""
import os, re, shutil, subprocess, sys

here = os.path.dirname(os.path.abspath(__file__))
tests = "-t" in sys.argv
out = os.path.abspath([a for a in sys.argv[1:] if a != "-t"][0])
parts = "base events nodes select ranges build style html svg pack data net policy loop time window kin frame draw sound sheet still gauge scroll live scripts hand agent crew worker".split()
drawer = "base events ghost pack data net loop sheet view".split()
worker = "mail base events ghost pack data net policy loop time worker image scope easel".split()
marks = "#" * 4


def short(text):
    """Without comments that have lines of their own, and without the space before a line: a tenth of the memory that our code takes in each page.
    The lines stay, so that errors name the right one. No text in world/js may go over several lines."""
    out, inside = [], False
    for line in text.split("\n"):
        s = line.strip()
        if inside or s.startswith("/*"):
            inside = "*/" not in s
            assert inside or s.endswith("*/"), s
            out.append("")
        else:
            out.append("" if s.startswith("//") else s)
    return "\n".join(out)


def joined(parts):
    code = "(function(native,owl,host,kin){'use strict';" + "".join(short(open(f"{here}/../world/js/{p}.js", encoding="ascii").read()) + "\n" for p in parts) + "\n})"
    assert '"' + marks not in code
    return code


def stage():
    """The scripts of ../stage/js as one function, for where the card is in another process: see card.blood."""
    read = lambda n: open(f"{here}/../stage/js/{n}", encoding="ascii").read()
    # In the order of `SCRIPTS`, and far.js around them.
    names = re.findall(r'include_str!\("\.\./js/([a-z_]+)\.js"\)', open(f"{here}/../stage/src/lib.rs").read())
    return "(function(line){'use strict';const scripts=(native,page)=>{" + "".join(short(read(n + ".js")) + "\n" for n in names) + "return stage;};\nconst SPEC='" + read("spec.txt").strip() + "';\n" + short(read("far.js")) + "\n})"


mac = sys.platform == "darwin"
# On Linux our JavaScript is compiled before, see linux/build.sh, and is not in here as text.
own = {"world": joined(parts), "drawer": joined(drawer), "worker": joined(worker), "stage": stage()}
if not mac:
    os.makedirs(here + "/linux/lib", exist_ok=True)
    for name, code in own.items():
        with open(f"{here}/linux/lib/{name}.js", "w", encoding="ascii") as f: f.write(code)
        own[name] = ""
with open(here + "/code.blood", "w") as f:
    f.write("/// Written by build.py. Do not change it here.\nnamespace owl.world.code\n\n")
    f.write(f"pub const FOR_TESTS: bool = {str(tests).lower()}\npub const PARTS: [str; {len(parts)}] = [{', '.join(chr(34) + p + chr(34) for p in parts)}]\n")
    f.write(f"pub fn world() -> str {{ r{marks}\"{own['world']}\"{marks} }}\n")
    f.write(f"/// What the process has that draws pictures.\npub fn drawer() -> str {{ r{marks}\"{own['drawer']}\"{marks} }}\n")
    f.write(f"/// The world of a worker.\npub fn worker() -> str {{ r{marks}\"{own['worker']}\"{marks} }}\n")
    f.write(f"/// The scripts of ../stage/js.\npub fn stage() -> str {{ r{marks}\"{own['stage']}\"{marks} }}\n")
blood = os.environ.get("BLOOD", "blood")
if mac:
    to = os.path.abspath(os.environ.get("TARGET", here + "/mac/target")) + "/box"
    flags = f"{os.environ.get('RUSTFLAGS', '')} --remap-path-prefix={os.path.expanduser('~')}=/build"
    subprocess.run(["cargo", "build", "--release", "--locked", "--manifest-path", here + "/../box/Cargo.toml", "--target-dir", to], env={**os.environ, "RUSTFLAGS": flags}, check=True)
    os.makedirs(here + "/mac/lib", exist_ok=True); shutil.copy(to + "/release/libowl_box.a", here + "/mac/lib/")
if not mac:
    subprocess.run(["bash", here + "/linux/build.sh", os.environ.get("TARGET", here + "/linux/target")], check=True)
env = dict(os.environ)
if not mac:
    sys.path.insert(0, here + "/linux"); sys.dont_write_bytecode = True
    import order
    made = os.path.abspath(os.environ.get("TARGET", here + "/linux/target")) + "/tools"; env.update(order.tools(made))
subprocess.run([blood, "build", "owl.world.main", "-o", out], cwd=here, env=env, check=True)
if not mac:
    if os.path.exists(made + "/said"): print("page process:", open(made + "/said").read(), flush=True)
    else: print("page process: BUILT WITHOUT THE ORDER OF THE CODE, each page takes about 14 MB more." + ("" if order.linker() else " The linker lld is missing: install lld-19 beside clang-19."), flush=True)
# Notes for debuggers have paths of this computer. A Mac runs no changed program without a new signature; this one names nobody.
if not os.environ.get("OWL_NAMES"): subprocess.run(["strip", "-S", "-x", out], check=True, stderr=subprocess.DEVNULL)
# Hardened runtime: macOS ends a process that runs memory which it wrote itself. `page.plist` has the one exception.
if mac: subprocess.run(["codesign", "--force", "--sign", "-", "--options", "runtime", "--entitlements", here + "/page.plist", out], check=True, stderr=subprocess.DEVNULL)
