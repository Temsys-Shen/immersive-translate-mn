import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
const dir = "native/";
const ctx = vm.createContext({ console, Math, Number, String, Object, Array, Error, Boolean, isFinite, JSON, RegExp });
for (const name of ["LatexText", "MarkdownText", "PageAlignModel", "PageAligner", "PageComposer", "VisionSchema", "LayoutCorrect"]) {
  vm.runInContext(readFileSync(dir + name + ".js", "utf8"), ctx, { filename: name + ".js" });
}
let raw = readFileSync("tmp/p29/content.txt", "utf8");
raw = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
const parsed = JSON.parse(raw);
const blocks = ctx.MNITVisionSchema.normalizeBlocks(parsed);
const refined = ctx.MNITLayoutCorrect.refine(blocks, { level: "standard" });
const W = 976, H = 1381;
const pixel = refined.map((b) => ({ rect: { x: b.bbox.x * W, y: b.bbox.y * H, width: b.bbox.width * W, height: b.bbox.height * H }, type: b.type, level: b.level, latex: b.latex, translation: b.translation, translatable: Boolean(b.translatable && b.translation) }));
const base = readFileSync("tmp/p29/base.jpg").toString("base64");
writeFileSync("tmp/p29/page29.html", ctx.MNITPageComposer.buildHtml("data:image/jpeg;base64," + base, W, H, pixel));
writeFileSync("tmp/p29/blocks.json", JSON.stringify(pixel, null, 1));
console.log("built", pixel.length);
