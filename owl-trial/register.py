# Why does the website that stands for mail programs not hold in Google Chrome? Run in the folder of Owl Headless: register.py BROWSER
import glob, http.server, json, os, shutil, subprocess, sys, tempfile, threading, time
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.send_header('content-type', 'text/html')
        if self.path == '/csp': self.send_header('content-security-policy', 'sandbox allow-scripts allow-popups allow-top-navigation')
        self.end_headers(); self.wfile.write(b"<!doctype html><title>direct</title><p>d" + (b"<script>setTimeout(()=>{location.href='mailto:owl@test.invalid'},300)</script>" if self.path == '/csp' else b''))
    def log_message(self, *a): pass
W = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=W.serve_forever, daemon=True).start(); SITE = f'http://127.0.0.1:{W.server_port}'
C = sys.argv[1]
print(subprocess.run([C, '--version'], capture_output=True, text=True).stdout.strip())
for f in glob.glob('/Library/Managed Preferences/**/com.google.Chrome*', recursive=True) + glob.glob('/Library/Google/**/*olic*', recursive=True): print('policy file', f)
def ask(name, change, profile=True):
    t0 = time.strftime('%Y-%m-%d %H:%M:%S'); time.sleep(1)
    d = tempfile.mkdtemp()
    for f in glob.glob('*.mjs') + ['watch.py']: shutil.copy(f, d)
    p = d + '/browser.mjs'; s = open(p).read(); a = s.index("      await send('Page.navigate', { url: NOWHERE });"); b = s.index("      // No website may do the same.")
    s = s[:a] + change + s[b:]; open(p, 'w').write(s)
    if not profile:
        c = d + '/chrome.mjs'; x = open(c).read(); assert 'custom_handlers: {' in x; open(c, 'w').write(x.replace('custom_handlers: {', 'ignored: {'))
    # The profile is read before it is deleted.
    keep = d + '/kept'; os.mkdir(keep)
    w = d + '/chrome'; open(w, 'w').write('#!/bin/bash\nfor a in "$@"; do case $a in --user-data-dir=*) D="${a#*=}";; esac; done\necho "$D" > ' + keep + '/dir\nexec sandbox-exec -p "(version 1)(allow default)(deny lsopen)" "' + C + '" --no-sandbox "$@"\n'); os.chmod(w, 0o755)
    q = subprocess.Popen(['node', d + '/server.mjs', '--no-light', '--browser', w], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    def say(o): q.stdin.write(json.dumps(o) + '\n'); q.stdin.flush(); return q.stdout.readline()
    say({'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 't', 'version': '1'}}})
    q.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
    r = say({'jsonrpc': '2.0', 'id': 2, 'method': 'tools/call', 'params': {'name': 'open', 'arguments': {'url': SITE + '/plain'}}})
    for i, (tool, a) in enumerate((('mouse', {'x': 300, 'y': 300, 'click': True}), ('open', {'url': SITE + '/csp'}), ('mouse', {'x': 700, 'y': 600, 'click': True}), ('tabs', {}))): r = say({'jsonrpc': '2.0', 'id': 3 + i, 'method': 'tools/call', 'params': {'name': tool, 'arguments': a}})
    print('  ', name, 'tabs', r[:330])
    time.sleep(12)   # Chrome writes its settings every ten seconds
    D = open(keep + '/dir').read().strip()
    for f in ('Preferences', 'Secure Preferences'):
        try: j = json.load(open(f'{D}/Default/{f}')); print('  ', name, f, 'custom_handlers =', json.dumps(j.get('custom_handlers')), '| protocol_handler =', json.dumps(j.get('protocol_handler'))[:200])
        except Exception as e: print('  ', name, f, type(e).__name__, e)
    q.stdin.close()
    try: q.wait(10)
    except Exception: q.kill()
    asked = [x for x in subprocess.run(['/usr/bin/log', 'show', '--start', t0, '--style', 'compact', '--predicate', 'eventMessage CONTAINS "lsopen"'], capture_output=True, text=True).stdout.splitlines() if 'deny' in x]
    print('  ', name, '=> ASKED FOR THE MAIL PROGRAM' if asked else '=> did not ask')
    for x in q.stderr.read().splitlines():
        if 'REG' in x: print('  ', name, x[:600])
LOG = "console.error('REG', JSON.stringify(%s));"
REG = """(async () => { const out = [location.href, isSecureContext, typeof navigator.registerProtocolHandler, document.readyState]; for (const p of ['mailto', 'news', 'snews']) try { navigator.registerProtocolHandler(p, location.origin + '/%s'); out.push(p + ' fine') } catch (e) { out.push(p + ' ' + e.name + ': ' + e.message) } return out.join(' | ') })()"""
now = "const n1 = await send('Page.navigate', { url: NOWHERE });" + LOG % 'n1' + "const r1 = await send('Runtime.evaluate', { userGesture: true, awaitPromise: true, returnByValue: true, expression: " + json.dumps(REG) + " });" + LOG % 'r1'
ask('as it is, with answers', now)
ask('a second more', now + "await sleep(1000);")
ask('without the setting in the profile', now, False)
ask('the mode is set again after the page has come', "await send('Page.navigate', { url: NOWHERE }); await sleep(300); await send('Page.setRPHRegistrationMode', { mode: 'autoAccept' });" + "const r1 = await send('Runtime.evaluate', { userGesture: true, awaitPromise: true, returnByValue: true, expression: " + json.dumps(REG) + " });" + LOG % 'r1' + "await sleep(1000);")
