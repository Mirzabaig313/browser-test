#!/usr/bin/env python3
"""The same answer cut in every way: bytes that came must never lie unseen, whatever they came together with.

  python3 -I wire/checks/cuts.py PROGRAM [PAGES] [VARIANT...]     PROGRAM: owl-keeper, built with --features for-tests

Before that: a page that gets no answer is asked for a second time. Every address has a name of its own, so each request opens a connection. A request that takes more than 2 s is a fault."""
import json, os, random, socket, ssl, struct, subprocess, sys, tempfile, threading, time

LIMIT, EACH, SIDE = 2.0, 24, 4
TMP = tempfile.TemporaryDirectory(); D = TMP.name


def tool(*a): subprocess.run(["openssl", *a], check=True, capture_output=True, cwd=D)


def certificates():
    with open(D + "/own.cnf", "w") as f: f.write("[req]\ndistinguished_name=d\nx509_extensions=v\n[d]\n[v]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\nsubjectKeyIdentifier=hash\n")   # nothing of the computer's own configuration
    tool("req", "-config", "own.cnf", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "root.key", "-out", "root.pem", "-days", "3", "-subj", "/CN=owl test root")
    tool("req", "-config", "own.cnf", "-newkey", "rsa:2048", "-nodes", "-keyout", "leaf.key", "-out", "leaf.csr", "-subj", "/CN=cut.test")
    with open(D + "/leaf.ext", "w") as f: f.write("subjectAltName=DNS:cut.test,DNS:*.cut.test\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n")
    tool("x509", "-req", "-in", "leaf.csr", "-CA", "root.pem", "-CAkey", "root.key", "-CAcreateserial", "-days", "3", "-out", "leaf.pem", "-extfile", "leaf.ext")
    tool("x509", "-in", "root.pem", "-outform", "DER", "-out", "root.der")


def context(old, two):
    c = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); c.load_cert_chain(D + "/leaf.pem", D + "/leaf.key")
    if old: c.maximum_version = ssl.TLSVersion.TLSv1_2
    c.set_alpn_protocols(["h2"] if two else ["http/1.1"])
    return c


def frame(kind, flags, stream, body=b""): return struct.pack(">I", len(body))[1:] + bytes([kind, flags]) + struct.pack(">I", stream) + body


HEAD = b"\x88" + b"".join(b"\x00" + bytes([len(k)]) + k + bytes([len(v)]) + v for k, v in ((b"access-control-allow-origin", b"*"), (b"content-type", b"text/html")))
SET, PING, ROOM = frame(4, 0, 0, b"\0\3\0\0\0\x64"), frame(6, 0, 0, b"12345678"), frame(8, 0, 0, b"\0\1\0\0")
# How bytes leave: whole, one by one, or in pieces of any size with waits between them.
OUT = ("whole", "bytes", "pieces")
# HTTP/2: when the settings come. `with`: together with the end of the handshake and the tickets. `asked`: only with the answer, in one piece.
# `after`: the answer first, which is against the rules, so it may fail, but at once. `small`: every frame in several pieces of TLS.
# `hints`: an answer with 103 before the real one.
TWO = ("with", "asked", "after", "small", "pings", "hints")
ONE = ("length", "chunked", "end")
KINDS = [f"{v}-{o}-{t}" for v in TWO + ONE for o in OUT for t in ("new", "old")]


class Line:
    """TLS where the test decides which bytes go together."""
    def __init__(self, s, out, ctx):
        self.s, self.out, self.i, self.o = s, out, ssl.MemoryBIO(), ssl.MemoryBIO(); self.t = ctx.wrap_bio(self.i, self.o, server_side=True)
        s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1); s.settimeout(30)
    def flush(self):
        b = self.o.read()
        if self.out == "bytes":
            if len(b) > 900: self.s.sendall(b[:-300]); b = b[-300:]
            for i in range(len(b)): self.s.sendall(b[i:i + 1])
        elif self.out == "pieces":
            while b:
                n = random.choice((1, 5, 6, 17, 300, 1400, 5000)); self.s.sendall(b[:n]); b = b[n:]
                if random.random() < .3: time.sleep(random.random() * .01)
        else: self.s.sendall(b)
    def more(self):
        b = self.s.recv(65536)
        if not b: raise EOFError
        self.i.write(b)
    def greet(self):
        while True:
            try: self.t.do_handshake(); return
            except ssl.SSLWantReadError: self.flush(); self.more()
    def read(self):
        while True:
            try: return self.t.read(65536)
            except ssl.SSLWantReadError: self.more()


def serve(s, contexts, page):
    try:
        hello = s.recv(4096, socket.MSG_PEEK); end = time.time() + 5
        while b".cut.test" not in hello and time.time() < end: time.sleep(.001); hello = s.recv(4096, socket.MSG_PEEK)
        name = hello[:hello.index(b".cut.test")].decode("latin1")
        if "mute" in name: return mute(s, name[name.index("mute"):], contexts)
        name = next(k for k in KINDS if k in name[-40:])
        how, out, tls = name.split("-"); two = how in TWO; l = Line(s, out, contexts[tls == "old", two]); l.greet()
        put = l.t.write
        if two:
            if how in ("with", "pings", "hints"): put(SET)
            if how == "small":
                for i in range(len(SET)): put(SET[i:i + 1])
            l.flush(); b, met, first = b"", False, True
            while True:
                b += l.read()
                if not met and len(b) >= 24: b, met = b[24:], True
                while met and len(b) >= 9 and len(b) >= 9 + int.from_bytes(b[:3], "big"):
                    n = int.from_bytes(b[:3], "big"); k, flags, sid, text = b[3], b[4], int.from_bytes(b[5:9], "big"), b[9:9 + n]; b = b[9 + n:]
                    if k == 4 and not flags & 1: put(frame(4, 1, 0))
                    if k == 6 and not flags & 1: put(frame(6, 1, 0, text))
                    if k != 1: continue
                    a = [frame(1, 4, sid, HEAD), frame(0, 0, sid, page[:40]), frame(0, 0, sid, page[40:]), frame(0, 1, sid)]
                    if how == "hints": a.insert(0, frame(1, 4, sid, b"\x08\x03103"))
                    if first and how == "asked": a.insert(0, SET)
                    if first and how == "after": a.append(SET)
                    if how == "pings": a = [x for y in a for x in (PING, y, ROOM)]
                    first = False
                    for x in ([b"".join(a)] if how in ("with", "asked", "after") else a):
                        if how == "small":
                            for i in range(0, len(x), 7): put(x[i:i + 7])
                        else: put(x)
                l.flush()
        l.flush(); b = b""
        while True:
            b += l.read()
            while b"\r\n\r\n" in b:
                b = b[b.index(b"\r\n\r\n") + 4:]; h = b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nAccess-Control-Allow-Origin: *\r\n"
                if how == "length": put(h + b"Content-Length: %d\r\n\r\n" % len(page) + page)
                elif how == "chunked": put(h + b"Transfer-Encoding: chunked\r\n\r\n%x\r\n" % len(page) + page + b"\r\n0\r\n\r\n")
                else: put(h + b"Connection: close\r\n\r\n" + page); l.flush(); s.shutdown(socket.SHUT_WR); return
                l.flush()
    except (OSError, EOFError, ssl.SSLError, StopIteration, ValueError): pass
    finally: s.close()


seen = {}
def mute(s, name, contexts):
    """Greets and answers pings, but not the request: `first`: on the first connection, `late`: there after 7 s, and never on the second."""
    _, how, which = name.split("-"); n = seen.setdefault(name, []); n.append(time.time()); me = len(n); two = how == "two"
    l = Line(s, "whole", contexts[False, two]); l.greet(); s.settimeout(.2); b, met, asked, done = b"", False, None, False
    if two: l.t.write(SET); l.flush()
    text = f"<title>mute</title><p>answer {me}".encode(); end = time.time() + 25
    while time.time() < end:
        if asked is not None and not done and (me == 2 and which == "first" or me == 1 and which == "late" and time.time() > n[0] + 7):
            done = True; l.t.write(frame(1, 4, asked, HEAD) + frame(0, 1, asked, text) if two else b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: %d\r\n\r\n" % len(text) + text); l.flush()
        try: b += l.read()
        except TimeoutError: continue
        if not two: asked = 0 if b"\r\n\r\n" in b else None; continue
        if not met and len(b) >= 24: b, met = b[24:], True
        while met and len(b) >= 9 and len(b) >= 9 + int.from_bytes(b[:3], "big"):
            z = int.from_bytes(b[:3], "big"); k, flags, sid, body = b[3], b[4], int.from_bytes(b[5:9], "big"), b[9:9 + z]; b = b[9 + z:]
            if k == 6 and not flags & 1: l.t.write(frame(6, 1, 0, body)); l.flush()
            if k == 4 and not flags & 1: l.t.write(frame(4, 1, 0)); l.flush()
            if k == 1: asked = sid


def main():
    program, pages, only = os.path.abspath(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else 6, sys.argv[3:]
    certificates(); contexts = {(o, t): context(o, t) for o in (False, True) for t in (False, True)}
    l = socket.create_server(("127.0.0.1", 0), backlog=512); port = l.getsockname()[1]
    kinds = [k for k in KINDS if not only or any(o in k for o in only)]
    page = f"""<title>cuts</title><p id=o>waits</p><script>
(async()=>{{const all={json.dumps(kinds)},kinds=[...Array({EACH})].map(()=>all[Math.floor(Math.random()*all.length)]),bad=[];let n=0,most=0;
await Promise.all(kinds.map(async k=>{{const t=performance.now();let r="";
try{{await(await fetch("https://"+Math.random().toString(36).slice(2,9)+k+".cut.test:{port}/x")).text()}}catch(e){{r=e.message}}
const d=performance.now()-t;n++;most=Math.max(most,d);if(d>{LIMIT * 1000}||(r&&!k.startsWith("after")))bad.push(k+" "+Math.round(d)+" ms "+r)}}));
o.textContent=JSON.stringify({{n,most:Math.round(most),bad}})}})()</script>""".encode()
    def take():
        while True: threading.Thread(target=serve, args=(l.accept()[0], contexts, page), daemon=True).start()
    threading.Thread(target=take, daemon=True).start()
    env = {**os.environ, "OWL_WIRE_TEST_HOSTS": "cut.test=127.0.0.1", "OWL_WIRE_TEST_ROOT": D + "/root.der"}
    total, most, bad = [0], [0], []
    good = [k for k in kinds if not k.startswith("after")]
    def one(side):
        p = subprocess.Popen([program, *os.environ.get("MORE", "").split()], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=open(os.environ["LOG"] + str(side), "w") if "LOG" in os.environ else subprocess.DEVNULL, env=env); n = [0]
        def rpc(method, params):
            n[0] += 1; p.stdin.write((json.dumps({"jsonrpc": "2.0", "id": n[0], "method": method, "params": params}) + "\n").encode()); p.stdin.flush(); return json.loads(p.stdout.readline())
        rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}); p.stdin.write(b'{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
        for i in range(side, pages, SIDE):
            k = good[i % len(good)]; t = time.time(); r = rpc("tools/call", {"name": "open", "arguments": {"url": f"https://p{i}{k}.cut.test:{port}/"}})["result"]; text = r["content"][0]["text"]
            if '{"n"' not in text: bad.append(f"page {k} {time.time() - t:.1f} s: {text[:200]}"); continue
            j = json.loads(text[text.index('{"n"'):text.rindex("}") + 1].replace("\\", "")); total[0] += j["n"] + 1; most[0] = max(most[0], j["most"]); bad.extend(j["bad"])
        p.stdin.close(); p.wait(5)
    def again():
        """A page without an answer is asked for once more after 5 s, the first answer counts, and there is never a third."""
        log = open(D + "/log", "w+"); p = subprocess.Popen([program, "--log"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, env=env)
        def say(i, method, params): p.stdin.write((json.dumps({"jsonrpc": "2.0", "id": i, "method": method, "params": params}) + "\n").encode()); p.stdin.flush(); return json.loads(p.stdout.readline())
        say(1, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}); p.stdin.write(b'{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
        for i, (which, want, low, high) in enumerate((("first", "answer 2", 4.8, 6), ("late", "answer 1", 6.8, 8), ("never", "also not when it was asked for a second time", 18, 22))):
            for how in ("two", "one"):
                t = time.time(); text = say(9, "tools/call", {"name": "open", "arguments": {"url": f"https://mute-{how}-{which}.cut.test:{port}/"}})["result"]["content"][0]["text"]; t = time.time() - t
                n = len(seen[f"mute-{how}-{which}"])
                if want not in text or not low < t < high or n != 2: bad.append(f"mute {how} {which}: {t:.1f} s, {n} connections, {text[:150]}")
        p.stdin.close(); p.wait(5); log.seek(0); n = log.read().count("asked for a second time")
        if n != 4: bad.append(f"the log says it {n} times, not 4")
    if not only: again()
    sides = [threading.Thread(target=one, args=(s,)) for s in range(SIDE)]
    for s in sides: s.start()
    for s in sides: s.join()
    print(f"{total[0]} connections, {len(kinds)} ways, the slowest answer {most[0]} ms, {len(bad)} bad")
    for b in bad[:20]: print("BAD ", b)
    sys.exit(bool(bad))


main()
