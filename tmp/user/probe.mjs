import { readFileSync } from "node:fs";
import vm from "node:vm";

const ctx = vm.createContext({ Math, Number, String, Object, Array, Error, Boolean, isFinite, JSON, RegExp, console });
for (const name of ["VisionSchema", "LayoutCorrect"]) {
  vm.runInContext(readFileSync("native/" + name + ".js", "utf8"), ctx, { filename: name });
}

let raw = readFileSync("tmp/user/vision-current.json", "utf8");
raw = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
const parsed = JSON.parse(raw);

console.log("模型返回块数:", parsed.blocks.length);
console.log("模型块类型:", parsed.blocks.map((b) => b.type).join(", "));

const normalized = ctx.MNITVisionSchema.normalizeBlocks(parsed);
console.log("归一化后块数:", normalized.length);
console.log("归一化后类型:", normalized.map((b) => b.type).join(", "));

const dropped = parsed.blocks.filter(
  (b) => !normalized.some((n) => n.type === b.type && Math.abs(n.bbox.y - b.bbox.y) < 1e-9),
);
console.log("被丢弃的块:", dropped.map((b) => b.type + " y=" + b.bbox.y.toFixed(3)).join(" | "));

const refined = ctx.MNITLayoutCorrect.refine(normalized, { level: "standard" });
console.log("校正后 level:", refined.map((b) => b.level).join(","));
console.log("校正后 latex:", refined.map((b) => JSON.stringify(b.latex)).join(","));
