import sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
box = tuple(int(v) for v in sys.argv[3:7])
im = Image.open(src)
im.crop(box).save(dst)
print("cropped", src, box, "->", dst)
