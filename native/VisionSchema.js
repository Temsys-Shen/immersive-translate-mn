(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITVisionSchema = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 视觉模型返回的版面块类型。只有可翻译类型会被覆盖，图形与公式保持原样。
  var TRANSLATABLE = ["text", "heading", "title", "caption", "list", "reference", "footnote"];
  var KNOWN = TRANSLATABLE.concat(["formula", "figure", "table", "image", "other"]);

  function pageDims(raw) {
    var page = raw && raw.page;
    var width = Number(page && page.width);
    var height = Number(page && page.height);
    if (isFinite(width) && isFinite(height) && width > 0 && height > 0) {
      return { width: width, height: height };
    }
    return null;
  }

  function coerceType(value) {
    var name = String(value || "").toLowerCase().trim();
    if (name === "paragraph" || name === "body" || name === "content") return "text";
    if (name === "header" || name === "subheading") return "heading";
    if (name === "equation" || name === "math") return "formula";
    if (name === "picture" || name === "chart") return "figure";
    if (name === "list-item" || name === "bullet") return "list";
    return KNOWN.indexOf(name) >= 0 ? name : "text";
  }

  function translatable(type) {
    return TRANSLATABLE.indexOf(type) >= 0;
  }

  // 把归一化 bbox（左上加宽高）转成 PDF 媒体坐标（左下原点，y 向上）。
  function toMediaRect(bbox, media) {
    if (!bbox || !media) return null;
    return {
      x: media.x + bbox.x * media.width,
      y: media.y + media.height - (bbox.y + bbox.height) * media.height,
      width: bbox.width * media.width,
      height: bbox.height * media.height,
    };
  }

  function bboxOf(item, dims) {
    var box = item && (item.bbox || item.box || item.rect);
    var x;
    var y;
    var width;
    var height;
    if (Array.isArray(box) && box.length >= 4) {
      x = Number(box[0]);
      y = Number(box[1]);
      var x2 = Number(box[2]);
      var y2 = Number(box[3]);
      width = Math.abs(x2 - x);
      height = Math.abs(y2 - y);
      if (x2 < x) x = x2;
      if (y2 < y) y = y2;
    } else if (box && typeof box === "object") {
      x = Number(box.x);
      y = Number(box.y);
      width = Number(box.width);
      height = Number(box.height);
    } else {
      return null;
    }
    if (![x, y, width, height].every(isFinite) || width <= 0 || height <= 0) return null;
    if (dims && (x > 1.5 || y > 1.5 || width > 1.5 || height > 1.5)) {
      x /= dims.width;
      y /= dims.height;
      width /= dims.width;
      height /= dims.height;
    }
    x = Math.max(0, Math.min(1, x));
    y = Math.max(0, Math.min(1, y));
    width = Math.min(1 - x, width);
    height = Math.min(1 - y, height);
    if (width < 0.004 || height < 0.003) return null;
    return { x: x, y: y, width: width, height: height };
  }

  function normalizeBlocks(raw) {
    var list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.blocks) ? raw.blocks : null;
    if (!list) throw new Error("视觉模型返回结构缺少 blocks");
    var dims = pageDims(raw);
    var blocks = [];
    list.forEach(function (item) {
      var bbox = bboxOf(item, dims);
      if (!bbox) return;
      var original = String((item && item.original) || "");
      var translation = String((item && item.translation) || "");
      if (!original && !translation) return;
      var type = coerceType(item && (item.type || item.kind || item.label));
      var level = Number(item && item.level);
      if (!isFinite(level)) level = 0;
      level = Math.max(0, Math.min(7, Math.round(level)));
      var latex = String((item && (item.latex || item.math)) || "");
      blocks.push({
        bbox: bbox,
        type: type,
        level: level,
        latex: latex,
        original: original,
        translation: translation,
        translatable: translatable(type),
        order: blocks.length,
      });
    });
    return blocks;
  }

  function parseBlocks(text) {
    var source = String(text || "").trim();
    var fence = source.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) source = fence[1].trim();
    var start = source.indexOf("{");
    var end = source.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("视觉模型未返回 JSON");
    var json;
    try {
      json = JSON.parse(source.slice(start, end + 1));
    } catch (error) {
      throw new Error("视觉模型返回的 JSON 无法解析", { cause: error });
    }
    return { blocks: normalizeBlocks(json), page: pageDims(json) };
  }

  return {
    TRANSLATABLE: TRANSLATABLE,
    coerceType: coerceType,
    translatable: translatable,
    toMediaRect: toMediaRect,
    normalizeBlocks: normalizeBlocks,
    parseBlocks: parseBlocks,
    pageDims: pageDims,
  };
});
