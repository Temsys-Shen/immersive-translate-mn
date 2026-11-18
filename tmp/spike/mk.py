#!/usr/bin/env python3
import os, json, base64, io, math, difflib, re, urllib.request, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1240, 1650
MARGIN = 70
img = Image.new("RGB", (W, H), (250, 249, 244))
draw = ImageDraw.Draw(img)

def find_font(bold=False):
    cands = [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
        "/Library/Fonts/Arial.ttf",
    ]
    for c in cands:
        if os.path.exists(c):
            return c
    return None

fp_body = find_font(False) or find_font(True)
print("body font:", fp_body)
F_TITLE = ImageFont.truetype(fp_body, 40)
F_AUTH  = ImageFont.truetype(fp_body, 20)
F_H     = ImageFont.truetype(fp_body, 26)
F_BODY  = ImageFont.truetype(fp_body, 19)
F_CAP   = ImageFont.truetype(fp_body, 17)
F_MATH  = ImageFont.truetype(fp_body, 24)

blocks = []  # {x,y,w,h,type,text}
def wrap(text, font, maxw):
    words = text.split()
    lines=[]; cur=""
    for w in words:
        t = (cur+" "+w).strip()
        if draw.textlength(t, font=font) <= maxw:
            cur=t
        else:
            if cur: lines.append(cur)
            cur=w
    if cur: lines.append(cur)
    return lines

def add_text(x,y,w,text,font,line_gap,typ):
    lines = wrap(text,font,w)
    lh = font.size + line_gap
    h = lh*len(lines)
    for i,ln in enumerate(lines):
        draw.text((x, y+i*lh), ln, font=font, fill=(25,25,28))
    blocks.append({"x":x,"y":y,"w":w,"h":h,"type":typ,"text":text})
    return y+h

y = MARGIN
# Title
title="Attention Is All You Need"
tw = draw.textlength(title, font=F_TITLE)
draw.text(((W-tw)/2, y), title, font=F_TITLE, fill=(15,15,20))
blocks.append({"x":(W-tw)/2,"y":y,"w":tw,"h":F_TITLE.size+6,"type":"heading","text":title})
y += F_TITLE.size + 26
# authors
auth="Ashish Vaswani, Noam Shazeer, Niki Parmar, Jakob Uszkoreit, Llion Jones, Aidan N. Gomez"
aw = draw.textlength(auth, font=F_AUTH)
draw.text(((W-aw)/2, y), auth, font=F_AUTH, fill=(40,40,48))
blocks.append({"x":(W-aw)/2,"y":y,"w":aw,"h":F_AUTH.size+4,"type":"text","text":auth})
y += F_AUTH.size + 34

content_w = W - 2*MARGIN
# Abstract
absh="Abstract"
draw.text((MARGIN,y), absh, font=F_H, fill=(20,20,26))
blocks.append({"x":MARGIN,"y":y,"w":draw.textlength(absh,font=F_H),"h":F_H.size+4,"type":"heading","text":absh})
y += F_H.size + 12
abstract=("The dominant sequence transduction models are based on complex recurrent or convolutional neural networks. "
 "We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, "
 "dispensing with recurrence and convolutions entirely. Experiments on two machine translation tasks show these "
 "models to be superior in quality while being more parallelizable and requiring significantly less time to train.")
y = add_text(MARGIN, y, content_w, abstract, F_BODY, 7, "text")
y += 26

# Two columns
col_gap = 34
col_w = (content_w - col_gap)//2
left_x = MARGIN; right_x = MARGIN + col_w + col_gap
col_top = y
# Section heading spanning
sec="1  Introduction"
draw.text((MARGIN,col_top), sec, font=F_H, fill=(20,20,26))
blocks.append({"x":MARGIN,"y":col_top,"w":draw.textlength(sec,font=F_H),"h":F_H.size+4,"type":"heading","text":sec})
ct = col_top + F_H.size + 12

lp1=("Recurrent neural networks, long short-term memory and gated recurrent neural networks in particular, "
 "have been firmly established as state of the art approaches in sequence modeling and transduction problems "
 "such as language modeling and machine translation.")
rp1=("Recurrent models typically factor computation along the symbol positions of the input and output sequences. "
 "This inherently sequential nature precludes parallelization within training examples, which becomes critical at "
 "longer sequence lengths, as memory constraints limit batching across examples.")
lh = F_BODY.size + 7
ny = max(add_text(left_x,ct,col_w,lp1,F_BODY,7,"text"), add_text(right_x,ct,col_w,rp1,F_BODY,7,"text"))
y = ny + 24

# Equation (formula) centered, single line
eq="Attention(Q, K, V) = softmax( Q K^T / sqrt(d_k) ) V"
ew = draw.textlength(eq, font=F_MATH)
ex=(W-ew)/2
draw.text((ex,y), eq, font=F_MATH, fill=(10,10,15))
blocks.append({"x":ex,"y":y,"w":ew,"h":F_MATH.size+8,"type":"formula","text":eq})
y += F_MATH.size + 40

# Figure box
figw = content_w; figh = 240
draw.rectangle([MARGIN,y,MARGIN+figw,y+figh], outline=(60,60,70), width=2)
for k in range(4):
    bx=MARGIN+60+k*180; by=y+50
    draw.rectangle([bx,by,bx+120,by+120], outline=(100,100,120), width=2)
    draw.line([bx,by,bx+120,by+120], fill=(150,150,170), width=1)
    draw.line([bx+120,by,bx,by+120], fill=(150,150,170), width=1)
blocks.append({"x":MARGIN,"y":y,"w":figw,"h":figh,"type":"figure","text":"Figure 1 architecture diagram"})
y += figh + 8
cap="Figure 1: The Transformer - model architecture."
draw.text((MARGIN,y), cap, font=F_CAP, fill=(50,50,58))
blocks.append({"x":MARGIN,"y":y,"w":draw.textlength(cap,font=F_CAP),"h":F_CAP.size+4,"type":"caption","text":cap})
y += F_CAP.size + 20

# lower two paragraphs
lp2=("To a Transformer, the attention mechanism maps a query and a set of key-value pairs to an output, where the "
 "query, keys, values and output are all vectors. The output is computed as a weighted sum of the values.")
rp2=("Multi-head attention allows the model to jointly attend to information from different representation subspaces "
 "at different positions. With a single attention head, averaging inhibits this capability.")
add_text(left_x,y,col_w,lp2,F_BODY,7,"text")
add_text(right_x,y,col_w,rp2,F_BODY,7,"text")

# simulate scan: noise + slight blur, paper tint
import numpy as np
arr = np.asarray(img).astype(np.float32)
noise = np.random.normal(0, 7, arr.shape)
arr = np.clip(arr + noise, 0, 255)
img2 = Image.fromarray(arr.astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.4))
outdir="/Users/shenshichao/Projects/immersive-translate/tmp/spike"
os.makedirs(outdir, exist_ok=True)
page_path=os.path.join(outdir,"page.png")
img2.save(page_path)
print("saved", page_path, img2.size)
gt = [{"bbox":[b["x"]/W, b["y"]/H, (b["x"]+b["w"])/W, (b["y"]+b["h"])/H], "type":b["type"], "text":b["text"]} for b in blocks]
json.dump({"page":{"width":W,"height":H},"blocks":gt}, open(os.path.join(outdir,"gt.json"),"w"), ensure_ascii=False, indent=1)
print("GT blocks:", len(gt))
for b in gt: print("  ", b["type"], [round(v,3) for v in b["bbox"]], b["text"][:50])
