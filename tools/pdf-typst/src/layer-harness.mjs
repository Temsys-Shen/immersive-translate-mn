// 离线复刻原生合成链路：文本层分段 → 段落送译 → 回填到行 → Typst 渲染。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

globalThis.MNITGeometry = {
  rect(value) {
    if (!value) return null;
    const result = {};
    for (const key of ["x", "y", "width", "height"]) result[key] = Number(value[key]);
    const ok = Object.keys(result).every((key) => Number.isFinite(result[key]));
    return ok && result.width > 0 && result.height > 0 ? result : null;
  },
  nativeRect(value) { return this.rect(value); },
  union(rects) {
    const list = (rects || []).filter(Boolean);
    if (!list.length) return null;
    const left = Math.min(...list.map((item) => item.x));
    const bottom = Math.min(...list.map((item) => item.y));
    const right = Math.max(...list.map((item) => item.x + item.width));
    const top = Math.max(...list.map((item) => item.y + item.height));
    return { x: left, y: bottom, width: right - left, height: top - bottom };
  },
  median(values) {
    const list = (values || []).filter(Number.isFinite).sort((a, b) => a - b);
    if (!list.length) return 0;
    const middle = Math.floor(list.length / 2);
    return list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2;
  },
};

function loadNative(name) {
  const code = fs.readFileSync(path.join(root, "native", name + ".js"), "utf8");
  const context = vm.createContext({
    Math, JSON, String, Number, Boolean, Array, Object, Error, isFinite, Date,
    console, Promise, Uint8Array, Map, Set, RegExp, Symbol,
    MNITGeometry: globalThis.MNITGeometry,
  });
  context.globalThis = context;
  vm.runInContext(code, context);
  ["MNITTextLayer", "MNITTextParagraphs", "MNITLayerCompose", "MNITLayerTranslate"].forEach((name2) => {
    if (context[name2]) globalThis[name2] = context[name2];
  });
  return context;
}

loadNative("TextLayer");
loadNative("TextParagraphs");
loadNative("LayerCompose");
loadNative("LayerTranslate");

export function segments(dumpPath, media) {
  const dump = JSON.parse(fs.readFileSync(dumpPath, "utf8"));
  const rows = dump.rows.map((row) => row.map((item) => ({ char: item.c, rect: item.r })));
  const lines = globalThis.MNITTextLayer.build(rows);
  const paragraphs = globalThis.MNITTextParagraphs.groupLines(lines, media);
  return { lines, paragraphs, rows };
}

// 全页正文字号：文本层里出现次数最多的字符高度。
export function bodyHeightOf(rows) {
  const counts = new Map();
  for (const row of rows || []) {
    for (const item of row || []) {
      const height = Number(item && item.rect ? item.rect.height : 0);
      if (!Number.isFinite(height) || height <= 0) continue;
      const key = Math.round(height * 4) / 4;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  let best = 0;
  let bestCount = 0;
  for (const [key, count] of counts) {
    if (count > bestCount) { bestCount = count; best = key; }
  }
  return best;
}

export function toPixelParagraphs(paragraphs, media, width, bodySize = 0) {
  const scale = width / media.width;
  const toPixels = (rect) => {
    if (!rect) return null;
    return {
      x: (rect.x - media.x) * scale,
      y: (media.y + media.height - rect.y - rect.height) * scale,
      width: rect.width * scale,
      height: rect.height * scale,
    };
  };
  return paragraphs.map((paragraph) => ({
    id: paragraph.id,
    text: paragraph.text,
    rect: toPixels(paragraph.rect),
    band: toPixels(paragraph.band),
    textRect: toPixels(paragraph.textRect),
    mathRects: (paragraph.mathRects || []).map(toPixels).filter(Boolean),
    rows: (paragraph.rows || []).map((row) => ({
      text: row.text,
      rect: toPixels(row.rect),
      band: toPixels(row.band),
      symbols: (row.symbols || []).map(toPixels).filter(Boolean),
      height: row.height * scale,
    })),
    size: Math.min(
      paragraph.band ? paragraph.band.height : paragraph.height,
      bodySize > 0 ? bodySize : 40
    ) * scale,
    height: paragraph.height * scale,
    heading: paragraph.heading,
    bullet: paragraph.bullet,
    sparse: paragraph.sparse,
    letters: paragraph.letters,
  }));
}
