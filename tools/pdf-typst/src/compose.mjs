// 生成「原页作背景 + Typst 原位覆盖译文」的 PDF。
// 思路：只擦除需要翻译的文字块（redaction 仅删文字，保留图片、表格线与矢量图），
// 再用 Typst 按原 bbox 排回译文。图片、图表、表格与版式保持原样。
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as mupdf from 'mupdf';
import { createTypstCompiler, CompileFormatEnum } from '@myriaddreamin/typst.ts/compiler';
import { loadFonts } from '@myriaddreamin/typst.ts/dist/esm/options.init.mjs';
import { buildContent, fitBlocks } from './fit.mjs';
import { slotOrder } from './paragraph.mjs';

const FONT_FILES = [
  'fonts/LibertinusSerif-Regular.otf',
  'fonts/LibertinusSerif-Bold.otf',
  'fonts/LibertinusSerif-Italic.otf',
  'fonts/LibertinusSerif-BoldItalic.otf',
  'fonts/DejaVuSansMono.ttf',
  'fonts/NotoSerifCJKsc-Regular.otf',
  'fonts/NotoSerifCJKsc-Bold.otf',
  'fonts/STIXTwoMath.otf',
];

function pageSetup(page) {
  return '#set page(width: ' + page.width + 'pt, height: ' + page.height + 'pt, margin: 0pt, fill: none)\n' +
    '#set text(font: ("Libertinus Serif", "Noto Serif CJK SC", "STIX Two Math"), size: 11pt, lang: "zh", fallback: true)\n' +
    '#set list(indent: 0pt, body-indent: 0.55em)';
}

function placeBlock(block, translation, fit, slotFiles, order) {
  const body = buildContent(block, translation, slotFiles, order);
  const box = block.bbox;
  return '#place(top + left, dx: ' + box.x + 'pt, dy: ' + box.y + 'pt, block(width: ' + box.w +
    'pt, height: ' + box.h + 'pt)[#set text(size: ' + fit.size + 'pt)\n' +
    '#set par(justify: ' + (block.kind === 'body' ? 'true' : 'false') + ', leading: ' + fit.leading + 'em)\n' +
    body + '])';
}

export function buildTypst(data, translations, fits, slotFiles = {}, slotOrderMap = {}) {
  const parts = [];
  let first = true;
  for (const page of data.pages) {
    const translated = page.blocks.filter((b) => b.translatable && translations[b.id]);
    if (!first) parts.push('#pagebreak()');
    first = false;
    parts.push(pageSetup(page));
    parts.push('#place(top + left, dx: 0pt, dy: 0pt, image("redacted.pdf", page: ' + page.page + ', width: 100%))');
    for (const block of translated) {
      const fit = fits[block.id] || { size: block.size, leading: 0.65 };
      parts.push(placeBlock(block, translations[block.id], fit, slotFiles[block.id], slotOrderMap[block.id]));
    }
  }
  return parts.join('\n');
}

export function redactPdf(pdfBytes, data, translations, outPath) {
  const doc = mupdf.Document.openDocument(pdfBytes, 'application/pdf');
  for (const page of data.pages) {
    const translated = page.blocks.filter((b) => b.translatable && translations[b.id]);
    if (!translated.length) continue;
    const target = doc.loadPage(page.page - 1);
    for (const block of translated) {
      const box = block.bbox;
      const annot = target.createAnnotation('Redact');
      annot.setRect([box.x, box.y, box.x + box.w, box.y + box.h]);
      annot.setContents('');
    }
    target.applyRedactions(false, mupdf.PDFPage.REDACT_IMAGE_NONE, mupdf.PDFPage.REDACT_LINE_ART_NONE, mupdf.PDFPage.REDACT_TEXT_REMOVE);
  }
  const bytes = doc.saveToBuffer({}).asUint8Array();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, bytes);
  return new Uint8Array(bytes);
}

export async function compileTypst(typSource, redactedBytes, outPath, slotFiles = {}, slotDir = '') {
  const wasmPath = path.resolve('node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm');
  const fonts = FONT_FILES.map((f) => new Uint8Array(fs.readFileSync(f)));
  const compiler = createTypstCompiler();
  await compiler.init({ getModule: () => fs.readFileSync(wasmPath), beforeBuild: [loadFonts(fonts, { assets: false })] });
  compiler.mapShadow('/redacted.pdf', redactedBytes);
  for (const list of Object.values(slotFiles)) {
    for (const item of list) compiler.mapShadow('/' + item.file, new Uint8Array(fs.readFileSync(path.join(slotDir || path.join(path.dirname(outPath), 'slots'), item.file))));
  }
  compiler.addSource('/main.typ', typSource);
  const result = await compiler.compile({ mainFilePath: '/main.typ', root: '/', format: CompileFormatEnum.pdf, diagnostics: 'full' });
  if (result.hasError) throw new Error('Typst 编译失败：' + JSON.stringify(result.diagnostics || []).slice(0, 600));
  if (!result.result) throw new Error('Typst 未返回 PDF');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, result.result);
  return result.result;
}

if (process.argv[1] && process.argv[1].endsWith('compose.mjs')) {
  const extractFile = process.argv[2];
  const zhFile = process.argv[3];
  const outFile = process.argv[4];
  const data = JSON.parse(fs.readFileSync(extractFile, 'utf8'));
  const translations = JSON.parse(fs.readFileSync(zhFile, 'utf8')).translations;
  const base = outFile.replace(/\.pdf$/, '');
  const blocks = [];
  for (const page of data.pages) {
    for (const block of page.blocks) {
      if (block.translatable && translations[block.id]) blocks.push(block);
    }
  }
  console.log('测量', blocks.length, '块');
  const fits = await fitBlocks(blocks, translations, data.slotFiles || {});
  fs.writeFileSync(base + '-fits.json', JSON.stringify(fits, null, 1));
  const redactedBytes = redactPdf(fs.readFileSync(data.pdf), data, translations, base + '-redacted.pdf');
  const typSource = buildTypst(data, translations, fits, data.slotFiles || {});
  fs.writeFileSync(base + '.typ', typSource);
  await compileTypst(typSource, redactedBytes, outFile, data.slotFiles || {});
  console.log('输出', outFile);
}
