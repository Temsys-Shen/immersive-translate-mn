"""比较各图同一元素的纵向位置：找出文本行带并输出归一化纵坐标。"""
import sys
from PIL import Image

def bands(path, thresh=200):
    im = Image.open(path).convert("L")
    w, h = im.size
    px = im.load()
    rows = []
    for y in range(h):
        dark = 0
        for x in range(0, w, 2):
            if px[x, y] < thresh:
                dark += 1
        rows.append(dark)
    limit = max(1, int(w / 2 * 0.02))
    out = []
    start = None
    for y, d in enumerate(rows):
        if d > limit:
            if start is None:
                start = y
        else:
            if start is not None:
                out.append((start, y - 1))
                start = None
    if start is not None:
        out.append((start, h - 1))
    # 合并间隔很小的相邻带
    merged = []
    for s, e in out:
        if merged and s - merged[-1][1] <= 3:
            merged[-1] = (merged[-1][0], e)
        else:
            merged.append((s, e))
    return merged, h

for path in sys.argv[1:]:
    b, h = bands(path)
    print("==", path, "height", h, "bands", len(b))
    for s, e in b:
        print("   y %4d - %4d   rel %6.4f - %6.4f  h=%d" % (s, e, s / h, e / h, e - s + 1))
