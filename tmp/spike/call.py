#!/usr/bin/env python3
import os, json, base64, difflib, re, urllib.request, time
outdir="/Users/shenshichao/Projects/immersive-translate/tmp/spike"
page=os.path.join(outdir,"page.png")
W,H=1240,1650
gt=json.load(open(os.path.join(outdir,"gt.json")))
b64=base64.b64encode(open(page,"rb").read()).decode()
key=""
for line in open(os.path.expanduser("~/.dsh/.env")):
    if line.startswith("MAGPIE_GATEWAY_KEY="): key=line.strip().split("=",1)[1]
instr=("You are a document layout + OCR + translation engine. Look at the page image. "
 "Identify every TEXT-bearing region (headings, paragraphs, captions), and also mark non-text regions "
 "(figure/diagram, formula/equation, table) without translating them. "
 "For each region output its tight bounding box in NORMALIZED coordinates [x0,y0,x1,y1] where (0,0) is top-left and (1,1) bottom-right. "
 "Translate the textual content into Simplified Chinese (translation empty string for figure/formula/table). "
 "Return ONLY strict JSON, no markdown, of shape: "
 '{"page":{"width":%d,"height":%d},"blocks":[{"bbox":[x0,y0,x1,y1],"type":"heading|text|caption|figure|formula|table","original":"...","translation":"..."}]}'%(W,H))
body={"model":"auto/deepseek-v4.1-flash","temperature":0,
 "messages":[{"role":"user","content":[
   {"type":"text","text":instr},
   {"type":"image_url","image_url":{"url":"data:image/png;base64,"+b64}}
 ]}]}
req=urllib.request.Request("http://127.0.0.1:3425/v1/chat/completions",
  data=json.dumps(body).encode(), headers={"Authorization":"Bearer "+key,"Content-Type":"application/json"})
t0=time.time()
resp=json.load(urllib.request.urlopen(req, timeout=180))
dt=time.time()-t0
content=resp["choices"][0]["message"]["content"]
usage=resp.get("usage",{})
open(os.path.join(outdir,"raw_response.txt"),"w").write(content)
BT=chr(96)
txt=content.strip()
if txt.startswith(BT*3):
    txt=txt.split(chr(10),1)[1] if chr(10) in txt else txt
txt=txt.strip()
if txt.endswith(BT*3): txt=txt[:-3].strip()
m=re.search(r"\{.*\}", txt, re.S)
if m: txt=m.group(0)
try:
    data=json.loads(txt)
except Exception as e:
    print("JSON PARSE FAIL:", e); print(content[:1500]); raise SystemExit
pred=data.get("blocks",[])
print("latency_s=%.1f"%dt, "usage=",usage)
print("pred blocks:", len(pred))
for p in pred:
    print("  ",p.get("type"), [round(v,3) for v in p.get("bbox",[0,0,0,0])], (p.get("original") or "")[:40],"=>",(p.get("translation") or "")[:24])
def iou(a,b):
    ax0,ay0,ax1,ay1=a; bx0,by0,bx1,by1=b
    ix0,iy0=max(ax0,bx0),max(ay0,by0); ix1,iy1=min(ax1,bx1),min(ay1,by1)
    iw,ih=max(0,ix1-ix0),max(0,iy1-iy0); inter=iw*ih
    ua=(ax1-ax0)*(ay1-ay0)+(bx1-bx0)*(by1-by0)-inter
    return inter/ua if ua>0 else 0
report=[]
for g in gt:
    if g["type"] in ("figure","formula"): continue
    gtxt=g["text"].lower(); best=None; bs=0
    for p in pred:
        ptxt=(p.get("original") or "").lower()
        r=difflib.SequenceMatcher(None,gtxt,ptxt).ratio()
        if r>bs: bs=r; best=p
    if best and bs>=0.5:
        report.append((g["type"],round(bs,2),round(iou(g["bbox"],best["bbox"]),3),g["text"][:30]))
    else:
        report.append((g["type"],round(bs,2),None,g["text"][:30]))
print("\n== MATCH (type, textSim, IoU, gt) ==")
ious=[r[2] for r in report if r[2] is not None]
for r in report: print("  ",r)
if ious:
    print("\nmean IoU over matched text blocks = %.3f (n=%d)"%(sum(ious)/len(ious),len(ious)))
    print("min IoU =", min(ious), " IoU>=0.5 count:", sum(1 for x in ious if x>=0.5))
json.dump({"pred":pred,"report":report,"latency":dt,"usage":usage}, open(os.path.join(outdir,"result.json"),"w"), ensure_ascii=False, indent=1)
print("\nsaved result.json")
