import io
p = "native/PageAligner.js"
lines = io.open(p, encoding="utf-8").read().split("\n")
# 删除第 6 行到第 141 行（1-based），即五个纯计算函数与后面的空行
del lines[5:141]
lines.insert(5, "  var model = MNITPageAlignModel;")
io.open(p, "w", encoding="utf-8").write("\n".join(lines))
print("lines now", len(lines))
