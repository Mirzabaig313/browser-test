#!/usr/bin/env python3
"""wasm.py KEEPER [CHROME]   what WebAssembly can do in a page, and how fast it is beside the same work in JavaScript.

KEEPER is the folder with owl-keeper; with CHROME it asks that program instead. The modules are written as text in wasm/*.wat; `wat2wasm` makes them new. It ends with 1 when something is BAD.
What JavaScriptCore does not have is said as `none`, and is no fault of ours: a page asks for it and takes another way."""
import html, http.server, json, os, re, subprocess, sys, tempfile, threading

HERE = os.path.dirname(os.path.abspath(__file__))
MODULES = {n: open(f"{HERE}/wasm/{n}.wasm", "rb").read() for n in ("work", "thread")}
PAGE = r"""<!doctype html><meta charset=utf-8><body>HOLD<script type=module>
const say = (name, x) => { const p = document.createElement('p'); p.textContent = name + ' = ' + x; document.body.append(p); };
const one = async (name, f) => { try { say(name, await f()); } catch (e) { say(name, 'threw ' + (e?.stack ? e + ' ' + e.stack.split('\n')[0] : e)); } };
const bytes = (s) => Uint8Array.from(s.trim().split(/\s+/), (x) => parseInt(x, 16)), H = '00 61 73 6d 01 00 00 00 ';
const js = { say: (n) => n * 2, fail: () => { throw new Error('ours'); } };
let x;
await one('streaming', async () => { const r = await WebAssembly.instantiateStreaming(fetch('/work.wasm'), { js }); x = r.instance.exports; return x.both(); });
await one('streaming of the wrong kind', async () => { try { await WebAssembly.compileStreaming(fetch('/plain.wasm')); return 'taken'; } catch (e) { return e.name; } });
x ??= (await WebAssembly.instantiate(await (await fetch('/work.wasm')).arrayBuffer(), { js })).instance.exports;
await one('exception inside', () => x.caught());
await one('exception of the script', () => x.caught_js());
await one('exception to the script', () => { try { x.throws(12); } catch (e) { return e instanceof WebAssembly.Exception && e.is(x.wrong) && e.getArg(x.wrong, 0); } });
await one('tail call', () => x.down(200000));
await one('64 bits', () => x.big(1n << 60n));
await one('a call back', () => x.asks(21));
await one('no end', () => { try { x.deep(1); } catch (e) { return e.name; } });
await one('past the end', () => { try { x.past(); } catch (e) { return e.name; } });
await one('memory at once', () => { x.fill(); return new Uint8Array(x.memory.buffer).slice(0, 65).join('').replace(/9{64}0/, 'right'); });
await one('growing', () => { const old = x.memory.buffer; x.memory.grow(3); return old.byteLength + ' ' + x.memory.buffer.byteLength; });
await one('SIMD', () => x.lanes());
await one('reference', () => { const o = {}; return x.ref(o) === o; });
await one('table', () => { x.table.set(1, x.lanes); return x.table.get(1)() + ' ' + x.table.get(2); });
// Modules that wat2wasm cannot write.
await one('struct and array (GC)', () => new WebAssembly.Instance(new WebAssembly.Module(bytes(H + '01 0b 02 5f 02 7f 01 7f 00 60 00 01 7f 03 02 01 01 07 05 01 01 66 00 00 0a 12 01 10 00 41 05 41 06 fb 00 00 fb 02 00 01 41 01 6a 0b'))).exports.f());
await one('exceptions of the new kind', () => new WebAssembly.Instance(new WebAssembly.Module(bytes(H + '01 09 02 60 01 7f 00 60 00 01 7f 03 02 01 01 0d 03 01 00 00 07 05 01 01 66 00 00 0a 16 01 14 00 02 7f 1f 40 01 00 00 00 41 29 08 00 0b 00 0b 41 01 6a 0b'))).exports.f());
await one('relaxed SIMD', () => new WebAssembly.Instance(new WebAssembly.Module(bytes(H + '01 05 01 60 00 01 7d 03 02 01 00 07 05 01 01 66 00 00 0a 1f 01 1d 00 43 00 00 00 40 fd 13 43 00 00 40 40 fd 13 43 00 00 80 40 fd 13 fd 85 02 fd 1f 00 0b'))).exports.f());
await one('64 bit memory', () => new WebAssembly.Instance(new WebAssembly.Module(bytes(H + '01 05 01 60 00 01 7f 03 02 01 00 05 03 01 04 01 07 05 01 01 66 00 00 0a 10 01 0e 00 42 08 41 07 36 02 00 42 08 28 02 00 0b'))).exports.f());
await one('several memories', () => new WebAssembly.Instance(new WebAssembly.Module(bytes(H + '01 05 01 60 00 01 7f 03 02 01 00 05 05 02 00 01 00 01 07 05 01 01 66 00 00 0a 12 01 10 00 41 00 41 07 36 42 01 00 41 00 28 42 01 00 0b'))).exports.f());
await one('waiting for a promise (JSPI)', async () => { const i = await WebAssembly.instantiate(await (await fetch('/work.wasm')).arrayBuffer(), { js: { ...js, say: new WebAssembly.Suspending(async (n) => { await new Promise((y) => setTimeout(y, 20)); return n * 2; }) } }); return WebAssembly.promising(i.instance.exports.asks)(21); });
await one('shared memory, alone', async () => { const m = new WebAssembly.Memory({ initial: 1, maximum: 4, shared: true }), i = await WebAssembly.instantiate(await (await fetch('/thread.wasm')).arrayBuffer(), { js: { memory: m } }); i.instance.exports.add(5);
  return i.instance.exports.read() + ' ' + Object.prototype.toString.call(m.buffer); });
await one('shared memory, a module of it', async () => { try { await WebAssembly.compileStreaming(fetch('/thread.wasm')); return 'made'; } catch (e) { return e.name + (/JIT/.test(e.message) ? ' and why' : ' ' + e.message); } });
await one('shared memory, isolated', () => typeof SharedArrayBuffer + ' ' + crossOriginIsolated);
await one('shared memory to a worker', () => { const w = new Worker(URL.createObjectURL(new Blob(['']))); try { w.postMessage(new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true })); return crossOriginIsolated; } catch (e) { return e.name; } });
await one('threads', async () => {
  if (!crossOriginIsolated) return 'only for a page apart from all others';
  const module = await WebAssembly.compileStreaming(fetch('/thread.wasm')), memory = new WebAssembly.Memory({ initial: 1, maximum: 4, shared: true }), me = new WebAssembly.Instance(module, { js: { memory } }).exports;
  const source = "onmessage = (e) => { try { const x = new WebAssembly.Instance(e.data.module, { js: { memory: e.data.memory } }).exports; if (e.data.wait) { postMessage('waits'); postMessage('woken ' + x.wait(5000000000n)); } else { x.add(50000); postMessage('done'); } } catch (e) { postMessage('threw ' + e); } }";
  const start = (more, all) => new Promise((y) => { const w = new Worker(URL.createObjectURL(new Blob([source]))), l = []; w.onerror = (e) => y('failed ' + e.message); w.onmessage = (e) => { l.push(e.data); if (e.data === 'waits') setTimeout(() => me.wake(), 100); if (l.length === all || /threw/.test(e.data)) { w.terminate(); y(l.join(' ')); } }; try { w.postMessage({ module, memory, ...more }); } catch (e) { y('threw ' + e); } });
  const l = await Promise.all([1, 2, 3, 4].map(() => start({}, 1))); return l.join(' ') + ' ' + me.read() + ', ' + await start({ wait: true }, 2); });
await one('speed', async () => {
  const N = 16384, a = new Float32Array(x.memory.buffer, 0, N), b = new Float32Array(x.memory.buffer, 65536, N); for (let i = 0; i < N; i++) { a[i] = i % 7; b[i] = i % 5; }
  const dot = (n, times) => { let s = 0; for (; times > 0; times--) { s = 0; for (let i = 0; i < n; i++) s = Math.fround(s + Math.fround(a[i] * b[i])); } return s; };
  const three = [dot, x.dot, x.dot4], best = [1e9, 1e9, 1e9], right = new Set(), T = TIMES;
  for (let r = 0; r < 7; r++) for (let k = 0; k < 3; k++) { const t = performance.now(); right.add(three[k](N, T)); best[k] = Math.min(best[k], performance.now() - t); }
  return `${best.map((t) => (t * 1000 / T).toFixed(1)).join(' ')} us, ${right.size === 1 ? 'same' : 'different'} answers`; });
document.title = 'done'; fetch('/done');
</script>"""
WANT = {"streaming": "7", "streaming of the wrong kind": "TypeError", "exception inside": "42", "exception of the script": "7", "exception to the script": "12", "tail call": "5", "64 bits": "3458764513820540928",
        "a call back": "42", "no end": "RangeError", "past the end": "RuntimeError", "memory at once": "right", "growing": "0 327680", "SIMD": "13", "reference": "true", "table": "13 null", "struct and array (GC)": "7", "exceptions of the new kind": "42", "relaxed SIMD": "10",
        "64 bit memory": "7", "several memories": "7", "waiting for a promise (JSPI)": "42",
        "shared memory, alone": "5 [object SharedArrayBuffer]", "shared memory, a module of it": "made"}
# The JavaScriptCore of macOS has no shared memory while its compiler is off, see NOTES.md.
if sys.platform == "darwin" and len(sys.argv) < 3: WANT |= {"shared memory, alone": "threw RangeError", "shared memory, a module of it": "CompileError and why"}
# A page is apart from all others when its server says so. Ours has no such pages yet, so also there no memory is shared between threads.
ALONE = {"shared memory to a worker": "DataCloneError", "threads": "only for a page apart from all others"}
if sys.platform == "darwin": ALONE["shared memory to a worker"] = "RangeError"
APART = {"shared memory to a worker": "true", "threads": "done done done done 200000, waits woken 0"}


class H(http.server.BaseHTTPRequestHandler):
    def log_message(s, *a): pass
    def do_GET(s):
        # Chrome gives its page out when everything is loaded: this picture is, once the page is done.
        if s.path == "/done": done.set()
        if s.path == "/hold": done.wait(20)
        n = s.path.strip("/").removesuffix(".wasm"); page = s.path in ("/", "/apart")
        b = PAGE.replace("HOLD", "<img src=/hold>" if len(sys.argv) > 2 else "").replace("TIMES", "400" if len(sys.argv) > 2 else "20").encode() if page else MODULES.get("work" if n == "plain" else n, b"")
        s.send_response(200 if b else 404); s.send_header("Content-Type", "text/html" if page else "text/plain" if n == "plain" else "application/wasm"); s.send_header("Content-Length", str(len(b)))
        if s.path == "/apart": s.send_header("Cross-Origin-Opener-Policy", "same-origin"); s.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        s.end_headers(); s.wfile.write(b)


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=server.serve_forever, daemon=True).start()
bad, done = 0, threading.Event()
for path in "/", "/apart":
    done.clear(); url = f"http://127.0.0.1:{server.server_port}{path}"
    if len(sys.argv) > 2:
        with tempfile.TemporaryDirectory() as d: t = subprocess.run([sys.argv[2], "--headless=new", "--user-data-dir=" + d, "--no-first-run", "--dump-dom", url], capture_output=True, text=True, timeout=60).stdout
        t = html.unescape(re.sub("<[^>]*>", "", t[t.rfind("</script>"):].replace("</p>", "\n")))
    else:
        p = subprocess.Popen([sys.argv[1] + "/owl-keeper", "--script-seconds", "20"], stdin=-1, stdout=-1, stderr=subprocess.DEVNULL, text=True); t = ""
        for i, (tool, a) in enumerate((("open", {"url": url}), ("read", {}))):
            p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": i, "method": "tools/call", "params": {"name": tool, "arguments": a}}) + "\n"); p.stdin.flush()
            t = "\n".join(c.get("text", "") for c in json.loads(p.stdout.readline())["result"]["content"])
        p.stdin.close(); p.wait(timeout=20)
    got = dict(re.findall(r"^\W*(.+?) = (.*)$", t, re.M)); print(f"== {path}", "" if got else t[:800])
    want = WANT | (APART if path == "/apart" and len(sys.argv) > 2 else ALONE)
    for k in dict.fromkeys([*want, *got]):
        ok = got.get(k) == want.get(k, got.get(k)) or want.get(k, '').startswith('threw') and (got.get(k) or '').startswith(want[k]); bad += not ok; print("ok  " if ok else "BAD ", k, "=", got.get(k), flush=True)
sys.exit(bool(bad))
