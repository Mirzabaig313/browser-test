#!/usr/bin/env python3
"""hand.py KEEPER: what a page hears when the agent clicks, hovers, drags and turns the wheel. The right lines in `hand.json` are those of Chrome for the
same page and the same moves of a real mouse. Also: nothing is clicked when something else lies over the item, and places count in the last picture."""
import http.server, json, os, struct, subprocess, sys, threading, time

# Writes down each event with all that it says.
LISTEN = r"""for (const t of 'pointerover pointerenter pointerdown pointermove pointerup pointercancel pointerout pointerleave gotpointercapture lostpointercapture mouseover mouseenter mousedown mousemove mouseup mouseout mouseleave click auxclick dblclick contextmenu keydown keyup focus focusin blur focusout input change wheel scroll scrollend'.split(' '))
  addEventListener(t, (e) => {
    let s = t + ' ' + name(e.target) + ' ' + FLAGS(e);
    if (e instanceof MouseEvent) s += ' ' + [e.clientX, e.clientY, e.pageX, e.pageY, Math.round(e.offsetX), Math.round(e.offsetY), e.button, e.buttons, e.detail, name(e.relatedTarget), e.movementX, e.movementY].join(' ');
    if (e instanceof PointerEvent) s += ' ' + [e.pointerId, e.pointerType, e.isPrimary, e.pressure, e.width].join(' ');
    if (e instanceof WheelEvent) s += ' ' + [e.deltaX, e.deltaY, e.deltaMode].join(' ');
    if (t.startsWith('scroll')) s += ' ' + [Math.round(scrollY), $('box').scrollTop].join(' ');
    if (e instanceof KeyboardEvent) s += ' ' + [e.key, e.code, e.location, e.keyCode, e.repeat].join(' ');
    for (const k of ['ctrlKey', 'shiftKey', 'altKey', 'metaKey']) if (e[k]) s += ' ' + k;
    lines.push(s);
  }, { capture: true, passive: false });
"""
PAGE = """<!DOCTYPE html><meta charset=utf-8><title>Hand</title><style>body{margin:0;height:3000px;font:16px/20px sans-serif}body>*{position:absolute;box-sizing:border-box}button{padding:0;border:2px solid}</style>
<button id=b style="left:20px;top:30px;width:120px;height:40px"><span id=s style="display:block;height:36px">Press</span></button>
<div id=out style="left:200px;top:20px;width:200px;height:100px"><div id=in style="width:100px;height:50px;margin:10px"><a id=a href="#here" style="display:block;height:50px">Here</a></div></div>
<button id=off disabled style="left:20px;top:100px;width:120px;height:40px">Off</button>
<label id=l style="left:20px;top:160px;width:120px;height:20px"><input id=c type=checkbox style="margin:0">Yes</label>
<div id=box style="left:450px;top:20px;width:200px;height:100px;overflow:auto"><div style="height:400px"></div><button id=deep style="width:80px;height:30px">Deep</button><div style="height:300px"></div></div>
<div id=pad style="left:700px;top:20px;width:300px;height:200px;border:5px solid"></div>
<input id=f style="left:20px;top:200px;width:120px;height:30px">
<div id=stop role=button style="left:20px;top:250px;width:100px;height:30px">No mouse</div>
<button id=far style="left:20px;top:2000px;width:120px;height:40px">Far</button>
<script>
const lines = [], $ = (i) => document.getElementById(i), name = (e) => e === null || e === undefined ? '-' : e === document ? 'document' : e === window ? 'window' : e.id || e.localName;
const FLAGS = (e) => (e.bubbles ? 'b' : '') + (e.cancelable ? 'c' : '') + (e.composed ? 'o' : '') + (e.isTrusted ? 't' : '');
@LISTEN@$('pad').addEventListener('pointerdown', (e) => { $('pad').setPointerCapture(e.pointerId); lines.push('caught ' + $('pad').hasPointerCapture(e.pointerId)); });
$('stop').addEventListener('pointerdown', (e) => e.preventDefault());
$('pad').addEventListener('wheel', (e) => { if (e.deltaY < 0) e.preventDefault(); });
</script>""".replace("@LISTEN@", LISTEN)
# A page with a frame of the same website, and one frame in that. Events of all three go into one list, with the frame in front.
FRAMED = """<!DOCTYPE html><meta charset=utf-8><title>Framed</title><style>body{margin:0;height:2500px;font:16px/20px sans-serif}body>*{position:absolute;box-sizing:border-box}</style>
<button id=o style="left:10px;top:10px;width:80px;height:30px">Out</button><iframe id=i src=/inner style="left:150px;top:60px;width:500px;height:400px;border:3px solid;padding:4px"></iframe>
<script>const lines = [], find = (d, i) => { const e = d.getElementById(i); if (e) return e; for (const f of d.querySelectorAll('iframe')) { const e = find(f.contentDocument, i); if (e) return e; } }, $ = (i) => find(document, i);
const name = (e) => e === null || e === undefined ? '-' : e.nodeType === 9 ? 'document' : e.window === e ? 'window' : e.id || e.localName, FLAGS = (e) => (e.bubbles ? 'b' : '') + (e.cancelable ? 'c' : '') + (e.composed ? 'o' : '') + (e.isTrusted ? 't' : '');
@LISTEN@</script>""".replace("@LISTEN@", LISTEN)
INNER = """<!DOCTYPE html><meta charset=utf-8><style>body{margin:0;height:1500px;font:16px/20px sans-serif}body>*{position:absolute;box-sizing:border-box}</style>
<button id=n style="left:20px;top:20px;width:100px;height:40px">In</button><input id=w style="left:20px;top:80px;width:100px;height:30px"><div id=pd style="left:200px;top:20px;width:150px;height:100px;background:#ddd"></div>
<iframe id=j src=/deep style="left:20px;top:150px;width:300px;height:200px;border:0"></iframe><button id=low style="left:20px;top:1200px;width:100px;height:40px">Low</button>
<script>const lines = { push(s) { parent.eval('lines').push('i: ' + s); } }, { name, FLAGS } = parent.eval('({ name, FLAGS })'), $ = (i) => i === 'box' ? { scrollTop: 0 } : document.getElementById(i);
@LISTEN@</script>""".replace("@LISTEN@", LISTEN)
DEEP = """<!DOCTYPE html><meta charset=utf-8><style>body{margin:0;height:900px;font:16px/20px sans-serif}body>*{position:absolute;box-sizing:border-box}</style><button id=x style="left:10px;top:10px;width:100px;height:40px">Deep</button><button id=y style="left:10px;top:700px;width:100px;height:40px">Deeper</button>
<script>const lines = { push(s) { top.eval('lines').push('j: ' + s); } }, { name, FLAGS } = top.eval('({ name, FLAGS })'), $ = (i) => i === 'box' ? { scrollTop: 0 } : document.getElementById(i);
@LISTEN@</script>""".replace("@LISTEN@", LISTEN)
# What the agent does, and the same for a real mouse: `at` moves there, + presses, - lets go, `w` turns the wheel, `show` brings an element into the window.
DOES = [
    ("a button", ("click", "b"), ["show b", "at b", "+", "-"]),
    ("a link in other boxes", ("click", "a"), ["show a", "at a", "+", "-"]),
    ("a field", ("click", "f"), ["show f", "at f", "+", "-"]),
    ("a box to tick", ("click", "c"), ["show c", "at c", "+", "-"]),
    ("the page has kept pointerdown for itself", ("click", "stop"), ["show stop", "at stop", "+", "-"]),
    ("one far down in a box", ("click", "deep"), ["show deep", "at deep", "+", "-"]),
    ("one far down", ("click", "far"), ["show far", "at far", "+", "-"]),
    ("the wheel over the page", ("mouse", dict(x=900, y=500, wheel=-3000)), ["at 900 500", "w -3000"]),
    ("the wheel over a box", ("mouse", dict(x=500, y=60, wheel=100)), ["at 500 60", "w 100"]),
    ("only to a place", ("mouse", dict(x=60, y=120)), ["at 60 120"]),
    ("a drag with the pointer caught", ("mouse", dict(x=800, y=100, dx=60, dy=-30, drag=True)), ["at 800 100", "+", "at 820 90", "at 840 80", "at 860 70", "-"]),
    ("a drag out of it", ("mouse", dict(x=960, y=100, dx=80, dy=0, drag=True)), ["at 960 100", "+", "at 980 100", "at 1000 100", "at 1020 100", "at 1040 100", "-"]),
    ("a wheel that the page keeps", ("mouse", dict(x=800, y=100, wheel=-50)), ["at 800 100", "w -50"]),
    ("a click at a place", ("mouse", dict(x=250, y=40, click=True)), ["at 250 40", "+", "-"]),
    ("a button that is off", ("mouse", dict(x=60, y=120, click=True)), ["at 60 120", "+", "-"]),
    ("a double click", ("click", dict(item="b", double=True)), ["show b", "at b", "+", "-", "2+", "2-"]),
    ("a double click on what is kept", ("click", dict(item="stop", double=True)), ["show stop", "at stop", "+", "-", "2+", "2-"]),
    ("a double click at a place", ("mouse", dict(x=250, y=40, double=True)), ["at 250 40", "+", "-", "2+", "2-"]),
    ("the right button", ("click", dict(item="b", button="right")), ["show b", "at b", "r+", "r-"]),
    ("the right button on a link", ("click", dict(item="a", button="right")), ["show a", "at a", "r+", "r-"]),
    ("the right button on a field", ("click", dict(item="f", button="right")), ["show f", "at f", "r+", "r-"]),
    ("the right button where it is off", ("mouse", dict(x=60, y=120, click=True, button="right")), ["at 60 120", "r+", "r-"]),
    ("the middle button", ("click", dict(item="b", button="middle")), ["show b", "at b", "m+", "m-"]),
    ("a drag with the right button", ("mouse", dict(x=800, y=100, dx=40, dy=0, drag=True, button="right")), ["at 800 100", "r+", "at 820 100", "at 840 100", "r-"]),
    ("with Shift", ("click", dict(item="b", keys="Shift")), ["show b", "k+ Shift", "at b", "+", "-", "k- Shift"]),
    ("with Meta and Alt", ("click", dict(item="b", keys="Alt Meta")), ["show b", "k+ Alt", "k+ Meta", "at b", "+", "-", "k- Meta", "k- Alt"]),
    ("the wheel with Shift", ("mouse", dict(x=500, y=60, wheel=20, keys="Shift")), ["k+ Shift", "at 500 60", "w 20", "k- Shift"]),
    ("a drag with Shift", ("mouse", dict(x=960, y=100, dx=80, dy=0, drag=True, keys="Shift")), ["k+ Shift", "at 960 100", "+", "at 980 100", "at 1000 100", "at 1020 100", "at 1040 100", "-", "k- Shift"]),
    ("nothing is there", ("mouse", dict(x=1200, y=700, click=True)), ["at 1200 700", "+", "-"]),
]
OVER = """<!DOCTYPE html><title>Over</title><style>body{margin:0;height:3000px}*{position:absolute}</style><button style="left:20px;top:30px;width:120px;height:40px" onclick="document.title='clicked'">Buy</button>
<div id=veil style="left:0;top:0;width:900px;height:700px;background:#fff8">We use cookies</div><button style="left:950px;top:30px;width:90px;height:40px" onclick="veil.remove()">Close</button>
<button style="left:20px;top:2500px;width:120px;height:40px" onclick="document.title='far '+scrollY">Far</button><div style="left:1000px;top:200px;width:100px;height:100px" onclick="document.title='place '+event.clientX+' '+event.clientY"></div>"""

# A telephone, where the agent's click is a finger. `t` puts it down, `u` lifts it.
PHONE = """<!DOCTYPE html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Phone</title><style>body{margin:0;height:3000px;font:16px/20px sans-serif}body>*{position:absolute;box-sizing:border-box}</style>
<button id=b style="left:20px;top:30px;width:120px;height:40px"><span id=s style="display:block;height:30px">Press</span></button><input id=f style="left:20px;top:100px;width:120px;height:30px">
<div id=stop role=button style="left:200px;top:30px;width:120px;height:40px">Own</div><div id=pd role=button style="left:200px;top:100px;width:120px;height:40px">Kept</div><button id=low style="left:20px;top:2000px;width:120px;height:40px">Low</button>
<script>const lines = [], $ = (i) => i === 'box' ? { scrollTop: 0 } : document.getElementById(i), name = (e) => e === null || e === undefined ? '-' : e === document ? 'document' : e === window ? 'window' : e.id || e.localName;
const FLAGS = (e) => (e.bubbles ? 'b' : '') + (e.cancelable ? 'c' : '') + (e.composed ? 'o' : '') + (e.isTrusted ? 't' : '');
@LISTEN@
for (const t of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) addEventListener(t, (e) => { const p = (l) => [...l].map((x) => [x.identifier, name(x.target), x.clientX, x.clientY, x.pageX, x.pageY].join('/')).join('+'); lines.push([t, name(e.target), FLAGS(e), p(e.touches), p(e.targetTouches), p(e.changedTouches)].join(' ')); }, { capture: true, passive: false });
$('stop').addEventListener('touchstart', (e) => e.preventDefault()); $('pd').addEventListener('pointerdown', (e) => e.preventDefault());
</script>""".replace("@LISTEN@", LISTEN)
TAPS = [
    ("a tap", ("click", "b"), ["show b", "t b", "u"]),
    ("a tap on a field", ("click", "f"), ["show f", "t f", "u"]),
    ("a tap whose touch the page keeps", ("click", "stop"), ["show stop", "t stop", "u"]),
    ("a tap whose pointer the page keeps", ("click", "pd"), ["show pd", "t pd", "u"]),
    ("a tap far down", ("click", "low"), ["show low", "t low", "u"]),
]

# The same in the page with frames.
INSIDE = [
    ("outside first", ("mouse", dict(x=50, y=25)), ["at 50 25"]),
    ("a button in a frame", ("click", "n"), ["show n", "at n", "+", "-"]),
    ("a field in a frame", ("click", "w"), ["show w", "at w", "+", "-"]),
    ("a button two frames down", ("click", "x"), ["show x", "at x", "+", "-"]),
    ("out again", ("mouse", dict(x=50, y=25)), ["at 50 25"]),
    ("two frames down at once", ("mouse", dict(x=200, y=250)), ["at 200 250"]),
    ("back into the one around it", ("mouse", dict(x=400, y=120)), ["at 400 120"]),
    ("a drag out of the frame", ("mouse", dict(x=400, y=120, dx=-360, dy=0, drag=True)), ["at 400 120", "+", *[f"at {400 - 20 * n} 120" for n in range(1, 19)], "-"]),
    ("the wheel in a frame", ("mouse", dict(x=600, y=300, wheel=100)), ["at 600 300", "w 100"]),
    ("one far down in a frame", ("click", "low"), ["show low", "at low", "+", "-"]),
    ("one far down, two frames down", ("click", "y"), ["show y", "at y", "+", "-"]),
    ("the page around it again", ("click", "o"), ["show o", "at o", "+", "-"]),
]

# Only its file says how large the picture is, and the page hears that late: the picture that the agent has seen is laid out otherwise than the page.
KEYS = """<!DOCTYPE html><title>Keys</title><a href="/beside">Beside</a><button onclick="document.title = [event.ctrlKey, event.metaKey]">Pick</button><button id=gone onclick="this.remove(); document.title = 'once'" ondblclick="document.title = 'twice'">Gone</button><button oncontextmenu="event.preventDefault(); document.title = 'menu'">Menu</button><button onclick="document.title = 'under'" style="position:absolute;left:0;top:100px;width:99px;height:40px">Under</button><button onclick="this.remove()" style="position:absolute;left:0;top:100px;width:99px;height:40px">Over</button>"""
LATE = """<!DOCTYPE html><title>Late</title><style>body{margin:0}button{display:block;width:200px;height:40px}img{display:block}</style><button onclick="document.title='top'">Top</button><img src=/tall.svg><button id=a onclick="document.title='a'">A</button><button id=b onclick="document.title='b'">B</button>"""
ASKED = []


class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = (LATE if self.path == "/late" else KEYS if self.path == "/keys" else PHONE if self.path == "/phone" else FRAMED if self.path == "/framed" else INNER if self.path == "/inner" else DEEP if self.path == "/deep" else "beside" if self.path == "/beside" else OVER if self.path == "/over" else '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="300"/>' if self.path == "/tall.svg" else PAGE).encode()
        if self.path == "/tall.svg":
            ASKED.append(1)
            if len(ASKED) > 1: time.sleep(1)
        self.send_response(200)
        self.send_header("content-type", "image/svg+xml" if self.path == "/tall.svg" else "text/html")
        self.send_header("cache-control", "no-store")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


def main():
    bad = 0

    def check(what, ok, more=""):
        nonlocal bad
        bad += not ok
        print("ok  " if ok else "BAD ", what, "" if ok else more, flush=True)

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    at = f"http://127.0.0.1:{server.server_port}/"
    p = subprocess.Popen([os.path.abspath(sys.argv[1])], stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def call(name, **a):
        p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": a}}).encode() + b"\n")
        p.stdin.flush()
        r = json.loads(p.stdout.readline())["result"]
        return r["isError"], "\n".join(c["text"] for c in r["content"] if c["type"] == "text")

    title = lambda: call("script", code="return document.title")[1]
    try:
        right = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "hand.json")))
        text = call("open", url=at)[1]
        order = ["b", "a", "off", "c", "deep", "f", "stop", "far"]
        call("script", code="lines.length = 0")
        def compare(all, order):
            for what, (tool, to), _ in all:
                e, t = call(tool, **({"item": order.index(to)} if isinstance(to, str) else dict(to, item=order.index(to["item"])) if "item" in to else to))
                got = json.loads(call("script", code="return JSON.stringify(lines.splice(0))")[1] or "[]") if not e else [t]
                # Chrome sends these two kinds only when somebody listens for them near the element.
                got = [x for x in got if not x.split(": ")[-1].startswith(("pointerenter", "pointerleave", "mouseenter", "mouseleave"))]
                want = [x for x in right[what] if not x.split(": ")[-1].startswith(("pointerenter", "pointerleave", "mouseenter", "mouseleave"))]
                wrong = next((i for i in range(max(len(got), len(want))) if got[i:i + 1] != want[i:i + 1]), None)
                check(what, wrong is None, f"line {wrong}:\n     here   {got[wrong:wrong + 1]}\n     Chrome {want[wrong:wrong + 1]}" if wrong is not None else "")
        compare(DOES, order)
        call("open", url=at + "framed")
        call("script", code="lines.length = 0")
        compare(INSIDE, ["o", "n", "w", "x", "y", "low"])
        call("open", url=at + "phone", view="phone")
        call("script", code="lines.length = 0")
        compare(TAPS, ["b", "f", "stop", "pd", "low"])
        call("open", url=at + "over", view="desktop")
        e, t = call("click", item=0)
        check("something lies over it", e and '"We use cookies"' in t and "item 0" in t and call("script", code="return document.title")[1] == "Over", (e, t))
        check("after that is closed", not call("click", item=1)[0] and not call("click", item=0)[0] and call("script", code="return document.title")[1] == "clicked", "")
        call("click", item=2)
        check("far down", call("script", code="return document.title")[1] == "far 2120", call("script", code="return document.title + scrollY"))
        call("script", code="scrollTo(0, 0)")
        call("screenshot", area="950,150,200,200", large=True)
        call("mouse", x=400, y=400, click=True)
        check("a place in a picture of an area, at four times the size", call("script", code="return document.title")[1] == "place 1050 250", call("script", code="return document.title"))
        call("screenshot", full=True)
        call("mouse", x=1040, y=260, click=True)
        check("a place in a picture of the page", call("script", code="return document.title")[1] == "place 1040 260", call("script", code="return document.title"))
        e, t = call("mouse", x=5000, y=5)
        check("a place that is not in the window", e and "1280x800" in t, (e, t))
        call("open", url=at + "keys")
        call("click", item=1, keys="Control")
        check("with Control", title() == "true,false", title())
        e, t = call("click", item=2, double=True)
        check("a double click whose first click takes it away", e and "second was not done" in t and title() == "once", (e, t, title()))
        call("open", url=at + "keys")
        e, t = call("mouse", x=50, y=120, double=True)
        check("also at a place", e and "second was not done" in t and title() == "Keys", (e, t, title()))
        call("read")
        call("click", item=3, button="right")
        check("the page's own menu", title() == "menu", title())
        for how in (dict(keys="Meta"), dict(keys="Shift"), dict(button="middle")):
            call("open", url=at + "keys")
            n = call("tabs")[1].count("/beside")
            e, t = call("click", item=0, **how)
            check(f"a link in a tab of its own, {how}", call("tabs")[1].count("/beside") == n + 1, (e, t, call("tabs")))
        for how, says in ((dict(button="third"), "left, right or middle"), (dict(keys="Hyper"), "Shift, Control, Alt or Meta")):
            e, t = call("click", item=0, **how)
            check(f"what it does not know, {how}", e and says in t, (e, t))
        call("open", url=at + "late")
        call("screenshot")
        e, t = call("mouse", x=100, y=360, click=True)
        check("what the picture shows at a place counts, not what the page has there", title() == "a", (e, t, title()))
        call("script", code="document.title = ''; document.querySelector('img').remove(); b.after(a)")
        e, t = call("mouse", x=100, y=360, click=True)
        check("also when it has moved since", title() == "a", (e, t, title()))
        call("script", code="document.title = ''; a.remove(); document.body.prepend(Object.assign(document.createElement('p'), { style: 'height:290px;margin:0' }))")
        e, t = call("mouse", x=100, y=360, click=True)
        check("and when something else is there now, nothing is clicked", e and "not what the picture shows" in t and title() == "", (e, t, title()))
    finally:
        p.stdin.close()
        p.wait(20)
        server.shutdown()
    print(f"{bad} bad" if bad else "all good")
    sys.exit(bad > 0)


if __name__ == "__main__":
    main()
