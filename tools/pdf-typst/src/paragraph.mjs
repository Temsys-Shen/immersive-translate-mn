// 段落内公式槽位与散文的对齐。
// 散文与公式在页面上交错出现，翻译时把公式位置替换成占位符，
// 译文保留占位符，回填时按占位符位置插入裁好的公式图。

export const SLOT_OPEN = '⟦';
export const SLOT_CLOSE = '⟧';

export function slotToken(index) {
  return SLOT_OPEN + (index + 1) + SLOT_CLOSE;
}

// 生成带占位符的原文：公式片段换成 ⟦n⟧，散文保留顺序。
export function buildSource(block) {
  const pieces = block.pieces || [];
  if (!pieces.length) return block.text || '';
  const ordered = pieces.slice().sort((a, b) => (a.bbox.y - b.bbox.y) || (a.bbox.x - b.bbox.x));
  let slotIndex = 0;
  const out = [];
  for (const piece of ordered) {
    if (piece.category === 'math') {
      out.push(slotToken(slotIndex));
      slotIndex += 1;
      continue;
    }
    out.push(piece.text);
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

// 统计译文里保留的占位符，并按出现顺序给出对应的槽位下标。
export function slotOrder(translation, slotCount) {
  const found = [];
  const pattern = new RegExp(SLOT_OPEN + '(\\d+)' + SLOT_CLOSE, 'g');
  let match = pattern.exec(String(translation || ''));
  while (match) {
    found.push(Number(match[1]) - 1);
    match = pattern.exec(String(translation || ''));
  }
  const used = [];
  for (const index of found) {
    if (index >= 0 && index < slotCount && !used.includes(index)) used.push(index);
  }
  for (let index = 0; index < slotCount; index += 1) {
    if (!used.includes(index)) used.push(index);
  }
  return used;
}
