(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITLayerPlan = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 整页重建方案：文本层给坐标，翻译服务给译文，Typst 按原坐标绘制。
  function scope() {
    return typeof globalThis !== "undefined" ? globalThis : this;
  }

  // 段落 → 合成块。公式段落保留原始像素，文字段落按原坐标覆盖。
  function toBlocks(paragraphs, translations) {
    var blocks = [];
    (paragraphs || []).forEach(function (paragraph) {
      var translated = translations && translations[paragraph.id];
      if (!translated) {
        blocks.push({ kind: "keep", rect: paragraph.rect, text: paragraph.text });
        return;
      }
      blocks.push({
        kind: paragraph.heading ? "heading" : paragraph.bullet ? "list" : "body",
        rect: paragraph.rect,
        text: paragraph.text,
        translation: translated,
        background: "#ffffff",
        erase: true,
      });
    });
    return blocks;
  }

  // 段落内既有文字又有公式时，按片段拆分：公式片段保留原像素。
  function splitParagraph(paragraph) {
    var pieces = [];
    var buffer = "";
    var bufferRect = null;
    (paragraph.pieces || []).forEach(function (piece) {
      if (piece.math) {
        if (buffer.trim()) {
          pieces.push({ text: buffer.trim(), rect: bufferRect, math: false });
          buffer = "";
          bufferRect = null;
        }
        pieces.push({ text: piece.text, rect: piece.rect, math: true });
        return;
      }
      buffer += piece.text;
      bufferRect = bufferRect
        ? {
          x: Math.min(bufferRect.x, piece.rect.x),
          y: Math.min(bufferRect.y, piece.rect.y),
          width: Math.max(bufferRect.x + bufferRect.width, piece.rect.x + piece.rect.width) - Math.min(bufferRect.x, piece.rect.x),
          height: Math.max(bufferRect.y + bufferRect.height, piece.rect.y + piece.rect.height) - Math.min(bufferRect.y, piece.rect.y),
        }
        : piece.rect;
    });
    if (buffer.trim() && bufferRect) pieces.push({ text: buffer.trim(), rect: bufferRect, math: false });
    return pieces;
  }

  // 段落列表 → 合成块，含段落内片段拆分。
  function toPieceBlocks(paragraphs, translations) {
    var blocks = [];
    (paragraphs || []).forEach(function (paragraph) {
      var translated = translations && translations[paragraph.id];
      var pieces = splitParagraph(paragraph);
      var textPieces = pieces.filter(function (piece) { return !piece.math; });
      if (!translated || !textPieces.length) {
        blocks.push({ kind: "keep", rect: paragraph.rect, text: paragraph.text });
        return;
      }
      // 段落整体擦除，公式区域按片段回填原始像素。
      blocks.push({
        kind: "erase",
        rect: paragraph.rect,
        text: paragraph.text,
      });
      textPieces.forEach(function (piece) {
        blocks.push({
          kind: "piece",
          rect: piece.rect,
          text: piece.text,
          translation: translated,
          background: "#ffffff",
          paragraph: paragraph.id,
        });
      });
    });
    return blocks;
  }

  // 需要翻译的段落：排除公式段落与过短段落。
  function translatableParagraphs(paragraphs) {
    return (paragraphs || []).filter(function (paragraph) {
      if (paragraph.math) return false;
      var letters = (paragraph.text.match(/[A-Za-z]/g) || []).length;
      if (letters < 3) return false;
      return paragraph.text.trim().length > 1;
    });
  }

  return {
    toBlocks: toBlocks,
    toPieceBlocks: toPieceBlocks,
    splitParagraph: splitParagraph,
    translatableParagraphs: translatableParagraphs,
    scope: scope,
  };
});
