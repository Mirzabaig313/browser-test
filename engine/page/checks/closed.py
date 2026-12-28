#!/usr/bin/env python3
"""What a page process can still do when somebody has taken it over.

    python3 -I checks/closed.py PROGRAM LIBRARY      the page process of build.py and libowl_stage.dylib (Linux has no such library yet: any word)

All has to be "no": for a page with and without the graphics card, and for the process that draws a picture. The library for canvases has to load for a
page, and not where a picture is drawn. Then the same program is signed without the
hardened runtime: it must be able to run what it wrote, or this check would prove nothing. The same with the other library: outside the sandbox it loads.

On Linux there is no exception for any computer, and the control is the same program that has not closed itself in: there every line has to be "yes"."""
import ctypes, os, re, shutil, socket, subprocess, sys, tempfile

program, library = map(os.path.abspath, sys.argv[1:3])
bad = 0
WRITTEN = "run memory that was written"


def say(name, ok, more=""):
    global bad
    bad += not ok
    print("ok  " if ok else "BAD ", name, "" if ok else more)


def linux():
    with tempfile.TemporaryDirectory() as d:
        d = os.path.realpath(d)
        it = shutil.copy(program, d + "/owl-world")
        os.mkdir(d + "/home"); open(d + "/home/.zshrc", "w").write("x")
        zlib = [l.split()[-1] for l in open("/proc/self/maps") if "/libz.so" in l or "/libm.so" in l]
        other = shutil.copy(zlib[0] if zlib else os.path.realpath("/lib/x86_64-linux-gnu/libm.so.6"), d + "/other.so")
        say("control: the other library is a good one", bool(ctypes.CDLL(other)))

        def ask(*more):
            # As the keeper gives it: shared memory and a socket at 3 and 4.
            def line():
                m, (s, _) = os.memfd_create("owl-line", 0), socket.socketpair()
                a, b = os.dup2(m, 20), os.dup2(s.fileno(), 21)
                os.dup2(a, 3); os.dup2(b, 4)
            r = subprocess.run([it, "--check-sandbox", *more], capture_output=True, text=True, timeout=20, env=dict(os.environ, HOME=d + "/home"),
                               **(dict(preexec_fn=line, close_fds=False) if "--line" in more else {}))
            return dict(re.findall(r"(?:^owl-world: |, |; )([^:,;]+): ([a-z ]+)", r.stderr.strip())), r.stderr

        got, all_of_it = ask("--open")
        got.pop("the library for canvases", "")
        say("control: not closed in, everything can be done", len(got) == 10 and set(got.values()) == {"yes"}, all_of_it)
        for more in [], ["--line"], ["--draw"]:
            got, all_of_it = ask(*more)
            name = "drawing" if more == ["--draw"] else "with a line to the card" if more else "without the card"
            say(f"{name}: the library for canvases does not load", got.pop("the library for canvases", "") == "does not load", all_of_it)
            say(f"{name}: {len(got)} things are refused", len(got) == 10 and set(got.values()) == {"no"}, all_of_it)
    # The process for the graphics card, which only a page that draws has. It alone may run memory that it has written: see ../../stage/program/card.rs.
    card = os.path.join(os.path.dirname(program), "owl-card")
    if os.path.exists(card):
        r = subprocess.run([card, "--check"], capture_output=True, text=True, timeout=60)
        print("".join(f"info the card: {l[5:]}\n" for l in r.stdout.splitlines() if l.startswith("note ")), end="")
        say("the card: 13 things are refused", r.returncode == 0 and "13 things are refused, 0 work" in r.stdout, r.stdout + r.stderr)
    sys.exit(bool(bad))


if sys.platform == "linux": linux()
unprotected = False
# Whether macOS itself holds programs to their signature here. Where its own protection (SIP) is off, as on many rented Macs, it may not.
for what in ["sw_vers", "-productVersion"], ["csrutil", "status"], ["sysctl", "-n", "kern.hv_vmm_present"], ["sysctl", "-n", "kern.bootargs"]:
    try: said = subprocess.run(what, capture_output=True, text=True, timeout=10).stdout.strip()
    except OSError: continue
    print("info", " ".join(what) + ":", said)
    if what[0] == "csrutil": unprotected = said == "System Integrity Protection status: disabled."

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
        if unprotected and got.get(WRITTEN) == "yes":
            print(f"info {name}: {WRITTEN}: yes. This computer does not enforce signatures, so this cannot be checked here")
            say(f"{name}: the {len(got) - 1} other things are refused", len(got) == 10 and all(v == "no" for k, v in got.items() if k != WRITTEN), all_of_it)
        else: say(f"{name}: {len(got)} things are refused", len(got) == 10 and set(got.values()) == {"no"}, all_of_it)
        want = "does not load" if name == "drawing" else "loads"
        say(f"{name}: the library for canvases {want}", loads == want, all_of_it)
    say("control: the other library is a good one", bool(ctypes.CDLL(other)))
    signed = subprocess.run(["codesign", "-d", "-v", "--entitlements", "-", it], capture_output=True, text=True)
    keys = re.findall(r"com\.apple\.[\w.-]+", signed.stdout)
    say("hardened, with one exception", "runtime" in signed.stderr and keys == ["com.apple.security.cs.disable-library-validation"], signed.stderr + signed.stdout)
    subprocess.run(["codesign", "--force", "--sign", "-", it], check=True, stderr=subprocess.DEVNULL)
    got, all_of_it = ask()
    say("control: without the hardened runtime written memory runs", got.get(WRITTEN) == "yes", all_of_it)
sys.exit(bool(bad))
