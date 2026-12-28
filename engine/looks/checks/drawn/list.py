"""list.py WORK: finds the drawn tests of the folders. Writes WORK/ref.tsv (name, page, reference, its page, ==/!=, fuzzy); pages in XHTML get a copy in HTML for our parser."""
import sys,os,re,collections,html,pathlib
from xml.parsers import expat
W=sys.argv[1]; R=W+'/wpt'
FOLD="css/css-flexbox css/css-grid css/css-tables css/CSS2 css/css-position css/css-overflow css/css-text css/selectors css/css-cascade css/css-variables".split()
VOID=set("area base br col embed hr img input link meta param source track wbr".split())
def to_html(src):
    out=[];p=expat.ParserCreate(namespace_separator=None);p.UseForeignDTD(True);p.SetParamEntityParsing(expat.XML_PARAM_ENTITY_PARSING_NEVER)
    raw=[False]; stack=[]
    def start(n,a):
        n=n.split(':')[-1]
        out.append('<'+n+''.join(f' {k}="{html.escape(v)}"' for k,v in a.items() if not k.startswith('xmlns'))+'>'); stack.append(n); raw[0]=n in('style','script')
    def end(n):
        n=stack.pop(); raw[0]=False
        if n not in VOID: out.append('</'+n+'>')
    def data(d): out.append(d if raw[0] else html.escape(d,quote=False))
    def ent(n,ctx): 
        out.append('&'+n+';')
    p.StartElementHandler=start;p.EndElementHandler=end;p.CharacterDataHandler=data;p.SkippedEntityHandler=lambda n,x:ent(n,x)
    p.Parse(src,True)
    s=''.join(out)
    # The parser of HTML swallows the first line end there.
    s=re.sub(r'(<(?:pre|textarea)[^>]*>)\n',r'\1\n\n',s)
    return '<!doctype html>'+s
def read(p): return open(p,'rb').read()
def ours(rel):
    """the page our parser gets"""
    if not rel.endswith(('.xht','.xhtml')): return rel
    to=rel+'.owl.html'
    if not os.path.exists(R+'/'+to):
        try: s=to_html(read(R+'/'+rel)).encode()
        except (expat.ExpatError,ValueError,LookupError) as e: return rel
        open(R+'/'+to,'wb').write(s)
    return to
LINK=re.compile(rb'<(?:\w+:)?link\b[^>]*>',re.I); 
def attr(t,n):
    m=re.search(rb'\b'+n+rb'\s*=\s*("([^"]*)"|\'([^\']*)\'|([^\s>]+))',t,re.I)
    return next((x for x in m.groups()[1:] if x is not None),b'').decode('utf8','replace') if m else None
C=collections.defaultdict(collections.Counter); out=[]; lay=[]
for f in FOLD:
    for d,sub,names in os.walk(R+'/'+f):
        sub.sort()
        for n in sorted(names):
            rel=os.path.relpath(d+'/'+n,R)
            if not n.endswith(('.html','.htm','.xht','.xhtml','.svg')) or n.endswith('.owl.html') or '/support/' in rel or '/reference/' in rel or '/tools/' in rel: continue
            b=re.sub(rb'<!--.*?-->',b'',read(d+'/'+n),flags=re.S)
            links=[(attr(t,b'rel'),attr(t,b'href')) for t in LINK.findall(b)]
            refs=[(r.lower(),h) for r,h in links if r and r.lower() in('match','mismatch') and h]
            has_script=re.search(rb'<(?:\w+:)?script\b|\bon(?:load|scroll)\s*=',b,re.I)
            harness=b'testharness.js' in b
            if harness:
                C[f]['harness']+=1
                if re.search(rb'data-expected-|data-offset-|data-total-',b) and b'check-layout' in b: C[f]['layout']+=1; lay.append((rel,ours(rel)))
                continue
            if not refs: C[f]['other']+=1; continue
            if '.tentative' in n: C[f]['tentative']+=1; continue
            if '-print' in n or '/print/' in rel: C[f]['print']+=1; continue
            if has_script: C[f]['scripted']+=1; continue
            if '.sub.' in n or '.https.' in n: C[f]['server']+=1; continue
            fz=[attr(t,b'content') for t in re.findall(rb'<(?:\w+:)?meta\b[^>]*>',b,re.I) if attr(t,b'name')=='fuzzy']
            ok=True; rr=[]
            for k,h in refs:
                h=h.split('#')[0].split('?')[0]
                p=os.path.normpath(h.lstrip('/') if h.startswith('/') else os.path.join(os.path.dirname(rel),h))
                if h.startswith('about:'): ok=False; break
                if not os.path.isfile(R+'/'+p): ok=False; C[f]['ref missing']+=1; break
                if re.search(rb'<script',read(R+'/'+p),re.I): ok=False; C[f]['ref scripted']+=1; break
                rr.append((k,p))
            if not ok: continue
            C[f]['ref']+=1
            for k,p in rr: out.append('\t'.join([rel,ours(rel),p,ours(p),'==' if k=='match' else '!=','|'.join(x or '' for x in fz)]))
open(W+'/ref.tsv','w').write('\n'.join(out)+'\n')
T=collections.Counter()
for f in FOLD: print(f,dict(C[f])); T.update(C[f])
print('all',dict(T),len(out))
