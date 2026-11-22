// 扫描整份文档，统计各类块的分布与可译比例，不调用翻译接口。
import * as fs from 'node:fs';
import * as mupdf from 'mupdf';
import { extractPage } from './extract.mjs';

const file = process.argv[2];
const doc = mupdf.Document.openDocument(fs.readFileSync(file), 'application/pdf');
const total = doc.countPages();
const kinds = {};
let bodyChars = 0; let translatableChars = 0; let totalChars = 0; let blocks = 0; let translatable = 0;
const perPage = [];
for (let p = 0; p < total; p += 1) {
  const page = extractPage(doc, p);
  let pc = 0; let pt = 0;
  for (const b of page.blocks) {
    kinds[b.kind] = (kinds[b.kind] || 0) + 1;
    blocks += 1;
    totalChars += b.charCount;
    if (b.kind === 'margin') continue;
    pc += b.charCount;
    if (b.translatable) { translatable += 1; pt += b.charCount; translatableChars += b.charCount; }
  }
  bodyChars += pc;
  perPage.push({ page: p + 1, ratio: pc ? pt / pc : 0 });
}
const sorted = perPage.map((x) => x.ratio).sort((a, b) => a - b);
console.log(JSON.stringify({
  file: file.split('/').pop(),
  pages: total,
  blocks,
  kinds,
  translatableBlocks: translatable,
  blockTranslatableRate: Number((translatable / blocks).toFixed(3)),
  charTranslatableRate: Number((translatableChars / Math.max(1, bodyChars)).toFixed(3)),
  medianPageCoverage: Number(sorted[Math.floor(sorted.length / 2)].toFixed(3)),
  p25: Number(sorted[Math.floor(sorted.length * 0.25)].toFixed(3)),
  p75: Number(sorted[Math.floor(sorted.length * 0.75)].toFixed(3)),
  fullCoveragePages: perPage.filter((x) => x.ratio > 0.95).length,
  lowCoveragePages: perPage.filter((x) => x.ratio < 0.3).length,
}, null, 1));
