# Which pages make the browser ask macOS for another program, with the lines of the sandbox as they are. Run in the folder of Owl Headless.
import os, sys
R = os.path.abspath('checks/hostile.py'); src = open(R).read()
def put(a, b):
    global src; assert src.count(a) == 1, a; src = src.replace(a, b)
put("l,_,_=tool(\"tabs\"); finish(); owl=was; time.sleep(1.5); found=[]", "l,_,_=tool(\"tabs\"); ended=time.time(); finish(); owl=was; time.sleep(6); found=[]; print('   marks', [(k, round(a-ended, 1)) for k, a in marks])")
put("            if 'deny' in x: at=", "            if 'lsopen' in x: j=json.loads(x); print('  ', j['timestamp'][11:23], round(datetime.datetime.strptime(j['timestamp'],'%Y-%m-%d %H:%M:%S.%f%z').timestamp()-ended, 1), j['processImagePath'].split('/')[-1], j['eventMessage'][:160])\n            if 'deny' in x: at=")
a = src.index("    if not alone: run(\"as it is\""); b = src.index("    if alone: return shutil.rmtree(d)")
src = src[:a] + '''    C={'a page that says it has no website':'/csp'}
    for i in range(3): run(f"page without a website, {i}",owl,C)
    run("nothing at all",owl,{'plain':'/plain'})
    bare=copy('c',PROFILE,REGISTER,('page.mjs',"FRAMES = '","FRAMES = 'mailto: "),('page.mjs','const other = url => {','const other = () => false, unused = url => {'),('browser.mjs','let bad = p.request.url.startsWith(NOWHERE);','return void this.chrome?.post("Fetch.continueRequest", { requestId: p.requestId }, t.session); let bad;'))
    for k in ('a page, script','a frame of another site, script','a page, link'): run("without guards",bare,{k:mail[k]},True)
    run("without guards, no website",bare,C,True); alone=1
''' + src[b:]
exec(compile(src.replace('__file__', repr(R)), 'h', 'exec'))
