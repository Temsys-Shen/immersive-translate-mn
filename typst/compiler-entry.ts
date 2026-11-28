// 原生 JSC 入口：在 JavaScriptCore 里直接跑 Typst WASM，编译出整页 SVG。
// JavaScriptCore 缺少 TextDecoder/TextEncoder，这里补最小实现。
import { createTypstCompiler, CompileFormatEnum } from "@myriaddreamin/typst.ts/compiler";
import { loadFonts } from "@myriaddreamin/typst.ts/dist/esm/options.init.mjs";
import { createTypstRenderer } from "@myriaddreamin/typst.ts/renderer";
import { initWasm as initResvg, Resvg } from "@resvg/resvg-wasm";

import { regionDocument, OVERFLOW_MARKER, type Region } from "./region";
import { UnsupportedMarkdown } from "./markdown";
import { buildTypstDocument, type PageBlock , buildRestoreSvg} from "./document";

type CompileJob = {
  width: number;
  height: number;
  blocks: PageBlock[];
  base64Image: string;
  region?: Region;
  compilerWasm: Uint8Array;
  rendererWasm: Uint8Array;
  resvgWasm: Uint8Array;
  fonts: Uint8Array[];
};

function installPolyfills() {
  const scope = globalThis as unknown as Record<string, unknown>;
  if (typeof scope.TextDecoder === "undefined") {
    scope.TextDecoder = class TextDecoder {
      decode(input?: ArrayBuffer | Uint8Array): string {
        if (!input) return "";
        const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
        let out = "";
        for (let i = 0; i < bytes.length;) {
          const first = bytes[i++];
          if (first < 0x80) { out += String.fromCharCode(first); continue; }
          if (first < 0xe0) { out += String.fromCharCode(((first & 0x1f) << 6) | (bytes[i++] & 0x3f)); continue; }
          if (first < 0xf0) {
            out += String.fromCharCode(((first & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
            continue;
          }
          const code = ((first & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
          const value = code - 0x10000;
          out += String.fromCharCode(0xd800 + (value >> 10), 0xdc00 + (value & 0x3ff));
        }
        return out;
      }
    };
  }
  if (typeof scope.TextEncoder === "undefined") {
    scope.TextEncoder = class TextEncoder {
      encode(text = ""): Uint8Array {
        const bytes: number[] = [];
        for (const char of text) {
          const code = char.codePointAt(0) || 0;
          if (code < 0x80) bytes.push(code);
          else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
          else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
          else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        }
        return new Uint8Array(bytes);
      }
    };
  }
  if (typeof scope.fetch === "undefined") {
    scope.fetch = (url: unknown) => Promise.reject(new Error("fetch unavailable: " + String(url)));
  }
  if (typeof scope.atob === "undefined") {
    scope.atob = (source: string): string => {
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      const clean = String(source).replace(/[^A-Za-z0-9+/=]/g, "");
      let out = "";
      for (let i = 0; i < clean.length; i += 4) {
        const a = alphabet.indexOf(clean[i]);
        const b = alphabet.indexOf(clean[i + 1]);
        const c = alphabet.indexOf(clean[i + 2]);
        const d = alphabet.indexOf(clean[i + 3]);
        out += String.fromCharCode((a << 2) | (b >> 4));
        if (c >= 0) out += String.fromCharCode(((b & 15) << 4) | (c >> 2));
        if (d >= 0) out += String.fromCharCode(((c & 3) << 6) | d);
      }
      return out;
    };
  }
}

let enginePromise: Promise<{ compiler: ReturnType<typeof createTypstCompiler>; renderer: ReturnType<typeof createTypstRenderer> }> | null = null;
let engineKey = "";
let resvgReady: Promise<void> | null = null;
let resvgKey = "";

// 字体在引擎初始化时装一次，字体集合变化必须重建引擎，否则新字体不会生效。
function engineKeyOf(job: CompileJob): string {
  const fonts = job.fonts.map((font) => String(font.length)).join(",");
  return String(job.compilerWasm.length) + ":" + String(job.rendererWasm.length) + ":" + fonts;
}

function ensureResvg(job: CompileJob): Promise<void> {
  const key = String(job.resvgWasm.length);
  if (!resvgReady || resvgKey !== key) {
    resvgKey = key;
    resvgReady = initResvg(job.resvgWasm);
  }
  return resvgReady;
}

function bytesToBase64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += alphabet[a >> 2];
    out += alphabet[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += b === undefined ? "=" : alphabet[((b & 15) << 2) | ((c ?? 0) >> 6)];
    out += c === undefined ? "=" : alphabet[c & 63];
  }
  return out;
}

async function createEngine(job: CompileJob) {
  installPolyfills();
  const compiler = createTypstCompiler();
  await compiler.init({
    getModule: () => job.compilerWasm,
    beforeBuild: [loadFonts(job.fonts, { assets: false })],
  });
  const renderer = createTypstRenderer();
  await renderer.init({ getModule: () => job.rendererWasm });
  return { compiler, renderer };
}

function engine(job: CompileJob) {
  const key = engineKeyOf(job);
  if (!enginePromise || engineKey !== key) {
    engineKey = key;
    enginePromise = createEngine(job);
  }
  return enginePromise;
}

export type CompileResult = string | { skipped: true; reason: string };
export async function compile(job: CompileJob): Promise<CompileResult> {
  const started = Date.now();
  try { console.log("[Typst][compiler]", "compile.start", { width: job.width, height: job.height, blocks: job.blocks.length, compilerWasm: job.compilerWasm.length, rendererWasm: job.rendererWasm.length, resvgWasm: job.resvgWasm.length, fonts: job.fonts.map((font) => font.length) }); } catch { /* ignore */ }
  const { compiler, renderer } = await engine(job);
  await ensureResvg(job);
  let source: string;
  try {
    source = job.region ? regionDocument(job.width, job.height, job.region) : buildTypstDocument({ width: job.width, height: job.height, blocks: job.blocks });
  } catch (error) {
    if (error instanceof UnsupportedMarkdown) return { skipped: true, reason: error.message };
    throw error;
  }
  (globalThis as { __typstSourcePreview?: string }).__typstSourcePreview = source.slice(0, 700);
  compiler.addSource("/main.typ", source);
  const result = await compiler.compile({
    mainFilePath: "/main.typ", root: "/", format: CompileFormatEnum.vector, diagnostics: "full",
  });
  (globalThis as { __typstDiagnostics?: unknown }).__typstDiagnostics = result.diagnostics;
  if (job.region && result.hasError && JSON.stringify(result.diagnostics).includes(OVERFLOW_MARKER)) {
    return { skipped: true, reason: "译文无法在可读字号范围内放入该区域" };
  }
  if (result.hasError || !result.result) {
    try { console.log("[Typst][compiler]", "compile.failed", result.diagnostics); } catch { /* ignore */ }
    throw new Error("Typst 编译失败：" + JSON.stringify(result.diagnostics || []).slice(0, 300));
  }
  try { console.log("[Typst][compiler]", "compile.ok", { bytes: (result.result as Uint8Array).length, elapsedMs: Date.now() - started }); } catch { /* ignore */ }
  const svg = await renderer.renderSvg({
    artifactContent: new Uint8Array(result.result as Uint8Array),
    data_selection: { body: true, defs: true },
  });
  try { console.log("[Typst][compiler]", "svg.done", { length: String(svg || "").length, elapsedMs: Date.now() - started }); } catch { /* ignore */ }
  const rawSvg = String(svg || "").replace(/h5:/g, "data-h5-");
  const svgStats = {
    length: rawSvg.length,
    textCount: (rawSvg.match(/<text/g) || []).length,
    pathCount: (rawSvg.match(/<path/g) || []).length,
    rectCount: (rawSvg.match(/<rect/g) || []).length,
    firstText: rawSvg.indexOf("<text"),
    firstRect: rawSvg.indexOf("<rect"),
  };
  (globalThis as { __typstSvgStats?: typeof svgStats }).__typstSvgStats = svgStats;
  try { console.log("[Typst][compiler]", "svg.stats", svgStats); } catch { /* ignore */ }
  const openMatch = rawSvg.match(/^<svg[^>]*>/);
  if (!openMatch) throw new Error("Typst 未返回有效 SVG");
  const openTag = openMatch[0];
  const inner = rawSvg.slice(openTag.length).replace(/<\/svg>$/, "");
  // 合成顺序：原始页面图 → Typst 内容（擦除块与译文） → 公式蒙版回填。
  const restore = buildRestoreSvg({
    width: job.width,
    height: job.height,
    base64Image: job.base64Image,
    blocks: job.blocks,
  });
  const composed = job.region ? rawSvg : openTag +
    '<image href="data:image/' + (job.base64Image.indexOf("iVBOR") === 0 ? "png" : "jpeg") + ';base64,' + job.base64Image +
    '" x="0" y="0" width="' + job.width + '" height="' + job.height + '"/>' +
    inner + restore + '</svg>';
  try { console.log("[Typst][compiler]", "svg.composed", { length: composed.length, elapsedMs: Date.now() - started }); } catch { /* ignore */ }
  await ensureResvg(job);
  const resvg = new Resvg(composed, { font: { fontBuffers: job.fonts, loadSystemFonts: false } });
  try {
    const rendered = resvg.render();
    try {
      const png = rendered.asPng();
      try { console.log("[Typst][compiler]", "png.done", { bytes: png.length, elapsedMs: Date.now() - started }); } catch { /* ignore */ }
      return bytesToBase64(png);
    } finally { rendered.free(); }
  } finally { resvg.free(); }
}

(globalThis as unknown as Record<string, unknown>).MNITTypstCompiler = { compile, buildTypstDocument };
