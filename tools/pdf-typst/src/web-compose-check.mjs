import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";

// 网页侧编译通道的离线验收：加载打好的 TypstCompiler.js，
// 用文件读取模拟 fetch，跑一次整页合成。
const root = path.resolve("public");
const context = vm.createContext({
  console,
  Promise, Math, String, Boolean, Array, Object, Error, JSON, Date, Number, RegExp,
  Uint8Array, Uint8Array8: Uint8Array, ArrayBuffer, DataView, TextDecoder, TextEncoder, atob, btoa,
  performance: { now: () => Date.now() },
  setTimeout, clearTimeout, queueMicrotask,
});
context.globalThis = context;
context.self = context;
vm.runInContext(fs.readFileSync(path.join(root, "TypstCompiler.js"), "utf8"), context, { filename: "TypstCompiler.js" });

const read = (rel) => new Uint8Array(fs.readFileSync(path.join(root, rel)));
const job = {
  width: 976,
  height: 1380,
  blocks: [
    { kind: "erase", rect: { x: 100, y: 200, width: 700, height: 60 } },
    { kind: "body", rect: { x: 100, y: 200, width: 700, height: 60 }, translation: "网页侧渲染通道自检，验证中文字形与版面位置。" },
  ],
  base64Image: fs.readFileSync("tools/pdf-typst/out/layer/base35-clean.png").toString("base64"),
  compilerWasm: read("typst/typst_ts_web_compiler_bg.wasm"),
  rendererWasm: read("typst/typst_ts_renderer_bg.wasm"),
  resvgWasm: read("typst/resvg.wasm"),
  fonts: ["LibertinusSerif-Regular.otf","LibertinusSerif-Bold.otf","LibertinusSerif-Italic.otf","LibertinusSerif-BoldItalic.otf","DejaVuSansMono.ttf","NotoSerifCJKsc-Regular.otf","STIXTwoMath.otf"].map((n) => read("typst/fonts/" + n)),
};
const started = Date.now();
const base64 = await context.MNITTypstCompiler.compile(job);
console.log("png base64 length", base64.length, "elapsed", Date.now() - started);
fs.writeFileSync("/tmp/web-compose.png", Buffer.from(base64, "base64"));
console.log("written /tmp/web-compose.png");
