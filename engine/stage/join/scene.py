#!/usr/bin/env python3
"""scene.py DIR THREE OUT [NAME ...]   scenes with three.js through the keeper: from the address to the picture of the page.

DIR has the programs. THREE is the package of three.js with our ../scenes in its folder `scenes`. OUT gets a picture of each. Good is one in which the
scene is seen: many colours in the middle. How well it is drawn is for tests/pages.rs."""
import functools, http.server, os, struct, subprocess, sys, threading, time, zlib

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(s, *a): pass


def points(path):
    """A PNG (8 bits, RGB or RGBA) as a function of x and y."""
    b, i, z = open(path, "rb").read(), 8, b""
    while i < len(b):
        n, k = struct.unpack(">I4s", b[i:i + 8])
        if k == b"IHDR": w, h, depth, kind = struct.unpack(">IIBB", b[i + 8:i + 18])
        if k == b"IDAT": z += b[i + 8:i + 8 + n]
        i += n + 12
    p = {2: 3, 6: 4}[kind]; b, row, last, rows = zlib.decompress(z), w * p, bytearray(w * p), []
    for y in range(h):
        f, l = b[y * (row + 1)], bytearray(b[y * (row + 1) + 1:(y + 1) * (row + 1)])
        for x in range(row if f else 0):
            a, u, c = l[x - p] if x >= p else 0, last[x], last[x - p] if x >= p else 0
            if f == 1: l[x] = (l[x] + a) & 255
            elif f == 2: l[x] = (l[x] + u) & 255
            elif f == 3: l[x] = (l[x] + (a + u) // 2) & 255
            else: q = a + u - c; l[x] = (l[x] + min((abs(q - a), 0, a), (abs(q - u), 1, u), (abs(q - c), 2, c))[2]) & 255
        rows.append(l); last = l
    at = lambda x, y: tuple(rows[y][x * p:x * p + 3])
    at.size = w, h
    return at


def colours(path):
    """How many different colours the middle half has."""
    p = points(path); w, h = p.size
    return len({p(x, y) for x in range(w // 4, w * 3 // 4) for y in range(h // 4, h * 3 // 4)})


def main():
    K, three, out = map(os.path.abspath, sys.argv[1:4])
    os.makedirs(out, exist_ok=True)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=three))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    bad = 0
    for name in sys.argv[4:] or ["cube-gl", "cube"]:
        at, since = f"{out}/{name}.png", time.time()
        r = subprocess.run([K + "/owl-keeper", "--log", "--stats", "--picture", at, f"http://127.0.0.1:{server.server_port}/scenes/{name}.html"], capture_output=True, text=True, timeout=120)
        n = colours(at) if os.path.exists(at) else 0
        good = r.returncode == 0 and n > 10
        bad += not good
        print("ok  " if good else "BAD ", f"{name}: {n} colours, {time.time() - since:.1f} s", "" if good else (r.stdout + r.stderr)[-1500:], flush=True)
    sys.exit(bool(bad))


if __name__ == "__main__": main()
