#!/usr/bin/env python3
"""pdf.py KEEPER [FOLDER]: saves pages of its own as PDF through the tool `screenshot` and reads the files: objects, sheets, text, pictures.
FOLDER: the files stay there."""
import http.server, json, os, re, struct, subprocess, sys, tempfile, threading, zlib


def png(w, h, color):
    part = lambda t, b: struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b))
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress((b"\0" + bytes(color) * w) * h)) + part(b"IEND", b"")


LINES = "".join(f"<p>Line {i} of a long page</p>" for i in range(1, 121))
PAGES = {
    "/three": "<title>Three</title><style>section{break-after:page}section:last-child{break-after:auto}@media print{.no{display:none}}@media screen{.yes{display:none}}</style>"
              "<section><h1>Sheet 1 of 3</h1><p>Order A7</p></section><section><h1>Sheet 2 of 3</h1><p class=no>only seen</p><p class=yes>only printed</p></section><section><h1>Sheet 3 of 3</h1></section>",
    "/long": "<title>Long</title><style>p{margin:0;font:16px/24px sans-serif}</style>" + LINES,
    "/rich": "<title>Rich</title><style>body{margin:20px;background:#eef}div{width:200px;height:60px;margin:10px}</style><h1>Boxes &amp; pictures: ﬁne, Ωmega, 日本</h1><img src=/red.png width=50 height=50>"
             "<div style='background:linear-gradient(90deg,#f00,#00f)'>gradient</div><div style='background:#fff;box-shadow:0 4px 12px #0008;border-radius:12px'>shadow</div><div style='opacity:.5;background:#0a0'>half</div>"
             "<div style='mix-blend-mode:multiply;background:#ff0'>blend</div><div style='filter:blur(2px)'>blurred</div><div style='transform:rotate(5deg);border:2px dashed #333'>turned</div><p style='margin:0;width:100px;height:20px;border-bottom:2px solid #123456'></p>",
    "/wide": "<title>Wide</title><body style='margin:0'><div style='width:1200px;height:40px;background:#0a0'>wide</div>",
    # One line is left on the first sheet for what follows; `held` and `last` want to stay with their neighbour.
    "/held": "<title>Held</title><style>@page{margin:0}body{margin:0;font:20px/40px sans-serif}.held{break-after:avoid}.last{break-before:avoid}</style>" + "".join(f"<div>row {i}</div>" for i in range(27)) + "<div class=held>Heading</div><div>under it</div>",
    "/tail": "<title>Tail</title><style>body{margin:0;font:20px/40px sans-serif}.last{break-before:avoid}</style>" + "".join(f"<div>row {i}</div>" for i in range(27)) + "<div>before</div><div class=last>Tailend</div>",
    "/lines": "<title>Lines</title><style>body{margin:0;font:20px/40px sans-serif}</style>" + "".join(f"<div>row {i}</div>" for i in range(27)) + "<div>first<br>second<br>third<br>fourth</div>",
    "/order": "<title>Order</title><style>i{display:inline-block;width:30px}</style><p><i>1st</i>second <i>3rd</i> fourth</p>",
    "/empty": "<title>Empty</title>",
}


class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body, kind = (png(50, 50, (255, 0, 0)), "image/png") if self.path == "/red.png" else (("<!doctype html><meta charset=utf-8>" + PAGES.get(self.path, "")).encode(), "text/html")
        self.send_response(200)
        for k, v in (("content-type", kind), ("content-length", str(len(body)))): self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a): pass


class Pdf:
    """Reads a file as strictly as is needed to see that others can read it, too."""

    def __init__(self, b):
        self.b, self.all, self.wrong = b, {}, []
        at = int(re.search(rb"startxref\n(\d+)\n%%EOF\n$", b)[1])
        rows = re.match(rb"xref\n0 (\d+)\n((?:\d{10} \d{5} [nf] \n)*)trailer", b[at:])
        rows = rows[2].split(b"\n")[1:-1]
        for n, row in enumerate(rows, 1):
            start = int(row[:10]); head = b"%d 0 obj\n" % n
            if not b[start:].startswith(head): self.wrong.append(n); continue
            end = b.index(b"\nendobj", start); d = b[start + len(head):end]
            s = re.match(rb"(<<.*?>>)\nstream\n", d, re.S)
            if s and re.search(rb"/Length (\d+)", s[1]):
                size = int(re.search(rb"/Length (\d+)", s[1])[1]); data = b[start + len(head) + s.end():][:size]
                if not b[start + len(head) + s.end() + size:].startswith(b"\nendstream\nendobj\n"): self.wrong.append(n)
                self.all[n] = (s[1], zlib.decompress(data) if b"/FlateDecode" in s[1] else data)
            else: self.all[n] = (d, None)
        pages = re.search(rb"/Kids\[(.*?)\]", self.all[2][0])[1]
        self.sheets = [int(x) for x in re.findall(rb"(\d+) 0 R", pages)]
        self.fonts = []
        for n in re.findall(rb"/F\d+ (\d+) 0 R", self.all[3][0]):
            text = self.all[int(re.search(rb"/ToUnicode (\d+)", self.all[int(n)][0])[1])][1]
            self.fonts.append({int(a, 16): bytes.fromhex(t.decode()).decode("utf-16-be") for a, t in re.findall(rb"<(\w\w)><(\w{4,})>", text)})
        for n, (d, _) in self.all.items():
            for x in re.findall(rb"(\d+) 0 R", d):
                if int(x) not in self.all: self.wrong.append((n, int(x)))

    def text(self, i): return self.said(self.ink(i)).replace("| ", " ")

    def said(self, ink):
        out, font = [], 0
        for f, h, end, x in re.findall(rb"/F(\d+) 1 Tf|<(\w+)>|(ET)|/X(\d+) Do", ink):
            if x: out.append(self.said(self.all[int(x)][1]) if b"/Subtype/Form" in self.all[int(x)][0] else "")
            elif f: font = int(f)
            elif end: out.append("|")
            else: out += [self.fonts[font].get(b, "") for b in bytes.fromhex(h.decode())]
        return "".join(out)

    def ink(self, i): return self.all[int(re.search(rb"/Contents (\d+)", self.all[self.sheets[i]][0])[1])][1]


def main():
    bad = 0

    def check(what, ok, more=""):
        nonlocal bad
        bad += not ok
        print("ok  " if ok else "BAD ", what, "" if ok else more, flush=True)

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    at, d = f"http://127.0.0.1:{server.server_port}", sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix="owl-pdf-")
    os.makedirs(d, exist_ok=True)
    p, n = subprocess.Popen([os.path.abspath(sys.argv[1]), "--files", d], stdin=subprocess.PIPE, stdout=subprocess.PIPE), 0

    def call(name, **a):
        nonlocal n
        n += 1
        p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": n, "method": "tools/call", "params": {"name": name, "arguments": a}}).encode() + b"\n"); p.stdin.flush()
        r = json.loads(p.stdout.readline())["result"]
        return r["isError"], "\n".join(c.get("text", "") for c in r["content"])

    def file(page, **a):
        call("open", url=at + page)
        e, t = call("screenshot", save=page[1:] + ".pdf", replace=True, **a)
        try: return t, Pdf(open(f"{d}/{page[1:]}.pdf", "rb").read())
        except Exception as x: check(f"{page}: a file that can be read", False, (e, t, repr(x))); return t, None

    t, f = file("/three")
    if f:
        check("three: what is said", t.startswith("Saved the PDF, 3 sheets, "), t)
        check("three: every object is where the table says", not f.wrong, f.wrong)
        check("three: the text of each sheet", len(f.sheets) == 3 and all(f"Sheet {i + 1} of 3" in f.text(i).replace("|", "") for i in range(3)) and "Order A7" in f.text(0).replace("|", ""), [f.text(i) for i in range(len(f.sheets))])
        check("three: no word on two sheets", all("".join(f.text(i) for i in range(3)).count(w) == 1 for w in ("Order A7", "only printed")), [f.text(i) for i in range(3)])
        check("three: the rules for print", "only printed" in f.text(1).replace("|", "") and "only seen" not in f.text(1).replace("|", ""), f.text(1))
        check("three: A4", b"/MediaBox[0 0 595.28 841.89 ]" in f.all[f.sheets[0]][0], f.all[f.sheets[0]][0])
    t, f = file("/three", paper="Letter")
    if f: check("Letter", b"/MediaBox[0 0 612 792 ]" in f.all[f.sheets[0]][0] and len(f.sheets) == 3, t)
    t, f = file("/long")
    if f:
        seen = [re.findall(r"Line (\d+) of a long page", f.text(i).replace("|", "")) for i in range(len(f.sheets))]
        check("long: every line once, none on two sheets", sum(seen, []) == [str(i) for i in range(1, 121)] and len(f.sheets) == 3, seen)
        check("long: letters are there once", len(f.b) < 40000, len(f.b))
    t, f = file("/rich")
    if f:
        check("rich: every object is where the table says", not f.wrong and len(f.sheets) == 1, (f.wrong, len(f.sheets)))
        words = f.text(0).replace("|", "")
        check("rich: letters of other scripts, and joined ones", "ﬁne" in words or "fine" in words, words); check("rich: Greek", "Ωmega" in words, words)
        check("rich: text in boxes and in a turned one", all(w in words for w in ("gradient", "shadow", "half", "blend", "turned")), words)
        heads = [h for h, s in f.all.values() if s is not None]
        check("rich: a picture, a gradient, a shadow and a blur", sum(b"/Subtype/Image" in h and b"/DeviceRGB" in h for h in heads) >= 4 and any(b"/SMask" in h for h in heads), [h for h in heads if b"Image" in h])
        check("rich: a line under a box is one box, with no thin lines round it", re.search(rb"0\.071 0\.204 0\.337 rg\n\S+ \S+ 400 8 re\nf\n", f.ink(0)), re.findall(rb"0\.071 0\.204 0\.337 rg\n[^f]*f", f.ink(0)))
        check("rich: what is half seen, and a blend", any(b"/Subtype/Form" in h for h in heads) and b"/BM/Multiply" in f.all[3][0], f.all[3][0][-300:]); check("rich: nothing is missing", "could not" not in t and "missing" not in t, t)
    t, f = file("/wide")
    if f: check("a wide page is made smaller", re.match(rb"([\d.]+) 0 0 -", f.ink(0)) and float(re.match(rb"([\d.]+)", f.ink(0))[1]) < 0.13, f.ink(0)[:80])
    for name, moved in (("held", "Heading"), ("tail", "before"), ("lines", "first")):
        t, f = file("/" + name)
        if f: a, z = (f.text(i).replace("|", "") for i in (0, 1)); check(f"{name}: what belongs together goes to the next sheet", len(f.sheets) == 2 and moved not in a and moved in z and "row 26" in a, (len(f.sheets), a[-40:], z))
    t, f = file("/order")
    if f: words = f.text(0).replace("|", ""); check("order: boxes in a line are read where they stand", [words.find(w) for w in ("1st", "second", "3rd", "fourth")] == sorted(words.find(w) for w in ("1st", "second", "3rd", "fourth")) and "3rd" in words, words)
    t, f = file("/empty")
    if f: check("an empty page is one sheet", len(f.sheets) == 1, t)
    for a, say in (({"item": 0}, "a PDF is always"), ({"part": 1}, "a PDF is always"), ({"marks": True}, "a PDF is always"), ({"paper": "A0"}, "paper: A4 or Letter")):
        e, t = call("screenshot", save="no.pdf", **a); check(f"refused: {a}", e and t.startswith(say), t)
    e, t = call("screenshot", paper="A4"); check("refused: paper without a PDF", e and "ends in .pdf" in t, t)
    p.stdin.close(); p.wait(10)
    print("bad:", bad)
    sys.exit(bad > 0)


main()
