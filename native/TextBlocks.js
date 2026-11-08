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

  function parseRows(rows) {
    var G = geometry();
    var parsed = [];
    (rows || []).forEach(function (row) {
      if (!row || !row.length) return;
      var chars = [];
      row.forEach(function (item) {
        if (!item) return;
        var code = Number(item.char);
        if (!isFinite(code) && typeof item.char === "string" && item.char.length) {
          code = item.char.charCodeAt(0);
        }
        if (!isFinite(code) || code === 10 || code === 13) return;
        var ch = String.fromCharCode(code);
        var box = G.nativeRect(item.rect);
        if (!box && !/\s/.test(ch)) return;
        chars.push({ code: code, ch: ch, rect: box });
      });
      var visible = chars.filter(function (item) { return item.rect; });
      if (!visible.length) return;
      var text = chars.map(function (item) { return item.ch; }).join("");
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

  function columnOf(row, columns) {
    for (var index = 0; index < columns.length; index++) {
      var column = columns[index];
      var overlap = Math.min(row.rect.x + row.rect.width, column.maxX) - Math.max(row.rect.x, column.minX);
      if (overlap > 0.5 * Math.min(row.rect.width, column.maxX - column.minX)) return column;
    }
    return null;
  }

  function splitColumns(rows, media) {
    var width = media ? media.width : 0;
    var wide = [];
    var narrow = [];
    rows.forEach(function (row) {
      var center = row.rect.x + row.rect.width / 2;
      var pageCenter = media ? media.x + width / 2 : center;
      var centered = width && Math.abs(center - pageCenter) < width * 0.12;
      if (width && (row.rect.width > width * 0.7 || (row.rect.width > width * 0.42 && centered))) {
        wide.push(row);
      }
      else narrow.push(row);
    });
    var columns = [];
    narrow.forEach(function (row) {
      var column = columnOf(row, columns);
      if (column) {
        column.rows.push(row);
        column.minX = Math.min(column.minX, row.rect.x);
        column.maxX = Math.max(column.maxX, row.rect.x + row.rect.width);
        return;
      }
      columns.push({
        rows: [row],
        minX: row.rect.x,
        maxX: row.rect.x + row.rect.width,
      });
    });
    var usable = columns.filter(function (column) { return column.rows.length >= 3; });
    if (usable.length < 2) {
      var all = columns.reduce(function (acc, column) { return acc.concat(column.rows); }, []).concat(wide);
      columns = all.length
        ? [{
          rows: all,
          minX: Math.min.apply(null, all.map(function (row) { return row.rect.x; })),
          maxX: Math.max.apply(null, all.map(function (row) { return row.rect.x + row.rect.width; })),
        }]
        : [];
      wide = [];
    }
    if (wide.length) {
      columns.push({
        rows: wide,
        minX: Math.min.apply(null, wide.map(function (row) { return row.rect.x; })),
        maxX: Math.max.apply(null, wide.map(function (row) { return row.rect.x + row.rect.width; })),
        fullWidth: true,
      });
    }
    return columns.filter(function (column) { return column.rows.length > 0; });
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
    if (letters < 2 || letters / text.length < 0.25) return null;
    return {
      text: text,
      rect: G.union(rows.map(function (row) { return row.rect; })),
      height: G.median(rows.map(function (row) { return row.height; })),
      lines: rows.length,
    };
  }

  function groupRows(rows, column) {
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
    splitColumns(parsed, media).forEach(function (column) {
      blocks = blocks.concat(groupRows(column.rows, column));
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
