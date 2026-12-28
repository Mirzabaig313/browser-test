"""save.py out_dir name url — saves one page with its style sheets, pictures and fonts; scripts are left out.
Chrome for Testing loads the page and gives its elements; the files are fetched once, without cookies."""
import subprocess, sys, tempfile, shutil, os, re, hashlib, html, pathlib, urllib.parse
CHROME=os.environ["CHROME"]
root,name,url=sys.argv[1:4]
out=pathlib.Path(root)/name
out.mkdir(parents=True)
got={}; total=0
def fetch(u):
    global total
    u=u.split('#')[0]
    if u in got: return got[u]
    got[u]=None
    if not u.startswith(("http://","https://")) or len(got)>150 or total>80_000_000: return None
    tmp=out/"part"
    r=subprocess.run(["curl","-sSL","--proto","=http,https","--compressed","--max-time","10","--max-filesize","15000000","-H","Accept: image/webp,image/png,image/svg+xml,text/css,*/*;q=0.8","-e",url,"-w","%{http_code} %{content_type}","-o",str(tmp),"--",u],capture_output=True,text=True)
    if not r.stdout.startswith("200") or not tmp.exists(): 
        tmp.unlink(missing_ok=True); return None
    data=tmp.read_bytes(); tmp.unlink(); total+=len(data)
    kind=r.stdout[4:].split(";")[0].strip()
    end={"text/css":".css","image/svg+xml":".svg","image/png":".png","image/jpeg":".jpg","image/webp":".webp","image/gif":".gif","font/woff2":".woff2","font/woff":".woff","image/avif":".avif"}.get(kind,"")
    if not end:
        m=re.search(r"\.(css|svg|png|jpe?g|webp|gif|woff2?|ttf|otf|avif|ico)$",urllib.parse.urlparse(u).path.lower()); end="."+m[1] if m else ".bin"
    f=hashlib.sha256(u.encode()).hexdigest()[:16]+end
    got[u]=f
    if end==".css": data=css(data.decode("utf-8","replace"),u).encode()
    (out/f).write_bytes(data)
    return f
def css(text,base):
    def one(m):
        q=(m[2] or m[3] or m[4] or "").strip()
        if not q or q.startswith(("data:","#")): return m[0]
        f=fetch(urllib.parse.urljoin(base,q))
        return f'url("{f or "missing"}")'
    text=re.sub(r'''@import\s+(["'])(.*?)\1''',lambda m:f'@import url("{m[2]}")',text)
    return re.sub(r'''url\(\s*("([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)''',one,text)
prof=tempfile.mkdtemp()
try:
    r=subprocess.run([CHROME,"--headless","--mute-audio","--no-first-run","--hide-scrollbars","--blink-settings=preferredColorScheme=1","--window-size=1280,800",f"--user-data-dir={prof}","--virtual-time-budget=8000","--timeout=30000","--dump-dom",url],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=80)
finally: shutil.rmtree(prof,ignore_errors=True)
t=r.stdout.decode("utf-8","replace")
t=re.sub(r"(?is)<script\b.*?</script\s*>|<noscript\b.*?</noscript\s*>|<iframe\b.*?</iframe\s*>|<template\b.*?</template\s*>|<base\b[^>]*>|<meta\b[^>]*http-equiv[^>]*>","",t)
def attr(tag,n):
    m=re.search(rf'''(?is)\s{n}\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))''',tag)
    return html.unescape(m[2] or m[3] or m[4] or "") if m else None
def drop(tag,n): return re.sub(rf'''(?is)\s{n}\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)''',"",tag)
def put(tag,n,v): return re.sub(r"(?s)^<(\w+)",lambda m:f'<{m[1]} {n}="{html.escape(v)}"',drop(tag,n),count=1)
def link(m):
    tag=m[0]; rel=(attr(tag,"rel") or "").lower()
    if "stylesheet" not in rel or "alternate" in rel: return ""
    f=fetch(urllib.parse.urljoin(url,attr(tag,"href") or ""))
    # Addresses inside of the sheet were changed, so a checksum would not fit any more.
    return put(re.sub(r"(?is)\s(integrity|crossorigin)(\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+))?","",tag),"href",f) if f else ""
def img(m):
    tag=m[0]; src=attr(tag,"src"); s=attr(tag,"srcset")
    if (not src or src.startswith("data:")) and s: src=s.strip().split()[0].rstrip(",")
    tag=drop(drop(drop(tag,"srcset"),"loading"),"sizes")
    if not src or src.startswith("data:"): return tag
    f=fetch(urllib.parse.urljoin(url,src)); return put(tag,"src",f or "missing")
t=re.sub(r"(?is)<link\b[^>]*>",link,t)
t=re.sub(r"(?is)<source\b[^>]*>","",t)
t=re.sub(r"(?is)<img\b(?:[^>\"']|\"[^\"]*\"|'[^']*')*>",img,t)
t=re.sub(r"(?is)(<style\b[^>]*>)(.*?)(</style)",lambda m:m[1]+css(m[2],url)+m[3],t)
t=re.sub(r'''(?is)\sstyle\s*=\s*"([^"]*url\([^"]*)"''',lambda m:' style="'+html.escape(css(html.unescape(m[1]),url))+'"',t)
t=t.replace("<head>",'<head><meta charset="utf-8">',1)
(out/"page.html").write_text(t)
print(name,len(t),"bytes of page,",sum(1 for v in got.values() if v),"files,",total,"bytes; missing",sum(1 for v in got.values() if not v))
