"""own.py: two yardsticks for a recorded page. 1: place on the page and size within 1 point. 2: size, and place from the corner of the element around it.
one(name) also writes WORK/own/name.tsv: every beginning of a mistake with its tag, numbers and styles; no text and no address of the page."""
import sys,os,shutil,subprocess,difflib,json
W=os.environ['WORK']; HERE=os.path.dirname(os.path.abspath(__file__))
P=open(HERE+'/truth.py').read(); P=P[P.index('PROPS="""')+9:]; P=P[:P.index('"""')].split()
def one(n):
    if 1:
        T=[x.rstrip('\n').split('\t') for x in open(f'{W}/truth/{n}.txt',encoding='utf8')]
        v=lambda m:subprocess.run([os.environ['VIEW'],f'{W}/pages/{n}','1280','800',m,f'{W}/sizes/{n}.tsv'],capture_output=True,text=True,errors='replace',timeout=60).stdout.splitlines()
        B=[x.split() for x in v('boxes')]
        tags={}
        for g in v('tags'):
            k=g.split(' ',1)
            if k[0].isdigit(): tags[int(k[0])]=k[1] if len(k)>1 else ''
    if len(B)!=len(T):
        t2=[]
        for op,a,b,c,d in difflib.SequenceMatcher(None,[x[0] for x in T],[x[0] for x in B],autojunk=False).get_opcodes():
            if op!='insert' and not(op=='delete' and all(x[0]=='script' for x in T[a:b])): t2+=T[a:b]
        T=t2
    N=min(len(B),len(T)); st=[]; up=[-1]*N; vis=[None]*N; deep=None
    for i in range(N):
        t,b=T[i],B[i]; at=int(b[5])
        while st and st[-1][1]>=at: st.pop()
        up[i]=st[-1][0] if st else -1; st.append((i,at))
        if deep is not None and at>deep: continue
        deep=at if t[0]=='svg' else None
        if t[2] in('none','contents') or t[-1]=='hidden' or t[1].endswith(' 0 0'): continue
        vis[i]=([float(x) for x in t[1].split()],[float(x) for x in b[1:5]])
    par=[-1]*N; first=second=k=0; rec={}; kids={}
    for i in range(N):
        if not vis[i]: continue
        u=up[i]
        # A fixed box hangs on the window, an absolute one on the next element that is not static.
        how=T[i][3]
        if how=='fixed': u=-1
        if how=='absolute':
            while u>=0 and T[u][3]=='static': u=up[u]
        while u>=0 and not vis[u]: u=up[u]
        par[i]=u; kids.setdefault(u,[]).append(i)
        a,c=vis[i]; pa,pc=vis[u] if u>=0 else ([0]*4,[0]*4); k+=1
        d=[c[j]-a[j] for j in range(4)]; r=[c[0]-pc[0]-a[0]+pa[0],c[1]-pc[1]-a[1]+pa[1],d[2],d[3]]
        g1=max(map(abs,d))<=1; g2=max(map(abs,r))<=1; first+=g1; second+=g2; rec[i]=(d,r,g1,g2)
    # Beginnings: a wrong size while the size of nothing in it is wrong; a wrong place that the one before it does not explain.
    inside=[[False,False] for _ in range(N)]
    for i in range(N-1,-1,-1):
        if i not in rec: continue
        u=par[i]
        if u>=0:
            for j in (0,1): inside[u][j]=inside[u][j] or inside[i][j] or abs(rec[i][1][2+j])>1
    out=[]; hang=0; cur=None
    for i in sorted(rec):
        d,r,g1,g2=rec[i]; why=''
        if abs(r[2])>1 and not inside[i][0]: why+='w'
        if abs(r[3])>1 and not inside[i][1]: why+='h'
        s=kids[par[i]]; q=s.index(i) if len(s)<3000 else 0; p=rec[s[q-1]][1] if q else [0]*4
        size=rec[par[i]][0] if par[i]>=0 else [0]*4
        for j,c in ((0,'x'),(1,'y')):
            if abs(r[j])>1 and all(abs(r[j]-z)>1 for z in (p[j],p[j]+p[2+j],p[2+j],size[2+j],size[2+j]/2)): why+=c
        if why: cur=[i,why,0]; out.append(cur)
        if not g1 and cur: cur[2]+=1
    with open(f'{W}/own/{n}.tsv','w') as f:
        for i,why,dep in out:
            t=T[i]; u=par[i]
            f.write(json.dumps([n,i,why,dep,t[0],'',[round(x,1) for x in rec[i][1]],vis[i][0],dict(zip(P,t[2:])),dict(zip(P,T[u][2:])) if u>=0 else {}])+'\n')
    return first,second,k
