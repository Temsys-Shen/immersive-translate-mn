(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTextParagraphs = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 段落重建：把文本层的行合并成段落，段落内每行再分出文字片段与公式片段。
  //
  // 片段按横向顺序排列。文字片段参与翻译，公式片段保留原始像素。
  // 译文按片段顺序分回各片段，因此公式片段在原位不动。
  function geometry() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITGeometry || null;
  }

  function median(values) {
    var G = geometry();
    return G ? G.median(values) : 0;
  }

  function isHeading(text) {
    var value = String(text || "").trim();
    if (!value || value.length > 90) return false;
    if (/^\d+(\.\d+)*\.?\s+\S/.test(value)) return true;
    if (/^[A-Z][A-Z0-9 ,.:;!?&()-]{3,}$/.test(value)) return true;
    return false;
  }

  function isBullet(text) {
    return /^[-*+•‣▪◦]\s+/.test(String(text || "").trim());
  }

  function unionRect(list) {
    var G = geometry();
    return G ? G.union(list) : null;
  }

  // 一行 → 片段序列。相邻的同类型片段合并。
  function lineSegments(pieces) {
    var groups = [];
    pieces.forEach(function (piece) {
      var last = groups[groups.length - 1];
      if (last && last.math === piece.math) {
        last.items.push(piece);
        return;
      }
      groups.push({ math: piece.math, items: [piece] });
    });
    return groups.map(function (group) {
      var rect = unionRect(group.items.map(function (item) { return item.rect; }));
      var rawText = group.items.map(function (item) { return item.text; }).join("");
      var chars = group.items.reduce(function (list, item) {
        (item.chars || []).forEach(function (char) {
          list.push({ text: String(char.text || ""), rect: char.rect });
        });
        return list;
      }, []);
      var leading = rawText.length - rawText.replace(/^\s+/, "").length;
      var text = rawText.trim();
      if (group.math) {
        return { math: true, rect: rect, text: text.replace(/\?/g, ""), rawText: rawText, textOffset: leading, chars: chars };
      }
      if (!text) return null;
      return { math: false, rect: rect, text: text, rawText: rawText, textOffset: leading, chars: chars };
    }).filter(Boolean);
  }

  // 行按纵向位置聚成视觉块。公式行的行框更高，只按行框排序会与正文行交错。
  function verticalBlocks(lines) {
    var blocks = [];
    var sorted = lines.slice().sort(function (a, b) {
      var topA = a.band.y + a.band.height;
      var topB = b.band.y + b.band.height;
      if (Math.abs(topA - topB) > 1) return topB - topA;
      return a.band.x - b.band.x;
    });
    sorted.forEach(function (line) {
      var band = line.band;
      var last = blocks[blocks.length - 1];
      // 上下标单独成行时，行带与主行几乎同位，按中心距离归入同一块。
      if (last) {
        var centerA = (band.y + band.height / 2);
        var centerB = (last.bottom + last.top) / 2;
        var tolerance = Math.max(band.height, last.top - last.bottom) * 0.35;
        if (Math.abs(centerA - centerB) <= tolerance) {
          last.lines.push(line);
          last.top = Math.max(last.top, band.y + band.height);
          last.bottom = Math.min(last.bottom, band.y);
          return;
        }
      }
      blocks.push({
        lines: [line],
        top: band.y + band.height,
        bottom: band.y,
      });
    });
    return blocks;
  }

  // 行内片段之间的最大横向间隙。图区标签排布稀疏，间隙远大于正文词间距。
  function sparseOf(segments) {
    var list = (segments || []).filter(function (segment) { return segment.rect; });
    var maxGap = 0;
    for (var index = 1; index < list.length; index += 1) {
      var gap = list[index].rect.x - (list[index - 1].rect.x + list[index - 1].rect.width);
      if (gap > maxGap) maxGap = gap;
    }
    return maxGap;
  }

  // 行合并成段落：行距、缩进、字高、标题与项目符号是分段依据。
  function groupLines(lines, media) {
    var G = geometry();
    if (!lines.length) return [];
    // 同一视觉行可能被拆成多个块（上下标单独成行）。行带纵向重叠超过三成的块合并。
    var blocks = [];
    verticalBlocks(lines).forEach(function (block) {
      var last = blocks[blocks.length - 1];
      if (last) {
        var top = Math.max(block.top, last.top);
        var bottom = Math.min(block.bottom, last.bottom);
        var overlap = bottom - top;
        var smaller = Math.min(block.top - block.bottom, last.top - last.bottom);
        if (smaller > 0 && overlap / smaller > 0.3) {
          last.lines = last.lines.concat(block.lines);
          last.top = Math.max(last.top, block.top);
          last.bottom = Math.min(last.bottom, block.bottom);
          return;
        }
      }
      blocks.push(block);
    });
    var sorted = blocks.map(function (block) {
      var items = [];
      block.lines.forEach(function (line) {
        items.push(line);
      });
      return {
        height: median(block.lines.map(function (line) { return line.height; })),
        band: G.union(block.lines.map(function (line) { return line.band; })),
        rect: G.union(block.lines.map(function (line) { return line.rect; })),
        text: block.lines.map(function (line) { return line.text; })
          .filter(Boolean).join(" "),
        pieces: block.lines.reduce(function (list, line) {
          (line.pieces || []).forEach(function (piece) { list.push(piece); });
          return list;
        }, []),
        lines: block.lines.length,
        sparse: block.lines.every(function (line) { return sparseOf(line.pieces || []) > 60; }),
      };
    });
    var lineHeight = median(sorted.map(function (row) { return row.height; }));
    var left = median(sorted.map(function (row) { return row.band.x; }));
    var widths = sorted.map(function (row) { return row.band.width; });
    var typicalWidth = median(widths);
    var pitches = [];
    for (var index = 1; index < sorted.length; index += 1) {
      pitches.push(sorted[index - 1].band.y - sorted[index].band.y);
    }
    var positive = pitches.filter(function (pitch) { return pitch > 0; });
    var medianPitch = median(positive) || Math.max(1, lineHeight);
    var span = media && media.width ? media.width : typicalWidth;
    var indentThreshold = Math.max(3, span * 0.012);
    var groups = [];
    var current = null;
    sorted.forEach(function (row, index) {
      var startNew = !current;
      if (!startNew) {
        var previous = sorted[index - 1];
        var pitch = previous.band.y - row.band.y;
        var indented = row.band.x > left + indentThreshold &&
          previous.band.x <= left + indentThreshold;
        var heightJump = Math.abs(row.height - previous.height) > previous.height * 0.35;
        var heading = isHeading(row.text);
        var bullet = isBullet(row.text);
        var previousShort = previous.band.width < typicalWidth * 0.55;
        if (row.sparse) startNew = true;
        else if (current.sparse) startNew = true;
        else if (heading) startNew = true;
        else if (current.heading) startNew = true;
        else if (bullet) startNew = true;
        else if (indented) startNew = true;
        else if (heightJump) startNew = true;
        else if (pitch > medianPitch * 1.5) startNew = true;
        else if (previousShort && previous.band.x <= left + indentThreshold) startNew = true;
      }
      if (startNew) {
        current = { rows: [row], heading: isHeading(row.text), sparse: row.sparse === true };
        groups.push(current);
      } else {
        current.rows.push(row);
      }
    });
    var result = groups.map(function (group) {
      var text = group.rows.map(function (row) { return row.text; })
        .filter(Boolean).join(" ");
      if (!text) return null;
      var rect = G.union(group.rows.map(function (row) { return row.rect; }));
      var band = G.union(group.rows.map(function (row) { return row.band; }));
      var rows = group.rows.map(function (row) {
        var segments = lineSegments(row.pieces || []);
        // 片段矩形按所在行的文本带裁剪，避免公式字体的高行框侵入相邻行。
        segments.forEach(function (segment) {
          var band = row.band;
          if (!band) return;
          var top = Math.max(segment.rect.y, band.y - band.height * 0.35);
          var bottom = Math.min(segment.rect.y + segment.rect.height, band.y + band.height * 1.35);
          if (bottom > top) {
            segment.rect = {
              x: segment.rect.x,
              y: top,
              width: segment.rect.width,
              height: bottom - top,
            };
          }
        });
        return {
          segments: segments,
          text: segments.filter(function (segment) { return !segment.math; })
            .map(function (segment) { return segment.text; })
            .join(" ").replace(/\s+/g, " ").trim(),
          height: row.height,
          band: row.band,
          sparse: sparseOf(segments) > 60,
        };
      }).filter(function (row) { return row.segments.length; });
      var letters = (text.match(/[A-Za-z]/g) || []).length;
      var wordRects = [];
      var mathRects = [];
      rows.forEach(function (row) {
        (row.segments || []).forEach(function (segment) {
          if (segment.math) {
            mathRects.push(segment.rect);
            return;
          }
          wordRects.push(segment.rect);
        });
      });
      return {
        text: text,
        rect: rect,
        band: band,
        textRect: wordRects.length ? unionRect(wordRects) : null,
        mathRects: mathRects,
        rows: rows,
        height: median(group.rows.map(function (row) { return row.height; })),
        lines: group.rows.length,
        heading: group.heading,
        sparse: group.sparse === true,
        bullet: group.rows.length === 1 && isBullet(group.rows[0].text),
        letters: letters,
      };
    }).filter(Boolean);
    result.sort(function (a, b) {
      var topA = a.band.y + a.band.height;
      var topB = b.band.y + b.band.height;
      if (Math.abs(topA - topB) > 2) return topB - topA;
      return a.band.x - b.band.x;
    });
    result.forEach(function (block, index) { block.id = "p" + index; });
    return result;
  }

  return {
    groupLines: groupLines,
    isHeading: isHeading,
    isBullet: isBullet,
  };
});
