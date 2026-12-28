#!/usr/bin/env python3
"""view.py KEEPER: a page that is shown as on a telephone, a tablet or in another window. The right answers (view.json) are those of Chrome for the same pages."""
import http.server, json, os, subprocess, sys, threading

VIEWS = {"phone": (390, 844, 2, True), "tablet": (820, 1180, 2, True), "desktop": (1280, 800, 1, False), "500x400": (500, 400, 1, False)}
# What `<meta name=viewport>` can say, each with a look at what the page learns.
METAS = ["", "width=device-width", "width=device-width,initial-scale=1", "width=600", "initial-scale=1", "initial-scale=0.5", "width=device-width;initial-scale=2", "width = 100", "width=9999999", "width=abc",
         "WIDTH=DEVICE-WIDTH", "user-scalable=no", "height=device-height", "width=600,initial-scale=2", "width=device-width,initial-scale=0.5", "width=320, width=device-width", "width=-5", "initial-scale=0", "width=600px"]
ASKS = ["(max-width:500px)", "(min-width:981px)", "(width:980px)", "(orientation:portrait)", "(orientation:landscape)", "(hover)", "(hover:none)", "(hover:hover)", "(any-hover:none)", "(pointer)", "(pointer:coarse)", "(pointer:fine)",
        "(any-pointer:coarse)", "(resolution:2dppx)", "(min-resolution:1.5dppx)", "(min-resolution:192dpi)", "(max-resolution:1dppx)", "(-webkit-min-device-pixel-ratio:2)", "(-webkit-max-device-pixel-ratio:1.5)",
        "(prefers-color-scheme:dark)", "(prefers-color-scheme:light)", "(prefers-reduced-motion)", "(prefers-reduced-motion:reduce)", "(prefers-reduced-motion:no-preference)", "(400px<=width<900px)", "(min-aspect-ratio:1/1)", "not all and (hover:none)"]
SEES = "(() => { const asks = " + json.dumps(ASKS) + """, d = document.documentElement;
  // Each question to a script and to a sheet: both must say the same.
  const css = document.head.appendChild(document.createElement('style')); css.textContent = asks.map((q, i) => `@media ${q}{#q${i}{width:7px}}`).join('');
  const box = document.body.appendChild(document.createElement('div')); box.innerHTML = asks.map((q, i) => `<div id=q${i} style="height:1px"></div>`).join('');
  const sheet = asks.map((q, i) => +(document.getElementById('q' + i).offsetWidth === 7)).join(''), script = asks.map((q) => +matchMedia(q).matches).join(''); box.remove(); css.remove();
  return JSON.stringify([d.clientWidth, d.clientHeight, screen.width, screen.height, devicePixelRatio, navigator.maxTouchPoints, 'ontouchstart' in window, screen.orientation.type, sheet, script]); })()"""
PAGE = "<!DOCTYPE html><meta charset=utf-8>%s<title>View</title><style>body{margin:0}</style><p>Text</p>"
# What a page and a frame in it hear when the window changes, and in which order.
HEARS = """<!DOCTYPE html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Hears</title><style>body{margin:0}iframe{width:50%;height:100px;border:0}</style><iframe id=f src=/in></iframe>
<script>var lines = []; const say = (who, win) => { win.addEventListener('resize', (e) => lines.push([who, 'resize', win.innerWidth, e.bubbles, e.cancelable, e.isTrusted].join(' ')));
 for (const q of ['(max-width:400px)', '(prefers-color-scheme:dark)', '(pointer:coarse)', '(min-width:200px)']) { const m = win.matchMedia(q); m.addEventListener('change', (e) => lines.push([who, q, e.matches, m.matches, e.media === m.media, e.isTrusted, e.constructor === win.MediaQueryListEvent].join(' '))); } };
 say('page', window); matchMedia('(max-width:400px)').onchange = () => lines.push('onchange'); new ResizeObserver((l) => lines.push('watched ' + l[0].contentRect.width)).observe(f);</script>"""
INNER = "<!DOCTYPE html><title>In</title><p>In</p><script>parent.say?.('frame', window) ?? parent.eval('say')('frame', window)</script>"
CHANGES = [("phone", True, False), ("phone", False, True), ("desktop", False, False), ("500x400", False, False)]


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        p, _, q = self.path.partition("?")
        b = (HEARS if p == "/hears" else INNER if p == "/in" else PAGE % (f'<meta name=viewport content="{METAS[int(q)]}">' if q not in ("", "0") else "")).encode()
        self.send_response(200); self.send_header("content-type", "text/html; charset=utf-8"); self.send_header("content-length", str(len(b))); self.end_headers(); self.wfile.write(b)


def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); at = f"http://127.0.0.1:{srv.server_port}/"
    right = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "view.json"))); bad = 0
    # Chrome is told of the size, the finger and the colours one after the other, so those come apart from each other there.
    apart = lambda l: [[x for x in l if ("scheme" in x, "pointer" in x) == k] for k in ((False, False), (False, True), (True, False))]
    p = subprocess.Popen([sys.argv[1]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True); n = 0
    def call(name, **a):
        nonlocal n; n += 1; p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": n, "method": "tools/call", "params": {"name": name, "arguments": a}}) + "\n"); p.stdin.flush()
        return json.loads(p.stdout.readline())["result"]["content"][0]["text"]
    def check(name, is_, want):
        nonlocal bad; good = is_ == want; bad += not good; print("ok  " if good else "BAD ", name, "" if good else f"\n     here   {is_}\n     Chrome {want}")
    for i, m in enumerate(METAS): call("open", url=f"{at}m?{i}", view="phone"); check(f"phone, {m or 'no word of the page'}", json.loads(call("script", code="return " + SEES)), right["metas"][i])
    for v in VIEWS: call("open", url=f"{at}m?1", view=v, dark=v == "tablet", still=v == "desktop"); check(v, json.loads(call("script", code="return " + SEES)), right["views"][v])
    call("open", url=at + "hears", view="desktop")
    for i, (v, dark, still) in enumerate(CHANGES):
        call("script", code="void (lines.length = 0)"); call("tab", tab=1, view=v, dark=dark, still=still); check(f"what is heard, {v} {i}", apart(json.loads(call("script", code="return JSON.stringify(lines)"))), apart(right["hears"][i]))
    p.stdin.close(); p.wait(); srv.shutdown(); print(bad, "bad"); return bad > 0


if __name__ == "__main__": sys.exit(main())
