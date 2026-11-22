// 打印墨迹行与分组，作为原位替换的几何基准。
const fs = require("node:fs");
const dbg = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));

console.log("== 墨迹行 ==");
dbg.allLines.forEach((l, i) => {
  console.log(String(i).padStart(2), "y=" + l.y0 + ".." + l.y1, "x=" + l.x0 + ".." + l.x1, "h=" + (l.y1 - l.y0 + 1), "xh=" + l.xh);
});
console.log("== 墨迹分组 ==");
dbg.groups.forEach((g, i) => {
  console.log(String(i).padStart(2), "y=" + g.y0 + ".." + g.y1, "x=" + g.x0 + ".." + g.x1, "lines=" + g.lines, "hMed=" + g.hMed, "adv=" + g.adv);
});
console.log("== DP 分配 ==");
dbg.placed.forEach((p) => {
  const m = dbg.blocksMeta[p.index];
  console.log("block", p.index, m.type, "modelY=" + Math.round(m.y) + ".." + Math.round(m.y + m.height), "-> groups", p.first, "..", p.last);
});
