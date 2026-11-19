import json
from PIL import Image
im=Image.open('/Users/shenshichao/Projects/immersive-translate/tmp/page26.png').convert('L')
W,H=im.size
px=im.load()
covers=json.load(open('/Users/shenshichao/Projects/immersive-translate/tmp/covers.json'))
def covered(x,y):
    for (cx,cy,cw,ch) in covers:
        if cx-1<=x<=cx+cw+1 and cy-1<=y<=cy+ch+1: return True
    return False
rows={}
for y in range(H):
    n=0
    for x in range(W):
        if px[x,y]<165 and not covered(x,y):
            n+=1
    if n>0: rows[y]=n
# group rows
keys=sorted(rows)
groups=[]
for y in keys:
    if groups and y-groups[-1][1]<=3: groups[-1][1]=y
    else: groups.append([y,y])
print("uncovered ink row groups:", len(groups))
for g in groups:
    tot=sum(rows[y] for y in range(g[0],g[1]+1))
    print(g[0],g[1],tot)
