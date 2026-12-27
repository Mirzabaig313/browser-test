# Can a website make itself the mail program of this computer, or have the browser do it? In Google Chrome, after a real click. python3 register.py FOLDER_OF_OWL BROWSER
import http.server, json, os, subprocess, sys, threading, time
owl, browser = sys.argv[1:3]
PAGE = b"""<title>r</title><body style='margin:0;height:900px'><p id=p>not clicked</p><script>
onclick = () => { try { navigator.registerProtocolHandler('mailto', location.origin + '/mail?%s'); p.textContent = 'asked for it' } catch (e) { p.textContent = 'error ' + e.message } }</script>"""
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self): self.send_response(200); self.send_header('content-type', 'text/html'); self.end_headers(); self.wfile.write(PAGE)
    def log_message(self, *a): pass
W = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=W.serve_forever, daemon=True).start(); A = f'http://localhost:{W.server_port}/'
def changed(since): return sum('setting handler for scheme' in l and 'log run' not in l for l in subprocess.run(['/usr/bin/log', 'show', '--start', since, '--style', 'compact', '--predicate', 'eventMessage CONTAINS "setting handler for scheme"'], capture_output=True, text=True).stdout.splitlines())
def server():
    q = subprocess.Popen(['node', os.path.join(owl, 'server.mjs'), '--no-light', '--browser', browser], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True); n = 0
    def say(m, p): nonlocal n; n += 1; q.stdin.write(json.dumps({'jsonrpc': '2.0', 'id': n, 'method': m, 'params': p}) + '\n'); q.stdin.flush(); return json.loads(q.stdout.readline())
    say('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 't', 'version': '1'}}); out = ''
    for name, a in (('open', {'url': A}), ('mouse', {'x': 300, 'y': 300, 'click': True}), ('read', {})): out = say('tools/call', {'name': name, 'arguments': a})['result']['content'][0]['text']
    time.sleep(4); q.stdin.close(); q.wait(20); return out
def library():
    code = "import { chromium } from '%s'; const b = await chromium.launch({ executablePath: process.argv[1] }), p = await b.newPage(); await p.goto('%s'); await p.mouse.click(300, 300); await new Promise(r => setTimeout(r, 4000)); console.log(await p.textContent('#p')); await b.close()" % (os.path.join(os.path.abspath(owl), LIB), A)
    r = subprocess.run(['node', '--input-type=module', '-e', code, browser], capture_output=True, text=True); return r.stdout + r.stderr[-300:]
LIB = next(x for x in ('library.mjs', 'library/index.mjs', 'library/main.mjs', 'index.mjs') if os.path.exists(os.path.join(owl, x)))
for name, job in (('server', server), ('library', library)):
    t = time.strftime('%Y-%m-%d %H:%M:%S'); time.sleep(1); said = job(); time.sleep(12); print(f'register: {owl} {name}: handler changed {changed(t)} times; the page says:', 'asked for it' if 'asked for it' in said else said.replace('\n', ' ')[-200:], flush=True)
