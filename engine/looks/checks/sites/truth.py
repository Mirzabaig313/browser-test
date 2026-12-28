"""truth.py page-folder out: what Chrome for Testing computes for every element: styles and rectangles, one line each."""
import subprocess, sys, tempfile, shutil, os, pathlib, base64, re
CHROME=os.environ["CHROME"]
PROPS="""display position float clear box-sizing overflow-x overflow-y z-index opacity visibility color background-color font-size font-weight font-style font-family line-height letter-spacing
text-align text-transform text-indent white-space-collapse text-wrap-mode direction list-style-type vertical-align word-break
margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left
border-top-width border-right-width border-bottom-width border-left-width border-top-style border-right-style border-bottom-style border-left-style border-top-color border-right-color border-bottom-color border-left-color
width height min-width min-height max-width max-height top right bottom left
flex-direction flex-wrap flex-grow flex-shrink flex-basis order row-gap column-gap align-items align-self align-content justify-content table-layout border-collapse object-fit pointer-events text-overflow""".split()
JS="""<script id=owl-ask>addEventListener('load',()=>{for(const a of document.getAnimations())if(a.playState!='paused'&&a.timeline===document.timeline)try{a.finish()}catch(e){}const P=%s;const s=document.getElementById('owl-ask');const o=[];
for(const e of document.querySelectorAll('*')){if(e===s)continue;const c=getComputedStyle(e),r=e.getBoundingClientRect();
o.push([e.localName,[r.x+scrollX,r.y+scrollY,r.width,r.height].map(v=>+v.toFixed(3)).join(' ')].concat(P.map(p=>c.getPropertyValue(p).replace(/\\s+/g,' ')),e.checkVisibility()?'':'hidden').join('\\t'))}
const t=new TextEncoder().encode(o.join('\\n'));let b='';for(let i=0;i<t.length;i+=30000)b+=String.fromCharCode.apply(null,t.subarray(i,i+30000));
document.documentElement.innerHTML='<body><pre>OWL'+btoa(b)+'OWL</pre>'})</script>""" % PROPS
# FRAMES=1: measured only after some frames in real time, so that what follows the scrolling has begun.
FRAMES=os.environ.get("FRAMES")
# Endless movements are shown as they start.
if FRAMES: JS=JS.replace("a.finish()}catch(e){}","a.finish()}catch(e){a.pause();a.currentTime=0}",1).replace("addEventListener('load',()=>{","window.owlGo=()=>{",1).replace("OWL</pre>'})</script>","OWL</pre>'}</script>")
def frames(args,uri):
    """Opens the page in a Chrome of its own, waits, measures; gives back the bytes of the page then."""
    import json,time
    a,b=os.pipe(); c,d=os.pipe()
    def fds(): os.dup2(a,10); os.dup2(d,11); os.dup2(10,3); os.dup2(11,4)
    q=subprocess.Popen(args+["--remote-debugging-pipe","about:blank"],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,preexec_fn=fds,close_fds=False)
    os.close(a); os.close(d)
    n=0; rest=b""
    def call(m,p={},s=None):
        nonlocal n,rest
        n+=1; os.write(b,json.dumps({"id":n,"method":m,"params":p,**({"sessionId":s} if s else {})}).encode()+b"\0")
        while True:
            while b"\0" not in rest:
                x=os.read(c,1<<20)
                if not x: raise OSError("Chrome went away")
                rest+=x
            x,rest=rest.split(b"\0",1); x=json.loads(x)
            if x.get("id")==n: return x.get("result",{})
    try:
        t=[x for x in call("Target.getTargets")["targetInfos"] if x["type"]=="page"][0]["targetId"]
        s=call("Target.attachToTarget",{"targetId":t,"flatten":True})["sessionId"]
        # Twice: fonts that count only when they are there at once come from memory the second time.
        first="new Promise(r=>{const f=()=>document.readyState=='complete'&&window.owlGo?setTimeout(()=>r(1),200):setTimeout(f,50);f()})"
        call("Page.enable",{},s)
        call("Page.navigate",{"url":uri},s)
        call("Runtime.evaluate",{"expression":first,"awaitPromise":True},s)
        call("Runtime.evaluate",{"expression":"delete window.owlGo;window.owlOld=1"},s)
        call("Page.reload",{},s)
        for _ in range(100):
            if call("Runtime.evaluate",{"expression":"window.owlOld?0:1","returnByValue":True},s).get("result",{}).get("value")==1: break
            time.sleep(0.05)
        w="new Promise(r=>{const f=()=>document.readyState=='complete'&&window.owlGo?([...document.images].forEach(x=>{x.loading='eager'}),setTimeout(()=>Promise.race([new Promise(q=>setTimeout(q,3000)),Promise.all([document.fonts.ready,...[...document.images].map(x=>x.complete?0:new Promise(q=>{x.onload=x.onerror=q}))])]).then(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>{owlGo();r(document.documentElement.innerHTML)},300)))),200)):setTimeout(f,50);f()})"
        return call("Runtime.evaluate",{"expression":w,"awaitPromise":True,"returnByValue":True},s)["result"].get("value","").encode()
    finally:
        q.kill(); q.wait(); os.close(b); os.close(c)
if __name__=="__main__":
    folder,out=pathlib.Path(sys.argv[1]).resolve(),sys.argv[2]
    w,h=(sys.argv[3:5]+["1280","800"])[:2] if len(sys.argv)>4 else ("1280","800")
    work=None
    if FRAMES:
        # Fonts that count only when they are there at once would be a matter of luck. Here, as on a first visit: those that
        # the page itself says are there, those of a style sheet that had to be fetched first are not.
        def face(m): return m[0].replace(b"optional",b"swap") if q.name=="page.html" or b"url(data:" in m[0] or b'url("data:' in m[0] else b""
        work=pathlib.Path(tempfile.mkdtemp()).resolve()
        for q in folder.iterdir():
            if q.is_file() and (q.suffix==".html" or b"font-display" in q.read_bytes()): (work/q.name).write_bytes(re.sub(rb"@font-face\s*\{[^}]*font-display\s*:\s*optional[^}]*\}",face,q.read_bytes()))
            else: (work/q.name).symlink_to(q)
        folder=work
    copy=folder/"owl-truth.html"
    page=folder/(sys.argv[5] if len(sys.argv)>5 else "page.html")
    copy.write_bytes(page.read_bytes()+JS.encode())
    prof=tempfile.mkdtemp()
    try:
        args=[CHROME,"--headless","--mute-audio","--no-first-run","--no-default-browser-check","--hide-scrollbars","--screen-info={1280x800}","--blink-settings=preferredColorScheme=1","--force-device-scale-factor=1","--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND","--allow-file-access-from-files",f"--user-data-dir={prof}",f"--window-size={w},{int(h)+200}"]
        html=frames(args,copy.as_uri()) if FRAMES else subprocess.run(args+["--dump-dom",copy.as_uri()],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=90).stdout
        m=re.search(rb"OWL([A-Za-z0-9+/=]+)OWL",html)
        if not m: sys.exit(f"{folder.name}: nothing, {len(html)} bytes")
        pathlib.Path(out).write_bytes(base64.b64decode(m[1]))
    finally:
        copy.unlink(); work and shutil.rmtree(work,ignore_errors=True); shutil.rmtree(prof,ignore_errors=True)
