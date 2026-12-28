#!/usr/bin/env python3
"""Answers that come while a script waits for another one: each must be heard once, and in the order in which it came.

  python3 -I checks/early.py PAGE_PROGRAM [ROUNDS]

This program takes the place of the keeper, so that it decides what comes when. A page asks for many files; scripts wait for an answer
(`open(..., false)` and `document.cookie`) at the beginning, and again inside of what is called when a file has come."""
import json, random, re, select, struct, subprocess, sys, time

PROGRAM, ROUNDS = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 20
FILES = 60
PAGE = """<!doctype html><p id=out></p><script>
const heard = [], wait = (n) => { const x = new XMLHttpRequest(); x.open('GET', '/wait/' + n, false); x.send(); if (x.responseText !== 'wait ' + n) heard.push('WRONG ' + x.responseText); };
const nested = NESTED;
for (let i = 0; i < FILES; i++) {
  const mine = i % 3 === 0 ? (f) => fetch('/file/' + i).then((r) => r.text()).then(f) : (f) => { const x = new XMLHttpRequest(); x.open('GET', '/file/' + i); x.onload = () => f(x.responseText); x.send(); };
  mine((t) => { heard.push(t); for (const n of nested[i] ?? []) n < 0 ? document.cookie = 'c' + -n + '=1' : wait(n); out.textContent = heard.join(' '); });
}
wait(0);
</script>"""

def frame(j, body=b""): h = json.dumps(j).encode(); return struct.pack("<II", len(h), len(body)) + h + body

def play(seed):
    r = random.Random(seed)
    nested, last = {}, 0
    for i in r.sample(range(FILES), 12):
        nested[i] = []
        for _ in range(r.randint(1, 3)): last += 1; nested[i].append(last if r.random() < .7 else -last)
    page = PAGE.replace("NESTED", json.dumps(nested)).replace("FILES", str(FILES)).encode()
    p = subprocess.Popen([PROGRAM, "--page"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    tell = lambda *a: (p.stdin.write(frame(*a)), p.stdin.flush())
    tell({"do": "open", "url": "http://a.test/", "agent": "test", "status": 200, "head": [["content-type", "text/html"]], "store": None, "referrer": "", "cookies": "", "jump": True, "memory_mb": 500, "script_seconds": 5}, page)
    got = lambda j, text: tell({"do": "got", "id": j["id"], "status": 200, "head": [["content-type", "text/plain"]], "url": j["url"], "type": "basic", "redirected": False, "cookies": ""}, text.encode())
    buffer, open_, sent, end = bytearray(), [], [], time.time() + 20
    def some(n):
        for _ in range(min(n, len(open_))):
            j = open_.pop(r.randrange(len(open_))); sent.append(j["url"].split("/")[-1]); got(j, sent[-1])
    while time.time() < end:
        if not select.select([p.stdout], [], [], .05)[0]:
            if open_: some(r.randint(1, 9))
            continue
        data = p.stdout.read1(1 << 20)
        if not data: return f"the page process ended: {p.stderr.read().decode()[:300]}"
        buffer += data
        while len(buffer) >= 8 and len(buffer) >= 8 + sum(struct.unpack_from("<II", buffer)):
            a, b = struct.unpack_from("<II", buffer); j = json.loads(bytes(buffer[8:8 + a])); del buffer[:8 + a + b]
            if j["do"] == "fetch" and "/file/" in j["url"]: open_.append(j)
            elif j["do"] == "fetch":
                some(r.randint(0, 14)); got(j, "wait " + j["url"].split("/")[-1])
                # Every second time all the rest comes right behind it, and then nothing more: what a script takes while it waits must not be waited for again.
                if seed % 2: some(FILES)
            elif j["do"] == "cookie": some(r.randint(0, 14)); tell({"do": "got", "id": j["id"], "cookies": j["set"]})
            elif j["do"] == "calm" and not open_: tell({"do": "text", "n": 1})
            elif j["do"] == "answer":
                p.kill(); text = json.dumps(j); heard = re.search(r"[\d ]{50,}", text)[0].split() if "WRONG" not in text else []
                if "WRONG" in text: return f"a wait got the wrong answer: {text[:300]}"
                # What `fetch` gives comes one promise later than what XMLHttpRequest calls, so each kind has its own order.
                for kind in (0, 1):
                    one = lambda l: [x for x in l if x.isdigit() and (int(x) % 3 == 0) == (kind == 0)]
                    if one(sent) != one(heard): return f"sent {one(sent)}\n heard {one(heard)}"
                return "" if len(sent) == FILES else f"only {len(sent)} were asked for"
    p.kill(); return f"not finished after 20 s; sent {len(sent)}"

bad = 0
for i in range(ROUNDS):
    why = play(i)
    if why: bad += 1; print(f"BAD  round {i}: {why}"[:900], flush=True)
print(f"{ROUNDS - bad} of {ROUNDS} rounds right"); sys.exit(bad > 0)
