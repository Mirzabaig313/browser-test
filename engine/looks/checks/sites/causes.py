"""causes.py [key]: beginnings of all recordings by what they are; with a key: its places"""
import json,glob,sys,os
from collections import defaultdict
W=os.environ['WORK']+'/'
R=[json.loads(l) for f in glob.glob(W+'own/*.tsv') for l in open(f)]
G=defaultdict(list)
for r in R:
    n,i,why,dep,tag,sig,d,a,s,p=r
    k=(tag if tag in('svg','img','math','iframe','input','button','select','textarea','picture','td','th','li','video','br','sup','sub') or '-' in tag else 'el')
    G[(why,s['display'],k,('abs' if s['position'] in('absolute','fixed') else s['float'] if s['float']!='none' else ''),p.get('display',''))].append(r)
if len(sys.argv)<2:
    L=sorted(G.items(),key=lambda x:(-len({r[0] for r in x[1]}),-sum(r[3] for r in x[1])))
    print(len(R),'beginnings on',len({r[0] for r in R}),'websites')
    for k,v in L[:45]: print(len({r[0] for r in v}),len(v),sum(r[3] for r in v),'|'.join(k),sorted({r[0] for r in v})[:7])
else:
    for r in G[tuple(sys.argv[1].split('|'))][:int(sys.argv[2])]: print(r[0],r[1],r[3],r[5][:70],r[6],r[7],r[8]['font-size'],r[8]['font-family'][:40])
