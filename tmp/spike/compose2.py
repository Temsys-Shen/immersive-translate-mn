#!/usr/bin/env python3
import os, json, re
import numpy as np
from PIL import Image, ImageDraw, ImageFont
outdir="/Users/shenshichao/Projects/immersive-translate/tmp/spike"
pred=json.loads(re.search(r"\{.*\}", open(os.path.join(outdir,"raw_response.txt")).read(), re.S).group(0))["blocks"]
W,H=1240,1650
page=Image.open(os.path.join(outdir,"page.png")).convert("RGB")
gray=np.asarray(page.convert("L")).astype(np.int32)
ink=gray<115
img=page.copy(); d=ImageDraw.Draw(img)
cj=None
for c in ["/System/Library/Fonts/Hiragino Sans GB.ttc","/System/Library/Fonts/PingFang.ttc","/System/Library/Fonts/STHeiti Light.ttc"]:
    if os.path.exists(c):
        try: ImageFont.truetype(c,20); cj=c; break
        except: pass
def load(sz): return ImageFont.truetype(cj,sz) if cj else ImageFont.load_default()
def wrap_cjk(text,font,maxw):
    lines=[];cur=""
    for ch in text:
        if ch=="\n": lines.append(cur);cur="";continue
        if d.textlength(cur+ch,font=font)<=maxw: cur+=ch
        else: lines.append(cur);cur=ch
    if cur: lines.append(cur)
    return lines or [""]
def refine(x0,y0,x1,y1):
    ex0=max(0,int(x0-10)); ex1=min(W,int(x1+10))
    ey0=max(0,int(y0-8));  ey1=min(H,int(y1+28)) # extend ~1 line downward to catch clipped last line
    sub=ink[ey0:ey1, ex0:ex1]
    if sub.sum()<20: return x0,y0,x1,y1
    rows=np.where(sub.any(axis=1))[0]; cols=np.where(sub.any(axis=0))[0]
    if len(rows)==0 or len(cols)==0: return x0,y0,x1,y1
    # keep new x within pred x +-14 to avoid neighbor column
    nx0=ex0+cols.min(); nx1=ex0+cols.max();
    nx0=max(nx0, x0-14); nx1=min(nx1, x1+14)
    ny0=ey0+rows.min(); ny1=ey0+rows.max()
    return nx0,ny0,nx1,ny1
cnt=0; changed=0
for p in pred:
    typ=p.get("type"); tr=(p.get("translation") or "").strip()
    if typ not in ("text","heading","caption") or not tr: continue
    x0,y0,x1,y1=[p["bbox"][0]*W,p["bbox"][1]*H,p["bbox"][2]*W,p["bbox"][3]*H]
    rx0,ry0,rx1,ry1=refine(x0,y0,x1,y1)
    d.rectangle([rx0-4,ry0-3,rx1+4,ry1+4], fill=(247,247,247))
    bw=(rx1-rx0)+8; bh=(ry1-ry0)+7
    best=None
    for sz in range(30,7,-1):
        f=load(sz); lines=wrap_cjk(tr,f,bw); lh=sz*1.2; th=lh*len(lines)
        if th<=bh+1 and max(d.textlength(l,font=f) for l in lines)<=bw: best=(f,lines,lh); break
    if best is None:
        f=load(9); lines=wrap_cjk(tr,f,bw); best=(f,lines,9*1.2)
    f,lines,lh=best
    ty=ry0-3+max(0,(bh-lh*len(lines))/2)
    for i,ln in enumerate(lines): d.text((rx0-4, ty+i*lh), ln, font=f, fill=(27,27,27))
    cnt+=1
img.save(os.path.join(outdir,"composed2.png"))
print("composed2 blocks:",cnt)
