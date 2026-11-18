#!/usr/bin/env python3
import os, json, re
from PIL import Image, ImageDraw, ImageFont
outdir="/Users/shenshichao/Projects/immersive-translate/tmp/spike"
pred=json.loads(re.search(r"\{.*\}", open(os.path.join(outdir,"raw_response.txt")).read(), re.S).group(0))["blocks"]
W,H=1240,1650
img=Image.open(os.path.join(outdir,"page.png")).convert("RGB")
d=ImageDraw.Draw(img)
cjks=["/System/Library/Fonts/PingFang.ttc","/System/Library/Fonts/Hiragino Sans GB.ttc","/System/Library/Fonts/STHeiti Light.ttc","/System/Library/Fonts/Supplemental/Songti.ttc"]
cj=None
for c in cjks:
    if os.path.exists(c):
        try:
            ImageFont.truetype(c,20); cj=c; break
        except Exception: pass
print("cjk font:", cj)
def load(sz):
    if cj: return ImageFont.truetype(cj, sz)
    return ImageFont.load_default()
def wrap_cjk(text, font, maxw):
    lines=[]; cur=""
    for ch in text:
        if ch=="\n":
            lines.append(cur); cur=""; continue
        if d.textlength(cur+ch, font=font) <= maxw: cur+=ch
        else: lines.append(cur); cur=ch
    if cur: lines.append(cur)
    return lines
PADX=5; PADY=4
count=0
for p in pred:
    typ=p.get("type"); tr=(p.get("translation") or "").strip()
    if typ not in ("text","heading","caption") or not tr: continue
    x0,y0,x1,y1=[p["bbox"][0]*W,p["bbox"][1]*H,p["bbox"][2]*W,p["bbox"][3]*H]
    # gentle expansion (standard-precision correction): pad + small downstream slack
    x0-=PADX; y0-=PADY; x1+=PADX; y1+=PADY
    bw=x1-x0; bh=y1-y0
    d.rectangle([x0,y0,x1,y1], fill=(247,247,247))
    sz=int(bh/pmax if False else 22)
    # choose font size to fit both width(lines) and height
    best=None
    for sz in range(30,7,-1):
        f=load(sz); lines=wrap_cjk(tr,f,bw); lh=sz*1.22; th=lh*len(lines)
        if th<=bh+2 and max(d.textlength(l,font=f) for l in lines)<=bw:
            best=(f,lines,lh,sz); break
    if best is None:
        f=load(9); lines=wrap_cjk(tr,f,bw); lh=9*1.22; best=(f,lines,lh,9)
    f,lines,lh,sz=best
    ty=y0+max(0,(bh-lh*len(lines))/2)
    for i,ln in enumerate(lines):
        d.text((x0, ty+i*lh), ln, font=f, fill=(27,27,27))
    count+=1
img.save(os.path.join(outdir,"composed.png"))
print("composed blocks:",count,"->",os.path.join(outdir,"composed.png"))
