// 离线整页重建：文本层分段 → 网关翻译 → Typst 渲染 → PNG 输出。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTypstCompiler } from "@myriaddreamin/typst.ts/dist/esm/compiler.mjs";
import { createTypstRenderer } from "@myriaddreamin/typst.ts/renderer";
import { loadFonts } from "@myriaddreamin/typst.ts/dist/esm/options.init.mjs";
import { initWasm as initResvg, Resvg } from "@resvg/resvg-wasm";
import { buildTypstDocument, buildRestoreSvg } from "../../../typst/document.ts";
import { segments, toPixelParagraphs, bodyHeightOf } from "./layer-harness.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const MEDIA = { x: 0, y: 0, width: 595.28, height: 841.89 };

const GATEWAY = process.env.IMTRANS_GATEWAY || "http://127.0.0.1:3425/v1";
const MODEL = process.env.IMTRANS_MODEL || "group/ds-mm";
const KEY = process.env.IMTRANS_KEY || "magpie";

async function translateBatch(texts) {
  if (!texts.length) return [];
  const body = {
    model: MODEL,
    temperature: 0,
    messages: [{
      role: "user",
      content: "Translate each numbered item into Simplified Chinese. Keep the number. "
        + "Output one line per item as NUMBER<TAB>translation.\n\n"
        + texts.map((text, index) => (index + 1) + ". " + text).join("\n"),
    }],
  };
  const response = await fetch(GATEWAY + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + KEY },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  const content = json.choices && json.choices[0] && json.choices[0].message
    ? json.choices[0].message.content : "";
  const map = new Map();
  content.split("\n").forEach((line) => {
    const match = line.match(/^\s*(\d+)[.、\t]\s*(.*)$/);
    if (match) map.set(Number(match[1]), match[2].trim());
  });
  return texts.map((text, index) => map.get(index + 1) || "");
}

async function main() {
  const dumpPath = process.argv[2];
  const baseImagePath = process.argv[3];
  const outPath = process.argv[4];
  const width = Number(process.argv[5] || 976);

  const { paragraphs, rows } = segments(dumpPath, MEDIA);
  const list = toPixelParagraphs(paragraphs, MEDIA, width, bodyHeightOf(rows));
  const targets = list.filter((paragraph) => {
    if (paragraph.letters < 3) return false;
    if (paragraph.mathRects.length && paragraph.letters < 12) return false;
    if (paragraph.sparse) return false;
    const compact = String(paragraph.text || "").replace(/\s+/g, " ").trim();
    const words = compact.split(" ").filter(Boolean);
    if (compact.length < 25 && !/[.;:!?]/.test(compact)) return false;
    if (words.length <= 2 && compact.length <= 14 && !/^\d/.test(compact)) return false;
    return true;
  });
  console.log("段落", paragraphs.length, "待译", targets.length);

  const translations = {};
  const batchSize = 6;
  for (let index = 0; index < targets.length; index += batchSize) {
    const batch = targets.slice(index, index + batchSize);
    const values = await translateBatch(batch.map((paragraph) => paragraph.text));
    batch.forEach((paragraph, position) => {
      if (values[position]) translations[paragraph.id] = globalThis.MNITLayerTranslate.cleanTofu(values[position]);
    });
    console.log("已译", Math.min(index + batchSize, targets.length), "/", targets.length);
  }

  const blocks = globalThis.MNITLayerCompose.composeBlocks(list, translations);
  const source = buildTypstDocument({ width, height: Math.round(width * MEDIA.height / MEDIA.width), blocks });

  const compilerWasm = fs.readFileSync(path.join(root, "public/typst/typst_ts_web_compiler_bg.wasm"));
  const rendererWasm = fs.readFileSync(path.join(root, "public/typst/typst_ts_renderer_bg.wasm"));
  const resvgWasm = fs.readFileSync(path.join(root, "public/typst/resvg.wasm"));
  const fontDir = path.join(root, "public/typst/fonts");
  const fonts = fs.readdirSync(fontDir).map((name) => new Uint8Array(fs.readFileSync(path.join(fontDir, name))));

  const compiler = createTypstCompiler();
  await compiler.init({ getModule: () => compilerWasm, beforeBuild: [loadFonts(fonts, { assets: false })] });
  const renderer = createTypstRenderer();
  await renderer.init({ getModule: () => rendererWasm });

  fs.writeFileSync(outPath.replace(/\.png$/, ".typ"), source);
  compiler.addSource("/main.typ", source);
  const result = await compiler.compile({
    mainFilePath: "/main.typ", root: "/", format: "vector", diagnostics: "full",
  });
  if (result.hasError) throw new Error("Typst 编译失败：" + JSON.stringify(result.diagnostics || []).slice(0, 500));
  const svg = await renderer.renderSvg({
    artifactContent: new Uint8Array(result.result),
    data_selection: { body: true, defs: true },
  });

  const baseBytes = fs.readFileSync(baseImagePath);
  const base64 = baseBytes.toString("base64");
  const baseMime = baseBytes[0] === 0x89 ? "png" : "jpeg";
  const height = Math.round(width * MEDIA.height / MEDIA.width);
  const inner = String(svg).replace(/h5:/g, "data-h5-");
  const openTag = inner.match(/^<svg[^>]*>/)[0];
  const body = inner.slice(openTag.length).replace(/<\/svg>$/, "");
  const restore = buildRestoreSvg({ width, height, base64Image: base64, blocks });
  const composed = openTag
    + '<image href="data:image/' + baseMime + ';base64,' + base64 + '" x="0" y="0" width="' + width + '" height="' + height + '"/>'
    + body + restore + "</svg>";

  fs.writeFileSync(outPath.replace(/\.png$/, ".svg"), composed);
  await initResvg(resvgWasm);
  const resvg = new Resvg(composed, {
    font: { fontBuffers: fonts, loadSystemFonts: false },
  });
  fs.writeFileSync(outPath, resvg.render().asPng());
  console.log("输出", outPath);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
