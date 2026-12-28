#!/usr/bin/env python3
"""sizes.py KEEPER: what a page is told of the size and place of its elements. The right numbers are those of Chrome for the same page. Also: a page that does
not ask fetches no sheet, sizes after many small changes are the same as when all is laid out once, and a page process that was taken over
learns nothing from other websites by asking for sheets.
sizes.py --chrome PROGRAM: what Chrome says of the letters on this computer. They depend on the fonts that are there: "letters" in sizes.json is from a Mac,
"letters linux" from a computer of GitHub."""
import html, http.server, json, os, re, struct, subprocess, sys, tempfile, threading, time, zlib

SEEN, PORTS, HEADS = [], [], []
CSS = {
    "/a.css": '@import "b.css"; body { margin: 0; font: 16px/20px sans-serif } .card { width: 300px; padding: 10px; border: 5px solid; height: 40px; margin: 7px 0 0 20px } .gone { display: none }',
    "/b.css": ".slide { height: 150px } .open .slide { height: 90px } .wide { width: 50% }",
    "/late.css": ".card { width: 111px }",
}
HEAD = "<!DOCTYPE html><meta charset=utf-8><link rel=stylesheet href=/a.css>"
SHOW = "<script>addEventListener('load', () => setTimeout(() => { document.body.append(Object.assign(document.createElement('pre'), { textContent: 'RESULT ' + JSON.stringify(out) })); }, 100));</script>"
MAIN = HEAD + """<style>.inner { position: relative; height: 500px } .deep { position: absolute; left: 30px; top: 40px; width: 50px; height: 60px }
</style><body><div class=card id=card></div><div id=box class=wide><div class=slide id=s1></div><div class="slide gone" id=s2></div></div><div class=inner id=inner><div class=deep id=deep></div></div>
<div id=scroll style="width:100px;height:80px;overflow:hidden"><div style="width:400px;height:700px"></div></div><div id=host></div>
<script>
const $ = (i) => document.getElementById(i), out = {}, rect = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
const o = (e) => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight, e.clientLeft, e.clientTop, e.clientWidth, e.clientHeight];
out.card = o($('card')); out.rect = rect($('card')); out.slides = [o($('s1')), o($('s2')), rect($('s2'))]; out.box = rect($('box'));
out.deep = [o($('deep')), $('deep').offsetParent?.id, rect($('deep')), $('s2').offsetParent, $('s2').getClientRects().length, $('s1').getClientRects().length];
out.scroll = [$('scroll').scrollWidth, $('scroll').scrollHeight, $('scroll').clientWidth]; out.root = [document.documentElement.clientWidth, document.documentElement.clientHeight];
$('box').className = 'open'; out.open = rect($('box')); $('s2').classList.remove('gone'); out.both = rect($('box')); $('s1').style.height = '33px'; out.style = rect($('box'));
const s2 = $('s2'); s2.remove(); out.gone = [rect($('box')), rect(s2)]; const n = document.createElement('div'); n.className = 'slide'; $('box').prepend(n); out.added = [rect($('box')), rect(n), rect($('s1'))];
n.innerHTML = '<div style="height:12px"></div><div style="height:13px"></div>'; out.inside = [rect(n.lastChild), n.lastChild.offsetTop]; $('box').append(n); out.moved = [rect(n), rect($('s1'))];
const st = document.createElement('style'); st.textContent = '.slide { height: 10px !important }'; document.head.append(st); out.sheet = rect($('box')); st.textContent = '.slide { height: 20px !important }'; out.sheet2 = rect($('box')); st.disabled = true; st.sheet.disabled = true; out.off = rect($('box'));
$('host').attachShadow({ mode: 'open' }).innerHTML = '<style>p { height: 77px; margin: 0 }</style><p id=p></p>'; out.shadow = [rect($('host')), rect($('host').shadowRoot.firstChild.nextSibling)];
out.at = [document.elementFromPoint(40, 60)?.id, document.elementFromPoint(35, 25)?.id, document.elementFromPoint(-1, 5), document.elementFromPoint(5, 5)?.tagName];
out.css = [getComputedStyle($('card')).width, getComputedStyle($('card')).height, getComputedStyle($('card')).marginLeft, getComputedStyle($('s1')).height];
document.body.id = 'x'; $('card').id = 'other'; const st2 = document.createElement('style'); st2.textContent = '#other { height: 1px } #card { height: 2px }'; document.head.append(st2); out.id = rect(document.getElementById('other')); document.getElementById('other').id = 'card'; out.id2 = rect($('card'));
{ // How far things are scrolled: where it stops, what moves with it, and what brings something into the window.
  const tall = document.createElement('div'); tall.innerHTML = '<div id=in style="height:120px;width:200px;overflow:auto;margin-top:1500px;border:3px solid"><div style="height:900px;width:500px"></div><p id=low style="margin:0;height:20px">low</p><div style="height:60px"></div></div><div style="height:1000px"></div><div id=fix style="position:fixed;left:7px;top:9px;width:5px;height:5px"></div>'; document.body.append(tall);
  const p = $('in'), low = $('low'), at = () => [scrollX, Math.round(scrollY), p.scrollLeft, Math.round(p.scrollTop), rect(p), rect(low), rect($('fix'))]; out.scrolls = [at()];
  const does = [() => scrollTo(0, 100), () => scrollBy(0, 50.5), () => scrollTo(0, -5), () => { p.scrollTop = 40; }, () => { p.scrollTop = 1e6; p.scrollLeft = 33; }, () => p.scrollBy({ left: 10, top: -100 }), () => low.scrollIntoView(), () => low.scrollIntoView(false), () => { scrollTo(0, 0); p.scrollTop = 0; low.scrollIntoView({ block: 'center' }); },
    () => { scrollTo(0, 0); p.scrollTop = 0; low.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, () => low.scrollIntoViewIfNeeded(), () => { document.documentElement.scrollTop = 77; }, () => { document.body.scrollTop = 11; }, () => $('fix').scrollIntoView(), () => { p.style.height = '2000px'; }, () => { p.style.overflow = 'visible'; }, () => { tall.lastChild.previousSibling.remove(); }];
  for (const f of does) { f(); out.scrolls.push(at()); } out.moved_at = [document.elementFromPoint(100, 100)?.id, pageYOffset === scrollY]; tall.remove(); out.scrolls.push([scrollY]); scrollTo(0, 0);
}
const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/late.css'; l.onload = () => { out.late = rect($('card')); }; document.head.append(l);
new ResizeObserver((l) => { out.watched ??= [l[0].contentRect.width, l[0].contentRect.height, l[0].borderBoxSize[0].inlineSize]; }).observe($('s1'));
</script>""" + SHOW
RIGHT = None
CALM = HEAD + "<body><div class=card>I do not ask</div><script>const out = []; new IntersectionObserver(() => {}).observe(document.body); new ResizeObserver(() => {}).observe(document.body);</script>" + SHOW
# Pictures that only their files know the size of. `/wait` answers late, so they are there in any browser then.
PICS = HEAD + """<style>img { vertical-align: top } p { margin: 0 }</style>
<p><img id=plain src=/p/40x30.png><p><img id=set src=/p/9x9.png srcset="/p/50x20.png 1x, /p/100x40.png 2x"><p><img id=wide src=/p/80x40.png style="width:100px;height:auto"><p style="width:120px"><img id=most src=/p/480x100.png style="max-width:100%%">
<p><img id=svg src=/p/a.svg><p><img id=both src=/p/70x70.png width=20 height=10><p><img id=again src=/p/40x30.png><p><img id=no src=/p/none alt=""><p id=end>end<p style="display:none"><img id=gone src=/p/11x11.png><div style="height:6000px"></div><img id=far src=/p/12x12.png>
<script>const $ = (i) => document.getElementById(i), out = {}, all = ['plain', 'set', 'wide', 'most', 'svg', 'both', 'again', 'no', 'end']; $('end').getBoundingClientRect();
const see = () => all.map((i) => { const r = $(i).getBoundingClientRect(); return [i, r.x, r.y, r.width, r.height, i === 'both' ? 0 : $(i).naturalWidth ?? 0]; });
fetch('/wait').then(() => { out.pictures = see(); const n = new Image(); n.id = 'new'; n.src = '/p/33x22.png'; $('end').before(n); $('end').offsetTop; return fetch('/wait'); }).then(() => { out.added = [$('new').offsetWidth, $('new').offsetHeight, $('end').offsetTop]; document.body.append(Object.assign(document.createElement('pre'), { textContent: 'RESULT ' + JSON.stringify(out) })); });
</script>""".replace("%%", "%")
# Frames: one with a script, one without in that, one that takes no room. Their windows are as large as they are.
AROUND = HEAD + """<style>div { margin: 0 }</style><div style="height:900px"></div><iframe id=f src=/in style="width:400px;height:200px;border:5px solid;padding:2px 6px;margin-left:30px"></iframe><iframe id=gone src=/in style="display:none"></iframe><div style="height:2000px"></div>
<script>const out = {}, $ = (i) => document.getElementById(i), f = $('f'), see = () => f.contentWindow.see();
onload = () => { const d = f.contentDocument, g = d.getElementById('g').contentDocument, r = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
out.frames = [see(), r(g.getElementById('s')), g.elementFromPoint(5, 5)?.id, g.defaultView.innerWidth, $('gone').contentWindow.see()[0]];
f.style.width = '600px'; out['frame as it grows'] = see(); d.getElementById('a').style.height = '55px'; out['changed inside'] = see();
d.getElementById('s2').textContent = '#a { padding-left: 7px }'; out['a sheet changed inside'] = see();
d.getElementById('far').scrollIntoView(); out['scrolled into view'] = [scrollY, f.contentWindow.scrollY, r(f), r(d.getElementById('far'))]; f.contentWindow.scrollTo(0, 30); out['scrolled inside'] = [f.contentWindow.scrollY, r(d.getElementById('a')), see()[6]];
f.after(f.previousElementSibling); f.remove(); out['taken out'] = [d.getElementById('a').offsetWidth]; document.body.append(f); f.onload = () => { out['put in again'] = see(); document.body.append(Object.assign(document.createElement('pre'), { textContent: 'RESULT ' + JSON.stringify(out) })); }; };
</script>"""
# Where letters are, as a Range asks for it.
LETTERS = HEAD + """<style>p, div { margin: 0; font: 16px/20px Helvetica }</style><div style="width:200px" id=a>Some words that need more than one line, and <b id=b>bold ones <i id=i>within</i> them</b> to the end.</div>
<p id=g>\u00fcber \u65e5\u672c \U0001f600 end</p><p id=n style="display:none">gone</p><p id=pre style="white-space:pre">  two\n  lines</p><p id=s style="transform:translate(10px,5px)">moved</p><ul id=u><li>one<li>two <b>three</b></ul>
<script>const out = {}, $ = (i) => document.getElementById(i), n = (r) => [r.x, r.y, r.width, r.height], R = (a, i, b, j) => { const r = document.createRange(); r.setStart(a, i); r.setEnd(b, j); return [n(r.getBoundingClientRect()), [...r.getClientRects()].map(n)]; };
onload = () => {
const a = $('a').firstChild, b = $('b').firstChild, g = $('g').firstChild;
out.letters = { word: R(a, 5, a, 10), 'over two lines': R(a, 5, a, 35), 'all of a text': R(a, 0, a, a.data.length), 'no letter': R(a, 5, a, 5), 'into another element': R(a, 40, b, 4),
  'the element': R(document.body, 0, document.body, 1), 'nothing between': R($('a'), 1, $('a'), 1), 'other letters': R(g, 1, g, 5), 'after an emoji': R(g, 8, g, g.data.length), 'the emoji': R(g, 8, g, 10),
  hidden: R($('n').firstChild, 0, $('n').firstChild, 3), 'kept spaces': R($('pre').firstChild, 0, $('pre').firstChild, 5), 'second line': R($('pre').firstChild, 8, $('pre').firstChild, 11), 'moved': R($('s').firstChild, 1, $('s').firstChild, 3), 'a list': R($('u'), 0, $('u').lastChild, 1) };
scrollTo(0, 0); $('a').style.marginTop = '100px'; out.letters['after a change'] = R(a, 5, a, 10); const l = document.createTextNode('loose'); out.letters.loose = R(l, 0, l, 2);
{ // What stands in no slot is not shown.
  const h = document.createElement('div'), other = document.createElement('div'); h.innerHTML = '<span id=in>a</span>'; document.body.append(h, other); const root = h.attachShadow({ mode: 'open' }), slot = document.createElement('slot'), see = () => $('in').offsetHeight > 0;
  root.append(slot); out.slots = [see()]; other.append(slot); out.slots.push(see()); root.append(slot); out.slots.push(see()); slot.remove(); out.slots.push(see()); root.append(slot); out.slots.push(see()); } };
</script>""" + SHOW
IN = """<!DOCTYPE html><style>body { margin: 0; font: 16px/20px sans-serif } #a { width: 10px; height: 40px } @media (max-width: 500px) { #a { width: 50vw } }</style><style id=s2></style><div id=a></div><div id=b style="width:50%;height:10vh"></div>
<iframe id=g srcdoc="<!DOCTYPE html><style>body{margin:3px}#s{width:50%;height:10px}</style><div id=s></div>" style="width:200px;height:50px;border:0"></iframe><div style="height:700px"></div><div id=far style="height:30px">far</div><div style="height:300px"></div>
<script>function see() { const $ = (i) => document.getElementById(i), a = $('a').getBoundingClientRect(), b = $('b').getBoundingClientRect(); return [innerWidth, innerHeight, a.width, a.height, b.y, b.width + ' ' + b.height, document.elementFromPoint(3, 3)?.id ?? null, getComputedStyle($('a')).width, document.documentElement.clientWidth, document.documentElement.scrollHeight]; }</script>"""
def png(w, h):
    part = lambda k, d: struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0)) + part(b"IDAT", zlib.compress((b"\0" + b"\x55" * w) * h)) + part(b"IEND", b"")
# The same changes in both pages, by a small generator of numbers. One asks after each, the other only at the end.
MANY = HEAD + """<style>.a { padding: 3px } .b > div { margin: 2px } .c { width: 60%% } .d + div { height: 9px } .e { display: flex } .f:first-child { height: 31px } .g { position: absolute; top: 3px } .h:empty { height: 5px } #i3 { height: 17px }</style><body><div id=top></div><script>
let s = %d; const r = (n) => (s = (s * 1103515245 + 12345) %% 2147483648, Math.floor(s / 65536) %% n), top_ = document.getElementById('top'), every = %d, out = [];
const all = () => [...top_.querySelectorAll('div')], one = () => { const l = all(); return l.length ? l[r(l.length)] : top_; };
const sizes = () => all().concat(top_).map((e) => { const q = e.getBoundingClientRect(); return [q.x, q.y, q.width, q.height].map((v) => Math.round(v * 8) / 8).join(); });
const kept = [];
for (let i = 0; i < 400; i++) {
  const e = one();
  switch (r(11)) {
    case 0: case 1: case 2: { const n = document.createElement('div'); n.className = 'abcdefgh'[r(8)]; if (r(2)) n.textContent = 'x'.repeat(r(9)); e.append(n); break; }
    case 3: e.className = 'abcdefgh'[r(8)] + ' ' + 'abcdefgh'[r(8)]; break;
    case 4: { const t = one(); if (!e.contains(t) && e !== top_) t.prepend(e); break; }
    case 5: if (e !== top_ && r(3) === 0) { e.remove(); if (r(2)) kept.push(e); } break;
    case 6: if (kept.length) e.append(kept.pop()); break;
    case 7: e.style.height = r(3) ? r(40) + 'px' : ''; break;
    case 8: if (e !== top_ && r(4) === 0) e.innerHTML = '<div class=a><div class=c>one</div></div>two<div class=f></div>'; break;
    case 9: if (e.lastChild?.nodeType === 3) e.lastChild.data = 'y'.repeat(r(200)); else e.append('z'); break;
    case 10: if (e !== top_) { const u = document.getElementById('i3'); if (u) u.id = ''; e.id = 'i3'; } break;
  }
  const t = one(); if (every) t.getBoundingClientRect();
}
out.push(sizes().join(' '));
</script>""" + SHOW

# A page process that was taken over, for the keeper: it asks for what is no sheet and tells what it got.
FAKE = """#!%s -I
import json, os, struct, sys
def say(j, b=b""):
    h = json.dumps(j).encode()
    os.write(1, struct.pack("<II", len(h), len(b)) + h + b)
def hear():
    n = sys.stdin.buffer.read(8)
    if len(n) < 8: sys.exit()
    a, b = struct.unpack("<II", n)
    return json.loads(sys.stdin.buffer.read(a)), sys.stdin.buffer.read(b)
got = {}
while True:
    j, b = hear()
    if j["do"] == "open":
        asks = json.loads(os.environ["OWL_WORLD_FAKE"])
        for i, a in enumerate(asks):
            say({"do": "fetch", "id": i + 1, "method": "GET", "head": [], "mode": "no-cors", "for": "style", **a})
            while True:
                k, c = hear()
                if k.get("id") == i + 1: break
            got[a["name"]] = [k.get("error"), k.get("status"), k.get("url", "").partition("//")[2].partition("/")[2], k.get("head"), k.get("type"), k.get("redirected"), len(c)] + ([k["w"], k["h"]] if "w" in k else [])
        say({"do": "calm"})
    elif j["do"] == "text": say({"do": "answer", "n": j["n"], "value": ["Fake", "RESULT " + json.dumps(got)]})
"""
CSS_OK, KINDS = "text/css; charset=utf-8", {"json": "application/json", "script": "text/javascript", "image": "image/png", "plain": "text/plain", "none": None}


# Elements with shadow trees come and go while the page is measured; their numbers are used again.
GONE = HEAD + """<body><div id=top></div><script>const out = [], top_ = document.getElementById('top'); let round = 0, wrong = 0;
const step = () => {
  for (let k = 0; k < 6; k++) {
    top_.textContent = ''; const all = [];
    for (let i = 0; i < 12; i++) {
      const h = document.createElement('div'), n = (round * 7 + k + i) % 30 + 1, more = i % 3 === 0; h.attachShadow({ mode: 'open' }).innerHTML = `<style>p { margin: 0; height: ${n}px }</style><p></p><b><slot></slot></b>`; h.append(document.createElement('i'));
      if (more) { const g = document.createElement('div'); g.attachShadow({ mode: 'open' }).innerHTML = '<div style="height:5px"></div>'; h.shadowRoot.append(g); }
      top_.append(h); all.push([h, more ? n + 5 : n]);
    }
    for (const [h, w] of all) if (h.offsetHeight !== w) wrong++;
  }
  if (++round < 20) setTimeout(step, 1); else { out.push(wrong, top_.childElementCount); done(); }
};
const done = () => document.body.append(Object.assign(document.createElement('pre'), { textContent: 'RESULT ' + JSON.stringify(out) }));
step();
</script>"""


# The transform of an element is the very first thing that the script asks.
FIRST = "<!DOCTYPE html><meta charset=utf-8><style>div { width: 40px; height: 20px } #turned { transform: rotateY(180deg) } #moved { transform: translate(10px, 50%%) } #said { transform: none }</style><div id=%s></div><script>const e = document.querySelector('div'), out = [getComputedStyle(e).transform]; out.push(e.getBoundingClientRect().width, getComputedStyle(e).transform);</script>" + SHOW

class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        SEEN.append(self.path)
        HEADS.append((self.path, self.command, self.headers.get("cookie"), self.headers.get("x-more"), self.headers.get("referer")))
        name = self.path[3:].split("?")[0]
        if self.path.startswith("/k/"):
            self.send_response(302 if name in ("away", "back") else 404 if name == "lost" else 200)
            if name in ("away", "back"):
                self.send_header("Location", f"http://{'localhost' if name == 'away' else '127.0.0.1'}:{PORTS[0]}/k/css?secret")
            elif KINDS.get(name, CSS_OK):
                self.send_header("Content-Type", KINDS.get(name, CSS_OK))
            self.send_header("X-Private", "secret")
            self.send_header("Set-Cookie", "seen=1")
            self.end_headers()
            try:
                self.wfile.write(b"a" * (int(name[3:]) * 1000000 if name.startswith("big") else 7))
            except OSError:
                pass
            return
        if self.path == "/wait": time.sleep(.4)
        if self.path.startswith("/p/"):
            n = self.path[3:].split("."); b = b"" if n[0] == "none" else b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 24" width="96"><path d="M0 0h9v9z"/></svg>' if n[1] == "svg" else png(*map(int, n[0].split("x")))
            self.send_response(200 if b else 404); self.send_header("Content-Type", "image/svg+xml" if n[-1] == "svg" else "image/png"); self.end_headers(); self.wfile.write(b); return
        p = self.path.split("?")
        q = p[1].split(",") if len(p) > 1 else []
        b = CSS[p[0]] if p[0] in CSS else MAIN if p[0] == "/main" else PICS if p[0] == "/pics" else AROUND if p[0] == "/around" else LETTERS if p[0] == "/letters" else GONE if p[0] == "/gone" else FIRST % re.sub(r"\W", "", (q or [""])[0]) if p[0] == "/first" else IN if p[0] == "/in" else "here" if p[0] == "/wait" else CALM if p[0] == "/calm" else MANY % (int(q[0]), int(q[1])) if p[0] == "/many" else None
        self.send_response(200 if b else 404)
        self.send_header("Content-Type", "text/css" if p[0] in CSS else "text/html")
        self.end_headers()
        self.wfile.write((b or "").encode())

    def log_message(self, *a):
        pass


def read(text):
    text = text.replace("\uff3b", "[")  # items have the real one
    i = text.find('RESULT {') if 'RESULT {' in text else text.find('RESULT [')
    return json.JSONDecoder().raw_decode(text[i + 7:])[0] if i >= 0 else text[:300]


if __name__ == "__main__":
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    PORTS.append(s.server_port)
    at, bad = f"http://127.0.0.1:{s.server_port}", 0
    if sys.argv[1:2] == ["--serve"]:
        print(at, flush=True)
        threading.Event().wait()
    if sys.argv[1:2] == ["--chrome"]:
        t = subprocess.run([sys.argv[2], "--headless", "--no-sandbox", "--window-size=1280,800", "--virtual-time-budget=5000", "--dump-dom", at + (sys.argv[3] if len(sys.argv) > 3 else "/letters")], capture_output=True, text=True, timeout=120).stdout
        sys.exit(print(json.dumps(read(html.unescape(t[max(t.rfind("RESULT {"), t.rfind("RESULT [")):])))))
    p = subprocess.Popen(sys.argv[1:], stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def get(path):
        p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "open", "arguments": {"url": at + path}}}).encode() + b"\n")
        p.stdin.flush()
        return read(json.loads(p.stdout.readline())["result"]["content"][0]["text"])

    def check(what, got, right):
        global bad
        if got != right:
            bad += 1
            print(f"BAD {what}: {str(got)[:400]}\n  right: {str(right)[:400]}")
        else:
            print("ok", what)

    right = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "sizes.json")))
    got = get("/main")
    for k in right:
        if k not in ("pictures", "added", "frames", "frame as it grows", "changed inside", "a sheet changed inside", "scrolled into view", "scrolled inside", "taken out", "put in again", "letters", "letters linux", "slots"): check(k, got.get(k) if isinstance(got, dict) else got, right[k])
    SEEN.clear()
    pics = get("/pics")
    for k in ("pictures", "added"): check(k, pics.get(k) if isinstance(pics, dict) else pics, right[k])
    check("only pictures that need it are asked for, and once", sorted(x for x in SEEN if x.startswith("/p/")), sorted(["/p/40x30.png", "/p/50x20.png", "/p/80x40.png", "/p/480x100.png", "/p/a.svg", "/p/none", "/p/33x22.png"]))
    got = get("/around")
    for k in ("frames", "frame as it grows", "changed inside", "a sheet changed inside", "scrolled into view", "scrolled inside", "taken out", "put in again"): check(k, got.get(k) if isinstance(got, dict) else got, right[k])
    got = get("/letters")
    for k, v in right["letters linux" if sys.platform == "linux" else "letters"].items(): check(f"letters: {k}", got["letters"].get(k) if isinstance(got, dict) else got, v)
    check("what stands in a slot, and in none", got.get("slots") if isinstance(got, dict) else got, right["slots"])
    SEEN.clear()
    get("/calm")
    check("a page that does not ask fetches no sheet", [x for x in SEEN if x.endswith(".css")], [])
    check("shadow trees that come and go", get("/gone"), [0, 12])
    # As Chrome says it.
    for k, v in (("turned", "matrix3d(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1)"), ("moved", "matrix(1, 0, 0, 1, 10, 10)"), ("said", "none"), ("not", "none")): check(f"transform asked first: {k}", get(f"/first?{k}"), [v, 40, v])
    for seed in range(1, 13):
        a, b = get(f"/many?{seed},0"), get(f"/many?{seed},1")
        check(f"many changes {seed} ({len(a[0].split()) if isinstance(a, list) else a} elements)", b, a)
    p.stdin.close()
    p.wait(10)
    far, no = f"http://localhost:{PORTS[0]}/k/", "nothing came that this page may have"
    none, sheet = [no, None, "", None, None, None, 0], lambda path, n=7, kind=CSS_OK: [None, 200, path, [["content-type", kind]], None, None, n]
    asks = {name: {"url": far + name} for name in ("css", "json", "script", "image", "plain", "none", "lost", "away")}
    asks |= {"back": {"url": at + "/k/back"}, "near none": {"url": at + "/k/none"}, "near plain": {"url": at + "/k/plain"}, "as image": {"url": far + "css", "for": "image"}, "as font": {"url": far + "css", "for": "font"}}
    asks |= {"size": {"url": far[:-2] + "p/40x30.png", "for": "size"}, "size of json": {"url": far + "json", "for": "size"}, "size of a page": {"url": far[:-2] + "main", "for": "size"}}
    asks |= {"in a frame": {"url": far + "css", "in": 1}, "more": {"url": far + "css?more", "method": "POST", "head": [["x-more", "1"]], "referrer": at + "/secret"}}
    asks |= {f"big {i}": {"url": far + "big7?" + str(i)} for i in range(3)} | {"too big": {"url": far + "big11"}}
    right = {"size": [None, None, "", None, None, None, 0, 40, 30], "size of json": none, "size of a page": none, "css": sheet("k/css"), "back": sheet("k/css?secret"), "near none": sheet("k/none", 7, ""), "more": sheet("k/css?more"), "away": sheet("k/away"), "big 0": sheet("k/big7?0", 7000000), "big 1": sheet("k/big7?1", 7000000)}
    with tempfile.TemporaryDirectory() as d:
        fake = os.path.join(d, "fake")
        with open(fake, "w") as f:
            f.write(FAKE % sys.executable)
        os.chmod(fake, 0o755)
        HEADS.clear()
        p = subprocess.Popen([os.path.abspath(sys.argv[1]), "--program", fake, *sys.argv[2:]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=dict(os.environ, OWL_WORLD_FAKE=json.dumps([{"name": k, **v} for k, v in asks.items()])))
        got = get("/calm")
        for k in asks:
            v = got.get(k) if isinstance(got, dict) else got
            if k in ("as image", "as font"):  # told as any other request that a script may not make
                check(f"taken over: {k}", (v[3] or None, v[6]), (None, 0))
            else:
                check(f"taken over: {k}", v, right.get(k, none))
        check("what goes out for them", [x[1:4] for x in HEADS if x[0].startswith("/k/css?more")], [("GET", None, None)])
        p.stdin.close()
        p.wait(10)
    print("BAD" if bad else "all good", bad)
    sys.exit(bad > 0)
