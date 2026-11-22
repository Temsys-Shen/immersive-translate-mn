// 一键管线：抽取 → 槽位标注 → 翻译 → 裁公式图 → Typst 编译 → 渲染。
// 用法：node run.mjs <pdf> <页码列表> <输出前缀>
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as mupdf from 'mupdf';
import { extractPage } from './src/extract.mjs';
import { buildSource, slotOrder } from './src/paragraph.mjs';
import { translateBlocks } from './src/translate.mjs';
import { fitBlocks } from './src/fit.mjs';
import { buildTypst, redactPdf, compileTypst } from './src/compose.mjs';
import { extractSlotImages } from './src/slots.mjs';
import { renderPage } from './src/render.mjs';

const pdfFile = process.argv[2];
const pages = (process.argv[3] || '1').split(',').map((s) => Number(s) - 1);
const prefix = process.argv[4] || path.join('work', path.basename(pdfFile, '.pdf').replace(/[^\w.-]+/g, '_'));
const workDir = path.dirname(path.resolve(prefix));
const slotDir = path.join(workDir, 'slots');

const doc = mupdf.Document.openDocument(fs.readFileSync(pdfFile), 'application/pdf');
const merged = pages.map((p) => extractPage(doc, p));
for (const page of merged) {
  for (const block of page.blocks) {
    const math = (block.pieces || []).filter((p) => p.category === 'math');
    block.slots = math.map((piece, index) => ({ index, text: piece.text, bbox: piece.bbox }));
    block.text = buildSource(block);
  }
}
const data = { pdf: pdfFile, pages: merged };
fs.writeFileSync(prefix + '-blocks.json', JSON.stringify(data, null, 1));

const blocks = [];
for (const page of merged) {
  for (const block of page.blocks) {
    if (block.translatable) blocks.push(block);
  }
}
console.log('可译块', blocks.length, '/ 全部块', merged.reduce((s, p) => s + p.blocks.length, 0));

const translations = await translateBlocks(blocks, {}, workDir, (m) => console.log(m));
fs.writeFileSync(prefix + '-zh.json', JSON.stringify({ pdf: pdfFile, translations }, null, 1));

const slotFiles = extractSlotImages(doc, merged, slotDir);
const slotOrderMap = {};
for (const block of blocks) {
  const files = slotFiles[block.id];
  if (!files || !files.length) continue;
  slotOrderMap[block.id] = slotOrder(translations[block.id], files.length);
}
data.slotFiles = slotFiles;
data.slotOrder = slotOrderMap;
fs.writeFileSync(prefix + '-blocks.json', JSON.stringify(data, null, 1));
console.log('公式槽位', Object.values(slotFiles).reduce((n, l) => n + l.length, 0));

const fits = await fitBlocks(blocks, translations, slotFiles, slotOrderMap);
const redacted = redactPdf(fs.readFileSync(pdfFile), data, translations, prefix + '-redacted.pdf');
const typSource = buildTypst(data, translations, fits, slotFiles, slotOrderMap);
fs.writeFileSync(prefix + '.typ', typSource);
await compileTypst(typSource, redacted, prefix + '-typst.pdf', slotFiles, slotDir);
console.log('完成', prefix + '-typst.pdf');

const output = fs.readFileSync(prefix + '-typst.pdf');
merged.forEach((page, index) => {
  const image = renderPage(output, index, 120);
  fs.writeFileSync(prefix + '-p' + page.page + '.png', image.png);
});
