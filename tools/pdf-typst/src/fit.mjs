// 用 Typst 自身的排版引擎测量译块在候选字号下的高度，选出放得进原框的一组参数。
// 公式槽位在译文中以 ⟦n⟧ 占位符出现，合成时替换成裁好的公式图。
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as mupdf from 'mupdf';
import { createTypstCompiler, CompileFormatEnum } from '@myriaddreamin/typst.ts/compiler';
import { loadFonts } from '@myriaddreamin/typst.ts/dist/esm/options.init.mjs';
import { SLOT_OPEN, SLOT_CLOSE } from './paragraph.mjs';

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

export function escapeTypst(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/#/g, '\\#')
    .replace(/\*/g, '\\*')
    .replace(/_/g, '\\_')
    .replace(/\$/g, '\\$')
    .replace(/@/g, '\\@')
    .replace(/</g, '\\<')
    .replace(/>/g, '\\>')
    .replace(/~/g, '\\~')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/`/g, '\\`');
}

// 把译文与槽位图合成 Typst 内容。
export function buildContent(block, translation, slotFiles, order) {
  const raw = String(translation || '').trim();
  if (!slotFiles || !slotFiles.length) {
    const lines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return '';
    const bullet = lines.length > 1 && lines.every((l) => /^[•●▪◦\-]\s+/.test(l));
    const body = bullet
      ? lines.map((l) => '- ' + escapeTypst(l.replace(/^[•●▪◦\-]\s+/, ''))).join('\n')
      : lines.map(escapeTypst).join('\n');
    return block.kind === 'heading' ? '* ' + body + ' *' : body;
  }
  const map = new Map();
  (order || slotFiles.map((_, i) => i)).forEach((slotIndex, position) => {
    map.set(position, slotFiles[slotIndex]);
  });
  const pattern = new RegExp(SLOT_OPEN + '(\\d+)' + SLOT_CLOSE, 'g');
  const parts = [];
  let cursor = 0;
  let match = pattern.exec(raw);
  let position = 0;
  while (match) {
    const before = raw.slice(cursor, match.index);
    if (before.trim()) parts.push(escapeTypst(before.trim()));
    const slotIndex = Number(match[1]) - 1;
    const file = map.get(position);
    if (file) {
      parts.push('#image("' + file.file + '", height: ' + (file.pointHeight || 8).toFixed(2) + 'pt)');
    }
    position += 1;
    cursor = match.index + match[0].length;
    match = pattern.exec(raw);
  }
  const tail = raw.slice(cursor);
  if (tail.trim()) parts.push(escapeTypst(tail.trim()));
  return parts.join(' ');
}

function probeLine(id, size, block, content) {
  const w = block.bbox.w.toFixed(2);
  return '#context [P|' + id + '|' + size + '|#repr(measure(block(width: ' + w +
    'pt, { set text(size: ' + size + 'pt); set par(leading: 0.65em); [' + content + '] })).height)]';
}

async function runProbe(lines, slotFiles = {}) {
  if (!lines.length) return {};
  const wasmPath = path.resolve('node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm');
  const fonts = FONT_FILES.map((f) => new Uint8Array(fs.readFileSync(f)));
  const compiler = createTypstCompiler();
  await compiler.init({ getModule: () => fs.readFileSync(wasmPath), beforeBuild: [loadFonts(fonts, { assets: false })] });
  for (const list of Object.values(slotFiles)) {
    for (const item of list) {
      const file = path.resolve(item.dir || '.', item.file);
      if (fs.existsSync(file)) compiler.mapShadow('/' + item.file, new Uint8Array(fs.readFileSync(file)));
    }
  }
  const src = '#set page(width: 900pt, height: 3000pt, margin: 0pt)\n#set text(size: 5pt)\n' + lines.join('\n');
  compiler.addSource('/main.typ', src);
  const result = await compiler.compile({ mainFilePath: '/main.typ', root: '/', format: CompileFormatEnum.pdf, diagnostics: 'full' });
  if (result.hasError) throw new Error('测量编译失败：' + JSON.stringify(result.diagnostics || []).slice(0, 400));
  const doc = mupdf.Document.openDocument(result.result, 'application/pdf');
  let text = '';
  for (let i = 0; i < doc.countPages(); i += 1) text += doc.loadPage(i).toStructuredText('preserve-whitespace').asText() + '\n';
  const out = {};
  for (const match of text.matchAll(/P\|([^|]+)\|([\d.]+)\|([\d.]+)pt/g)) {
    out[match[1] + '|' + match[2]] = parseFloat(match[3]);
  }
  return out;
}

// 返回 { blockId: { size, leading } }
export async function fitBlocks(blocks, translations, slotFiles = {}, slotOrder = {}) {
  const sizes = (block) => {
    const max = Math.max(6, Number(block.size) || 10);
    const min = Math.max(5, Math.min(7.5, max * 0.62));
    const list = [];
    for (let s = max; s >= min - 0.01; s -= 0.5) list.push(Math.round(s * 10) / 10);
    return list;
  };
  const probes = [];
  for (const block of blocks) {
    if (!translations[block.id]) continue;
    const content = buildContent(block, translations[block.id], slotFiles[block.id], slotOrder[block.id]);
    for (const size of sizes(block)) probes.push(probeLine(block.id, size, block, content));
  }
  const measured = await runProbe(probes, slotFiles);
  const chosen = {};
  for (const block of blocks) {
    if (!translations[block.id]) continue;
    let best = null;
    for (const size of sizes(block)) {
      const h = measured[block.id + '|' + size];
      if (h !== undefined && h <= block.bbox.h + 0.8) { best = size; break; }
    }
    chosen[block.id] = {
      size: best === null ? Math.max(5, Math.min(7.5, (Number(block.size) || 10) * 0.62)) : best,
      leading: 0.65,
    };
  }
  return chosen;
}
