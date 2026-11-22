import sys
from PIL import Image

paths = sys.argv[1:-2]
out = sys.argv[-2]
height = int(sys.argv[-1])
images = []
for p in paths:
    im = Image.open(p).convert("RGB")
    w = int(im.width * height / im.height)
    images.append(im.resize((w, height)))
gap = 16
total = sum(im.width for im in images) + gap * (len(images) - 1)
canvas = Image.new("RGB", (total, height), (250, 250, 250))
x = 0
for im in images:
    canvas.paste(im, (x, 0))
    x += im.width + gap
canvas.save(out)
print("saved", out, canvas.size)
