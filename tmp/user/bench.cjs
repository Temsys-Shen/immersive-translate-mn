// 用第 30 页的底图与模型输出，在 1132×1600 分辨率下测量合成与对齐耗时。
const fs = require("node:fs");
const vm = require("node:vm");

const ctx = vm.createContext({
  Math, Number, String, Object, Array, Error, Boolean, isFinite, JSON, RegExp,
  Promise, Date, console,
});
for (const name of ["LatexText", "MarkdownText", "PageAlignModel", "PageAligner", "PageComposer", "VisionSchema", "LayoutCorrect"]) {
  vm.runInContext(fs.readFileSync("native/" + name + ".js", "utf8"), ctx, { filename: name });
}

let raw = fs.readFileSync("tmp/p30/content.txt", "utf8");
raw = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
const parsed = JSON.parse(raw);
const blocks = ctx.MNITVisionSchema.normalizeBlocks(parsed);
const refined = ctx.MNITLayoutCorrect.refine(blocks, { level: "standard" });

const W = 1132, H = 1600;
const pixel = refined.map((b) => ({
  rect: { x: b.bbox.x * W, y: b.bbox.y * H, width: b.bbox.width * W, height: b.bbox.height * H },
  type: b.type, level: b.level, latex: b.latex, translation: b.translation,
  translatable: Boolean(b.translatable && b.translation),
}));
const base = fs.readFileSync("tmp/p30/base.jpg").toString("base64");
const html = ctx.MNITPageComposer.buildHtml("data:image/jpeg;base64," + base, W, H, pixel);
fs.writeFileSync("tmp/user/bench.html", html);
console.log("html bytes", html.length, "=", (html.length / 1024 / 1024).toFixed(2), "MB");
console.log("base64 bytes", base.length, "=", (base.length / 1024 / 1024).toFixed(2), "MB");
