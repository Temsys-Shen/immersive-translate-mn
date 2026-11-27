(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTextLayer = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 文本层：宿主 PDF 文档提供逐字符坐标，位置精确，可直接用于原位覆盖。
  // 宿主返回的每个数组是一个视觉行，行内含上下标与公式字符。
  //
  // 公式字体的字符外框宽度大于实际字宽：外框 38 点的字符，字距只有 4 到 12 点。
  // 按外框取范围会覆盖相邻文字，因此公式片段按字距计算实际范围。
  function geometry() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITGeometry || null;
  }

  function fromCodePoint(code) {
    if (code < 0 || code > 0x10ffff) return "";
    if (code <= 0xffff) return String.fromCharCode(code);
    var offset = code - 0x10000;
    return String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
  }

  function charOf(item) {
    if (!item) return "";
    if (typeof item.char === "string" && item.char.length) return item.char;
    var code = Number(item.char);
    if (!isFinite(code)) return "";
    if (code === 10 || code === 13) return "";
    return fromCodePoint(code);
  }

  function median(values) {
    var list = (values || []).filter(function (value) { return isFinite(value); })
      .sort(function (a, b) { return a - b; });
    if (!list.length) return 0;
    var middle = Math.floor(list.length / 2);
    return list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2;
  }

  // 字符的实际范围：右边界取下一个字符的左边界。
  // 行末字符没有下一个字符可参照，改用全行字距的中位数估算。
  function advanceOf(items, index, typical) {
    var item = items[index];
    var next = items[index + 1];
    if (next && next.rect.x > item.rect.x) {
      return { x: item.rect.x, width: next.rect.x - item.rect.x };
    }
    var fallback = item.rect.width;
    if (typical > 0 && item.rect.width > typical * 2) fallback = typical;
    return { x: item.rect.x, width: fallback };
  }

  // 全行字距中位数：相邻字符左边界差值的中间值。
  function typicalAdvance(items) {
    var gaps = [];
    for (var index = 1; index < items.length; index += 1) {
      var gap = items[index].rect.x - items[index - 1].rect.x;
      if (gap > 0 && gap < 200) gaps.push(gap);
    }
    if (!gaps.length) return 0;
    gaps.sort(function (a, b) { return a - b; });
    return gaps[Math.floor(gaps.length / 2)];
  }

  // 行内按横向间隙切段，再把连续的问号字符识别为公式片段。
  function piecesOf(items, height) {
    var G = geometry();
    var typical = typicalAdvance(items);
    var gapLimit = Math.max(3, height * 0.85);
    var segments = [];
    var current = [];
    var previous = null;
    items.forEach(function (item, index) {
      if (previous) {
        var gap = item.rect.x - (previous.rect.x + previous.rect.width);
        if (gap > gapLimit) {
          segments.push(current);
          current = [];
        }
      }
      item.advance = advanceOf(items, index, typical);
      current.push(item);
      previous = item;
    });
    segments.push(current);
    var pieces = [];
    segments.forEach(function (segment) {
      var runs = [];
      segment.forEach(function (item) {
        var isMath = item.ch === "?";
        if (runs.length && runs[runs.length - 1].math === isMath) {
          runs[runs.length - 1].items.push(item);
          return;
        }
        runs.push({ math: isMath, items: [item] });
      });
      runs.forEach(function (entry) {
        var text = entry.items.map(function (item) { return item.ch; }).join("");
        var chars = entry.items.map(function (item) {
          return { text: item.ch, rect: item.rect };
        });
        var rect;
        if (entry.math) {
          // 公式片段按字距取范围。
          var first = entry.items[0];
          var last = entry.items[entry.items.length - 1];
          var tallest = 0;
          entry.items.forEach(function (item) {
            tallest = Math.max(tallest, item.rect.height);
          });
          rect = {
            x: first.advance.x,
            y: first.rect.y,
            width: last.advance.x + last.advance.width - first.advance.x,
            height: tallest,
          };
        } else {
          rect = G.union(chars.map(function (char) { return char.rect; }));
        }
        pieces.push({
          text: text,
          rect: rect,
          math: entry.math,
          symbol: entry.math,
          chars: chars,
        });
      });
    });
    return pieces;
  }

  // 宿主原始行数组 → 视觉行数组。每行带文本带、整行矩形与文字公式片段。
  function build(rawRows) {
    var G = geometry();
    var lines = [];
    (rawRows || []).forEach(function (row) {
      var items = [];
      (row || []).forEach(function (item) {
        var ch = charOf(item);
        if (!ch) return;
        var box = G.nativeRect(item.rect);
        if (!box) return;
        items.push({ ch: ch, rect: box });
      });
      if (!items.length) return;
      items.sort(function (a, b) { return a.rect.x - b.rect.x; });
      var height = median(items.map(function (item) { return item.rect.height; }));
      // 文本带只取与主字号同高的字符，避免上下标与公式字符把行框撑高。
      var band = items.filter(function (item) {
        return item.rect.height >= height * 0.9 && item.rect.height <= height * 1.1;
      });
      if (band.length < 2) {
        band = items.filter(function (item) {
          return item.rect.height >= height * 0.55 && item.rect.height <= height * 1.45;
        });
      }
      if (!band.length) band = items;
      var bandRect = G.union(band.map(function (item) { return item.rect; }));
      var pieces = piecesOf(items, height);
      if (!pieces.length) return;
      pieces.forEach(function (piece) {
        piece.line = lines.length;
        piece.band = bandRect;
      });
      var rect = G.union(pieces.map(function (piece) { return piece.rect; }));
      var text = pieces.map(function (piece) { return piece.math ? "" : piece.text; })
        .join("").replace(/\s+/g, " ").trim();
      var marks = (text.match(/\?/g) || []).length;
      lines.push({
        rect: rect,
        band: bandRect,
        height: height,
        text: text,
        pieces: pieces,
        mathRatio: text.length ? marks / text.length : 0,
      });
    });
    // 按文本带自上而下排序：公式字符的行框更高，只按行框排序会错位。
    lines.sort(function (a, b) {
      var topA = a.band.y + a.band.height;
      var topB = b.band.y + b.band.height;
      if (Math.abs(topA - topB) > 1) return topB - topA;
      return a.band.x - b.band.x;
    });
    lines.forEach(function (line, index) {
      line.pieces.forEach(function (piece) { piece.line = index; });
    });
    return lines;
  }

  // 全页正文字号：文本层里出现次数最多的字符高度。
  // 段落矩形高度往往覆盖多行，不能当作字高；这里按字符高度取众数。
  function bodyHeight(rows) {
    var counts = {};
    var best = 0;
    var bestCount = 0;
    (rows || []).forEach(function (row) {
      (row || []).forEach(function (item) {
        var height = item && item.rect ? Number(item.rect.height) : 0;
        if (!isFinite(height) || height <= 0) return;
        var key = Math.round(height * 4) / 4;
        counts[key] = (counts[key] || 0) + 1;
        if (counts[key] > bestCount) {
          bestCount = counts[key];
          best = key;
        }
      });
    });
    return best;
  }

  // 媒体坐标转像素坐标：媒体原点在左下，栅格原点在左上。
  function toPixels(lines, media, width) {
    var G = geometry();
    if (!media || !media.width || !media.height) return [];
    var scale = width / media.width;
    var out = [];
    lines.forEach(function (line) {
      var pieces = line.pieces.map(function (piece) {
        var x = (piece.rect.x - media.x) * scale;
        var y = (media.y + media.height - piece.rect.y - piece.rect.height) * scale;
        return {
          text: piece.text,
          math: piece.math,
          rect: { x: x, y: y, width: piece.rect.width * scale, height: piece.rect.height * scale },
        };
      });
      var band = {
        x: (line.band.x - media.x) * scale,
        y: (media.y + media.height - line.band.y - line.band.height) * scale,
        width: line.band.width * scale,
        height: line.band.height * scale,
      };
      out.push({
        rect: band,
        height: line.height * scale,
        text: line.text,
        pieces: pieces,
        mathRatio: line.mathRatio,
      });
    });
    return out;
  }

  return { build: build, toPixels: toPixels, median: median, bodyHeight: bodyHeight };
});
