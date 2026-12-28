#!/usr/bin/env python3
"""pictures.py DIR   `<img>` on a canvas and as a texture, through the keeper. DIR has owl-keeper, owl-world and libowl_stage.dylib."""
import subprocess,json,os,sys,threading,http.server,struct,zlib
def png(w,h,c): r=b"".join(b"\0"+bytes(c)*w for _ in range(h)); k=lambda t,d: struct.pack(">I",len(d))+t+d+struct.pack(">I",zlib.crc32(t+d)); return b"\x89PNG\r\n\x1a\n"+k(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2,0,0,0))+k(b"IDAT",zlib.compress(r))+k(b"IEND",b"")
seen=[]
both=threading.Barrier(2)
def meet():
    try: both.wait(3)
    except threading.BrokenBarrierError: pass
class H(http.server.BaseHTTPRequestHandler):
    def log_message(s,*a): pass
    def do_GET(s):
        seen.append(s.path); t="image/png"; more=[]
        if s.path=="/": t="text/html"; b=PAGE
        elif s.path=="/early": t="text/html"; b=EARLY
        elif s.path[:5]=="/slow": meet(); b=png(8,4,(255,0,0))
        elif s.path[:4]=="/red": b=png(8,4,(255,0,0))
        elif s.path.startswith("/bad"): b=b"no picture"
        else: b=b""
        if "cors" in s.path: more=[("Access-Control-Allow-Origin","*")]
        s.send_response(200 if b else 404); s.send_header("content-type",t); [s.send_header(*m) for m in more]; s.send_header("content-length",str(len(b))); s.end_headers(); s.wfile.write(b)
h=http.server.ThreadingHTTPServer(("127.0.0.1",0),H); h2=http.server.ThreadingHTTPServer(("127.0.0.1",0),H)
for x in (h,h2): threading.Thread(target=x.serve_forever,daemon=True).start()
PAGE=("""<img id=doc src=/red-doc.png><p id=o></p><script>const out=(s)=>{o.append(s+' | ')};const c=document.createElement('canvas'),x=c.getContext('2d'),g=document.createElement('canvas').getContext('webgl');
const im=(u,cross)=>new Promise(f=>{const i=new Image();if(cross!==undefined)i.crossOrigin=cross;i.onload=()=>f(i);i.onerror=()=>f(null);i.src=u});
(async()=>{let i=await im('/red.png');out('size '+[i.width,i.height,i.naturalWidth,i.complete]);x.drawImage(i,0,0);out('2d '+[...x.getImageData(1,1,1,1).data]);
const t=g.createTexture(),b=g.createFramebuffer();g.bindTexture(3553,t);g.texImage2D(3553,0,6408,6408,5121,i);g.bindFramebuffer(36160,b);g.framebufferTexture2D(36160,36064,3553,t,0);const p=new Uint8Array(4);g.readPixels(2,2,1,1,6408,5121,p);out('gl '+[...p]+' error '+g.getError());
out('bad '+await im('/bad.png'));out('gone '+await im('/gone.png'));out('other, cors '+!!await im('OTHER/red-cors.png',''));out('other, without consent '+!!await im('OTHER/red2.png',''));out('other, plain '+!!await im('OTHER/red3.png'));
i=await im('data:image/png;base64,DATA');out('data '+i?.width);const n=new Image();n.src='/red4.png';await n.decode();out('decode '+n.naturalWidth);
x.clearRect(0,0,9,9);x.drawImage(doc,0,0);out('in the page, at once '+[...x.getImageData(1,1,1,1).data]);await new Promise(f=>setTimeout(f,300));x.drawImage(doc,0,0);out('later '+[...x.getImageData(1,1,1,1).data]);})().catch(e=>out('FAILED '+e))</script>""").replace("OTHER",f"http://127.0.0.1:{h2.server_port}").replace("DATA",__import__("base64").b64encode(png(5,5,(1,2,3))).decode()).encode()
WANT="size 8,4,8,true | 2d 255,0,0,255 | gl 255,0,0,255 error 0 | bad null | gone null | other, cors true | other, without consent false | other, plain true | data 5 | decode 8 | in the page, at once 255,0,0,255 | later 255,0,0,255"
r=subprocess.run([sys.argv[1]+"/owl-keeper",f"http://127.0.0.1:{h.server_port}/"],capture_output=True,text=True); good=WANT in r.stdout and "/red3.png" not in seen; 
# Pictures that a page with 3D begins before its first canvas: this server gives none before the other one was asked for, too.
EARLY=b"""<p id=o></p><script>const a=new Image(),b=new Image();let n=0;const go=()=>{if(++n<2)return;const x=document.createElement('canvas').getContext('2d');x.drawImage(a,0,0);x.drawImage(b,4,0);o.append('early '+[a.width,b.width,...x.getImageData(5,1,1,1).data])};a.onload=b.onload=go;a.src='/slow1.png';b.src='/slow2.png'</script>"""
e=subprocess.run([sys.argv[1]+"/owl-keeper","--with-3d",f"http://127.0.0.1:{h.server_port}/early"],capture_output=True,text=True); together="early 8,8,255,0,0,255" in e.stdout and not both.broken
print("good" if good and together else "BAD\n"+r.stdout+r.stderr+e.stdout+e.stderr+f"together: {together}"); sys.exit(not (good and together))
