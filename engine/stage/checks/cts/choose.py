# 300 tests by a rule that knows no results: 60 from each of five areas, at equal distances in the order of their names.
import os,sys
L=[l.split() for l in open("all.txt")]; out=("oom","out_of_memory","memory_model","capability_checks,limits","device_lost","device,lost","external_texture","large")
area=lambda q: next((i for i,a in enumerate(("api,operation","api,validation","shader,execution","shader,validation","idl","util","web_platform")) if q.startswith("webgpu:"+a)),None)
A=[[] for _ in range(5)]; no=0
for q,n in L:
    a=area(q)
    if a is None or any(x in q for x in out): no+=1; continue
    A[min(a,4)].append(q)
os.makedirs("w/t",exist_ok=True); names=[]
for i,a in enumerate(A):
    a.sort(); k=min(60,len(a)); print(i,len(a),k)
    for j in range(k):
        q=a[int((j+.5)*len(a)/k)]; f=f"t/{len(names):03}.html"; names.append((f,q)); open("w/"+f,"w").write(f'<!doctype html><meta charset=utf-8><title>{q}</title><script type=module>import {{ go }} from "../run.js"; go({q!r});</script>')
open("list.txt","w").write("\n".join(f for f,_ in names)); open("names.txt","w").write("\n".join(" ".join(x) for x in names)); print("left out",no,"chosen",len(names))
