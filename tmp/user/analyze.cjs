// 分析对齐调试数据：每个译文块最终落位与模型框的偏差。
const fs = require("node:fs");
const dbg = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const blocks = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));

console.log("pageMed", dbg.pageMed, "bodyBase", dbg.bodyBase);
console.log("calib", JSON.stringify(dbg.calib));
console.log("columns", JSON.stringify(dbg.columns));
console.log("allLines", dbg.allLines.length, "groups", dbg.groups.length, "protRects", dbg.protRects.length);

console.log('');
console.log('== 模型块 vs 最终落位 ==');
dbg.recs.forEach((rec) => {
  const item = rec.item;
  const model = blocks[item.index];
  const r = rec.rect;
  const m = model.rect;
  const dy = (r.y0 - m.y).toFixed(1);
  const dy1 = (r.y1 - (m.y + m.height)).toFixed(1);
  console.log(
    String(item.index).padStart(2),
    String(item.type).padEnd(8),
    "model y=" + Math.round(m.y) + ".." + Math.round(m.y + m.height),
    "final y=" + Math.round(r.y0) + ".." + Math.round(r.y1),
    "dy0=" + dy, "dy1=" + dy1,
    "x=" + Math.round(r.x0) + ".." + Math.round(r.x1),
    "modelX=" + Math.round(m.x) + ".." + Math.round(m.x + m.width),
    rec.g ? "lines=" + rec.g.lines : "NOGROUP",
    "base=" + (rec.base ? rec.base.toFixed(1) : "-"),
    rec.head ? "HEAD" : "",
  );
});
