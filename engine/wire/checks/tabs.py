#!/usr/bin/env python3
"""Tabs and users of the keeper, on pages of its own: python3 -I wire/checks/tabs.py PROGRAM

PROGRAM: owl-keeper, built with --features for-tests, or the part about TLS fails."""
import json,os,socket,ssl,struct,subprocess,sys,tempfile,threading,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
seen=[]; bad=0
WHO="<!doctype html><title>Who</title><p id=o></p><input id=f><script>o.textContent='cookie='+document.cookie+' store='+(localStorage.k||'none');</script>"
class H(BaseHTTPRequestHandler):
    protocol_version="HTTP/1.1"
    def log_message(s,*a): pass
    def do_GET(s):
        p,_,q=s.path.partition("?"); seen.append((p,q,s.client_address[1],s.headers.get("cookie"))); h=[]
        if p=="/in": h=[("Set-Cookie",f"sid={q}; HttpOnly"),("Set-Cookie",f"seen={q}")]; b=f"<title>In</title><p>in</p><script>localStorage.k='{q}'</script>"
        elif p=="/who": b=WHO
        elif p=="/c.txt": h=[("Cache-Control","max-age=600")]; b="cached"
        elif p=="/cached": b="<title>C</title><p id=o></p><script>fetch('/c.txt').then(r=>r.text()).then(t=>o.textContent=t)</script>"
        elif p=="/win": b="<title>W</title><script>open('/a?load')</script><button onclick=\"window.open('/a?won')\">Go</button><a href=/a?link target=_blank>Link</a><button onclick=\"for(let i=0;i<9;i++)window.open('/a?m'+i)\">Many</button>"
        elif p=="/gl": b="<title>GL</title><p id=o></p><canvas id=c></canvas><script>const g=c.getContext('webgl2');o.textContent='gl '+!!g;if(g){const p=g.createProgram();for(const [k,s] of [[g.VERTEX_SHADER,'void main(){gl_Position=vec4(0);}'],[g.FRAGMENT_SHADER,'void main(){gl_FragColor=vec4(1);}']]){const x=g.createShader(k);g.shaderSource(x,s);g.compileShader(x);g.attachShader(p,x)}g.linkProgram(p);g.useProgram(p);g.drawArrays(0,0,3);g.finish()}</script>"
        elif p=="/busy": b="<title>Busy</title><p id=o>0</p><script>let n=0;setInterval(()=>{for(let i=0;i<1e6;i++);o.textContent=++n},20)</script>"
        elif p=="/big": b=f"<title>Big {q}</title><p>big</p><input><script>window.k=new Uint8Array(6e7).fill(1)</script>"
        else: b=f"<title>T [3 {q}”</title><p>page {q}</p><button onclick=\"fetch('/hit?{q}')\">Go</button>"
        b=b.encode(); s.send_response(200); s.send_header("content-type","text/html"); s.send_header("content-length",str(len(b))); [s.send_header(*x) for x in h]; s.end_headers(); s.wfile.write(b)
v=ThreadingHTTPServer(("127.0.0.1",0),H); threading.Thread(target=v.serve_forever,daemon=True).start(); A=f"http://127.0.0.1:{v.server_port}"
class K:
    def __init__(s,*o,env=None): s.p=subprocess.Popen([sys.argv[1],*o],stdin=subprocess.PIPE,stdout=subprocess.PIPE,env=env); s.n=0
    def __call__(s,name,**a):
        s.n+=1; s.p.stdin.write((json.dumps({"jsonrpc":"2.0","id":s.n,"method":"tools/call","params":{"name":name,"arguments":a}})+"\n").encode()); s.p.stdin.flush(); r=json.loads(s.p.stdout.readline())["result"]; c=[x.get("text","") for x in r["content"]]
        return c[0],r["isError"]," ".join(c[1:])
    def kids(s): return [l.split() for l in subprocess.run(["ps","-ax","-o","ppid=,pid=,stat=,rss=,time="],capture_output=True,text=True).stdout.splitlines() if l.split()[0]==str(s.p.pid)]
    def end(s): s.p.stdin.close(); s.p.wait()
def check(name,ok,*w):
    global bad; print("ok  " if ok else "BAD ",name,"" if ok else str(w)[:700]); bad+=not ok
k=K()
k("open",url=A+"/a?1"); t,e,_=k("open",url=A+"/a?2",new_tab=True); check("a second tab",not e and "page 2" in t,t)
l,_,_=k("tabs"); check("the list",[x.split()[:2] for x in l.splitlines()]==[["1","awake"],["2","active"]] and "[3" not in l and l.count("“")==2==l.count("”"),l)
time.sleep(.3); check("the one that rests is stopped",sorted(x[2][0] for x in k.kids())==["S","T"],k.kids())
t,e,_=k("tab",tab=1); check("back to the first, as it was","page 1" in t and not e,t); k("click",item=0); check("a click goes to the active tab",[x[1] for x in seen if x[0]=="/hit"]==["1"],seen)
t,e,_=k("tab",tab=9); check("no such tab",e and "no such tab" in t,t)
t,e,s=k("tab",tab=1,close=True); check("closed, and another is active",t=="closed" and "Tab 2 is active now" in s,(t,s)); t,e,_=k("click",item=0); check("a number of the closed tab clicks nothing in it",e and not [x for x in seen if x[0]=="/hit" and x[1]=="2"],t); k("read"); t,e,_=k("click",item=0); check("then it is",not e and [x[1] for x in seen if x[0]=="/hit"]==["1","2"],t)
t,e,_=k("open",url="http://127.0.0.1:9/",new_tab=True); check("a new tab that gets no page is no tab",e and len(k("tabs")[0].splitlines())==1,t); t,e,_=k("click",item=0); check("and the numbers of the one before still count",not e,t)
k("tab",tab=2,close=True); l=k("tabs")[0]; check("after the last one an empty one is there",len(l.splitlines())==1 and "about:blank" in l and not k.kids(),l); t,e,_=k("open",url=A+"/a?3"); check("and can be used",not e and len(k("tabs")[0].splitlines())==1,t); k.end()
# Users
k=K(); seen.clear(); k("open",url=A+"/in?ann",user="ann"); k("open",url=A+"/in?bob",new_tab=True,user="bob")
t1=k("open",url=A+"/who")[0]; t,e,_=k("open",url=A+"/who",user="ann"); check("another user needs a tab of its own",e and "new_tab" in t,t)
t2=k("open",url=A+"/who",new_tab=True,user="ann")[0]; t3=k("open",url=A+"/who",new_tab=True,user="eve")[0]; t4=k("open",url=A+"/who",new_tab=True)[0]
check("cookies and stores are apart","cookie=seen=bob store=bob" in t1 and "cookie=seen=ann store=ann" in t2 and "cookie= store=none" in t3 and "cookie= store=none" in t4,(t1,t2,t3,t4))
check("so is what the server gets",[x[3] for x in seen if x[0]=="/who"]==["sid=bob; seen=bob","sid=ann; seen=ann",None,None],seen)
for u in ("ann","bob","ann"): k("open",url=A+"/cached",new_tab=True,user=u)
check("the cache, too",len([x for x in seen if x[0]=="/c.txt"])==2,seen)
ports={}; owner=[]
for x in seen: ports.setdefault(x[2],[]).append(x)
who=lambda x:"bob" if "bob" in (x[3] or "")+x[1] else "ann" if "ann" in (x[3] or "")+x[1] else "eve"
check("no connection serves two users",all(len({who(x) for x in v})==1 for v in ports.values()) and any(len(v)>1 for v in ports.values()),ports)
l=k("tabs")[0]; check("the list names them",l.count("(user ann)")==4 and l.count("(user bob)")==2,l)
t,e,_=k("open",url=A+"/a",new_tab=True,user="a b\n[3"); check("a name is a name",e and "short name" in t,t); k.end()
# Windows that a page opens
k=K(); k("open",url=A+"/win",user="ann"); check("a window at the load is not opened",len(k("tabs")[0].splitlines())==1); t,e,s=k("click",item=0)
check("one that a click opens gets a tab, and that is told","page won" in t and "Tab 2 was opened by the page" in s,(t,s)); l=k("tabs")[0]; check("of the same user",l.count("(user ann)")==2,l)
k("tab",tab=1); t,e,s=k("click",item=1); check("a link for a new window, too","page link" in t and "Tab 3" in s,(t,s)); k("tab",tab=1); t,e,s=k("script",code="open('/a?s'); return 7"); check("a script gets its answer, and is told",t=="7" and "Tab 4" in s,(t,s))
t,e,_=k("press",key="Enter"); check("nothing is pressed in a window that was not read",e and "nothing was done: another tab is active now" in t,t)
k("tab",tab=1); t,e,_=k("click",item=2); check("many windows at once are one",len(k("tabs")[0].splitlines())==5,k("tabs")[0]); k.end()
# A keeper that is killed takes the tabs that rest with it.
for sig in (9,15):
    k=K(); [k("open",url=A+"/a",new_tab=True) for _ in range(3)]; kids=[x[1] for x in k.kids()]; k.p.send_signal(sig); k.p.wait(); time.sleep(1.5)
    left=[p for p in kids if subprocess.run(["ps","-o","stat=","-p",p],capture_output=True,text=True).stdout.strip()]; check(f"nothing is left of a keeper that got signal {sig}",len(kids)==3 and not left,left); [os.kill(int(p),9) for p in left]
# Compiled shaders lie in a folder for each website and user, so nobody learns from how fast one comes what another one has seen.
if sys.platform=="linux": print("note no process with the card on Linux yet, so there are no shaders to look at")
else:
    k=K(); C=subprocess.run(["getconf","DARWIN_USER_CACHE_DIR"],capture_output=True,text=True).stdout.strip(); folders=lambda: sorted(x for x in os.listdir(C) if x.startswith(f"owl-page-{k.p.pid}-")); had=[]
    for u in ("ann","bob","ann"): t,_,_=k("open",url=A+"/gl",new_tab=True,user=u); had.append((folders(),"gl true" in t))
    check("shaders of two users are apart, those of one together",[len(x[0]) for x in had]==[1,2,2] and (all(x[1] for x in had) or bool(os.environ.get("CI"))) and set(had[0][0])<set(had[1][0]),had); k.end(); check("and gone in the end",not folders(),folders())
# Limits
k=K("--close-over","150"); [k("open",url=A+f"/big?{i}",new_tab=True) for i in (1,2)]; k("type",item=0,text="mine"); [k("open",url=A+f"/big?{i}",new_tab=True) for i in (3,4)]; l=k("tabs")[0]; st=[x.split()[1] for x in l.splitlines()]
check("closes the one unused for longest, not the one with text",st==["closed","awake","closed","active"],l); t,e,s=k("tab",tab=2); check("typed text is there",'"mine"' in t and not s,(t,s)); t,e,s=k("tab",tab=1); check("a closed one loads again, and says so",'Big 1' in t and "closed to save memory" in s,(t,s)); k.end()
k=K("--max-memory","100","--close-over","0"); [k("open",url=A+f"/big?{i}",new_tab=True) for i in (1,2)]; t,e,_=k("open",url=A+"/a",new_tab=True); check("no new tab above the limit",e and "close one first" in t,t); t,e,_=k("tab",tab=1); check("the others go on",not e and "Big 1" in t,t); k.end()
k=K(); r=[k("open",url=A+f"/a?{i}",new_tab=True) for i in range(22)]; check("20 tabs, not more",[x[1] for x in r]==[False]*20+[True]*2,r[-1]); t,e,_=k("tab",tab=20,close=True); check("then one can be closed",t=="closed",t); k.end()
k=K(); k("open",url=A+"/busy"); k("open",url=A+"/a?1",new_tab=True); a=k.kids(); time.sleep(2); b=k.kids(); r=lambda x:[(p[1],p[4]) for p in x if p[2][0]=="T"]; check("a busy page costs nothing when it rests",r(a) and r(a)==r(b),a,b)
t,e,_=k("tab",tab=1); check("and goes on when it is used","Busy" in t and not e,t); pid=[x[1] for x in k.kids() if x[2][0]=="T"]; subprocess.run(["kill","-9",*pid]); t,e,_=k("read"); check("a tab that dies takes nothing with it","Busy" in t and not e,t); t,e,s=k("tab",tab=2); check("and says so",e and "ended" in t,t); t,e,s=k("tab",tab=2); check("loaded again",not e and "page 1" in t,(t,s)); k.end()
# TLS: a ticket tells a server who comes back, and one connection of HTTP/2 takes all requests to a website.
T=tempfile.TemporaryDirectory(); D=T.name; ssl_=lambda *a: subprocess.run(["openssl",*a],check=True,capture_output=True,cwd=D)
open(D+"/c","w").write("[req]\ndistinguished_name=d\nx509_extensions=v\n[d]\n[v]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\nsubjectKeyIdentifier=hash\n")   # nothing of the computer's own configuration
ssl_("req","-config","c","-x509","-newkey","rsa:2048","-nodes","-keyout","r.key","-out","r.pem","-days","3","-subj","/CN=owl test root"); ssl_("req","-config","c","-newkey","rsa:2048","-nodes","-keyout","l.key","-out","l.csr","-subj","/CN=t.test")
open(D+"/e","w").write("subjectAltName=DNS:t.test\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n"); ssl_("x509","-req","-in","l.csr","-CA","r.pem","-CAkey","r.key","-CAcreateserial","-days","3","-out","l.pem","-extfile","e"); ssl_("x509","-in","r.pem","-outform","DER","-out","r.der")
def server(two,old,log):
    c=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); c.load_cert_chain(D+"/l.pem",D+"/l.key"); c.set_alpn_protocols(["h2" if two else "http/1.1"])
    if old: c.maximum_version=ssl.TLSVersion.TLSv1_2
    l=socket.create_server(("127.0.0.1",0)); frame=lambda k,f,i,b=b"": struct.pack(">I",len(b))[1:]+bytes([k,f])+struct.pack(">I",i)+b
    def one(raw,n):
        try:
            s=c.wrap_socket(raw,server_side=True); f=s.makefile("rb"); page=b"<title>t</title><p>here"
            if not two:
                while f.readline().strip(): pass
                log.append((n,s.session_reused)); s.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nConnection: close\r\nContent-Length: %d\r\n\r\n"%len(page)+page); s.unwrap(); return
            f.read(24); s.sendall(frame(4,0,0))
            while h:=f.read(9):
                b=f.read(int.from_bytes(h[:3],"big")); i=int.from_bytes(h[5:],"big")
                if h[3]==4 and not h[4]&1: s.sendall(frame(4,1,0))
                if h[3]==6 and not h[4]&1: s.sendall(frame(6,1,0,b))
                if h[3]==1: log.append((n,s.session_reused)); s.sendall(frame(1,4,i,b"\x88\x00\x0ccontent-type\x09text/html")+frame(0,1,i,page))
        except (OSError,ValueError): pass
    def take():
        n=0
        while True: n+=1; threading.Thread(target=one,args=(l.accept()[0],n),daemon=True).start()
    threading.Thread(target=take,daemon=True).start(); return f"https://t.test:{l.getsockname()[1]}/"
for what,two,old in (("TLS 1.3",False,False),("TLS 1.2",False,True),("HTTP/2",True,False)):
    log=[]; at=server(two,old,log); k=K(env={**os.environ,"OWL_WIRE_TEST_HOSTS":"t.test=127.0.0.1","OWL_WIRE_TEST_ROOT":D+"/r.der"}); r=[]
    for u in ("ann","ann","bob","bob","ann"): t=k("open",url=at,new_tab=True,user=u)[0]; r.append("here" in t or t[:200])
    if two: c=[x[0] for x in log]; check("HTTP/2: a connection for each user, used again by the same",all(x is True for x in r) and len(c)==5 and c[0]==c[1]==c[4] and c[2]==c[3]!=c[0] and not any(x[1] for x in log),r,log)
    else: check(what+": a ticket comes back only from the same user",all(x is True for x in r) and [x[1] for x in log]==[False,True,False,True,True],r,log)
    k.end()
print("bad:",bad); sys.exit(bad>0)
