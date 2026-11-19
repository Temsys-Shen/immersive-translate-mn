import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
const dir = "native/";
const ctx = vm.createContext({ console, Math, Number, String, Object, Array, Error, Boolean, isFinite, JSON, RegExp });
for (const name of ["LatexText", "MarkdownText", "PageAlignModel", "PageAligner", "PageComposer", "VisionSchema", "LayoutCorrect"]) {
  vm.runInContext(readFileSync(dir + name + ".js", "utf8"), ctx, { filename: name + ".js" });
}
let raw = readFileSync("tmp/p30/content.txt", "utf8");
raw = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
const parsed = JSON.parse(raw);
// 模拟模型把公式并入正文、不再单列公式块的最坏情况
parsed.blocks = parsed.blocks.filter((b) => !/formula/i.test(String(b.type || "")));
const blocks = ctx.MNITVisionSchema.normalizeBlocks(parsed);
const refined = ctx.MNITLayoutCorrect.refine(blocks, { level: "standard" });
const W = 1081, H = 1528;
const pixel = refined.map((b) => ({ rect: { x: b.bbox.x * W, y: b.bbox.y * H, width: b.bbox.width * W, height: b.bbox.height * H }, type: b.type, level: b.level, latex: b.latex, translation: b.translation, translatable: Boolean(b.translatable && b.translation) }));
const base = readFileSync("tmp/p30/base.jpg").toString("base64");
writeFileSync("tmp/p30/bad.html", ctx.MNITPageComposer.buildHtml("data:image/jpeg;base64," + base, W, H, pixel));
console.log("built", pixel.length);
