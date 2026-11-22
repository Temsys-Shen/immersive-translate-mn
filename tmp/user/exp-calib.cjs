// 对照实验：关闭纵向校准，检查 page 42 的分组与分配是否恢复。
const fs = require("node:fs");
const vm = require("node:vm");

const ctx = vm.createContext({
  Math, Number, String, Object, Array, Error, Boolean, isFinite, JSON, RegExp,
  Promise, Date, console,
});
for (const name of ["LatexText", "MarkdownText", "PageAlignModel", "PageAligner", "PageComposer", "VisionSchema", "LayoutCorrect"]) {
  let source = fs.readFileSync("native/" + name + ".js", "utf8");
  if (name === "PageAligner") {
    if (!source.includes("calibrate();")) throw new Error("锚点缺失");
    source = source.replace("calibrate();", "if(false)calibrate();");
  }
  vm.runInContext(source, ctx, { filename: name });
}

let raw = fs.readFileSync("tmp/user/vision-p42.json", "utf8");
raw = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
const parsed = JSON.parse(raw);
const blocks = ctx.MNITVisionSchema.normalizeBlocks(parsed);
const refined = ctx.MNITLayoutCorrect.refine(blocks, { level: "standard" });
const W = 836, H = 1178;
const pixel = refined.map((b) => ({
  rect: { x: b.bbox.x * W, y: b.bbox.y * H, width: b.bbox.width * W, height: b.bbox.height * H },
  type: b.type, level: b.level, latex: b.latex, translation: b.translation,
  translatable: Boolean(b.translatable && b.translation),
}));
const base = fs.readFileSync("tmp/user/orig-page42.jpg").toString("base64");
fs.writeFileSync("tmp/user/p42-nocalib.html", ctx.MNITPageComposer.buildHtml("data:image/jpeg;base64," + base, W, H, pixel));
console.log("built", pixel.length);
