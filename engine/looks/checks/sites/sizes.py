"""sizes.py folder out: file, width, height, ratio of every picture, read from the first bytes"""
import sys,os,re,struct
def size(b):
    if b[:8]==b'\x89PNG\r\n\x1a\n': return struct.unpack('>II',b[16:24])
    if b[:4]==b'GIF8': return struct.unpack('<HH',b[6:10])
    if b[:4]==b'RIFF' and b[8:12]==b'WEBP':
        k=b[12:16]
        if k==b'VP8 ': w,h=struct.unpack('<HH',b[26:30]); return w&0x3fff,h&0x3fff
        if k==b'VP8L': v=struct.unpack('<I',b[21:25])[0]; return (v&0x3fff)+1,(v>>14&0x3fff)+1
        if k==b'VP8X': return 1+int.from_bytes(b[24:27],'little'),1+int.from_bytes(b[27:30],'little')
    if b[:2]==b'\xff\xd8':
        i=2
        while i+9<len(b):
            if b[i]!=0xff: i+=1; continue
            m=b[i+1]
            if 0xc0<=m<=0xcf and m not in (0xc4,0xc8,0xcc): h,w=struct.unpack('>HH',b[i+5:i+9]); return w,h
            if m==0xff or 0xd0<=m<=0xd9 or m==1: i+=2 if m!=0xff else 1; continue
            i+=2+struct.unpack('>H',b[i+2:i+4])[0]
    if b[4:12]==b'ftypavif' or b[4:8]==b'ftyp':
        best=(0,0)
        for m in re.finditer(b'ispe',b[:4000]): v=struct.unpack('>II',b[m.end()+4:m.end()+12]); best=max(best,v,key=lambda x:x[0]*x[1])
        return best if best[0] else None
    if b[:4]==b'\0\0\1\0': return (b[6] or 256,b[7] or 256)
folder,out=sys.argv[1:3]
with open(out,'w') as o:
    for f in sorted(os.listdir(folder)):
        b=open(os.path.join(folder,f),'rb').read()
        if f.endswith('.html') or f.endswith('.css'): continue
        s=size(b)
        if s: print(f,s[0],s[1],0,sep='\t',file=o); continue
        t=b[:20000].decode('utf8','replace'); m=re.search(r'<svg\b[^>]*>',t)
        if not m: continue
        def a(n):
            x=re.search(r'\s%s\s*=\s*["\']\s*([\d.]+)(px|pt|em|)\s*["\']'%n,m[0]); return float(x[1])*{'pt':4/3,'em':16}.get(x[2],1) if x else 0
        v=re.search(r'viewBox\s*=\s*["\']\s*([-\d.e]+)[\s,]+([-\d.e]+)[\s,]+([\d.e]+)[\s,]+([\d.e]+)',m[0])
        r=float(v[3])/float(v[4]) if v and float(v[4]) else 0
        print(f,a('width'),a('height'),r,sep='\t',file=o)
