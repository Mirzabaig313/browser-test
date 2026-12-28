#!/usr/bin/env python3
"""read.py KEEPER [PAGES]: the text of a page must be the same whether Blood reads it (nodes that no script has touched) or `readPage` in agent.js.
Each page is read as it came. Then a script touches every node, and it is read again. The pages are made by chance, always the same ones."""
import http.server, json, random, subprocess, sys, threading
TEXTS = ["word", "two words", " ", "\n  ", "a\u00a0b", "\u200b", "soft\u00adhyphen", " ends ", "x [5] y", "[", "12", "(frame: x)", "(3 more characters)", "owl-engine: hello", "More  characters : 5", "a] , b", "|", "-", "#", "\u3000wide\u2003", "é–…😀", "\u2060", "tag\U000e0041", "9:41", "\t", ".", "\u061c\u180e", "日本語"]
BLOCKS = "div p ul li ol h1 h2 h3 h6 section article table tbody tr dl dt dd blockquote hr main nav form fieldset center dialog x-one".split()
ROWS = "span b i em td th small font nobr img br button a label input select textarea svg title template script style noscript details summary pre canvas math iframe slot audio".split()
STYLES = ["", ".gone{display:none}", "#n3{display:none}.quiet{visibility:hidden}", "h2{display:none}h2.shown{display:block}", "[data-cloak]{display:none}", "div p{display:none!important}", ":not(.a){display:none}", "@media print{p{display:none}}.gone{display:none}.gone{display:block}", "*{color:red}p{display:block}", "div>:first-child{display:none}"]
VOID = {"br", "img", "hr", "input"}
def page(seed):
    r = random.Random(seed); n = [0]
    def attrs(tag):
        out = ""
        for name, values in (("class", ["gone", "quiet", "a", "shown", "a gone"]), ("id", ["n1", "n2", "n3"]), ("style", ["display:none", "color:red", "visibility:hidden", "DISPLAY : none", "dis/**/play:none"]), ("hidden", [""]), ("role", ["button", "note", "link"]), ("data-cloak", [""]), ("alt", ["A picture", "", " "]), ("open", [""]), ("popover", [""]), ("contenteditable", ["true", "false"]), ("title", ["tip"]), ("aria-label", ["named"])):
            if r.random() < (.25 if name == "class" or (name, tag) in (("alt", "img"), ("open", "dialog"), ("open", "details")) else .02): out += f' {name}="{r.choice(values)}"'
        return out + (f' href="/{r.randrange(4)}"' if tag == "a" and r.random() < .8 else ' type=checkbox' if tag == "input" and r.random() < .5 else "")
    def some(deep):
        out = ""
        for _ in range(r.randrange(1, 6)):
            n[0] += 1
            if n[0] > 400: return out
            k = r.random()
            if k < .4 or deep > 7: out += r.choice(TEXTS).replace("<", "&lt;")
            elif k < .42: out += "<!-- c -->"
            else:
                tag = r.choice(BLOCKS if k < .85 else ROWS); out += f"<{tag}{attrs(tag)}>" + ("" if tag in VOID else ("" if tag in ("script", "style", "iframe") else some(deep + 1)) + f"</{tag}>")
        return out
    body = "".join(some(0) for _ in range(6)); rows = "".join(f"<tr><td>{i}<td>{r.choice(TEXTS)}<td>{r.choice(TEXTS)}" for i in range(5))
    return f"<!doctype html><meta charset=utf-8><title>Page {seed}</title><style>{r.choice(STYLES)}</style><body>{body}<table>{rows}</table><p>The end."
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        b = page(int(self.path[1:])).encode() if self.path[1:].isdigit() else b""; self.send_response(200); self.send_header("Content-Type", "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def log_message(self, *a): pass
S = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=S.serve_forever, daemon=True).start()
p = subprocess.Popen([sys.argv[1]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1); n = 0
def call(m, a):
    global n
    n += 1; p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": n, "method": m, "params": a}) + "\n"); return json.loads(p.stdout.readline())["result"]
def tool(name, **a): return call("tools/call", {"name": name, "arguments": a})["content"][0]["text"]
call("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "read", "version": "1"}})
TOUCH = "let n = 0; for (const w = document.createTreeWalker(document); w.nextNode();) { w.currentNode.parentNode; n++; } return n;"
bad = 0; many = int(sys.argv[2]) if len(sys.argv) > 2 else 300; ended = 0
for i in range(many):
    first = tool("open", url=f"http://127.0.0.1:{S.server_port}/{i}"); again = tool("read"); touched = tool("script", code=TOUCH); second = tool("read"); ended += "The end." in second
    # What `open` says before the text is no part of it.
    if again != second or again.split("\n", 2)[-1] not in first:
        bad += 1
        if bad < 9:
            a, b = again.split("\n"), second.split("\n"); k = next((k for k, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
            print(f"BAD page {i} ({touched} nodes), line {k}:\n   Blood      {a[max(0, k - 1):k + 2]!r}\n   JavaScript {b[max(0, k - 1):k + 2]!r}\n   {page(i).split('<style>')[1].split('</style>')[0]!r}")
p.stdin.close(); p.wait(20)
print(f"{'ok ' if not bad else 'BAD'} {many - bad} of {many} pages read the same both ways, {ended} of them to the end"); sys.exit(bad > 0 or ended < many // 3)
