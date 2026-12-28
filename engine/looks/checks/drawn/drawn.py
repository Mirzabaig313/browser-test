"""drawn.py [PART …]: the drawn tests of web-platform-tests (a page must look like another page), at one fixed commit.
Needs VIEW (the built viewer) and WORK (an empty folder). PART: only tests whose name contains it, and then each that Chrome passes and we do not.
known.txt holds two rows of bits in the order of the names: what Chrome for Testing 161 passed on a Mac, and what we passed when it was written.
drawn.py --keep: prints a new second row."""
import os,sys,re,subprocess,select,threading,collections
W=os.environ['WORK']; H=os.path.dirname(os.path.abspath(__file__)); SHA='4ad746aa56904f76f7ae069c404c66de1e30564d'
FOLDERS='css/css-flexbox css/css-grid css/css-tables css/CSS2 css/css-position css/css-overflow css/css-text css/selectors css/css-cascade css/css-variables css/reference css/support fonts images common resources'.split()
if not os.path.exists(W+'/ref.tsv'):
    os.makedirs(W+'/wpt',exist_ok=True)
    a=subprocess.Popen(['curl','-sSL','--fail','--retry','5','--retry-delay','30','--max-time','900',f'https://codeload.github.com/web-platform-tests/wpt/tar.gz/{SHA}'],stdout=subprocess.PIPE)
    b=subprocess.run(['tar','-xz','-C',W+'/wpt','--strip-components','1',*[f'wpt-{SHA}/{x}' for x in FOLDERS]],stdin=a.stdout)
    if a.wait() or b.returncode: sys.exit('Error: the tests could not be fetched')
    subprocess.run([sys.executable,'-I',H+'/list.py',W],check=True,stdout=subprocess.DEVNULL)
L=[x.rstrip('\n').split('\t') for x in open(W+'/ref.tsv')]
parts=[x for x in sys.argv[1:] if x[:2]!='--']; names=sorted({l[0] for l in L})
lines=['\t'.join(l) for l in L]; N=len(lines); J=int(os.environ.get('JOBS','3')); LIM=20.0; res={}
want=[i for i in range(N) if not parts or any(p in L[i][0] for p in parts)]
def work(k):
    part=f'{W}/part.{k}'; idx=want[k::J]; idx.sort(key=lambda i:lines[i].split('\t')[3])
    open(part,'w').write('\n'.join(lines[i] for i in idx)+'\n'); at=0
    while at<len(idx):
        p=subprocess.Popen([os.environ['VIEW'],'wpt',W+'/wpt',part,str(at)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        now=at
        while True:
            r,_,_=select.select([p.stdout],[],[],LIM)
            if not r: p.kill(); p.wait(); res[idx[now]]=('time',0,0); at=now+1; break
            q=p.stdout.readline().decode()
            if not q:
                p.wait()
                if now<len(idx) and idx[now] not in res: res[idx[now]]=('stop',p.returncode,0); at=now+1
                else: at=len(idx) if now>=len(idx)-1 else now+1
                break
            if q[0]=='>': now=int(q[2:])
            else: v=q.split('\t'); res[idx[int(v[0])]]=(int(v[1]),int(v[2]),int(v[3]))
    os.unlink(part)
T=[threading.Thread(target=work,args=(k,)) for k in range(J)]
[t.start() for t in T]; [t.join() for t in T]
def fuzzy(s,ref):
    best=(0,0)
    for one in s.split('|'):
        if not one: continue
        m=re.match(r'^(.*?):\s*(.*)$',one) if ':' in one and not re.match(r'\s*(maxDifference|totalPixels)',one) else None
        if m:
            if not ref.endswith(m[1].split('/')[-1]): continue
            one=m[2]
        v=[x.split('=')[-1].strip() for x in one.split(';')]
        try: v=[int(x.split('-')[-1]) for x in v]; best=(v[0],v[1])
        except Exception: pass
    return best
def verdict(R):
    T=collections.OrderedDict()
    for i,l in enumerate(L):
        r=R.get(i)
        if r is None: continue
        if r[0] in('time','stop','none'): ok=False
        else:
            d,n=int(r[0]),int(r[1]); a,b=fuzzy(l[5] if len(l)>5 else '',l[2]); same=(n==0) or (d<=a and n<=b)
            ok=same if l[4]=='==' else not same
        T.setdefault(l[0],[]).append((l[4],ok,i))
    return {t:(any(o for k,o,_ in v if k=='==') if any(k=='==' for k,_,_ in v) else True) and all(o for k,o,_ in v if k=='!=') for t,v in T.items()}
V=verdict(res)
bits=lambda h:dict(zip(names,bin(int('1'+h,16))[-len(names):]))
K=dict(x.split() for x in open(H+'/known.txt') if x.strip() and x[0]!='#')
if int(K['count'])!=len(names): sys.exit(f"Error: {len(names)} tests, known.txt has {K['count']}")
C,O=bits(K['chrome']),bits(K['ours'])
if '--keep' in sys.argv: s='1'*(-len(names)%4)+''.join('1' if V.get(t) else '0' for t in names); print('ours',hex(int(s,2))[2:].zfill(len(s)//4)); sys.exit()
F=lambda t:'/'.join(t.split('/')[:2]); print('| folder | tests | here | Chrome | both |\n| --- | --- | --- | --- | --- |')
for f in sorted({F(t) for t in V})+['all']:
    ts=[t for t in V if f=='all' or F(t)==f]; print('|',f,'|',len(ts),'|',sum(V[t] for t in ts),'|',sum(C[t]=='1' for t in ts),'|',sum(V[t] and C[t]=='1' for t in ts),'|')
won=[t for t in V if V[t] and O[t]=='0']; lost=[t for t in V if not V[t] and O[t]=='1']; stop=[L[i][0] for i in res if res[i][0] in('stop','time')]
print('won',len(won),'lost',len(lost),'ended or too slow',len(stop))
for t in lost[:150]: print('LOST',t)
for t in won[:150]: print('won',t)
for t in stop[:30]: print('ended',t)
if parts:
    worst={}
    for i in res: worst.setdefault(L[i][0],[]).append(res[i])
    for t in sorted(V):
        if not V[t] and C[t]=='1' and O[t]=='0': print('open',t,*worst[t][0][:2])
