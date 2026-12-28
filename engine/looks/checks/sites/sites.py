"""sites.py LIST: records every website of LIST (lines: name address), measures it in Chrome and here, and prints only numbers.
sites.py small: the pages of small/, element by element.
Needs CHROME, VIEW (the built viewer) and WORK (an empty folder). A recording is deleted as soon as it is measured: it belongs to others."""
import os,sys,subprocess,shutil,pathlib
W=pathlib.Path(os.environ['WORK']); H=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(H)); import own
for d in ('pages','truth','sizes','own'): (W/d).mkdir(parents=True,exist_ok=True)
def run(name,*a,limit=300):
    try: r=subprocess.run([sys.executable,'-I',str(H/name),*map(str,a)],capture_output=True,text=True,errors='replace',timeout=limit,env={**os.environ,'FRAMES':'1'})
    except subprocess.TimeoutExpired: return f'{name} takes more than {limit} s'
    return '' if r.returncode==0 else (r.stderr or r.stdout).strip().splitlines()[-1][:160] if (r.stderr or r.stdout).strip() else f'ended with {r.returncode}'
def measure(n):
    return run('truth.py',W/'pages'/n,W/'truth'/f'{n}.txt') or run('sizes.py',W/'pages'/n,W/'sizes'/f'{n}.tsv')
def small():
    bad=0
    for f in sorted((H/'small').glob('*.html')):
        n=f.stem; d=W/'pages'/n; d.mkdir(); shutil.copy(f,d/'page.html'); e=measure(n)
        if e: print(n,'failed:',e); bad+=1; continue
        T=[x.split('\t') for x in (W/'truth'/f'{n}.txt').read_text().splitlines()]
        v=lambda m:subprocess.run([os.environ['VIEW'],str(d),'1280','800',m,str(W/'sizes'/f'{n}.tsv')],capture_output=True,text=True,timeout=60).stdout.splitlines()
        try: B=v('boxes'); G=v('tags')
        except subprocess.TimeoutExpired: print(n,'has no end here',flush=True); bad+=1; continue
        print(f'{n}: {len(T)} elements, {len(B)} here')
        for i,(t,b) in enumerate(zip(T,B)):
            c=[float(x) for x in t[1].split()]; o=[float(x) for x in b.split()[1:5]]
            if t[2]!='none' and max(abs(x-y) for x,y in zip(c,o))>0.1: bad+=1; print('  ',G[i][:110],'| Chrome',*c,'| here',*o)
    print('different:',bad)
def sites(f):
    F=S=K=0; a=[]; b=[]; none=[]
    for l in open(f):
        if not l.strip() or l[0]=='#': continue
        n,u=l.split(); e=run('save.py',W/'pages',n,u) or measure(n)
        try:
            if e: none.append(n); print(f'{n:10} not measured: {e}',flush=True); continue
            x,y,k=own.one(n)
            # A page of a few elements is a refusal or an error page, not the website.
            if k<60: none.append(n); print(f'{n:10} only {k} elements: not counted',flush=True); continue
            F+=x; S+=y; K+=k; a.append(100*x/k); b.append(100*y/k); print(f'{n:10}{k:7}{a[-1]:7.1f}{b[-1]:7.1f}',flush=True)
        except Exception as e: none.append(n); print(f'{n:10} failed here: {type(e).__name__}',flush=True)
        finally: shutil.rmtree(W/'pages'/n,ignore_errors=True); (W/'truth'/f'{n}.txt').unlink(missing_ok=True)
    if K: print(f'{len(a)} websites, {K} elements; first yardstick {100*F/K:.1f} % (mean {sum(a)/len(a):.1f}), second {100*S/K:.1f} % (mean {sum(b)/len(b):.1f}); without result: {len(none)} {none}')
small() if sys.argv[1]=='small' else sites(sys.argv[1])
