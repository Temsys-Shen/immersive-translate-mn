// 公式槽位裁图：把行内公式片段从原页裁成 PNG，回填时原样嵌入译文。
// 裁图保留原始数学字体，避免子集编码在 Typst 里显示为方框。
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as mupdf from 'mupdf';
import { PNG } from './png.mjs';

const DPI = 300;

function renderPage(page, scale) {
  const pixmap = page.toPixmap([scale, 0, 0, scale, 0, 0], mupdf.ColorSpace.DeviceRGB, false);
  return PNG.decode(pixmap.asPNG());
}

function crop(source, x, y, w, h) {
  const out = new PNG(w, h);
  out.fill([255, 255, 255]);
  for (let row = 0; row < h; row += 1) {
    for (let col = 0; col < w; col += 1) {
      const sx = x + col;
      const sy = y + row;
      if (sx < 0 || sy < 0 || sx >= source.width || sy >= source.height) continue;
      const si = (sy * source.width + sx) * 3;
      const di = (row * w + col) * 3;
      out.data[di] = source.data[si];
      out.data[di + 1] = source.data[si + 1];
      out.data[di + 2] = source.data[si + 2];
    }
  }
  return out;
}

// 为每个块的公式槽位生成裁图，返回 { blockId: [{file, width, height, pointWidth, pointHeight}] }
export function extractSlotImages(doc, pages, outDir, options = {}) {
  const dpi = options.dpi || DPI;
  const scale = dpi / 72;
  fs.mkdirSync(outDir, { recursive: true });
  const result = {};
  for (const page of pages) {
    const target = doc.loadPage(page.page - 1);
    let bitmap = null;
    for (const block of page.blocks) {
      const slots = block.slots || [];
      if (!slots.length) continue;
      if (!bitmap) bitmap = renderPage(target, scale);
      const list = [];
      for (const slot of slots) {
        const bbox = slot.bbox;
        const padX = Math.max(1, bbox.w * 0.04);
        const padY = Math.max(1, bbox.h * 0.12);
        const x0 = Math.max(0, Math.floor((bbox.x - padX) * scale));
        const y0 = Math.max(0, Math.floor((bbox.y - padY) * scale));
        const x1 = Math.min(bitmap.width, Math.ceil((bbox.x + bbox.w + padX) * scale));
        const y1 = Math.min(bitmap.height, Math.ceil((bbox.y + bbox.h + padY) * scale));
        if (x1 <= x0 || y1 <= y0) continue;
        const image = crop(bitmap, x0, y0, x1 - x0, y1 - y0);
        const file = page.page + '-' + block.id + '-' + slot.index + '.png';
        fs.writeFileSync(path.join(outDir, file), image.encode());
        list.push({
          file,
          dir: outDir,
          width: image.width,
          height: image.height,
          pointWidth: bbox.w + padX * 2,
          pointHeight: bbox.h + padY * 2,
        });
      }
      if (list.length) result[block.id] = list;
    }
  }
  return result;
}
