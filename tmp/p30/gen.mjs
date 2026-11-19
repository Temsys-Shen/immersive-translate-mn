import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";

const dir = "native/";
const ctx = vm.createContext({
  console, Math, Number, String, Object, Array, Error, Boolean, isFinite, JSON, RegExp,
  document: undefined,
});
for (const name of ["LatexText", "MarkdownText", "PageAlignModel", "PageAligner", "PageComposer", "VisionSchema", "LayoutCorrect"]) {
  vm.runInContext(readFileSync(dir + name + ".js", "utf8"), ctx, { filename: name + ".js" });
}
const scope = ctx;
let raw = readFileSync("tmp/p30/content.txt", "utf8");
raw = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
const parsed = JSON.parse(raw);
const blocks = scope.MNITVisionSchema.normalizeBlocks(parsed);
const refined = scope.MNITLayoutCorrect.refine(blocks, { level: "standard" });

const W = 1081, H = 1528;
const pixel = refined.map((b) => {
  const r = b.bbox;
  return {
    rect: { x: r.x * W, y: r.y * H, width: r.width * W, height: r.height * H },
    type: b.type,
    level: b.level,
    latex: b.latex,
    translation: b.translation,
    translatable: Boolean(b.translatable && b.translation),
  };
});
const base = readFileSync("tmp/p30/base.jpg").toString("base64");
const html = scope.MNITPageComposer.buildHtml("data:image/jpeg;base64," + base, W, H, pixel);
writeFileSync("tmp/p30/page30.html", html);
writeFileSync("tmp/p30/blocks.json", JSON.stringify(pixel, null, 1));
console.log("html bytes", html.length, "blocks", pixel.length);
