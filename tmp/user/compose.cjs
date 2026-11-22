// 用 native/ 的真实模块重放「视觉输出 → 校正 → 像素块 → 合成 HTML」，并可选截图。
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const ctx = vm.createContext({
  Math, Number, String, Object, Array, Error, Boolean, isFinite, JSON, RegExp,
  Promise, Date, console,
});
for (const name of [
  "LatexText", "MarkdownText", "PageAlignModel", "PageAligner",
  "PageComposer", "VisionSchema", "LayoutCorrect",
]) {
  vm.runInContext(fs.readFileSync(path.join(root, "native", name + ".js"), "utf8"), ctx, { filename: name });
}

const visionPath = process.argv[2];
const basePath = process.argv[3];
const outPath = process.argv[4];
const pageW = Number(process.argv[5] || 0);
const pageH = Number(process.argv[6] || 0);

let raw = fs.readFileSync(visionPath, "utf8");
raw = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
const parsed = JSON.parse(raw);
const blocks = ctx.MNITVisionSchema.normalizeBlocks(parsed);
const refined = ctx.MNITLayoutCorrect.refine(blocks, { level: "standard" });

const W = pageW || (parsed.page && parsed.page.width) || 0;
const H = pageH || (parsed.page && parsed.page.height) || 0;
const pixel = refined.map((b) => ({
  rect: {
    x: b.bbox.x * W, y: b.bbox.y * H,
    width: b.bbox.width * W, height: b.bbox.height * H,
  },
  type: b.type,
  level: b.level,
  latex: b.latex,
  translation: b.translation,
  translatable: Boolean(b.translatable && b.translation),
}));

const base = fs.readFileSync(basePath).toString("base64");
const mime = basePath.endsWith(".png") ? "image/png" : "image/jpeg";
const html = ctx.MNITPageComposer.buildHtml("data:" + mime + ";base64," + base, W, H, pixel);
fs.writeFileSync(outPath, html);
fs.writeFileSync(outPath.replace(/.html$/, ".blocks.json"), JSON.stringify(pixel, null, 1));
console.log("W", W, "H", H, "blocks", pixel.length, "html", html.length);
pixel.forEach((b, i) => {
  console.log(
    String(i).padStart(2), b.type.padEnd(8), "L" + b.level,
    "y=" + Math.round(b.rect.y), "h=" + Math.round(b.rect.height),
    (b.translation || "").slice(0, 44),
  );
});
