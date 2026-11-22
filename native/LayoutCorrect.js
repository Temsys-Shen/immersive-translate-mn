(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITLayoutCorrect = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 不同精度档对应的外扩比例（相对页面宽高）。标准档内置轻量吸附即可消除残影。
  var LEVELS = {
    standard: { px: 0.004, py: 0.004, bottom: 0.010 },
    corrected: { px: 0.008, py: 0.006, bottom: 0.016 },
    accurate: { px: 0.012, py: 0.010, bottom: 0.024 },
  };

  function clamp(value) {
    return Math.max(0, Math.min(1, value));
  }

  // 视觉模型给出的框常偏紧偏上，并漏掉段落最后一行。
  // 向上、向左各扩一点，向下多扩，补住末行；横向保持不越界以防串栏。
  function expand(bbox, pad) {
    var x = clamp(bbox.x - pad.px);
    var y = clamp(bbox.y - pad.py);
    var width = clamp(bbox.x + bbox.width + pad.px) - x;
    var height = clamp(bbox.y + bbox.height + pad.bottom) - y;
    return { x: x, y: y, width: width, height: height };
  }

  function refine(blocks, options) {
    var level = (options && options.level) || "standard";
    var pad = LEVELS[level] || LEVELS.standard;
    return (blocks || []).map(function (block) {
      if (!block || !block.bbox) return block;
      var copy = {
        bbox: block.translatable === false ? block.bbox : expand(block.bbox, pad),
        type: block.type,
        // 层级决定标题字号，公式源码决定保护区内容，两者都不能在校正中丢失。
        level: block.level,
        latex: block.latex,
        original: block.original,
        translation: block.translation,
        translatable: block.translatable !== false,
        order: block.order,
      };
      return copy;
    });
  }

  return {
    LEVELS: LEVELS,
    expand: expand,
    refine: refine,
  };
});
