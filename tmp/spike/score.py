#!/usr/bin/env python3
import os, json, difflib, re
from PIL import Image, ImageDraw, ImageFont
outdir="/Users/shenshichao/Projects/immersive-translate/tmp/spike"
gtj=json.load(open(os.path.join(outdir,"gt.json")))
gt=gtj["blocks"]; W=gtj["page"]["width"]; H=gtj["page"]["height"]
content=open(os.path.join(outdir,"raw_response.txt")).read().strip()
m=re.search(r"\{.*\}", content, re.S)
data=json.loads(m.group(0))
pred=data["blocks"]
def iou(a,b):
    ax0,ay0,ax1,ay1=a; bx0,by0,bx1,by1=b
    ix0,iy0=max(ax0,bx0),max(ay0,by0); ix1,iy1=min(ax1,bx1),min(ay1,by1)
    iw,ih=max(0,ix1-ix0),max(0,iy1-iy0); inter=iw*ih
    ua=(ax1-ax0)*(ay1-ay0)+(bx1-bx0)*(by1-by0)-inter
    return inter/ua if ua>0 else 0
report=[]
for g in gt:
    if g["type"] in ("figure","formula"):
        best=None;bs=0
        for p in pred:
            r=iou(g["bbox"],p["bbox"])
            if r>bs: bs=r;best=p
        report.append((g["type"],"geom",round(bs,3),g["text"][:26])); continue
    gtxt=g["text"].lower(); best=None; bs=0
    for p in pred:
        ptxt=(p.get("original") or "").lower()
        r=difflib.SequenceMatcher(None,gtxt,ptxt).ratio()
        if r>bs: bs=r;best=p
    report.append((g["type"],round(bs,2),round(iou(g["bbox"],best["bbox"]),3) if best and bs>=0.5 else None, g["text"][:26]))
print("== MATCH (type, textSim, IoU, gt) ==")
for r in report: print("  ",r)
ious=[r[2] for r in report if isinstance(r[2],float) and r[1]!="geom"]
if ious:
    print("\nText blocks: mean IoU=%.3f n=%d ; min=%.3f ; IoU>=0.5: %d/%d"%(sum(ious)/len(ious),len(ious),min(ious),sum(1 for x in ious if x>=0.5),len(ious)))
# overlay
img=Image.open(os.path.join(outdir,"page.png")).convert("RGB"); d=ImageDraw.Draw(img)
try: font=ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf",16)
except: font=ImageFont.load_default()
def px(bb): return [bb[0]*W,bb[1]*H,bb[2]*W,bb[3]*H]
for g in gt:
    x0,y0,x1,y1=px(g["bbox"]); d.rectangle([x0,y0,x1,y1],outline=(0,150,0),width=2)
    d.text((x0+2,y0+1),"GT:"+g["type"],fill=(0,120,0),font=font)
for p in pred:
    x0,y0,x1,y1=px(p["bbox"]); d.rectangle([x0,y0,x1,y1],outline=(210,0,0),width=2)
    d.text((x1-70,y1-16),"P:"+p.get("type",""),fill=(190,0,0),font=font)
img.save(os.path.join(outdir,"overlay.png"))
print("saved overlay.png")
json.dump({"report":report},open(os.path.join(outdir,"score.json"),"w"),ensure_ascii=False,indent=1)
