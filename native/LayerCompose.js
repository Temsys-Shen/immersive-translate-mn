(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITLayerCompose = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 合成块：正文段落擦除后重排译文，公式区域整块取回原始像素。
  //
  // 公式字体的行框高于正文行，公式区域与相邻正文段落的矩形会重叠。
  // 处理顺序为先划定公式区域，再让擦除范围避开这些区域，最后统一取回。
  function overlaps(a, b) {
    return a.x < b.x + b.width && a.x + a.width > b.x &&
      a.y < b.y + b.height && a.y + a.height > b.y;
  }

  // 从矩形中扣掉另一个矩形的纵向条带。
  function subtract(rect, cut) {
    if (!overlaps(rect, cut)) return [rect];
    var top = Math.max(rect.y, cut.y);
    var bottom = Math.min(rect.y + rect.height, cut.y + cut.height);
    var parts = [];
    if (top > rect.y) {
      parts.push({ x: rect.x, y: rect.y, width: rect.width, height: top - rect.y });
    }
    if (bottom < rect.y + rect.height) {
      parts.push({
        x: rect.x, y: bottom, width: rect.width,
        height: rect.y + rect.height - bottom,
      });
    }
    return parts.filter(function (item) { return item.height > 0.6 && item.width > 0.6; });
  }

  // 公式段落合并成连续区域：相邻段落之间不留缝，取回之后是一整块原图。
  function formulaRegions(paragraphs, translations) {
    var regions = [];
    paragraphs.forEach(function (paragraph) {
      var translated = translations && translations[paragraph.id];
      if (translated) return;
      var box = paragraph.rect;
      if (!box || box.width <= 0 || box.height <= 0) return;
      var last = regions[regions.length - 1];
      if (last && box.y <= last.y + last.height + 8) {
        var right = Math.max(last.x + last.width, box.x + box.width);
        var bottom = Math.max(last.y + last.height, box.y + box.height);
        last.x = Math.min(last.x, box.x);
        last.y = Math.min(last.y, box.y);
        last.width = right - last.x;
        last.height = bottom - last.y;
        return;
      }
      regions.push({ x: box.x, y: box.y, width: box.width, height: box.height });
    });
    return regions;
  }

  function composeBlocks(paragraphs, translations) {
    var regions = formulaRegions(paragraphs, translations);
    var eraseBlocks = [];
    var textBlocks = [];
    var restoreBlocks = [];

    paragraphs.forEach(function (paragraph) {
      var translated = translations && translations[paragraph.id];
      if (!translated || (!translated.translation && !translated.typst)) return;
      var area = paragraph.textRect || paragraph.rect;
      if (!area) return;
      // 先擦整段文字区，覆盖字缝里的公式残片；再逐行擦除，覆盖行框外的字符边角。
      var pieces = [area];
      regions.forEach(function (region) {
        var next = [];
        pieces.forEach(function (piece) {
          subtract(piece, region).forEach(function (part) { next.push(part); });
        });
        pieces = next;
      });
      pieces.forEach(function (piece) {
        eraseBlocks.push({ kind: "erase", rect: piece, text: paragraph.text });
      });
      var rows = (paragraph.rows || []).filter(function (row) { return row.rect; });
      if (rows.length) {
        rows.forEach(function (row) {
          var parts = [row.rect];
          regions.forEach(function (region) {
            var next = [];
            parts.forEach(function (piece) {
              subtract(piece, region).forEach(function (part) { next.push(part); });
            });
            parts = next;
          });
          parts.forEach(function (piece) {
            eraseBlocks.push({ kind: "erase", rect: piece, text: row.text });
          });
        });
      }
      textBlocks.push({
        kind: translated.kind || (paragraph.heading ? "heading" : paragraph.bullet ? "list" : "body"),
        rect: area,
        text: paragraph.text,
        translation: translated.translation || "",
        typst: translated.typst || "",
        size: paragraph.size,
      });
    });

    regions.forEach(function (region) {
      restoreBlocks.push({ kind: "restore", rect: region, text: "" });
    });

    // 顺序：先擦除，再绘制译文，最后取回公式像素。
    return eraseBlocks.concat(textBlocks).concat(restoreBlocks);
  }

  return { composeBlocks: composeBlocks };
});
