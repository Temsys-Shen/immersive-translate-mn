import sys
from PIL import Image

left = Image.open(sys.argv[1]).convert("RGB")
right = Image.open(sys.argv[2]).convert("RGB")
out = sys.argv[3]
height = int(sys.argv[4]) if len(sys.argv) > 4 else 1200
lw = int(left.width * height / left.height)
rw = int(right.width * height / right.height)
left = left.resize((lw, height))
right = right.resize((rw, height))
gap = 12
canvas = Image.new("RGB", (lw + rw + gap, height), (255, 255, 255))
canvas.paste(left, (0, 0))
canvas.paste(right, (lw + gap, 0))
canvas.save(out)
print("saved", out, canvas.size)
