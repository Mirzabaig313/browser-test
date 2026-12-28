#!/usr/bin/env python3
"""What a page process can still do when somebody has taken it over.

    python3 -I checks/closed.py PROGRAM LIBRARY      the page process of build.py and libowl_stage.dylib

All has to be "no": for a page with and without the graphics card, and for the process that draws a picture. The library for canvases has to load for a
page, and not where a picture is drawn. Then the same program is signed without the
hardened runtime: it must be able to run what it wrote, or this check would prove nothing. The same with the other library: outside the sandbox it loads."""
import ctypes, os, re, shutil, subprocess, sys, tempfile

program, library = map(os.path.abspath, sys.argv[1:3])
bad = 0


def say(name, ok, more=""):
    global bad
    bad += not ok
    print("ok  " if ok else "BAD ", name, "" if ok else more)


with tempfile.TemporaryDirectory() as d:
    d = os.path.realpath(d)
    it = shutil.copy(program, d + "/owl-world")
    shutil.copy(library, d + "/libowl_stage.dylib")
    other = shutil.copy(library, d + "/other.dylib")

    def ask(*more):
        r = subprocess.run([it, "--check-sandbox", *more], capture_output=True, text=True, timeout=20)
        return dict(re.findall(r"(?:^owl-world: |, |; )([^:,;]+): ([a-z ]+)", r.stderr.strip())), r.stderr

    for more in [], ["--with-card", "check-closed"], ["--draw"]:
        got, all_of_it = ask(*more)
        name = "drawing" if more == ["--draw"] else "with the card" if more else "without the card"
        loads = got.pop("the library for canvases", "")
        say(f"{name}: {len(got)} things are refused", len(got) == 10 and set(got.values()) == {"no"}, all_of_it)
        want = "does not load" if name == "drawing" else "loads"
        say(f"{name}: the library for canvases {want}", loads == want, all_of_it)
    say("control: the other library is a good one", bool(ctypes.CDLL(other)))
    signed = subprocess.run(["codesign", "-d", "-v", "--entitlements", "-", it], capture_output=True, text=True)
    keys = re.findall(r"com\.apple\.[\w.-]+", signed.stdout)
    say("hardened, with one exception", "runtime" in signed.stderr and keys == ["com.apple.security.cs.disable-library-validation"], signed.stderr + signed.stdout)
    subprocess.run(["codesign", "--force", "--sign", "-", it], check=True, stderr=subprocess.DEVNULL)
    got, all_of_it = ask()
    say("control: without the hardened runtime written memory runs", got.get("run memory that was written") == "yes", all_of_it)
sys.exit(bool(bad))
