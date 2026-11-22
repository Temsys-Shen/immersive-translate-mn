(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITVisionSchema = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 视觉模型返回的版面块类型。只有可翻译类型会被覆盖，图形与公式保持原样。
  var TRANSLATABLE = ["text", "heading", "title", "caption", "list", "reference", "footnote"];
  var KNOWN = TRANSLATABLE.concat(["formula", "figure", "table", "image", "other"]);
  // 保护类块：页面里原样保留的区域。视觉模型通常不返回它们的原文与译文，
  // 但保护区范围必须保留下来，否则公式与图表会被相邻译文覆盖。
  var PROTECTED = ["formula", "figure", "table", "image", "other"];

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
      var type = coerceType(item && (item.type || item.kind || item.label));
      // 保护类块既没有原文也没有译文。丢掉它们会让公式与图表失去保护区，
      // 页面纵向校准也会因为首尾块缺失而把整页拉伸，因此这类块必须保留。
      if (!original && !translation && PROTECTED.indexOf(type) < 0) return;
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

  // 模型常把换行直接写进字符串，JSON.parse 会因此失败。这里转义字符串内部的裸控制字符。
  function escapeControls(source) {
    var out = "";
    var inString = false;
    var escaped = false;
    for (var i = 0; i < source.length; i += 1) {
      var ch = source[i];
      if (inString) {
        if (escaped) {
          escaped = false;
          out += ch;
          continue;
        }
        if (ch === "\\") {
          escaped = true;
          out += ch;
          continue;
        }
        if (ch === '"') {
          inString = false;
          out += ch;
          continue;
        }
        if (ch === "\n") { out += "\\n"; continue; }
        if (ch === "\r") { out += "\\r"; continue; }
        if (ch === "\t") { out += "\\t"; continue; }
        if (ch < " ") { out += " "; continue; }
        out += ch;
        continue;
      }
      if (ch === '"') inString = true;
      out += ch;
    }
    return out;
  }

  function stripTrailingCommas(source) {
    return source.replace(/,\s*([}\]])/g, "$1");
  }

  // 截断抢救：截到最后一个完整的块对象，补上数组与根的收尾括号。
  function salvage(source) {
    var depth = 0;
    var inString = false;
    var escaped = false;
    var lastBlockEnd = -1;
    for (var i = 0; i < source.length; i += 1) {
      var ch = source[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') { inString = true; continue; }
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 1) lastBlockEnd = i;
      }
    }
    if (lastBlockEnd < 0) return "";
    return source.slice(0, lastBlockEnd + 1) + "]}";
  }

  function tryParse(source) {
    try {
      return JSON.parse(source);
    } catch (error) {
      return null;
    }
  }

  function parseBlocks(text) {
    var source = String(text || "").trim();
    var fence = source.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) source = fence[1].trim();
    var start = source.indexOf("{");
    if (start < 0) throw new Error("视觉模型未返回 JSON");
    var end = source.lastIndexOf("}");
    var balanced = end > start;
    var body = balanced ? source.slice(start, end + 1) : source.slice(start);
    var json = tryParse(body);
    if (!json) json = tryParse(stripTrailingCommas(escapeControls(body)));
    if (json) {
      return { blocks: normalizeBlocks(json), page: pageDims(json), truncated: false };
    }
    var rescued = tryParse(stripTrailingCommas(escapeControls(salvage(body))));
    if (rescued) {
      try {
        var blocks = normalizeBlocks(rescued);
        if (blocks.length) {
          return { blocks: blocks, page: pageDims(rescued), truncated: true };
        }
      } catch (error) {
        // 抢救结果没有可用块时按解析失败处理。
      }
    }
    var tail = String(text || "").slice(-40).replace(/\s+/g, " ");
    if (!balanced) {
      throw new Error("视觉输出被截断，未能抢救出完整块（末尾：" + tail + "）");
    }
    throw new Error("视觉模型返回的 JSON 无法解析（末尾：" + tail + "）");
  }

  function safeTypstBody(value) {
    var body = String(value || "").trim();
    if (!body || body.length > 24000) return "";
    if (/#(?!strong\[|emph\[|raw\s*\(|linebreak\s*\()/i.test(body)) return "";
    return body;
  }

  function parseTypstTranslations(text, expectedIds) {
    var source = String(text || "").trim();
    var fence = source.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) source = fence[1].trim();
    var start = source.indexOf("{");
    var end = source.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("视觉模型未返回有效的 Typst JSON");
    var value;
    try {
      value = JSON.parse(source.slice(start, end + 1));
    } catch (error) {
      throw new Error("视觉模型返回的 Typst JSON 无法解析", { cause: error });
    }
    if (!value || !Array.isArray(value.blocks)) throw new Error("Typst 结果缺少 blocks");
    var allowed = {};
    (expectedIds || []).forEach(function (id) { allowed[String(id)] = true; });
    var result = {};
    value.blocks.forEach(function (block) {
      var id = String(block && block.id || "");
      var typst = safeTypstBody(block && block.typst);
      if (!id || !allowed[id] || !typst || result[id]) return;
      result[id] = typst;
    });
    return result;
  }

  return {
    TRANSLATABLE: TRANSLATABLE,
    PROTECTED: PROTECTED,
    coerceType: coerceType,
    translatable: translatable,
    toMediaRect: toMediaRect,
    normalizeBlocks: normalizeBlocks,
    parseBlocks: parseBlocks,
    safeTypstBody: safeTypstBody,
    parseTypstTranslations: parseTypstTranslations,
    pageDims: pageDims,
  };
});
