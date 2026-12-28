#!/usr/bin/env python3
"""textures.py DIR [NAME ...]   Pictures between a 2D canvas, which is in the process of the page, and WebGL or WebGPU, which are in that of the card.

DIR has owl-keeper, owl-world and owl-card. It needs a driver for Vulkan, one that works in software is enough. Each page writes down the colours that it
reads. It ends with 1 when something is BAD."""
import http.server, os, subprocess, sys, threading, time
K = os.path.abspath(sys.argv[1]) + "/owl-keeper"
START = """const all=[],log=(...a)=>{all.push(...a);out.textContent=all.join(' ')};
const flat=(w=8,h=4)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d')};
// Red above, green below; the left column of points is blue.
const paint=x=>{const {width:w,height:h}=x.canvas;x.fillStyle='red';x.fillRect(0,0,w,h/2);x.fillStyle='lime';x.fillRect(0,h/2,w,h/2);x.fillStyle='blue';x.fillRect(0,0,1,h);return x};
const gl=(kind='webgl')=>{const c=document.createElement('canvas');c.width=8;c.height=4;const g=c.getContext(kind,{preserveDrawingBuffer:true});if(!g)throw 'no '+kind;return g};
const texture=(g,...a)=>{const t=g.createTexture();g.bindTexture(3553,t);g.texParameteri(3553,10241,9728);g.texParameteri(3553,10240,9728);g.texParameteri(3553,10242,33071);g.texParameteri(3553,10243,33071);if(a.length)g.texImage2D(3553,0,6408,6408,5121,...a);return t};
const at=(g,t,...l)=>{const b=g.createFramebuffer();g.bindFramebuffer(36160,b);g.framebufferTexture2D(36160,36064,3553,t,0);const r=l.map(([x,y])=>{const p=new Uint8Array(4);g.readPixels(x,y,1,1,6408,5121,p);return p.join('.')});g.bindFramebuffer(36160,null);return r};
const gpu=async()=>{const a=await navigator.gpu.requestAdapter();if(!a)throw 'no adapter';return a.requestDevice()};
const gpuAt=async(d,t,...l)=>{const b=d.createBuffer({size:256*t.height,usage:9}),e=d.createCommandEncoder();e.copyTextureToBuffer({texture:t},{buffer:b,bytesPerRow:256},[t.width,t.height]);d.queue.submit([e.finish()]);await b.mapAsync(1);const p=new Uint8Array(b.getMappedRange());return l.map(([x,y])=>p.slice(y*256+x*4,y*256+x*4+4).join('.'))};
const gpuTexture=(d,w=8,h=4)=>d.createTexture({size:[w,h],format:'rgba8unorm',usage:0x17});
"""
R, G, B = "255.0.0.255", "0.255.0.255", "0.0.255.255"
P = {
    "canvas": ("const g=gl(),t=texture(g,paint(flat()).canvas);log(...at(g,t,[3,0],[3,3],[0,0]),g.getError())", f"{R} {G} {B} 0"),
    "flipped": ("const g=gl();g.pixelStorei(37440,true);const t=texture(g,paint(flat()).canvas);log(...at(g,t,[3,0],[3,3]))", f"{G} {R}"),
    "webgl2": ("const g=gl('webgl2'),t=g.createTexture();g.bindTexture(3553,t);g.texStorage2D(3553,1,32856,16,8);g.texSubImage2D(3553,0,4,2,6408,5121,paint(flat()).canvas);log(...at(g,t,[7,2],[7,5],[4,2],[0,0]),g.getError())", f"{R} {G} {B} 0.0.0.0 0"),
    # Half seen through: as it is, and multiplied.
    "multiplied": ("const x=flat();x.fillStyle='rgba(255,0,0,.5)';x.fillRect(0,0,8,4);const g=gl(),a=at(g,texture(g,x.canvas),[3,1])[0].split('.');g.pixelStorei(37441,true);const b=at(g,texture(g,x.canvas),[3,1])[0].split('.');const near=(n,m)=>Math.abs(n-m)<3;log(near(a[0],255)&&near(a[3],128),near(b[0],128)&&near(b[3],128))", "true true"),
    # What the canvas shows at that moment counts, not what comes later.
    "changes": ("const x=paint(flat()),g=gl(),t=texture(g,x.canvas);x.fillStyle='black';x.fillRect(0,0,8,4);const u=texture(g,x.canvas);log(at(g,t,[3,0])[0],at(g,u,[3,0])[0])", f"{R} 0.0.0.255"),
    "often": ("const x=flat(64,64),g=gl(),t=texture(g,x.canvas);const from=performance.now();for(let i=0;i<300;i++){x.fillStyle=`rgb(${i%256},0,0)`;x.fillRect(0,0,64,64);g.texImage2D(3553,0,6408,6408,5121,x.canvas)}log(at(g,t,[9,9])[0]);console.log('often',Math.round(performance.now()-from),'ms')", "43.0.0.255"),
    "picture": ("const i=new Image();i.onload=()=>{const g=gl();log(...at(g,texture(g,i),[3,0],[3,3]))};i.src=paint(flat()).canvas.toDataURL()", f"{R} {G}"),
    "bitmap": ("createImageBitmap(paint(flat()).canvas,1,0,4,4).then(b=>{const g=gl();log(b.width,...at(g,texture(g,b),[0,0],[0,3]))})", f"4 {R} {G}"),
    "data": ("const x=paint(flat()),g=gl();log(...at(g,texture(g,x.getImageData(0,0,8,4)),[3,0],[3,3]))", f"{R} {G}"),
    "drawn": ("const g=gl();g.clearColor(0,1,0,1);g.clear(16384);const x=flat();x.drawImage(g.canvas,0,0);const p=x.getImageData(3,1,1,1).data;log([...p].join('.'));x.fillStyle='red';x.fillRect(0,0,2,4);log(...at(g,texture(g,x.canvas),[0,0],[5,0]))", f"{G} {R} {G}"),
    "webgpu": ("(async()=>{const d=await gpu(),t=gpuTexture(d);d.queue.copyExternalImageToTexture({source:paint(flat()).canvas},{texture:t},[8,4]);log(...await gpuAt(d,t,[3,0],[3,3],[0,0]))})().catch(log)", f"{R} {G} {B}"),
    "webgpu-flipped": ("(async()=>{const d=await gpu(),t=gpuTexture(d);d.queue.copyExternalImageToTexture({source:await createImageBitmap(paint(flat()).canvas),flipY:true},{texture:t},[8,4]);log(...await gpuAt(d,t,[3,0],[3,3]))})().catch(log)", f"{G} {R}"),
    "webgpu-part": ("(async()=>{const d=await gpu(),t=gpuTexture(d);d.queue.copyExternalImageToTexture({source:paint(flat()).canvas,origin:[2,1]},{texture:t,origin:[4,0]},[4,2]);log(...await gpuAt(d,t,[5,0],[5,1],[0,0]))})().catch(log)", f"{R} {G} 0.0.0.0"),
    "webgpu-drawn": ("(async()=>{const d=await gpu(),c=document.createElement('canvas');c.width=8;c.height=4;const k=c.getContext('webgpu');k.configure({device:d,format:'rgba8unorm'});const e=d.createCommandEncoder();e.beginRenderPass({colorAttachments:[{view:k.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,1,1]}]}).end();d.queue.submit([e.finish()]);const x=flat();x.drawImage(c,0,0);log([...x.getImageData(3,1,1,1).data].join('.'))})().catch(log)", B),
    "worker": ("const w=new Worker(URL.createObjectURL(new Blob([`const c=new OffscreenCanvas(8,4),x=c.getContext('2d');x.fillStyle='lime';x.fillRect(0,0,8,4);const g=new OffscreenCanvas(8,4).getContext('webgl'),t=g.createTexture();g.bindTexture(3553,t);g.texImage2D(3553,0,6408,6408,5121,c);const b=g.createFramebuffer();g.bindFramebuffer(36160,b);g.framebufferTexture2D(36160,36064,3553,t,0);const p=new Uint8Array(4);g.readPixels(1,1,1,1,6408,5121,p);postMessage(p.join('.'))`])));w.onmessage=e=>log(e.data);w.onerror=e=>log(e.message)", G),
    # The same in 2D, as pages do that draw into a canvas nobody sees and show it then.
    "beside": ("const x=flat(1000,1000),y=flat(1000,1000);for(let i=0;i<300;i++){y.fillStyle=`rgb(${i%256},1,0)`;y.fillRect(0,0,1000,1000);x.drawImage(y.canvas,0,0)}log('shown',[...x.getImageData(5,5,1,1).data].join('.'))", "shown 43.1.0.255"),
    # What was handed on is given back at once, but nobody who still reads it may lose it.
    "bitmap-kept": ("(async()=>{const x=paint(flat()),b=await createImageBitmap(x.canvas),g=gl();texture(g,x.canvas);const y=flat();y.drawImage(b,0,0);y.drawImage(x.canvas,0,0);const t=texture(g,b),u=texture(g,b);y.clearRect(0,0,8,4);y.drawImage(b,0,0);log(at(g,t,[3,0])[0],at(g,u,[3,3])[0],[...y.getImageData(3,0,1,1).data].join('.'))})().catch(log)", f"{R} {G} {R}"),
    "two": ("(async()=>{const x=paint(flat()),g=gl(),d=await gpu(),q=gpuTexture(d),y=flat();y.drawImage(x.canvas,0,0);const t=texture(g,x.canvas);d.queue.copyExternalImageToTexture({source:x.canvas},{texture:q},[8,4]);const u=texture(gl(),x.canvas),h=gl(),v=texture(h,x.canvas);log(at(g,t,[3,0])[0],at(h,v,[3,3])[0],...await gpuAt(d,q,[3,0]),[...y.getImageData(3,3,1,1).data].join('.'))})().catch(log)", f"{R} {G} {R} {G}"),
    "sent": ("(async()=>{const x=paint(flat()),b=await createImageBitmap(x.canvas),w=new Worker(URL.createObjectURL(new Blob([`onmessage=e=>{const x=new OffscreenCanvas(8,4).getContext('2d');x.drawImage(e.data,0,0);x.clearRect(0,0,8,4);x.drawImage(e.data,0,0);postMessage([...x.getImageData(3,0,1,1).data].join('.'))}`])));w.onmessage=e=>{const g=gl();log(e.data,at(g,texture(g,b),[3,3])[0])};w.postMessage(b);const g=gl();texture(g,b);texture(g,x.canvas)})().catch(log)", f"{R} {G}"),
    # A pattern keeps its picture.
    "pattern": ("const y=flat(2,2);y.fillStyle='lime';y.fillRect(0,0,2,2);const x=flat(),p=x.createPattern(y.canvas,'repeat');x.drawImage(y.canvas,0,0);x.fillStyle=p;x.fillRect(0,0,4,4);x.getImageData(0,0,1,1);x.fillRect(4,0,4,4);log([...x.getImageData(6,2,1,1).data].join('.'))", "0.255.0.255"),
    # A picture that nobody has any more goes in both processes.
    "gone": ("const g=gl();let n=0;const go=()=>{for(let i=0;i<10;i++){const x=flat(1000,1000);x.fillRect(0,0,1000,1000);texture(g,x.canvas);g.deleteTexture(g.getParameter(32873))}if(++n<30)setTimeout(go);else log('all made',g.getError())};go()", "all made 0"),
}
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        body = P.get(self.path[1:], ("",))[0]
        b = ("<!DOCTYPE html><title>t</title><body><pre id=out></pre><script>" + START + "try{" + body + "}catch(e){log(e)}</script>").encode()
        self.send_response(200); self.send_header("Content-Type", "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=s.serve_forever, daemon=True).start(); bad = 0
for name, (_, want) in P.items():
    if sys.argv[2:] and name not in sys.argv[2:]: continue
    t = time.time(); r = subprocess.run([K, "--log", f"http://127.0.0.1:{s.server_address[1]}/{name}"], capture_output=True, text=True, timeout=100)
    ok = want in r.stdout and "crash" not in r.stderr; bad += not ok; took = f" {time.time() - t:.1f} s" + "".join(" " + l.strip() for l in (r.stdout + r.stderr).splitlines() if "often " in l)
    print(("ok   " if ok else "BAD  ") + name + took + ("" if ok else f": {(r.stdout + r.stderr)[-700:]!r}, wanted {want!r}"), flush=True)
s.shutdown(); print("all as wanted" if not bad else f"{bad} bad"); sys.exit(bool(bad))
