#!/usr/bin/env python3
"""The 2D canvas of the page process, asked by scripts: what is painted, measured and saved, and that a page without a canvas pays nothing for it.

  python3 -I checks/canvas.py PROGRAM [NAME...]"""
import subprocess, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

START = "const make=(w=20,h=20,o)=>{const e=document.createElement('canvas');e.width=w;e.height=h;return e.getContext('2d',o)};const at=(x,a,b)=>[...x.getImageData(a,b,1,1).data].join('.');"
P = {
    "boxes": ("const x=make();x.fillStyle='red';x.fillRect(0,0,10,20);x.clearRect(0,0,2,2);log(at(x,5,5),at(x,15,5),at(x,1,1));x.canvas.width=20;log(at(x,5,5))", "255.0.0.255,0.0.0.0,0.0.0.0,0.0.0.0"),
    # A box that waits is painted when somebody looks, also when there are many.
    "many": ("const x=make(300,300);for(let i=0;i<90000;i++){x.fillStyle=i%2?'blue':'lime';x.fillRect(i%300,i/300|0,1,1)}log(at(x,0,0),at(x,1,0),at(x,299,299))", "0.255.0.255,0.0.255.255,0.0.255.255"),
    "paths": ("const x=make(40,40);x.beginPath();x.arc(20,20,15,0,7);x.fill();log(at(x,20,6),at(x,3,3),x.isPointInPath(20,20),x.isPointInPath(3,3));x.globalCompositeOperation='destination-out';x.fillRect(15,15,10,10);log(at(x,20,20))", "0.0.0.255,0.0.0.0,true,false,0.0.0.0"),
    "gradient": ("const x=make(100,4),g=x.createLinearGradient(0,0,100,0);g.addColorStop(0,'#000');g.addColorStop(1,'#fff');x.fillStyle=g;x.fillRect(0,0,100,4);const v=x.getImageData(50,1,1,1).data[0];log(v>124&&v<132)", "true"),
    "pictures": ("const a=make(2,1);a.fillStyle='red';a.fillRect(0,0,1,1);a.fillStyle='blue';a.fillRect(1,0,1,1);const x=make();x.imageSmoothingEnabled=false;x.drawImage(a.canvas,0,0,20,20);log(at(x,9,9),at(x,10,9));x.fillStyle=x.createPattern(a.canvas,'repeat');x.fillRect(0,0,20,20);log(at(x,4,4),at(x,5,4))",
                 "255.0.0.255,0.0.255.255,255.0.0.255,0.0.255.255"),
    "text": ("const x=make(200,40);x.font='20px sans-serif';const m=x.measureText('HHH');x.fillText('HHH',10,30);const d=x.getImageData(0,0,200,40).data;let n=0;for(let i=3;i<d.length;i+=4)n+=d[i]>100;log(x.font,m.width>35&&m.width<50,m.actualBoundingBoxAscent>12,n>100)", "20px sans-serif,true,true,true"),
    "points": ("const x=make(4,4),d=x.createImageData(2,1);d.data.set([1,2,3,255,9,8,7,255]);x.putImageData(d,1,1);log(at(x,1,1),at(x,2,1),at(x,3,1))", "1.2.3.255,9.8.7.255,0.0.0.0"),
    "files": ("const x=make(3,2);x.fillStyle='#123456';x.fillRect(0,0,2,2);const u=x.canvas.toDataURL();log(u.slice(0,22),x.canvas.toDataURL('image/jpeg',.5).slice(0,23));const i=new Image();i.onload=()=>{const y=make(3,2);y.drawImage(i,0,0);log(i.width,at(y,1,1),at(y,2,1))};i.src=u",
              "data:image/png;base64,,data:image/jpeg;base64,,3,18.52.86.255,0.0.0.0"),
    "errors": ("const x=make();for(const f of [()=>x.getImageData(0,0,0,1),()=>x.drawImage(1,0,0),()=>x.arc(0,0,-1,0,1)])try{f();log('no')}catch(e){log(e.name)}x.font='nonsense';log(x.font);x.fillRect(NaN,0,9,9);log(at(x,1,1))", "IndexSizeError,TypeError,IndexSizeError,10px sans-serif,0.0.0.0"),
    # Canvases that nobody has any more give their points back.
    "gone": ("let n=0;const go=()=>{for(let i=0;i<20;i++){const x=make(1000,1000);x.fillRect(0,0,1000,1000);at(x,1,1)}if(++n<60)setTimeout(go);else log('all made')};go()", "all made"),
    # Threads are used again for the next worker. It must not lose its canvases to what the last one let go of. This only guards: an engine with mixed-up lists passed it, too.
    # Each answer changes the page, as nobody waits long for workers that change nothing.
    "again": ("const code=`onmessage=e=>{const n=e.data,make=(c)=>{const x=new OffscreenCanvas(500,500).getContext('2d');x.fillStyle=c;x.fillRect(0,0,500,500);return x},kept=[0,1,2,3,4].map(i=>make('rgb('+n+','+i+',9)'));let k=0;const go=()=>{for(let i=0;i<40;i++)make('red').getImageData(1,1,1,1);if(++k<6)setTimeout(go);else postMessage(kept.every((x,i)=>{const d=x.getImageData(499,499,1,1).data;return d[0]===n&&d[1]===i&&d[2]===9}))};go()}`,u=URL.createObjectURL(new Blob([code]));(async()=>{for(let n=0;n<10;n++){const w=new Worker(u);log(await new Promise(y=>{w.onmessage=e=>y(e.data);w.onerror=e=>y(e.message);w.postMessage(n)}));w.terminate()}})()", ",".join(["true"] * 10)),
    # One that keeps them all is ended for its memory, and does not crash.
    "hoard": ("const l=[];const go=()=>{for(let i=0;i<20;i++){const x=make(1000,1000);x.fillRect(0,0,1000,1000);at(x,1,1);l.push(x)}if(l.length<1200)setTimeout(go);else log('all kept')};go()", "more than it may"),
}
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        body = P.get(self.path[1:], ("",))[0]
        b = ("<!DOCTYPE html><title>t</title><body><pre id=out></pre><script>const all=[];const log=(...a)=>{all.push(...a);out.textContent=all.join()};" + START + body + "</script>").encode()
        self.send_response(200); self.send_header("Content-Type", "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
s = ThreadingHTTPServer(("127.0.0.1", 0), Handler); threading.Thread(target=s.serve_forever, daemon=True).start(); bad = 0
for name, (_, want) in P.items():
    if sys.argv[2:] and name not in sys.argv[2:]: continue
    r = subprocess.run([sys.argv[1], "--log", f"http://127.0.0.1:{s.server_address[1]}/{name}"], capture_output=True, text=True, timeout=60); got = r.stdout + r.stderr
    ok = want in (got if name == 'hoard' else r.stdout) and 'crash' not in got; bad += not ok; print(f"{'ok  ' if ok else 'BAD '} {name}" + ("" if ok else f": {got[:700]!r}, wanted {want!r}"), flush=True)
s.shutdown(); print("all as wanted" if not bad else f"{bad} bad"); sys.exit(bool(bad))
