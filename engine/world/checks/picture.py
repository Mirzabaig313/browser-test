#!/usr/bin/env python3
"""picture.py KEEPER: takes pictures of pages of its own through the tool `screenshot`. Looks at the sizes and some points of them, at what goes out for
them, and that a page is as it was when its picture fails."""
import base64, http.server, json, math, os, re, signal, struct, subprocess, sys, tempfile, threading, time, zlib

SEEN, PORTS = [], []


def png(w, h, color):
    part = lambda t, b: struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b))
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress((b"\0" + bytes(color) * w) * h)) + part(b"IEND", b"")


def jpeg(b):
    """The same for a JPEG, read by the book (ITU T.81, only the simple kind): the engine has not read its own picture then. Only the points asked for are made."""
    tables, trees, at, step, parts = {}, {}, 2, 0, []
    while True:
        kind, n = b[at + 1], struct.unpack(">H", b[at + 2:at + 4])[0]; d = b[at + 4:at + 2 + n]; at += 2 + n
        while kind == 0xDB and d:
            wide = d[0] >> 4; tables[d[0] & 15] = struct.unpack(">64H", d[1:129]) if wide else tuple(d[1:65]); d = d[129 if wide else 65:]
        while kind == 0xC4 and d:
            code, i, tree = 0, 17, {}
            for size in range(1, 17):
                for _ in range(d[size]): tree[size, code] = d[i]; code += 1; i += 1
                code <<= 1
            trees[d[0]] = tree; d = d[i:]
        if kind == 0xDD: step = struct.unpack(">H", d)[0]
        if kind == 0xC0: h, w = struct.unpack(">HH", d[1:5]); parts = [[d[i], d[i + 1] >> 4, d[i + 1] & 15, d[i + 2], 0, 0, {}] for i in range(6, len(d), 3)]
        elif 0xC1 <= kind <= 0xCF and kind != 0xC4: raise ValueError(f"JPEG of the kind {kind:x}")
        if kind == 0xDA:
            for i in range(d[0]):
                for p in parts:
                    if p[0] == d[1 + 2 * i]: p[4], p[5] = trees[d[2 + 2 * i] >> 4], trees[16 + (d[2 + 2 * i] & 15)]
            break
    across, down = max(p[1] for p in parts), max(p[2] for p in parts); wide, high = -(-w // (8 * across)), -(-h // (8 * down)); m = 0
    order = [x for s in range(15) for x in sorted([(r, s - r) for r in range(8) if 0 <= s - r < 8], reverse=s % 2 == 0)]   # row and column, in zigzag
    for part in re.split(rb"\xff[\xd0-\xd7]", b[at:b.rindex(b"\xff\xd9")]) if step else [b[at:b.rindex(b"\xff\xd9")]]:
        part = part.replace(b"\xff\0", b"\xff"); have = count = i = 0; before = [0] * len(parts)
        def bits(n):
            nonlocal have, count, i
            while count < n: have = (have << 8) | (part[i] if i < len(part) else 255); i += 1; count += 8
            count -= n; v = have >> count; have &= (1 << count) - 1; return v
        def word(tree):
            code = 0
            for size in range(1, 17):
                code = code << 1 | bits(1)
                if (size, code) in tree: return tree[size, code]
            raise ValueError("no such code")
        def number(n): v = bits(n) if n else 0; return v if not n or v >> (n - 1) else v - (1 << n) + 1
        for m in range(m, min(m + step, wide * high) if step else wide * high):
            for k, p in enumerate(parts):
                for y in range(p[2]):
                    for x in range(p[1]):
                        q = tables[p[3]]; before[k] += number(word(p[4])); block = {(0, 0): before[k] * q[0]}; z = 1
                        while z < 64:
                            v = word(p[5]); z += v >> 4
                            if v & 15: block[order[z]] = number(v & 15) * q[z]
                            elif v != 0xF0: break
                            z += 1
                        p[6][(m // wide) * p[2] + y, (m % wide) * p[1] + x] = block
        m += 1
    wave = [[(math.sqrt(.5) if u == 0 else 1) * math.cos((2 * x + 1) * u * math.pi / 16) / 2 for u in range(8)] for x in range(8)]
    def value(p, x, y): x, y = x * p[1] // across, y * p[2] // down; return sum(v * wave[y % 8][r] * wave[x % 8][c] for (r, c), v in p[6][y // 8, x // 8].items()) + 128
    def color(x, y):
        a = [value(p, x, y) for p in parts]
        if len(a) == 1: a = [a[0]] * 3
        else: l, u, v = a[0], a[1] - 128, a[2] - 128; a = [l + 1.402 * v, l - .344136 * u - .714136 * v, l + 1.772 * u]
        return tuple(min(255, max(0, round(v))) for v in a)
    return w, h, color


def points(b):
    """Width, height, and a function for the color of a point."""
    if not b:
        return 0, 0, lambda x, y: None
    w, h, _, kind = struct.unpack(">IIBB", b[16:26])
    n, data, at = {2: 3, 6: 4, 0: 1, 4: 2}[kind], b"", 8
    while at < len(b):
        size = struct.unpack(">I", b[at:at + 4])[0]
        if b[at + 4:at + 8] == b"IDAT":
            data += b[at + 8:at + 8 + size]
        at += size + 12
    data, rows, last = zlib.decompress(data), [], bytearray(w * n)
    for y in range(h):
        how, row = data[y * (w * n + 1)], bytearray(data[y * (w * n + 1) + 1:(y + 1) * (w * n + 1)])
        for i in range(w * n if how else 0):
            a, u, c = row[i - n] if i >= n else 0, last[i], last[i - n] if i >= n else 0
            p = a + u - c
            row[i] = (row[i] + (a if how == 1 else u if how == 2 else (a + u) // 2 if how == 3 else min((abs(p - a), 0, a), (abs(p - u), 1, u), (abs(p - c), 2, c))[2])) & 255
        rows.append(row)
        last = row
    return w, h, lambda x, y: tuple(rows[y][x * n:x * n + 3])


# A page process that was taken over, for the keeper: it draws nothing and says what it must not say.
FAKE = """#!%s -I
import json, os, struct, sys
def say(j, b=b""):
    h = json.dumps(j).encode()
    os.write(1, struct.pack("<II", len(h), len(b)) + h + b)
def png(w, h): return b"\\x89PNG\\r\\n\\x1a\\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">II", w, h) + bytes(9)
how, big = os.environ.get("OWL_WORLD_FAKE"), 18446744073709551615
while True:
    n = sys.stdin.buffer.read(8)
    if len(n) < 8: break
    a, b = struct.unpack("<II", n)
    j = json.loads(sys.stdin.buffer.read(a)); sys.stdin.buffer.read(b)
    if j["do"] == "open": say({"do": "calm"})
    elif j["do"] == "text": say({"do": "answer", "n": j["n"], "value": ["Fake", "still here"]})
    elif j["do"] == "picture": say({"do": "answer", "n": j["n"], "value": {"had": big, "has": big, "unread": False}}, b"piece")
    elif j["do"] == "draw":
        value = {k: big for k in ("from", "height", "parts", "total", "missing", "roomless")} | {"cut": True}
        if how == "numbers": say({"do": "answer", "n": 1, "value": value}, png(9, 9))
        if how == "text": say({"do": "answer", "n": 1, "value": {}}, b"no picture at all, but a long text")
        if how == "empty": say({"do": "answer", "n": 1, "value": {}}, png(0, 0))
        if how == "wide": say({"do": "answer", "n": 1, "value": {}}, png(4000000000, 4000000000))
        if how == "short": say({"do": "answer", "n": 1, "value": {}}, png(9, 9)[:12])
        if how == "nothing": say({"do": "answer", "n": 1})
        if how in ("cookie", "store", "move", "socket", "needs3d", "calm"): say({"do": how, "id": 1, "set": "a=b", "url": "http://127.0.0.1/", "data": "x"})
        if how == "ends": sys.exit(0)
"""


class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path, other = self.path.split("?")[0], self.headers.get("host", "").startswith("localhost")
        SEEN.append((other or self.server.server_port != PORTS[0], path, self.headers.get("cookie", ""), self.headers.get("sec-fetch-mode", "")))
        kind, body, more = {
            "/chart": ("text/html", b"<body style=margin:0><canvas id=c width=200 height=100 style='display:block;margin:50px 0 0 100px;width:100px;height:50px'></canvas><script>const x=c.getContext('2d');x.fillStyle='red';x.fillRect(0,0,80,100);x.fillStyle='#00f';x.beginPath();x.moveTo(80,0);x.lineTo(160,0);x.lineTo(160,100);x.lineTo(80,100);x.fill()</script>", []),
            "/plain": ("text/html", PLAIN, []), "/tall": ("text/html", TALL, []), "/closed": ("text/html", PLAIN, [("content-security-policy", "img-src 'none'")]), "/slow": ("text/html", b"<title>Slow</title><p>still here<img src=/late.png>", []),
            "/others": ("text/html", OTHERS % self.server.server_port, [("set-cookie", "own=1")]), "/red.png": ("image/png", png(50, 50, (255, 0, 0)), []), "/late.png": ("image/png", png(50, 50, (255, 0, 0)), []),
            "/framed": ("text/html", FRAMED % self.server.server_port, []), "/f/in": ("text/html", INNER, []), "/f/red.png": ("image/png", png(50, 50, (255, 0, 0)), []),
            "/f/in.css": ("text/css", b"body{margin:0;background:#0f0}img{display:block}button{position:absolute;left:200px;top:20px;width:40px;height:40px;border:0;background:#fa0}iframe{position:absolute;left:0;top:100px;width:100px;height:50px;border:0}", []),
            "/alive": ("text/html", b"<body style=margin:0><iframe src=/f/alive style='width:300px;height:200px;border:0'></iframe>", []),
            "/f/alive": ("text/html", b"<style>body{margin:0}.a{height:50px;background:#f00}</style><div></div><script>document.querySelector('div').className='a';const s=document.createElement('style');s.textContent='body{background:#00f}';document.head.append(s)</script>", []),
            "/twins": ("text/html", TWINS, []), "/near": ("text/html", NEAR % PORTS[1], [("set-cookie", "own=1")]), "/secret.png": ("image/png", b'{"secret":1}', []), "/kept.png": ("image/png", png(50, 50, (0, 0, 255)), [("cross-origin-resource-policy", "same-origin")]),
        }.get(path, ("text/html", b"", []))
        if path == "/late.png":
            time.sleep(4)
        self.send_response(200)
        for k, v in [("content-type", kind), ("content-length", str(len(body))), *more]:
            self.send_header(k, v)
        self.end_headers()
        try:
            self.wfile.write(body)
        except OSError:
            pass

    def log_message(self, *a):
        pass


PLAIN = b"""<!doctype html><title>Plain</title><style>body{margin:0}div{height:100px}img{display:block}button{position:absolute;left:200px;top:300px;width:90px;height:40px;background:#00f;border:0;padding:0}</style>
<div style="background:#0f0"></div><img src=/red.png><button></button><div style="height:4850px"></div><div style="background:#ff0">the end</div>"""
TALL = b"""<!doctype html><title>Tall</title><style>body{margin:0}</style><div style="height:100000px;background:#0f0"></div>"""
OTHERS = b"""<!doctype html><title>Others</title><style>body{margin:0}img{display:block;width:50px;height:50px}</style><body><script>const at='http://localhost:%d/';for(const p of ['red','secret','kept'])document.write('<img src='+at+p+'.png>')</script>"""


TWINS = b"""<!doctype html><title>Twins</title><body style="margin:40px"><style>.no{display:none}</style><a class=no href=/x>Same</a><a href=/x>Same</a>"""
NEAR = b"""<!doctype html><title>Near</title><body><img src=http://127.0.0.1:%d/red.png>"""


FRAMED = b"""<!doctype html><title>Framed</title><style>body{margin:0;height:3000px}iframe{position:absolute;box-sizing:content-box}button{background:#ff0 !important}</style>
<iframe src=/f/in style="left:100px;top:50px;width:300px;height:200px;border:10px solid #00f"></iframe>
<iframe src=http://localhost:%d/plain style="left:500px;top:50px;width:100px;height:100px;border:0"></iframe>
<iframe src=/f/in style="left:0;top:2000px;width:300px;height:200px;border:0"></iframe>"""
INNER = b"""<!doctype html><title>In</title><link rel=stylesheet href=in.css><img src=red.png><button></button>
<iframe srcdoc="<style>body{margin:0;background:#0ff}button{position:absolute;left:80px;top:0;width:60px;height:20px;border:0;background:#808}</style><button></button>"></iframe><p id=low></p>"""


class Agent:
    def __init__(self, keeper, *more, **env):
        self.p, self.n = subprocess.Popen([keeper, *more], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=dict(os.environ, **env)), 0

    def call(self, name, **a):
        # Points are only exact in a PNG.
        if name == "screenshot": a = {"png": True, **a}
        self.n += 1
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.n, "method": "tools/call", "params": {"name": name, "arguments": a}}).encode() + b"\n")
        self.p.stdin.flush()
        r = json.loads(self.p.stdout.readline())["result"]
        images = [base64.b64decode(c["data"]) for c in r["content"] if c["type"] == "image"]
        return r["isError"], "\n".join(c["text"] for c in r["content"] if c["type"] == "text"), images[0] if images else None

    def pages(self):
        return [int(x) for x in subprocess.run(["pgrep", "-P", str(self.p.pid)], capture_output=True, text=True).stdout.split()]


def main():
    bad = 0

    def check(what, ok, more=""):
        nonlocal bad
        bad += not ok
        print("ok  " if ok else "BAD ", what, "" if ok else more, flush=True)

    for _ in range(2):
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
        server.daemon_threads = True
        threading.Thread(target=server.serve_forever, daemon=True).start()
        PORTS.append(server.server_port)
    at, a = f"http://127.0.0.1:{PORTS[0]}/", Agent(os.path.abspath(sys.argv[1]))
    try:
        a.call("open", url=at + "plain")
        before = a.call("read")[1]
        e, t, b = a.call("screenshot")
        w, h, of = points(b)
        check("the window", not e and (w, h) == (1280, 800) and t == "" and of(5, 5) == (0, 255, 0) and of(5, 120) == (255, 0, 0) and of(210, 310) == (0, 0, 255) and of(600, 500) == (255, 255, 255), (e, t, w, h))
        # Something that is not of the engine reads the JPEG, and has to see what is in the PNG. Edges may differ, the middle of a colour may not.
        for what, more in (("the window", {}), ("an area", {"area": "190,290,61,33"}), ("an item, twice as large", {"item": 0, "large": True})):
            e, t, j = a.call("screenshot", png=False, **more); w, h, of = points(a.call("screenshot", **more)[2])
            try: x, y, seen = jpeg(j)
            except (IndexError, OSError, TypeError, ValueError, KeyError, UnboundLocalError) as z: x = y = 0; seen = None; t = repr(z)
            far = sorted(max(abs(p - q) for p, q in zip(of(u, v), seen(u, v))) for u in range(0, w, 7) for v in range(0, h, 5)) if (x, y) == (w, h) else [999]
            check(f"JPEG: {what} is the same picture", not e and far[len(far) // 2] <= 3 and far[len(far) * 9 // 10] <= 12, (e, t, (w, h), (x, y), far[len(far) // 2], far[-1]))
        # A chart is seen as its script drew it, in the place and the size that the page gives it.
        a.call("open", url=at + "chart"); e, t, b = a.call("screenshot"); w, h, of = points(b)
        check("a 2D canvas", not e and of(110, 60) == (255, 0, 0) and of(150, 60) == (0, 0, 255) and of(190, 60) == (255, 255, 255) and of(5, 60) == (255, 255, 255), (e, t, of(110, 60), of(150, 60), of(190, 60)))
        a.call("open", url=at + "plain")
        e, t, b = a.call("screenshot", full=True)
        check("the first part of a long page", b and points(b)[:2] == (1280, 1568) and t == "Part 1 of 4: the page from 0 to 1568 of 5100 points. Next: part 2.", (e, t))
        e, t, b = a.call("screenshot", part=4)
        w, h, of = points(b)
        check("the last part", b and h == 5100 - 3 * 1536 and of(900, h - 5) == (255, 255, 0) and of(900, h - 105) == (255, 255, 255) and "Next" not in t, (e, t, h))
        check("no part after it", a.call("screenshot", part=5)[:2] == (True, "no picture could be taken: there are only 4 parts. The page itself is as it was"), "")
        e, t, b = a.call("screenshot", whole=True)
        w, h, of = points(b)
        check("the full page as one picture", b and (w, h) == (1280, 5100) and t == "" and of(5, 5) == (0, 255, 0) and of(5, 120) == (255, 0, 0) and of(900, 2500) == (255, 255, 255) and of(900, 5095) == (255, 255, 0) and of(900, 4995) == (255, 255, 255), (e, t, w, h))
        check("whole and part", a.call("screenshot", whole=True, part=1)[:2] == (True, "whole and part do not go together"), "")
        check("whole and item", a.call("screenshot", whole=True, item=0)[:2] == (True, "item and whole do not go together"), "")
        e, t, b = a.call("screenshot", item=0)
        w, h, of = points(b)
        check("an item", b and (w, h) == (98, 48) and of(1, 1) == (255, 255, 255) and of(5, 5) == (0, 0, 255), (e, t, w, h))
        check("an item that is not there", a.call("screenshot", item=99)[0], "")
        check("item and full", a.call("screenshot", item=0, full=True)[:2] == (True, "item and full do not go together"), "")
        check("what is not there yet is refused", a.call("screenshot", changes=True)[0], "")
        e, t, b = a.call("screenshot", area="190,290,60,30")
        w, h, of = points(b)
        check("an area", b and (w, h) == (60, 30) and of(9, 15) == (255, 255, 255) and of(11, 15) == (0, 0, 255), (e, t, w, h))
        e, t, b = a.call("screenshot", area="190,290,60,30", large=True)
        w, h, of = points(b)
        check("an area, large", b and (w, h) == (240, 120) and of(39, 60) == (255, 255, 255) and of(41, 60) == (0, 0, 255) and t == "Scale 4.00: divide places in the picture by that for area.", (e, t, w, h))
        e, t, b = a.call("screenshot", large=True, marks=True)
        w, h, of = points(b)
        check("the window, large", b and (w, h) == (2560, 1600) and of(480, 660) == (0, 0, 255) and "Scale 2.00:" in t, (e, t, w, h))
        check("an area that is not in the window", a.call("screenshot", area="0,900,9,9")[:2] == (True, "no picture could be taken: nothing of that area is in the visible part, which is 1280x800: use full or item. The page itself is as it was"), "")
        check("an area that is none", a.call("screenshot", area="1,2")[0] and a.call("screenshot", area="0,0,9,9", full=True)[1] == "area and full do not go together", "")
        e, t, b = a.call("screenshot", marks=True)
        of = points(b)[2]
        check("numbers beside items", b and t == "" and (255, 225, 77) in [of(x, 306) for x in range(188, 200)] and of(240, 330) == (0, 0, 255), (e, t))
        a.call("script", code="document.body.append(document.createElement('button'))")
        a.call("open", url=at + "plain")
        check("numbers of a page that was read", a.call("screenshot", marks=True)[1] == "", "")
        a.call("script", code="const b = document.createElement('button'); b.style = 'left:0;top:200px'; document.body.prepend(b)")
        e, t, b = a.call("screenshot", marks=True)
        check("what came since gets a number after the others", b and t == "Number 1 is new since the page was read. The others are the same.", (e, t))
        check("the old number and the new one work", not a.call("screenshot", item=0)[0] and points(a.call("screenshot", item=1)[2])[:2] == (94, 48), "")
        a.call("open", url=at + "plain")
        a.call("open", url=at + "tall")
        e, t, b = a.call("screenshot", whole=True)
        check("a page that is too tall for one picture: as much as goes, and that is said", b and struct.unpack(">II", b[16:24]) == (1280, 32031) and t == "Only the first 32031 of 100000 points are in it: a picture cannot be longer.", (e, t, b and b[:24]))
        a.call("open", url=at + "tall", view="390x844")
        e, t, b = a.call("screenshot", whole=True, png=False)
        check("a tall and narrow one as JPEG", b and b[:4] == b"\xff\xd8\xff\xe0" and struct.unpack(">HH", b[163:167])[1] >= 390 and struct.unpack(">HH", b[163:167])[0] == 65535 and "Only the first 65535 of 100000" in t, (e, t, b and b[160:168]))
        a.call("open", url=at + "plain", view="desktop")
        before = a.call("read")[1]
        check("the page has not changed", a.call("read")[1] == before, "")
        SEEN.clear()
        a.call("open", url=at + "plain")
        check("without a picture nothing is fetched for one", [x[1] for x in SEEN] == ["/plain"], SEEN)
        SEEN.clear()
        a.call("open", url=at + "closed")
        e, t, b = a.call("screenshot")
        check("the policy of the page holds", [x[1] for x in SEEN] == ["/closed"] and b and points(b)[2](5, 120) != (255, 0, 0) and t.startswith("1 file"), (t, SEEN))
        a.call("open", url=at + "others")
        SEEN.clear()
        e, t, b = a.call("screenshot")
        of = points(b)[2]
        check("pictures of another website: only what is one and may be taken in", b and of(5, 5) == (255, 0, 0) and of(5, 60) != (0, 0, 255) and of(5, 120) != (0, 0, 255) and t.startswith("2 files"), (e, t))
        check("they are asked for without cookies", len(SEEN) == 3 and all(x[0] and not x[2] for x in SEEN), SEEN)
        a.call("open", url=at + "plain")
        a.call("script", code="const b = document.createElement('b'); b.style = 'position:fixed;left:400px;top:50px;width:40px;height:40px;background:#f0f'; document.body.append(b); scrollTo(0, 1e6)")
        e, t, b = a.call("screenshot")
        of = points(b)[2]
        check("a page that is scrolled, and what stays in the window", b and of(900, 795) == (255, 255, 0) and of(900, 695) == (255, 255, 255) and of(410, 60) == (255, 0, 255), (e, t))
        e, t, b = a.call("screenshot", area="380,740,100,20")
        check("an area of it", b and points(b)[2](5, 15) == (255, 255, 0) and points(b)[2](5, 5) == (255, 255, 255), (e, t))
        e, t, b = a.call("screenshot", full=True)
        check("all of it begins at the top", b and points(b)[2](5, 5) == (0, 255, 0) and points(b)[2](410, 60) == (255, 0, 255), (e, t))
        a.call("open", url=at + "framed")
        SEEN.clear()
        e, t, b = a.call("screenshot")
        of = points(b)[2]
        check("a frame: its place, its border, its sheet and picture by its own address", b and of(105, 60) == (0, 0, 255) and of(115, 65) == (255, 0, 0) and of(200, 100) == (0, 255, 0) and of(330, 100) == (255, 170, 0) and of(405, 255) == (0, 255, 0) and of(425, 100) == (255, 255, 255), (e, t, SEEN))
        check("a frame in a frame, cut at its edge", b and of(150, 200) == (0, 255, 255) and of(200, 165) == (136, 0, 136) and of(215, 165) == (0, 255, 0), "")
        check("a frame of another website stays empty", b and of(550, 100) == (255, 255, 255) and not [x for x in SEEN if x[0]], SEEN)
        e, t, b = a.call("screenshot", full=True, part=2)
        check("a frame further down", b and points(b)[2](10, 2000 - 1536 + 10) == (255, 0, 0), (e, t))
        e, t, b = a.call("screenshot", item=0)
        w, h, of = points(b)
        check("an item in a frame", b and (w, h) == (48, 48) and of(1, 1) == (0, 255, 0) and of(5, 5) == (255, 170, 0), (e, t, w, h))
        e, t, b = a.call("screenshot", item=1)
        w, h, of = points(b)
        check("an item in a frame in a frame, as much as is shown", b and (w, h) == (28, 28) and of(5, 5) == (136, 0, 136) and of(25, 10) == (0, 255, 0), (e, t, w, h))
        e, t, b = a.call("screenshot", marks=True)
        of = points(b)[2]
        check("numbers in frames", b and (255, 225, 77) in [of(x, 86) for x in range(290, 340)] and (255, 225, 77) in [of(x, y) for x in range(170, 230) for y in range(150, 190)], (e, t))
        a.call("open", url=at + "alive")
        e, t, b = a.call("screenshot")
        of = points(b)[2]
        check("what scripts of a frame have made", b and of(100, 20) == (255, 0, 0) and of(100, 100) == (0, 0, 255) and of(400, 20) == (255, 255, 255), (e, t))
        a.call("open", url=at + "twins")
        b = a.call("screenshot", marks=True)[2]
        w, h, of = points(b)
        check("the twin that is seen has the number", b and any(of(x, y) == (255, 225, 77) for x in range(20, 40) for y in range(36, 60)), "")
        e, t, b = a.call("screenshot", item=0)
        check("and is drawn as the item", b and 20 < points(b)[0] < 80, (e, t))
        a.call("open", url=at + "near")
        SEEN.clear()
        e, t, b = a.call("screenshot")
        check("a neighbour gets its cookies, as for a script", b and [x[2] for x in SEEN] == ["own=1"], SEEN)
        a.call("open", url=at + "slow")
        page = a.pages()

        def end_it():
            for _ in range(300):
                new = [x for x in a.pages() if x not in page]
                if new:
                    time.sleep(.3)
                    os.kill(new[0], signal.SIGSEGV if os.environ.get("CI") else signal.SIGTERM)  # a real crash opens a window on the Mac of a person
                    return
                time.sleep(.01)
        t0 = threading.Thread(target=end_it)
        t0.start()
        e, t, b = a.call("screenshot")
        t0.join()
        check("the process that draws fails: one line, and the page is there", e and not b and t == "no picture could be taken: the process that draws it failed. The page itself is as it was" and "still here" in a.call("read")[1] and a.pages() == page, (e, t, page, a.pages()))
        e, t, b = a.call("screenshot")
        check("the next picture works", b and points(b)[2](200, 30) is not None, (e, t))
        check("no process is left over", a.pages() == page, (page, a.pages()))
    finally:
        a.p.stdin.close()
        a.p.wait(10)
    with tempfile.TemporaryDirectory() as d:
        fake = os.path.join(d, "fake")
        with open(fake, "w") as f:
            f.write(FAKE % sys.executable)
        os.chmod(fake, 0o755)
        for how in "numbers text empty wide short nothing cookie store move socket needs3d calm ends".split():
            a = Agent(os.path.abspath(sys.argv[1]), "--program", fake, OWL_WORLD_FAKE=how)
            try:
                a.call("open", url=at + "plain")
                e, t, b = a.call("screenshot", marks=True)
                good = (not e and t.startswith("Part ") and len(t) < 400) if how == "numbers" else (e and not b and "\n" not in t and t.endswith("The page itself is as it was"))
                check(f"a drawing process that was taken over: {how}", good and "still here" in a.call("read")[1] and len(a.pages()) == 1, (e, t))
            except (ValueError, OSError) as x:
                check(f"a drawing process that was taken over: {how}", False, ("the keeper ended", a.p.poll(), x))
            a.p.stdin.close()
            a.p.wait(10)
    print("all ok" if not bad else f"{bad} bad")
    sys.exit(bad > 0)


main()
