import sys, json
from PIL import Image
p=sys.argv[1]
im=Image.open(p).convert('L')
W,H=im.size
px=im.load()
thr=165
cols=[0]*W
for x in range(W):
    c=0
    for y in range(H):
        if px[x,y]<thr: c+=1
    cols[x]=c
xs=[x for x in range(W) if cols[x]>2]
x0,x1=min(xs),max(xs)
rows=[0]*H
for y in range(H):
    c=0
    for x in range(x0,x1+1):
        if px[x,y]<thr: c+=1
    rows[y]=c
runs=[]; inr=False; start=0; end=0
for y in range(H):
    if rows[y]>=2:
        if not inr: start=y; inr=True
        end=y
    else:
        if inr:
            if end-start+1>=3: runs.append([start,end])
            inr=False
if inr: runs.append([start,end])
out=[]
for a,b in runs:
    xa=W; xb=0
    for y in range(a,b+1):
        for x in range(x0,x1+1):
            if px[x,y]<thr:
                if x<xa: xa=x
                if x>xb: xb=x
    out.append([a,b,xa,xb])
print(json.dumps({'size':[W,H],'col':[x0,x1],'runs':out}))
