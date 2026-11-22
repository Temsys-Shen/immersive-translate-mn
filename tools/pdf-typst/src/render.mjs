// 把 PDF 指定页渲染为 PNG，便于逐像素与目视核对。
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as mupdf from 'mupdf';

export function renderPage(pdfBytes, pageIndex, dpi = 144) {
  const doc = mupdf.Document.openDocument(pdfBytes, 'application/pdf');
  const page = doc.loadPage(pageIndex);
  const scale = dpi / 72;
  const matrix = [scale, 0, 0, scale, 0, 0];
  const pixmap = page.toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, false);
  return { png: pixmap.asPNG(), width: pixmap.getWidth(), height: pixmap.getHeight() };
}

if (process.argv[1] && process.argv[1].endsWith('render.mjs')) {
  const file = process.argv[2];
  const pagesArg = process.argv[3] || '1';
  const outDir = process.argv[4] || 'work/render';
  const dpi = Number(process.argv[5] || 144);
  const bytes = fs.readFileSync(file);
  const doc = mupdf.Document.openDocument(bytes, 'application/pdf');
  const total = doc.countPages();
  fs.mkdirSync(outDir, { recursive: true });
  for (const p of pagesArg.split(',').map(Number)) {
    if (p < 1 || p > total) continue;
    const r = renderPage(bytes, p - 1, dpi);
    const name = path.basename(file).replace(/\.pdf$/, '') + '-p' + p + '.png';
    fs.writeFileSync(path.join(outDir, name), r.png);
    console.log(name, r.width + 'x' + r.height);
  }
}
