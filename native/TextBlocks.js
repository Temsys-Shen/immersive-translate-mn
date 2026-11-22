(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTextBlocks = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function geometry() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITGeometry || null;
  }

  function filters() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITTextFilters;
  }

  function startsMetadata(text) { return filters().startsMetadata(text); }
  function startsBullet(text) { return filters().startsBullet(text); }
  function startsCaption(text) { return filters().startsCaption(text); }
  function startsSectionHeading(text) { return filters().startsSectionHeading(text); }

  function math() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITMathText || null;
  }

  // 码位超过基本平面的数学字母需要用代理对还原，String.fromCharCode 会截断。
  function fromCodePoint(code) {
    if (code < 0 || code > 0x10ffff) return "";
    if (code <= 0xffff) return String.fromCharCode(code);
    if (typeof String.fromCodePoint === "function") return String.fromCodePoint(code);
    var offset = code - 0x10000;
    var high = 0xd800 + (offset >> 10);
    var low = 0xdc00 + (offset & 0x3ff);
    return String.fromCharCode(high) + String.fromCharCode(low);
  }

  function parseRows(rows) {
    var G = geometry();
    var pageHeights = (rows || []).map(function (row) {
      return G.median((row || []).map(function (item) {
        var box = item && G.nativeRect(item.rect);
        return box ? box.height : 0;
      }).filter(function (height) { return height > 0; }));
    }).filter(function (height) { return height > 0; });
    var typicalHeight = G.median(pageHeights);
    var parsed = [];
    (rows || []).forEach(function (row) {
      if (!row || !row.length) return;
      var items = [];
      row.forEach(function (item) {
        if (!item) return;
        var code = null;
        var ch;
        if (typeof item.char === "string" && item.char.length) {
          ch = item.char;
        } else {
          code = Number(item.char);
          if (!isFinite(code)) return;
          if (code === 10 || code === 13) return;
          ch = fromCodePoint(code);
        }
        if (!ch) return;
        items.push({ code: code, ch: ch, rect: G.nativeRect(item.rect) });
      });
      var text = items.map(function (item) { return item.ch; }).join("");
      var M = math();
      var spans = M && typeof M.spans === "function" ? M.spans(text) : [];
      var positions = [];
      var offset = 0;
      items.forEach(function (item) {
        positions.push({ start: offset, end: offset + item.ch.length });
        offset += item.ch.length;
      });
      var advances = [];
      for (var index = 1; index < items.length; index++) {
        var previous = items[index - 1].rect;
        var current = items[index].rect;
        if (!previous || !current) continue;
        var advance = current.x - previous.x;
        if (advance > 0 && advance < (typicalHeight || 20) * 2) advances.push(advance);
      }
      var typicalAdvance = G.median(advances);
      var chars = [];
      items.forEach(function (item, index) {
        var position = positions[index];
        var isMath = spans.some(function (span) {
          return span.start < position.end && span.end > position.start;
        });
        var box = item.rect;
        if (box && typicalHeight > 0 && box.height > typicalHeight * 1.6) box = null;
        if (box && box.width > (typicalHeight || 20) * 1.8) {
          var next = items[index + 1] && items[index + 1].rect;
          var width = next ? next.x - box.x : typicalAdvance;
          if (!isFinite(width) || width <= 0 || width > (typicalHeight || 20) * 2) width = typicalAdvance;
          if (width > 0) box = { x: box.x, y: box.y, width: width, height: box.height };
        }
        if (!isMath && !box && !/\s/.test(item.ch)) return;
        chars.push({ code: item.code, ch: item.ch, rect: isMath ? null : box });
      });
      var visible = chars.filter(function (item) { return item.rect; });
      if (!visible.length) return;
      if (!text.trim()) return;
      var line = {
        chars: chars,
        text: text,
        rect: G.union(visible.map(function (item) { return item.rect; })),
        height: G.median(visible.map(function (item) { return item.rect.height; })),
      };
      splitRow(line, 0).forEach(function (part) { parsed.push(part); });
    });
    return parsed;
  }

  function splitRow(row, mediaWidth) {
    var G = geometry();
    var gapLimit = Math.max(6, row.height * 1.6);
    if (mediaWidth) gapLimit = Math.max(gapLimit, mediaWidth * 0.012);
    var groups = [];
    var current = [];
    var previous = null;
    row.chars.forEach(function (item) {
      if (!item.rect) {
        current.push(item);
        return;
      }
      if (previous) {
        var gap = item.rect.x - (previous.rect.x + previous.rect.width);
        if (gap > gapLimit) {
          groups.push(current);
          current = [];
        }
      }
      current.push(item);
      previous = item;
    });
    groups.push(current);
    var result = groups.map(function (chars) {
      var visible = chars.filter(function (item) { return item.rect; });
      if (!visible.length) return null;
      var text = chars.map(function (item) { return item.ch; }).join("").trim();
      if (!text) return null;
      return {
        chars: chars,
        text: text,
        rect: G.union(visible.map(function (item) { return item.rect; })),
        height: G.median(visible.map(function (item) { return item.rect.height; })),
      };
    }).filter(Boolean);
    return result.length ? result : [row];
  }

  function joinText(rows) {
    var text = "";
    rows.forEach(function (row) {
      var line = row.text.replace(/\u00ad/g, "").replace(/\s+/g, " ").trim();
      if (!line) return;
      if (!text) {
        text = line;
        return;
      }
      if (/-$/.test(text) && /^[a-z]/.test(line)) text = text.slice(0, -1) + line;
      else text += " " + line;
    });
    return text.replace(/\s+/g, " ").trim();
  }

  function makeBlock(rows) {
    var G = geometry();
    var text = joinText(rows);
    if (!text) return null;
    var letters = (text.match(/[A-Za-z]/g) || []).length;
    var M = math();
    var pure = M && M.isPureMathRow(text);
    var formula = M && M.isFormulaText(text);
    // 纯数学行没有英文字母，保留到分类阶段再决定去留。
    if (!pure && !formula && (letters < 2 || letters / text.length < 0.25)) return null;
    return {
      text: text,
      rect: G.union(rows.map(function (row) { return row.rect; })),
      height: G.median(rows.map(function (row) { return row.height; })),
      lines: rows.length,
      pureMath: pure,
      hasMath: Boolean(formula || (M && typeof M.spans === "function" && M.spans(text).length)),
    };
  }

  function groupRows(rows, column, media) {
    var G = geometry();
    var sorted = rows.slice().sort(function (a, b) {
      return b.rect.y + b.rect.height - (a.rect.y + a.rect.height);
    });
    var pitches = [];
    for (var index = 1; index < sorted.length; index++) {
      pitches.push(sorted[index - 1].rect.y - sorted[index].rect.y);
    }
    var lineHeight = G.median(sorted.map(function (row) { return row.height; }));
    var typicalWidth = G.median(sorted.map(function (row) { return row.rect.width; }));
    var typicalMinX = G.median(sorted.map(function (row) { return row.rect.x; }));
    var positivePitches = pitches.filter(function (pitch) { return pitch > 0; });
    var medianPitch = G.median(positivePitches);
    if (!medianPitch) medianPitch = Math.max(1, lineHeight);
    var span = Math.max(1, column.maxX - column.minX);
    var indentThreshold = Math.max(3, span * 0.012);
    var blocks = [];
    var current = null;
    sorted.forEach(function (row, index) {
      var startNew = !current;
      if (!startNew) {
        var previous = sorted[index - 1];
        var pitch = previous.rect.y - row.rect.y;
        var previousShort = previous.rect.width < typicalWidth * 0.55 ||
          previous.rect.x + previous.rect.width < column.minX + span * 0.55;
        var heading = (/^[A-Z0-9][A-Z0-9 .,:;!?&()-]+$/.test(row.text.trim()) &&
          /[A-Z]{3}/.test(row.text) && row.text.trim().length < 80) ||
          startsSectionHeading(row.text);
        var caption = startsCaption(row.text);
        var bullet = startsBullet(row.text);
        var currentBullet = current.rows.length > 0 && startsBullet(current.rows[0].text);
        var indented = row.rect.x > typicalMinX + indentThreshold &&
          previous.rect.x <= typicalMinX + indentThreshold;
        var previousHeading = current.heading;
        if (bullet || heading || caption || startsMetadata(row.text)) startNew = true;
        else if (previousHeading) startNew = true;
        else if (indented && !currentBullet) startNew = true;
        var heightJump = Math.abs(row.height - previous.height) > previous.height * 0.35;
        if (!startNew && pitch > medianPitch * 1.35) startNew = true;
        else if (previousShort) startNew = true;
        else if (heightJump) startNew = true;
      }
      if (startNew) {
        current = {
          rows: [row],
          heading: ((/^[A-Z0-9][A-Z0-9 .,:;!?&()-]+$/.test(row.text.trim()) &&
            /[A-Z]{3}/.test(row.text) && row.text.trim().length < 80) ||
            startsCaption(row.text) || startsSectionHeading(row.text)),
        };
        blocks.push(current);
      } else {
        current.rows.push(row);
      }
    });
    var result = blocks.map(function (block) { return makeBlock(block.rows); }).filter(Boolean);
    result.sort(function (a, b) {
      return (b.rect.y + b.rect.height) - (a.rect.y + a.rect.height);
    });
    var floor = Infinity;
    result.forEach(function (block) {
      var top = block.rect.y + block.rect.height;
      if (top > floor - 1) {
        block.rect.height = Math.max(2, (floor - 1) - block.rect.y);
      }
      floor = Math.min(floor, block.rect.y);
    });
    return result;
  }

  function build(rows, media) {
    var parsed = filters().dropNoise(parseRows(rows), media);
    if (!parsed.length) return [];
    var blocks = [];
    MNITTextColumns.split(parsed, media).forEach(function (column) {
      blocks = blocks.concat(groupRows(column.rows, column, media));
    });
    blocks = blocks.filter(function (block) {
      return block.rect.height >= Math.max(3, block.height * 0.5);
    });
    blocks = filters().dropShortLists(blocks, media);
    blocks = filters().dropTableBands(blocks, media);
    blocks = filters().dropDenseTables(blocks, media);
    blocks = filters().dropNarrowColumns(blocks, media);
    blocks.sort(function (a, b) {
      var topA = a.rect.y + a.rect.height;
      var topB = b.rect.y + b.rect.height;
      if (Math.abs(topA - topB) > 1) return topB - topA;
      return a.rect.x - b.rect.x;
    });
    blocks.forEach(function (block, index) { block.id = "b" + index; });
    return blocks;
  }

  function hash(text) {
    var value = 2166136261;
    var source = String(text || "");
    for (var index = 0; index < source.length; index++) {
      value ^= source.charCodeAt(index);
      value = Math.imul(value, 16777619);
    }
    return (value >>> 0).toString(16);
  }

  return {
    build: build,
    parseRows: parseRows,
    joinText: joinText,
    hash: hash,
  };
});
