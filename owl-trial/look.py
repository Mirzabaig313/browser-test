# Without any guard: does Google Chrome ask for the mail program, and what does the log of macOS say about it? Run in the folder of Owl Headless.
import os, sys
R = os.path.abspath('checks/hostile.py'); src = open(R).read()
def put(a, b):
    global src; assert src.count(a) == 1, a; src = src.replace(a, b)
a = src.index("        # The log can be seconds behind."); b = src.index("        if open: return check(")
src = src[:a] + '''        end = time.time()
        if MARK: subprocess.run(['sandbox-exec','-p','(version 1)(allow default)(deny lsopen)','/usr/bin/open','-g','-a','Calculator'],capture_output=True)
        time.sleep(12)
        raw = subprocess.run(['/usr/bin/log','show','--start',t0,'--style','ndjson','--predicate','eventMessage CONTAINS "lsopen" OR eventMessage CONTAINS "mailto"'],capture_output=True,text=True).stdout.splitlines()
        for x in raw:
            try: j = json.loads(x)
            except ValueError: continue
            if 'timestamp' not in j or 'log run' in j.get('eventMessage', ''): continue
            print('     ', j['timestamp'][11:23], (j.get('processImagePath') or '?').split('/')[-1], '|', j['eventMessage'][:170].replace(chr(10), ' '))
        print('   =>', name, 'asked' if any('Google Chrome' in x and 'deny' in x and 'lsopen' in x for x in raw) else 'DID NOT ASK', '| marks', [(k, round(a - end, 1)) for k, a in marks], '| tabs', l.strip()[:160]); return
''' + src[b:]
a = src.index("    if alone==0: run(\"as it is\""); b = src.index("    if alone!=4: return shutil.rmtree(d)")
src = src[:a] + '''    global MARK
    LAST = ('browser.mjs','let bad = p.request.url.startsWith(NOWHERE);','return void this.chrome?.post("Fetch.continueRequest", { requestId: p.requestId }, t.session); let bad;')
    empty = ('chrome.mjs', "if (!o.port || existsSync(file)) return;", "if (existsSync(file)) return; if (!o.port) { mkdirSync(join(dir, 'Default'), { recursive: true }); writeFileSync(file, '{}'); return }")
    now, with_file = copy('c', REGISTER, *EVERY, LAST), copy('e', REGISTER, *EVERY, LAST, empty)
    for turn in (1, 2):
        for text, at, MARK in (('no guards, as now', now, True), ('no guards, no marker', now, False), ('no guards, an empty settings file', with_file, True)): run(f'{text}, {turn}', at, {'a page, script': mail['a page, script']})
    MARK = True; run('no guards, /csp', now, {'csp': '/csp'}); run('all guards, but the settings file is there, /csp', copy('f', empty), {'csp': '/csp'}); run('all guards, /csp', owl, {'csp': '/csp'})
''' + src[b:]
exec(compile(src.replace('__file__', repr(R)), 'h', 'exec'))
