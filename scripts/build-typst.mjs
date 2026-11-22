// 准备 Typst 原生渲染所需的 WASM 与字体，然后构建渲染脚本。
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(root, "public/typst");
mkdirSync(resolve(outDir, "fonts"), { recursive: true });

const copies = [
  ["node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm", "typst_ts_web_compiler_bg.wasm"],
  ["node_modules/@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm", "typst_ts_renderer_bg.wasm"],
  ["node_modules/@resvg/resvg-wasm/index_bg.wasm", "resvg.wasm"],
  ["tools/pdf-typst/fonts/LibertinusSerif-Regular.otf", "fonts/LibertinusSerif-Regular.otf"],
  ["tools/pdf-typst/fonts/LibertinusSerif-Bold.otf", "fonts/LibertinusSerif-Bold.otf"],
  ["tools/pdf-typst/fonts/LibertinusSerif-Italic.otf", "fonts/LibertinusSerif-Italic.otf"],
  ["tools/pdf-typst/fonts/LibertinusSerif-BoldItalic.otf", "fonts/LibertinusSerif-BoldItalic.otf"],
  ["tools/pdf-typst/fonts/DejaVuSansMono.ttf", "fonts/DejaVuSansMono.ttf"],
  ["tools/pdf-typst/fonts/STIXTwoMath.otf", "fonts/STIXTwoMath.otf"],
];

for (const [from, to] of copies) {
  const source = resolve(root, from);
  if (!existsSync(source)) throw new Error("缺少文件：" + from);
  copyFileSync(source, resolve(outDir, to));
}
console.log("Typst 运行资源准备完成");
