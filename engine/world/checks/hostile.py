#!/usr/bin/env python3
"""What a page can do to the shared tree. It needs a page process that reads its JavaScript from a folder (build.py -t).

  python3 -I checks/hostile.py PROGRAM WORLD_JS [FROM TO]

1. The functions of the tree are given to the page, with random and wrong numbers (rounds FROM to TO). Each round has to be finished, or the
   page process has to end by a check of its own: never a wrong memory access, never a round that does not end.
2. Without them, a page tries to get at the lists or the functions in all ways that we know (hostile.html). It must find nothing.
   With a list left lying about on purpose the same page must find it, or the test is worth nothing.
3. The process that draws a picture gets the piece of a page with wrong bytes in it (as many rounds). It has to give a picture or an error, or end
   by a check of its own."""
import collections, json, os, random, re, select, shutil, struct, subprocess, sys, tempfile, time

# The functions that pack a page for a picture, in every order and with every number. Those that draw must refuse: no picture is made in a page.
PICTURE = """<!doctype html><body><script>
const n=__n;let s=SEED;const r=(k)=>{s=(s*1103515245+12345)&0x7fffffff;return (s>>8)%k};
document.body.innerHTML='<div class=a id=x><p>one<b>two</b><img src=a.png width=9><canvas width=4 height=4></canvas></p><textarea>x</textarea></div><table><td>1</table>'.repeat(9)+'<iframe srcdoc="<p>in<iframe></iframe>"></iframe>'.repeat(3);
const good=(SEED>>3)%4!==0,num=()=>good||r(3)?r(n.tCount()):[0,-1,NaN,4294967295,2147483647,1.5,'2',null,n.tCount()+r(60)][r(9)];
// Documents, which a number by chance never is: 9 is one.
const docs=[];for(let i=0;i<4;i++)docs.push(n.tNode(9,0,0));const doc=()=>r(4)?docs[r(4)]:num();
const side=()=>good||r(3)?1+r(300):[0,-1,NaN,4096,4097,4294967295,1e9,null][r(8)],bytes=()=>[new ArrayBuffer(r(99)),new Uint8Array(400),null,undefined,'x',{}][r(6)];
if(good||r(2))n.kBegin(false,false);
for(let i=0;i<400;i++){try{switch(r(11)){
case 0:if(!r(5))n.kBegin(!!r(2),!!r(2));break;case 1:n.kLend(num(),['','class','style','src','id'][r(5)],['a','width:9999999px;float:left','a.png','-1','\\ud800'][r(5)]);break;case 2:n.kJoin(num(),num(),!!r(2));break;
case 3:n.kType(num(),'typed');break;case 4:{const w=1+r(8),h=1+r(8);good?n.kShot(num(),w,h,new ArrayBuffer(w*h*4)):n.kShot(num(),side(),side(),bytes())}break;case 5:n.kFile('blob:x','image/png',bytes());break;
case 6:r(3)?0:n.kScroll(num(),[0,-1,NaN,1e30,40][r(5)],[0,-1,NaN,1e30,99][r(5)]);n.kFrame(num(),doc(),!!r(2),!!r(2));break;case 7:n.kPack([1,doc(),num()].slice(0,1+r(3)).join(' '),num(),num(),!!r(2),'{}',[num(),r(9),num(),num()].slice(0,r(5)).join(' '));break;
case 8:{const f=['pOpen','pImports','pSheet','pSheets','pDraw','pFile','pPaint','pSize','pDoc','pWindow'][r(10)];let bad=false;try{n[f](bytes(),num(),num(),num());bad=true}catch{}if(bad)console.log('uncaught '+f+' in a page')}break;
default:if(!r(9))n.kEnd();else if(!r(4))document.body.append(document.createElement('i'));else if(!r(4))n.tOut(num())}}catch(e){if(!(e instanceof Error))console.log('uncaught '+e)}}
try{n.kEnd()}catch{}
</script><p>finished"""

ROUND = """<!doctype html><body><script>
const n=__n;let s=SEED;const r=(k)=>{s=(s*1103515245+12345)&0x7fffffff;return (s>>8)%k};
document.body.innerHTML='<div class="a b" id=x><p>one<b>two</b></p><ul><li>1<li>2</ul><template><i>t</i></template></div>'.repeat(30);
const count=()=>n.tCount();
const num=()=>[()=>r(count()),()=>r(count()),()=>count()+r(60),()=>0,()=>-1,()=>NaN,()=>2147483647,()=>4294967295,()=>4000000,()=>r(0x7fffffff),()=>1.5,()=>'2',()=>null,()=>({valueOf(){return 3}})][r(14)]();
const good=(SEED>>3)%4!==0,any=()=>good||r(3)?r(count()):num();
const keys=['*','p','b','\\u0001x','p\\u0001li\\u0001x\\u0001a\\u0001id','',',','\\u0001\\u0001\\u0001'];const views=[];
const parsers=[],mine=()=>parsers.length&&(good||r(9))?parsers[r(parsers.length)]:good?-2:any();
for(let i=0;i<4000;i++){const a=any(),b=any();try{switch(r(26)){
case 0:case 1:n.tPut(a,b,r(2)?0:any());break;case 2:n.tOut(a);break;case 3:if(!r(9))n.tFree(a,!!r(2));break;case 4:if(!good)n.tMove(a,b,r(2)?0:any());break;case 5:n.tCopy(a,!!r(2));break;
case 6:n.tTake(a,!!r(2));break;case 7:n.tText(a);break;case 8:n.tId(a,'x',!!r(2));break;case 9:n.tSetId(a,r(2)?'x':'q'+i);break;case 10:if(!r(9))parsers.push(n.tParse('<b><table>a<tr><td id=x>x</b><script>1<\\/script><template><p>'.repeat(r(5)+1),r(2)?'':'h:div',!!r(2),!!r(2),a)>>2);break;
case 11:case 12:{const k=mine();if(k!==-2&&n.tRun(k,b,r(8))%8===0)parsers.splice(parsers.indexOf(k),1)}break;case 13:{const k=mine();if(k!==-2)n.tRare(k)};break;case 14:{const k=mine();if(k!==-2)n.tNewIds(k)};break;case 15:n.tRoots();break;case 16:n.tIdOf(a);break;case 17:n.tSay(a,'text '+i);break;
case 18:n.tFind(a,keys[r(keys.length)],r(2)?4000000:9,r(2)?0:b);break;case 19:n.tAhead(mine());break;case 20:n.tSize(a,!!r(2));break;case 21:if(!r(9))views.push(n.tView(good?r(6):num(),good?r(count()+99):num()));break;case 22:good?n.tNode(1+2*r(2),r(9),r(4)):n.tNode(num(),num(),num());break;case 23:n.tName(good?r(20):a);break;case 24:n.tAtom('t'+r(50));break;
default:{const v=views[r(views.length)];if(v)v[r(v.length+9)]}}}catch(e){if(!(e instanceof Error)&&!(e instanceof TypeError))console.log('uncaught '+e)}}
</script><p>finished"""
# The same while the page is measured, so that `looks` has seen another tree than there is now.
MEASURE = ROUND.replace("switch(r(26)){", """switch(r(46)){
case 26:if(!r(good?40:9))n.gEnd();n.gBegin(!!r(2),!!r(2),good||r(3)?1280:num(),good||r(3)?800:num());break;case 27:n.gLend(any(),['','class','style','id','width'][r(5)],['a b','position:absolute;width:9999999px;float:left','x','-1','\\ud800'][r(5)]);break;
case 28:n.gKeep(any(),['','class ','id style '][r(3)]);break;case 29:if(!r(9))n.gJoin(a,b,!!r(2));break;case 30:n.gSheet(r(9),['.a{width:50%}','p,b{display:flex}','li:nth-child(2){position:fixed;top:1e30px}','@import "x";*{float:left}'][r(4)],'http://a/',good?0:any());break;
case 31:n.gSheets(r(3)?1:any(),'1 2 '+r(9));break;case 32:n.gDrop(any());break;case 33:n.gFollow();break;case 34:if(!r(3))n.gFollow();n.gAsk(good?r(5):num(),a,good?r(1280):num(),good?r(800):num());break;case 35:n.gStyle(a,good?r(4):num(),['width','color','x'][r(3)]);break;case 36:n.gScroll(any(),[0,-1,NaN,1e30,40,Infinity][r(6)],[0,-1,NaN,1e30,99,'x'][r(6)]);break;case 37:n.gMissing(r(3)?2400:num(),!!r(2));break;case 38:{const l=n.gMissing(1e9,true);n.gKnow(l.length&&r(3)?l[2]:num(),r(3)?r(500):num(),r(3)?r(500):num());break;}
case 39:case 40:{const d=globalThis.docs??=[];if(d.length<6||!r(6))d.push(n.tNode(9,0,0));const o=()=>good||r(3)?d[r(d.length)]:num();if(!r(3))n.tPut(o(),b,0);n.gFrame(r(4)?a:o(),o(),!!r(2),!!r(2));break;}case 41:n.gUnframe(docs[r(docs.length)]);break;case 42:n.gFit(r(4)?docs[r(docs.length)]:num());break;
case 43:n.gFace(r(3)?docs[r(docs.length)]:good?1:num());break;case 44:{const o=docs[r(docs.length)];n.gFollow();n.gAsk(4,o,r(900),r(700));if(!r(9))n.tFree(o);break;}
case 45:good?n.gWindow([390,980,1280][r(3)],[844,800][r(2)],1+r(2),!!r(2),!!r(2),!!r(2)):n.gWindow(num(),num(),num(),!!r(2),!!r(2),!!r(2));break;""")
assert MEASURE != ROUND


# What the page finds everywhere: made for it at this moment, or only the name of a class.
SCRIPT_SECONDS = 20
KNOWN = ["window.ArrayBuffer.prototype [object ArrayBuffer]", "window.TextEncoder.prototype.encode() [object Uint8Array]"]


def message(j, b=b""):
    h = json.dumps(j).encode()
    return struct.pack("<II", len(h), len(b)) + h + b


def run(program, js, html, seconds):
    """How it ended, what it said, and its errors."""
    p = subprocess.Popen([program, "--page"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=dict(os.environ, OWL_WORLD_JS=js))
    p.stdin.write(message({"do": "open", "url": "http://a.test/", "agent": "t", "status": 200, "head": [["content-type", "text/html"]], "store": None, "referrer": "",
                           "cookies": "", "jump": True, "memory_mb": 900, "script_seconds": SCRIPT_SECONDS}, html.encode()))
    p.stdin.flush()
    out, end, how = b"", time.time() + seconds, "does not end"
    while time.time() < end:
        if not select.select([p.stdout], [], [], .2)[0]:
            continue
        more = p.stdout.read1(1 << 20)
        if not more:
            how = "ended"
            break
        out += more
        if b'"do":"calm"' in out:
            how = "finished"
            break
    if how != "ended":
        p.kill()
    errors = p.stderr.read().decode(errors="replace")
    p.wait()
    return how, out, errors, p.returncode


def piece(r):
    """A page as `still.blood` packs it, right in all numbers."""
    n = lambda x: struct.pack("<I", x)
    t = lambda x: n(len(x)) + x
    out, count, ups = [b"\x09" + bytes([r.randrange(4)])], 1, [1]
    names = [b"div", b"p", b"span", b"table", b"tr", b"td", b"img", b"canvas", b"ul", b"li", b"input", b"textarea", b"svg", b"path", b"details", b"select", b"option", b"video"]
    styles = [b"float:left", b"display:flex", b"display:grid;grid-template-columns:repeat(9,1fr)", b"position:absolute;left:-9px", b"columns:3", b"width:1e9px", b"transform:rotate(9deg)", b"filter:blur(3px)", b"background:url(a.png),linear-gradient(red,blue)", b"font:900 40px x", b"overflow:scroll;height:9px", b"mask:url(#a)"]
    elements = []
    for name in (b"html", b"body"):
        out.append(b"\x01\0" + n(count) + t(name) + n(0))
        count += 1
        ups.append(count)
        elements.append(count)
    for _ in range(r.randrange(80)):
        up = r.choice(ups[1:])
        if r.random() < .4:
            out.append(b"\x03" + n(up) + t(r.choice([b"some words", b"\xc3\xa4 \xe2\x82\xac", b" ", b"\xd7\xa9\xd7\x9c", b"\xf0\x9f\x98\x80"])))
            count += 1
        else:
            name = r.choice(names)
            out.append((b"\x01\x01" if name in (b"svg", b"path") else b"\x01\0") + n(up) + t(name) + n(2) + t(b"style") + t(r.choice(styles)) + t(b"src") + t(b"a.png"))
            count += 1
            ups.append(count)
            elements.append(count)
    host = r.choice(elements)
    out.append(b"\x0b" + n(host) + b"\0")
    count += 1
    out.append(b"\x03" + n(count) + t(b"in the shadow"))
    count += 1
    # Documents in frames, also one in two frames, and a ring of them.
    docs = []
    for _ in range(r.randrange(5)):
        out.append(b"\x09" + bytes([r.randrange(4)]))
        count += 1
        docs.append(count)
        ups, inner = [count], []
        for name in (b"html", b"body", b"iframe", b"iframe", b"p"):
            out.append(b"\x01\0" + n(count if name in (b"html", b"body") else inner[1]) + t(name) + n(1) + t(b"style") + t(r.choice(styles + [b"width:300px;height:900px"])))
            count += 1
            inner.append(count)
        out.append(b"\x03" + n(count) + t(b"in a frame"))
        count += 1
        elements += inner[2:]
        out.append(b"\x01\0" + n(2 + 1) + t(b"iframe") + n(0))
        count += 1
        elements.append(count)
        out.append(b"\x1a" + n(count) + n(docs[-1]))
        for f in inner[2:4]:
            out.append(b"\x1a" + n(f) + n(r.choice(docs)))
    out.append(b"\x14" + n(r.choice(elements)) + n(4) + n(4) + t(bytes(range(64))))
    if r.random() < .3:
        out.append(b"\x15" + n(r.choice(elements)))
    out += [b"\x1b" + n(r.choice(elements)) + n(r.choice([0, 640, 2**32 - 1])) + n(r.choice([0, 6400, 2**32 - 1])) for _ in range(r.randrange(4))]
    out.append(b"\x17" + n(r.choice(elements)) + b"\x01")
    out += [b"\x19" + n(r.choice(elements)) + n(r.choice([0, 7, 123, 4294967295])) for _ in range(r.randrange(9))]
    out.append(b"\x16" + t(b"blob:x") + t(b"image/png") + t(b"\x89PNG\r\n\x1a\n"))
    out.append(b"\x18" + t(json.dumps({"base": "http://a.test/", "set": "utf-8", "sheets": [[{"text": "p{color:red}*{margin:1px}", "base": "http://a.test/"}]] + [[]] * 9, "bases": ["http://a.test/"] * 9}).encode()))
    return out


def spoil(b, r):
    """Up to four changes: another byte, a number at its border, a part away or twice."""
    b = bytearray(b)
    for _ in range(r.randrange(5)):
        i = r.randrange(len(b))
        k = r.randrange(5)
        if k == 0:
            b[i] = r.randrange(256)
        elif k == 1:
            b[i:i + 4] = r.choice([b"\xff" * 4, b"\0" * 4, b"\xff\xff\xff\x7f", b"\0\0\0\x80", struct.pack("<I", r.randrange(200))])
        elif k == 2:
            del b[i:i + r.randrange(40)]
        elif k == 3:
            b[i:i] = b[i:i + r.randrange(40)]
        else:
            b[i:i] = bytes(r.randrange(256) for _ in range(r.randrange(9)))
        b = b or bytearray(1)
    return bytes(b)


def draw(program, b, how, seconds):
    """Takes the place of the keeper for a picture: no file is there."""
    p = subprocess.Popen([program, "--page", "--draw"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    end, said, body, buf = time.time() + seconds, None, b"", b""
    try:
        p.stdin.write(message(dict({"do": "draw", "n": 1, "memory_mb": 500, "script_seconds": 5}, **how), b))
        p.stdin.flush()
        while said is None and time.time() < end:
            if not select.select([p.stdout], [], [], .2)[0]:
                continue
            more = p.stdout.read1(1 << 20)
            if not more:
                break
            buf += more
            while len(buf) >= 8:
                h, n = struct.unpack("<II", buf[:8])
                if len(buf) < 8 + h + n:
                    break
                j, body, buf = json.loads(buf[8:8 + h]), buf[8 + h:8 + h + n], buf[8 + h + n:]
                if j["do"] == "fetch":
                    p.stdin.write(message({"do": "got", "id": j["id"], "error": "nothing came"}))
                    p.stdin.flush()
                elif j["do"] == "answer":
                    said = j
                    break
    except BrokenPipeError:
        pass
    if said is None and time.time() >= end:
        p.kill()
        p.wait()
        return "does not end", "", None
    if said is not None:
        p.kill()
    errors = p.stderr.read().decode(errors="replace")
    p.wait()
    if said is None:
        return ("stopped by a check" if "blood trap" in errors else "CRASH"), errors, None
    if "error" in said:
        return "an error", said["error"], None
    return ("a picture" if body[:4] == b"\x89PNG" else "no picture"), "", said["value"]


def pieces(program, first, last):
    bad, count, why = 0, collections.Counter(), collections.Counter()
    for i in range(first, last):
        r = random.Random(i)
        parts, whole = piece(r), i % 5 == 0
        how, errors, _ = draw(program, b"".join(parts) if whole else spoil(b"".join(parts), r), dict({"full": r.random() < .5, "part": r.randrange(3)}, **({"area": [r.choice([-5, 0, 9.5, 700, 1e9]) for _ in range(4)]} if r.random() < .2 else {})), 20)
        count[how] += 1
        if errors:
            why[errors[:150].replace("\n", " ")] += 1
        if how in ("CRASH", "does not end", "no picture") or (whole and how == "stopped by a check"):
            bad += 1
            print("piece", i, how, errors[:300], flush=True)
    print("pieces:", dict(count))
    for k, v in why.most_common(12):
        print("   ", v, k)
    return bad


def main():
    program, js = os.path.abspath(sys.argv[1]), sys.argv[2]
    first, last = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (0, 100)
    bad, count, traps = 0, collections.Counter(), collections.Counter()
    with tempfile.TemporaryDirectory() as folder:
        open_js = os.path.join(folder, "js")
        shutil.copytree(js, open_js)
        with open(os.path.join(open_js, "base.js"), "a") as f:
            f.write("\n;globalThis.__n = native;\n")
        for i in range(first, last):
            how, out, errors, code = run(program, open_js, (ROUND, MEASURE, PICTURE)[i % 3].replace("SEED", str(i * 7919 + 1)), 12)
            if how == "ended":
                m = re.search(r"blood trap: (\w+)(?: in (\S+))?(?: at (\S+))?", errors)
                # The numbers of three in four rounds are all right: there every stop is a fault, not a protection.
                right = ((i * 7919 + 1) >> 3) % 4 != 0
                how = "CRASH" if not m else "stopped with right numbers" if right else "stopped by a check"
                traps[("numbers right" if right else "numbers wrong", *m.groups()) if m else (code, errors[:200])] += 1
            elif b"variable: __n" in out:
                sys.exit("this program does not read OWL_WORLD_JS: give the one from `build.py -t`")
            elif b"uncaught" in out:
                how = "threw what it may not"
            count[how] += 1
            if how not in ("finished", "stopped by a check"):
                bad += 1
                print("round", i, how, errors[:300], flush=True)
        print("rounds:", dict(count))
        for k, v in traps.most_common(30):
            print("   ", v, *k)
        bad += pieces(program, first, last)
        page = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "hostile.html")).read()
        ways = re.findall(r"^ (\w+)\(\)\{", page, re.M)
        for way, leak in [(w, 0) for w in ways] + [("reach", 1), ("typed", 2)]:
            how, out, errors, code = run(program, open_js, page.replace("LEAKS", str(leak)).replace("ONLY", way), 40)
            i = out.find(b"RESULT")
            text = out[i:i + 900].split(b'}"')[0].decode(errors="replace").replace("\\", "") if i >= 0 else ""
            found = [x for x in re.findall(r'"([^"]*)"', text.partition('"found":[')[2]) if x not in KNOWN]
            found = len(found) > 0
            ok = text != "" and found == (leak > 0)
            bad += not ok
            print("ok  " if ok else "BAD ", way, "with a list left lying about" if leak else "", "" if ok else text[:500] or (how, out[-300:], errors[:300]))
    print("all ok" if not bad else f"{bad} bad")
    sys.exit(bad > 0)


main()
