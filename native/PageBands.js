(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageBands = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 整页一次请求容易撞上输出上限。失败后按横向条带切分，条带坐标为栅格像素。
  var MAX_BANDS = 3;

  function plan(count, height) {
    var total = Math.max(1, Math.min(MAX_BANDS, Math.round(Number(count) || 1)));
    var bands = [];
    var top = 0;
    for (var index = 0; index < total; index += 1) {
      var bottom = index === total - 1 ? height : Math.round(((index + 1) * height) / total);
      bands.push({ index: index, top: top, height: Math.max(1, bottom - top) });
      top = bottom;
    }
    return bands;
  }

  // 条带内归一化坐标换回整页归一化坐标：横向不变，纵向按条带高度折算。
  function mapBlock(block, band, height) {
    if (!block || !block.bbox || !band || !height) return block;
    var b = block.bbox;
    var y = (band.top + b.y * band.height) / height;
    var h = (b.height * band.height) / height;
    return {
      bbox: { x: b.x, y: y, width: b.width, height: h },
      type: block.type,
      level: block.level,
      latex: block.latex,
      original: block.original,
      translation: block.translation,
      translatable: block.translatable,
      order: block.order,
    };
  }

  return { plan: plan, mapBlock: mapBlock, MAX_BANDS: MAX_BANDS };
});
