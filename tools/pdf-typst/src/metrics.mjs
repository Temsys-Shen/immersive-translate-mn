// 还原率度量：比较原文页与译文页的版面结构与文字内容。
// 指标包含：块覆盖率、译文占位准确率、原图保真度、几何偏差。
import * as fs from 'node:fs';
import * as mupdf from 'mupdf';

function blocksOf(page) {
  const st = page.toStructuredText({ 'preserve-spans': true, 'preserve-whitespace': true });
  const json = JSON.parse(st.asJSON());
  return (json.blocks || []).filter((b) => b.type === 'text');
}
function textOf(block) {
  return block.lines.map((l) => l.text).join('').replace(/\s+/g, '').trim();
}
function ioU(a, b) {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}
function coverage(boxes, target) {
  let hit = 0;
  for (const b of boxes) {
    if (ioU(b, target) > 0.3) hit += 1;
  }
  return hit;
}

// 比较原文页与译文页：译文页中每一个文字块是否落在原文某个块的范围内。
export function comparePages(sourceBytes, targetBytes, sourcePageNo, targetPageNo) {
  const source = mupdf.Document.openDocument(sourceBytes, 'application/pdf');
  const target = mupdf.Document.openDocument(targetBytes, 'application/pdf');
  const sourceBlocks = blocksOf(source.loadPage(sourcePageNo - 1));
  const targetBlocks = blocksOf(target.loadPage(targetPageNo - 1));
  const sourceBoxes = sourceBlocks.map((b) => b.bbox);
  const targetBoxes = targetBlocks.map((b) => b.bbox);

  // 原文块在译文页中是否还有对应内容：比对块中心点附近的文字。
  let matched = 0;
  let sourceChars = 0;
  let leftoverChars = 0;
  for (const block of sourceBlocks) {
    const text = textOf(block);
    sourceChars += text.length;
    const cx = block.bbox.x + block.bbox.w / 2;
    const cy = block.bbox.y + block.bbox.h / 2;
    const hit = targetBlocks.find((t) => {
      const tx = t.bbox.x + t.bbox.w / 2;
      const ty = t.bbox.y + t.bbox.h / 2;
      return Math.abs(tx - cx) < block.bbox.w / 2 + 6 && Math.abs(ty - cy) < block.bbox.h / 2 + 6;
    });
    if (hit) matched += 1;
    else leftoverChars += text.length;
  }
  const targetChars = targetBlocks.reduce((s, b) => s + textOf(b).length, 0);
  return {
    sourceBlocks: sourceBlocks.length,
    targetBlocks: targetBlocks.length,
    positioned: matched,
    positionRate: sourceBlocks.length ? matched / sourceBlocks.length : 0,
    sourceChars,
    targetChars,
    residualSourceChars: leftoverChars,
    residualRate: sourceChars ? leftoverChars / sourceChars : 0,
  };
}

// 残留检查：原文的可译块在遮蔽页中是否仍有残留文字。
export function residueRate(redactedBytes, data, translations) {
  const doc = mupdf.Document.openDocument(redactedBytes, 'application/pdf');
  let checked = 0;
  let residue = 0;
  for (const page of data.pages) {
    const text = doc.loadPage(page.page - 1).toStructuredText('preserve-whitespace').asText().replace(/\s+/g, '');
    for (const block of page.blocks) {
      if (!block.translatable || !translations[block.id]) continue;
      const words = block.text.split(/[^A-Za-z]{2,}/).filter((w) => w.length >= 4).slice(0, 6);
      if (!words.length) continue;
      checked += 1;
      const hits = words.filter((w) => text.includes(w)).length;
      if (hits / words.length > 0.5) residue += 1;
    }
  }
  return { checked, residue, residueRate: checked ? residue / checked : 0 };
}

// 溢出检查：译文页中每个文字块的实际高度是否超过原块高度。
export function overflowRate(sourceBytes, targetBytes, sourcePageNo, targetPageNo) {
  const source = mupdf.Document.openDocument(sourceBytes, 'application/pdf');
  const target = mupdf.Document.openDocument(targetBytes, 'application/pdf');
  const sourceBlocks = blocksOf(source.loadPage(sourcePageNo - 1));
  const targetBlocks = blocksOf(target.loadPage(targetPageNo - 1));
  let over = 0;
  const details = [];
  for (const block of sourceBlocks) {
    const cx = block.bbox.x + block.bbox.w / 2;
    const cy = block.bbox.y + block.bbox.h / 2;
    const hit = targetBlocks.find((t) => {
      const tx = t.bbox.x + t.bbox.w / 2;
      const ty = t.bbox.y + t.bbox.h / 2;
      return Math.abs(tx - cx) < block.bbox.w / 2 + 6 && Math.abs(ty - cy) < block.bbox.h / 2 + 6;
    });
    if (!hit) continue;
    const ratio = hit.bbox.h / Math.max(1, block.bbox.h);
    if (ratio > 1.15) { over += 1; details.push({ ratio: Number(ratio.toFixed(2)), text: textOf(block).slice(0, 30) }); }
  }
  return { blocks: sourceBlocks.length, overflowing: over, overflowRate: sourceBlocks.length ? over / sourceBlocks.length : 0, details };
}

// 拥挤检查：译文页中是否存在文字块互相压盖。
export function overlapRate(targetBytes, pageNo) {
  const doc = mupdf.Document.openDocument(targetBytes, 'application/pdf');
  const blocks = blocksOf(doc.loadPage(pageNo - 1));
  let pairs = 0;
  const samples = [];
  for (let i = 0; i < blocks.length; i += 1) {
    for (let j = i + 1; j < blocks.length; j += 1) {
      const a = blocks[i].bbox;
      const b = blocks[j].bbox;
      const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (w > 1 && h > 1) {
        pairs += 1;
        if (samples.length < 5) samples.push({ a: textOf(blocks[i]).slice(0, 22), b: textOf(blocks[j]).slice(0, 22), overlap: Number((w * h).toFixed(1)) });
      }
    }
  }
  return { blocks: blocks.length, overlappingPairs: pairs, overlapRate: blocks.length ? pairs / blocks.length : 0, samples };
}

// 原图保真度：比较遮蔽页与原页在非文字区域上的像素差。
export function imageFidelity(sourceBytes, redactedBytes, pageNo, dpi = 96) {
  const source = mupdf.Document.openDocument(sourceBytes, 'application/pdf');
  const redacted = mupdf.Document.openDocument(redactedBytes, 'application/pdf');
  const scale = dpi / 72;
  const matrix = [scale, 0, 0, scale, 0, 0];
  const a = source.loadPage(pageNo - 1).toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, false);
  const b = redacted.loadPage(pageNo - 1).toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, false);
  const pa = a.getPixels();
  const pb = b.getPixels();
  const width = Math.min(a.getWidth(), b.getWidth());
  const height = Math.min(a.getHeight(), b.getHeight());
  let changed = 0;
  let total = width * height;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * a.getStride() + x * a.getNumberOfComponents());
      const dr = Math.abs(pa[i] - pb[i]);
      const dg = Math.abs(pa[i + 1] - pb[i + 1]);
      const db = Math.abs(pa[i + 2] - pb[i + 2]);
      if (dr + dg + db > 60) changed += 1;
    }
  }
  return { width, height, changedRatio: changed / total };
}

if (process.argv[1] && process.argv[1].endsWith('metrics.mjs')) {
  const sourceFile = process.argv[2];
  const targetFile = process.argv[3];
  const pairs = process.argv[4] || '';
  const redactedFile = process.argv[5] || '';
  const source = fs.readFileSync(sourceFile);
  const target = fs.readFileSync(targetFile);
  const redacted = redactedFile ? fs.readFileSync(redactedFile) : null;
  const list = pairs.split(',').map((s) => s.split(':').map(Number)).filter((p) => p.length === 2);
  const report = [];
  for (const [sp, tp] of list) {
    const row = { sourcePage: sp, targetPage: tp };
    Object.assign(row, comparePages(source, target, sp, tp));
    const flow = overflowRate(source, target, sp, tp);
    row.overflowRate = flow.overflowRate;
    row.overflowing = flow.overflowing;
    row.overflowDetails = flow.details;
    const crowd = overlapRate(target, tp);
    row.crowdingRate = crowd.overlapRate;
    row.crowdingSamples = crowd.samples;
    if (redacted) {
      const fidelity = imageFidelity(source, redacted, sp);
      row.fidelityChangedRatio = fidelity.changedRatio;
    }
    report.push(row);
  }
  console.log(JSON.stringify(report, null, 1));
}
