// 实验：关掉 PageAligner 的全局纵向线性校准，看版面是否回到原位。
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const ctx = vm.createContext({
  Math, Number, String, Object, Array, Error, Boolean, isFinite, JSON, RegExp,
  Promise, Date, console,
});

const ANCHOR = "if(contentBottom-contentTop>H*0.1&&modelBottom-modelTop>H*0.1){";
const REPLACEMENT = "if(false&&contentBottom-contentTop>H*0.1&&modelBottom-modelTop>H*0.1){";

for (const name of ["LatexText", "MarkdownText", "PageAlignModel", "PageAligner", "PageComposer", "VisionSchema", "LayoutCorrect"]) {
  let source = fs.readFileSync(path.join(root, "native", name + ".js"), "utf8");
  if (name === "PageAligner") {
    if (!source.includes(ANCHOR)) throw new Error("校准代码未找到");
    source = source.replace(ANCHOR, REPLACEMENT);
  }
  vm.runInContext(source, ctx, { filename: name });
}

const visionPath = process.argv[2];
const basePath = process.argv[3];
const outPath = process.argv[4];
const W = Number(process.argv[5]);
const H = Number(process.argv[6]);

let raw = fs.readFileSync(visionPath, "utf8");
raw = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
const parsed = JSON.parse(raw);
const blocks = ctx.MNITVisionSchema.normalizeBlocks(parsed);
const refined = ctx.MNITLayoutCorrect.refine(blocks, { level: "standard" });
const pixel = refined.map((b) => ({
  rect: { x: b.bbox.x * W, y: b.bbox.y * H, width: b.bbox.width * W, height: b.bbox.height * H },
  type: b.type, level: b.level, latex: b.latex, translation: b.translation,
  translatable: Boolean(b.translatable && b.translation),
}));
const base = fs.readFileSync(basePath).toString("base64");
const html = ctx.MNITPageComposer.buildHtml("data:image/jpeg;base64," + base, W, H, pixel);
fs.writeFileSync(outPath, html);
console.log("blocks", pixel.length, "html", html.length);
