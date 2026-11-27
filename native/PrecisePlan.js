(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPrecisePlan = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 精准模式的区域直接取自 MarginNote 的版面块。块矩形由宿主的版面检测给出，
  // 数字页与扫描页走同一条路径，不再读取文本层，也不再做视觉定位。
  function valid(rect) {
    if (!rect) return null;
    var result = {};
    ["x", "y", "width", "height"].forEach(function (key) { result[key] = Number(rect[key]); });
    if (![result.x, result.y, result.width, result.height].every(isFinite)) return null;
    return result.width > 0 && result.height > 0 ? result : null;
  }

  function flip(rect, media) {
    return { x: rect.x - media.x, y: media.y + media.height - rect.y - rect.height, width: rect.width, height: rect.height };
  }

  // 加权字符数：CJK 与全角记 1，其余记 0.5，用于估算折行后的占高。
  function unitsOf(text) {
    var total = 0;
    Array.from(String(text || "")).forEach(function (char) {
      total += /[\u3000-\u9fff\uff00-\uffef\u3400-\u4dbf]/.test(char) ? 1 : 0.5;
    });
    return total;
  }

  // 初始字号：块矩形内能容纳整段文本的最大字号。
  function fontSize(rect, text) {
    var units = unitsOf(text);
    if (!(rect.width > 0) || !(rect.height > 0) || units <= 0) return rect.height;
    var low = 4, high = rect.height, best = 4;
    for (var step = 0; step < 12; step++) {
      var middle = (low + high) / 2;
      var lines = Math.max(1, Math.ceil(units * middle / rect.width));
      if (lines * middle * 1.2 <= rect.height + 0.5) { best = middle; low = middle; }
      else high = middle;
    }
    return Math.round(best * 2) / 2;
  }

  function hasMath(text) {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    var math = scope.MNITMathText;
    if (!math) return false;
    if (typeof math.hasMath === "function" && math.hasMath(text)) return true;
    return typeof math.isFormulaText === "function" && math.isFormulaText(text);
  }

  function translatable(text) {
    return /[A-Za-z]{2}/.test(text) || /[\u3400-\u9fff]/.test(text);
  }

  function make(pageBlocks, media) {
    var list = pageBlocks && Array.isArray(pageBlocks.blocks) ? pageBlocks.blocks : [];
    var frame = media ? valid(media) : null;
    var regions = [], seen = {};
    list.forEach(function (block, index) {
      var rect = valid(block && block.rect);
      var text = String(block && block.text || "").trim();
      if (!rect || !text || !translatable(text)) return;
      var local = frame ? flip(rect, frame) : rect;
      if (local.x < -1 || local.y < -1) return;
      if (frame && (local.x + local.width > frame.width + 1 || local.y + local.height > frame.height + 1)) return;
      var id = "b" + (block.index === undefined ? index : block.index);
      if (seen[id]) return;
      seen[id] = true;
      var formula = hasMath(text);
      regions.push({
        id: id,
        text: text,
        rect: { x: local.x, y: local.y, width: local.width, height: local.height },
        size: fontSize(rect, text),
        topInset: 0,
        formula: formula,
        // 含公式的块允许模型明确拒绝（保留原文），普通正文拒绝视为失败并重试。
        complex: formula,
        label: String(block.label || ""),
      });
    });
    return { regions: regions, media: media };
  }

  return { make: make, valid: valid, flip: flip, fontSize: fontSize, hasMath: hasMath, unitsOf: unitsOf };
});
