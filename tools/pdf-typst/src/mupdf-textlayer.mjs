import fs from "node:fs";

// 从 PDF 直接生成与宿主文本层等价的逐字符数据，供离线验收台使用。
// 字段约定：c 为码位，r 为左下原点的矩形（单位与 PDF 页面一致）。
const mupdf = await import("mupdf");
const M = mupdf.default || mupdf;

const [pdfPath, pageNoText, outPath] = process.argv.slice(2);
const pageNo = Number(pageNoText);
const doc = M.Document.openDocument(pdfPath);
const page = doc.loadPage(pageNo - 1);
const bounds = page.getBounds();
const pageHeight = bounds[3] - bounds[1];

const chars = [];
const st = page.toStructuredText("preserve-whitespace");
st.walk({
  onChar(c, origin, _font, size) {
    if (!c) return;
    chars.push({ c, x: origin[0], baseline: origin[1], size });
  },
});

// 按基线聚类成行：基线相差小于 0.6 倍字号视为同一行。
const rows = [];
for (const item of chars) {
  const last = rows[rows.length - 1];
  if (last && Math.abs(last.baseline - item.baseline) < Math.max(2, item.size * 0.6)) {
    last.items.push(item);
    continue;
  }
  rows.push({ baseline: item.baseline, size: item.size, items: [item] });
}

const payload = rows.map((row) => {
  const sorted = row.items.slice().sort((a, b) => a.x - b.x);
  return sorted.map((item, index) => {
    const next = sorted[index + 1];
    const advance = next && next.x > item.x ? next.x - item.x : item.size * 0.55;
    return {
      c: item.c.codePointAt(0),
      r: {
        x: item.x,
        y: pageHeight - item.baseline - item.size * 0.22,
        width: Math.max(1, advance),
        height: item.size,
      },
    };
  });
});

fs.writeFileSync(outPath, JSON.stringify({ page: pageNo, rows: payload }));
console.log("rows", payload.length, "chars", chars.length, "->", outPath);
