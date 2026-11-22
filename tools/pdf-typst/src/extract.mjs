// 从 PDF 页面提取文本与公式片段，并按版式角色分类。
// 不依赖 MuPDF 的块切分：整页字符统一按基线聚行，再按行距与缩进聚段。
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as mupdf from 'mupdf';

const MATH_FONT = /math|cmmi|cmsy|cmex|stix.*math/i;
const MONO_FONT = /mono|courier|menlo|consol/i;
const BOLD_FONT = /bold|black|heavy|semibold|demi/i;
const ITALIC_FONT = /italic|oblique/i;

function rectOf(a) {
  if (!a) return null;
  if (Array.isArray(a)) return { x: a[0], y: a[1], w: a[2] - a[0], h: a[3] - a[1] };
  if (typeof a.x === 'number') return { x: a.x, y: a.y, w: a.w, h: a.h };
  return null;
}
function union(list) {
  const items = list.filter(Boolean);
  if (!items.length) return null;
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const r of items) {
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
function overlap(a, b) {
  if (!a || !b) return 0;
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
function area(r) { return r ? r.w * r.h : 0; }
function median(nums) {
  const a = nums.filter((n) => Number.isFinite(n)).sort((x, y) => x - y);
  if (!a.length) return 0;
  return a[Math.floor(a.length / 2)];
}
function isTainted(ch) {
  const code = ch.codePointAt(0);
  return (code >= 0xac00 && code <= 0xd7af) || (code >= 0x1100 && code <= 0x11ff) ||
    (code >= 0xe000 && code <= 0xf8ff) || (code >= 0x1d400 && code <= 0x1d7ff) ||
    (code >= 0x1d000 && code <= 0x1d3ff);
}
function categoryOf(char) {
  if (MATH_FONT.test(char.font || '')) return 'math';
  if (isTainted(char.c)) return 'math';
  return 'text';
}

// 一行内按「数学 / 文字」切段，段内再按字体切 span。
function lineRuns(chars) {
  const runs = [];
  let current = null;
  for (const ch of chars) {
    const category = categoryOf(ch);
    if (!current || current.category !== category) {
      current = { category, chars: [] };
      runs.push(current);
    }
    current.chars.push(ch);
  }
  return runs.map((run) => {
    const spans = [];
    let span = null;
    let prev = null;
    for (const ch of run.chars) {
      const fontName = ch.font || '';
      const sameFont = span && span.font === fontName && Math.abs(span.size - ch.size) < 0.6;
      const gap = prev ? ch.quad[0] - prev.quad[2] : 0;
      const needSpace = prev && gap > Math.max(0.45, ch.size * 0.055);
      if (!sameFont) {
        const prevSpan = spans[spans.length - 1];
        const boundarySpace = prevSpan && prev && gap > ch.size * 0.045 &&
          !/\s$/.test(prevSpan.text) && !/^[,.;:!?%)}\]”’]/.test(ch.c);
        if (boundarySpace) prevSpan.text += ' ';
        span = {
          font: fontName, size: ch.size, bold: BOLD_FONT.test(fontName),
          italic: ITALIC_FONT.test(fontName), mono: MONO_FONT.test(fontName),
          math: MATH_FONT.test(fontName), text: '',
        };
        spans.push(span);
      } else if (needSpace) span.text += ' ';
      span.text += ch.c;
      if (ch.quad) {
        const r = { x: ch.quad[0], y: ch.quad[1], w: ch.quad[2] - ch.quad[0], h: ch.quad[5] - ch.quad[1] };
        span.bbox = span.bbox ? union([span.bbox, r]) : r;
      }
      prev = ch;
    }
    const text = spans.map((s) => s.text).join('');
    const bbox = union(spans.map((s) => s.bbox));
    return { category: run.category, text, bbox, size: median(spans.map((s) => s.size)), spans };
  }).filter((run) => run.text.trim() && run.bbox);
}

export function extractPage(doc, pageNo) {
  const page = doc.loadPage(pageNo);
  const bounds = rectOf(page.getBounds());
  const st = page.toStructuredText('preserve-whitespace,preserve-images');
  const chars = [];
  const images = [];
  st.walk({
    onChar(c, origin, font, size, quad) {
      if (!c || c === '\n' || c === '\r' || c === '\t') return;
      let name = '';
      try { name = font && font.getName ? font.getName() : ''; } catch (error) { name = ''; }
      chars.push({ c, origin, size, font: name, quad });
    },
    onImageBlock(bbox) { images.push({ bbox: rectOf(bbox) }); },
  });

  // 全局按基线聚行。
  const rows = [];
  for (const ch of chars.sort((a, b) => (a.origin[1] - b.origin[1]) || (a.origin[0] - b.origin[0]))) {
    const tol = Math.max(2.0, ch.size * 0.38);
    let row = rows.find((r) => Math.abs(r.baseline - ch.origin[1]) <= tol);
    if (!row) { row = { baseline: ch.origin[1], chars: [] }; rows.push(row); }
    row.chars.push(ch);
  }
  rows.sort((a, b) => a.baseline - b.baseline);
  const lines = [];
  for (const row of rows) {
    row.chars.sort((a, b) => a.origin[0] - b.origin[0]);
    const runs = lineRuns(row.chars);
    if (!runs.length) continue;
    lines.push({
      baseline: row.baseline,
      runs,
      bbox: union(runs.map((r) => r.bbox)),
      size: median(runs.map((r) => r.size)),
    });
  }

  // 按行距与左边界聚段。
  const paragraphs = [];
  let current = null;
  for (const line of lines) {
    if (!current) { current = { lines: [line] }; paragraphs.push(current); continue; }
    const prevLine = current.lines[current.lines.length - 1];
    const gap = line.bbox.y - (prevLine.bbox.y + prevLine.bbox.h);
    const lineHeight = Math.max(prevLine.bbox.h, line.bbox.h);
    const leftShift = Math.abs(line.bbox.x - prevLine.bbox.x);
    const prevText = prevLine.runs.filter((r) => r.category === 'text').map((r) => r.text).join(' ').trim();
    const thisText = line.runs.filter((r) => r.category === 'text').map((r) => r.text).join(' ').trim();
    const startsList = /^\s*([-*+•●▪◦]|\d{1,3}[.)]|[（(]\d{1,3}[)）])\s*/.test(thisText);
    const prevShort = prevLine.bbox.x + prevLine.bbox.w < bounds.w * 0.9;
    const newParagraph = gap > lineHeight * 0.6 || leftShift > lineHeight * 1.1 ||
      startsList || (prevShort && gap > lineHeight * 0.9);
    if (newParagraph) {
      current = { lines: [line] };
      paragraphs.push(current);
    } else {
      current.lines.push(line);
    }
  }

  const blocks = [];
  const allSizes = [];
  for (const paragraph of paragraphs) {
    const pieces = [];
    let group = null;
    for (const line of paragraph.lines) {
      for (const run of line.runs) {
        if (!group || group.category !== run.category) {
          group = { category: run.category, runs: [] };
          pieces.push(group);
        }
        group.runs.push(run);
      }
    }
    const flat = pieces.map((piece) => ({
      category: piece.category,
      text: piece.runs.map((r) => r.text).join('').replace(/\s+/g, ' ').trim().replace(/^([-*+•●▪◦])(?=[^\s])/, '$1 '),
      bbox: union(piece.runs.map((r) => r.bbox)),
      size: median(piece.runs.map((r) => r.size)),
      runs: piece.runs,
    })).filter((p) => p.text && p.bbox);
    if (!flat.length || !flat.some((p) => p.category === 'text' && p.text.trim())) continue;
    const prose = flat.filter((p) => p.category === 'text');
    const box = union((prose.length ? prose : flat).map((p) => p.bbox));
    let charCount = 0;
    let boldChars = 0;
    for (const piece of prose) {
      for (const run of piece.runs) {
        for (const span of run.spans) {
          const n = span.text.replace(/\s/g, '').length;
          charCount += n;
          if (span.bold) boldChars += n;
        }
      }
    }
    blocks.push({
      bbox: box,
      pieces: flat,
      text: prose.map((p) => p.text).join('\n'),
      size: median((prose.length ? prose : flat).map((p) => p.size)),
      lineCount: paragraph.lines.length,
      charCount,
      boldChars,
      boldRatio: boldChars / Math.max(1, charCount),
      mathRatio: prose.length ? 0 : 1,
      taintRatio: prose.length ? 0 : 1,
      kind: prose.length ? 'body' : 'formula',
    });
    allSizes.push(...(prose.length ? prose : flat).map((p) => p.size).filter((s) => s > 0));
  }

  const bodySize = median(allSizes.filter((s) => s >= median(allSizes) * 0.6)) || median(allSizes) || 10;

  // 表格区域：段内多行左边界重复出现。
  const tableRegions = [];
  for (const b of blocks) {
    const starts = b.pieces.filter((p) => p.category === 'text').map((p) => Math.round(p.bbox.x));
    if (starts.length < 3) continue;
    const repeats = new Map();
    for (const s of starts) repeats.set(s, (repeats.get(s) || 0) + 1);
    if ([...repeats.values()].filter((n) => n >= 3).length >= 3) tableRegions.push(b.bbox);
  }
  const figureRegions = images.map((i) => i.bbox).filter(Boolean);

  const kindOf = (block, ctx) => {
    const text = block.text;
    const box = block.bbox;
    const h = ctx.height;
    const small = block.size < bodySize * 0.85;
    if ((box.y + box.h < h * 0.09 || box.y > h * 0.9) && small) return 'margin';
    if (box.y + box.h < h * 0.045 || box.y > h * 0.955) return 'margin';
    if (/^-?\s*\d{1,4}\s*-?$/.test(text) && box.h < bodySize * 2) return 'margin';
    if (/^(figure|fig\.|table|图|表)\s*\d+/i.test(text.trim()) && text.trim().length < 120) return 'caption';
    if (block.size / (bodySize || block.size) > 1.14) return 'heading';
    if (block.boldRatio > 0.6 && block.lineCount <= 3 && text.length < 110) return 'heading';
    if (/^(\s*)([-*+•●▪◦]|\d{1,3}[.)]|[（(]\d{1,3}[)）])\s+/.test(text) && block.lineCount < 40) return 'list';
    return 'body';
  };

  for (const b of blocks) {
    if (b.kind === 'formula') continue;
    b.kind = kindOf(b, { height: bounds.h });
    const inImage = figureRegions.some((r) => overlap(b.bbox, r) > area(b.bbox) * 0.3);
    const inTable = tableRegions.some((r) => overlap(b.bbox, r) > area(b.bbox) * 0.45);
    if (inImage) b.kind = 'figure-text';
    else if (inTable && b.kind === 'body') b.kind = 'table';
    b.translatable = ['body', 'heading', 'list', 'caption'].includes(b.kind);
  }

  // 断句回并：上一块没有句末标点、下一块以小写或括号开头时，视为同一段。
  const joined = [];
  for (const block of blocks) {
    const prev = joined[joined.length - 1];
    const prevText = prev ? prev.text.trim() : '';
    const text = block.text.trim();
    const sameKind = prev && block.kind === prev.kind && ['body', 'list'].includes(block.kind);
    const gap = prev ? block.bbox.y - (prev.bbox.y + prev.bbox.h) : 0;
    const canJoin = sameKind && !/[.!?:;：！？]\s*$/.test(prevText) &&
      /^[a-z“”‘’(\[（【]/.test(text) && gap < (block.size || 10) * 3;
    if (canJoin) {
      prev.pieces = prev.pieces.concat(block.pieces);
      prev.text = prev.pieces.filter((p) => p.category === 'text').map((p) => p.text).join('\n');
      prev.bbox = {
        x: Math.min(prev.bbox.x, block.bbox.x),
        y: Math.min(prev.bbox.y, block.bbox.y),
        w: Math.max(prev.bbox.x + prev.bbox.w, block.bbox.x + block.bbox.w) - Math.min(prev.bbox.x, block.bbox.x),
        h: Math.max(prev.bbox.y + prev.bbox.h, block.bbox.y + block.bbox.h) - Math.min(prev.bbox.y, block.bbox.y),
      };
      prev.charCount += block.charCount;
      prev.lineCount += block.lineCount;
      continue;
    }
    joined.push(block);
  }

  joined.sort((a, b) => (a.bbox.y - b.bbox.y) || (a.bbox.x - b.bbox.x));
  joined.forEach((b, i) => { b.id = 'p' + (pageNo + 1) + 'b' + (i + 1); });
  return {
    page: pageNo + 1,
    width: bounds.w,
    height: bounds.h,
    bodySize,
    images,
    figureRegions,
    tableRegions,
    blocks: joined,
  };
}

if (process.argv[1] && process.argv[1].endsWith('extract.mjs')) {
  const pdf = process.argv[2];
  const pagesArg = process.argv[3] || '1';
  const outFile = process.argv[4] || '';
  const pages = pagesArg.split(',').map((s) => Number(s) - 1);
  const doc = mupdf.Document.openDocument(fs.readFileSync(pdf), 'application/pdf');
  const result = pages.map((p) => extractPage(doc, p));
  if (outFile) { fs.mkdirSync(path.dirname(outFile), { recursive: true }); fs.writeFileSync(outFile, JSON.stringify({ pdf, pages: result }, null, 1)); }
  console.log(JSON.stringify(result.map((p) => ({ page: p.page, blocks: p.blocks.length, kinds: p.blocks.reduce((m, b) => (m[b.kind] = (m[b.kind] || 0) + 1, m), {}) })), null, 1));
}
