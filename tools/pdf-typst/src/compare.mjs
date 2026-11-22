// 拼接原文页与译文页为对照图（左原文、右译文），便于目视核对还原效果。
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as mupdf from 'mupdf';
import { PNG } from './png.mjs';

function render(pdfBytes, pageNo, dpi) {
  const doc = mupdf.Document.openDocument(pdfBytes, 'application/pdf');
  const scale = dpi / 72;
  const pixmap = doc.loadPage(pageNo - 1).toPixmap([scale, 0, 0, scale, 0, 0], mupdf.ColorSpace.DeviceRGB, false);
  const png = PNG.decode(pixmap.asPNG());
  return png;
}

const sourceFile = process.argv[2];
const targetFile = process.argv[3];
const pairs = process.argv[4].split(',').map((s) => s.split(':').map(Number));
const outDir = process.argv[5] || 'work/compare';
const dpi = Number(process.argv[6] || 110);
fs.mkdirSync(outDir, { recursive: true });
const source = fs.readFileSync(sourceFile);
const target = fs.readFileSync(targetFile);
for (const [sp, tp] of pairs) {
  const a = render(source, sp, dpi);
  const b = render(target, tp, dpi);
  const gap = 12;
  const width = a.width + gap + b.width;
  const height = Math.max(a.height, b.height);
  const out = new PNG(width, height);
  out.fill([235, 235, 235]);
  a.blit(out, 0, 0);
  b.blit(out, a.width + gap, 0);
  const name = path.basename(targetFile).replace(/\.pdf$/, '') + '-p' + sp + '-compare.png';
  fs.writeFileSync(path.join(outDir, name), out.encode());
  console.log(name, width + 'x' + height);
}
