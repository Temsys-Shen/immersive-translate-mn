(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageBlocks = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function valid(rect) {
    if (!rect) return null;
    var result = {};
    ["x", "y", "width", "height"].forEach(function (key) { result[key] = Number(rect[key]); });
    if (![result.x, result.y, result.width, result.height].every(isFinite)) return null;
    return result.width > 0 && result.height > 0 ? result : null;
  }

  function area(rect) {
    if (!rect) return 0;
    return rect.width * rect.height;
  }

  function isAlgorithmLabel(value) {
    return /algorithm|pseudo.?code|source.?code|program|代码|算法|伪码|伪代码/i.test(String(value || ""));
  }

  function contains(outer, inner) {
    return inner.x >= outer.x && inner.y >= outer.y &&
      inner.x + inner.width <= outer.x + outer.width &&
      inner.y + inner.height <= outer.y + outer.height;
  }

  function intersection(left, right) {
    left = valid(left);
    right = valid(right);
    if (!left || !right) return null;
    var x = Math.max(left.x, right.x);
    var y = Math.max(left.y, right.y);
    var farX = Math.min(left.x + left.width, right.x + right.width);
    var farY = Math.min(left.y + left.height, right.y + right.height);
    if (farX <= x || farY <= y) return null;
    return { x: x, y: y, width: farX - x, height: farY - y };
  }

  function subtract(rect, cut) {
    var overlap = intersection(rect, cut);
    if (!overlap) return [rect];
    var pieces = [
      { x: rect.x, y: rect.y, width: rect.width, height: overlap.y - rect.y },
      { x: rect.x, y: overlap.y + overlap.height, width: rect.width, height: rect.y + rect.height - overlap.y - overlap.height },
      { x: rect.x, y: overlap.y, width: overlap.x - rect.x, height: overlap.height },
      { x: overlap.x + overlap.width, y: overlap.y, width: rect.x + rect.width - overlap.x - overlap.width, height: overlap.height },
    ];
    return pieces.filter(function (piece) { return piece.width > 0 && piece.height > 0; });
  }

  function largestRemainder(rect, cuts) {
    var pieces = [rect];
    (cuts || []).forEach(function (cut) {
      var next = [];
      pieces.forEach(function (piece) {
        subtract(piece, cut).forEach(function (part) { next.push(part); });
      });
      pieces = next;
    });
    pieces.sort(function (left, right) { return area(right) - area(left); });
    return pieces[0] || null;
  }

  function sanitize(blocks) {
    var candidates = (blocks || []).map(function (block, index) {
      var rect = valid(block && block.rect);
      if (!rect) return null;
      return {
        index: block.index === undefined ? index : block.index,
        text: String(block.text || ""),
        label: String(block.label || ""),
        rect: rect,
      };
    }).filter(Boolean);
    candidates.sort(function (left, right) { return area(right.rect) - area(left.rect); });
    var outer = [];
    candidates.forEach(function (block) {
      if (outer.some(function (item) { return contains(item.rect, block.rect); })) return;
      outer.push(block);
    });
    var result = [];
    outer.forEach(function (block) {
      var rect = largestRemainder(block.rect, result.map(function (item) { return item.rect; }));
      if (rect && area(rect) > 1) result.push({
        index: block.index, text: block.text, label: block.label, rect: rect,
      });
    });
    return result;
  }

  function toFastBlocks(blocks) {
    var M = typeof globalThis !== "undefined" ? globalThis.MNITMathText : null;
    return (blocks || []).map(function (block, order) {
      var rect = valid(block && block.rect);
      var text = String(block && block.text || "").trim();
      if (!rect || !text) return null;
      var pureMath = Boolean(M && M.isPureMathRow(text));
      var hasMath = Boolean(pureMath || (M && (
        M.isFormulaText(text) || (typeof M.spans === "function" && M.spans(text).length)
      )));
      return {
        id: "mn-" + (block.index === undefined ? order : block.index),
        index: block.index === undefined ? order : block.index,
        text: text,
        label: String(block.label || ""),
        rect: rect,
        height: rect.height,
        lines: 1,
        hasMath: hasMath,
        pureMath: pureMath,
      };
    }).filter(Boolean);
  }

  function fitParagraphs(paragraphs, blocks, scaleRect) {
    var pairs = [];
    var scaledBlocks = (blocks || []).map(function (block) {
      return { block: block, rect: scaleRect(block.rect) };
    });
    (paragraphs || []).forEach(function (paragraph, paragraphIndex) {
      var sourceRect = valid(paragraph && (paragraph.textRect || paragraph.rect));
      if (!sourceRect) return;
      scaledBlocks.forEach(function (entry, blockIndex) {
        var rect = entry.rect;
        if (!rect) return;
        var overlap = intersection(sourceRect, rect);
        if (!overlap) return;
        var paragraphCoverage = area(sourceRect) > 0 ? area(overlap) / area(sourceRect) : 0;
        var unionArea = area(sourceRect) + area(rect) - area(overlap);
        var coverage = unionArea > 0 ? area(overlap) / unionArea : 0;
        if (paragraphCoverage >= 0.75) {
          pairs.push({ paragraphIndex: paragraphIndex, blockIndex: blockIndex, coverage: 2 + paragraphCoverage });
          return;
        }
        if (coverage < 0.35) return;
        pairs.push({ paragraphIndex: paragraphIndex, blockIndex: blockIndex, coverage: coverage });
      });
    });
    pairs.sort(function (left, right) { return right.coverage - left.coverage; });
    var assignedParagraphs = {};
    var assignedBlocks = {};
    var assignments = {};
    pairs.forEach(function (pair) {
      if (assignedParagraphs[pair.paragraphIndex]) return;
      var entry = scaledBlocks[pair.blockIndex];
      var sourceRect = valid(paragraphs[pair.paragraphIndex] &&
        (paragraphs[pair.paragraphIndex].textRect || paragraphs[pair.paragraphIndex].rect));
      var largeContainer = pair.coverage >= 2;
      if (assignedBlocks[pair.blockIndex] && !largeContainer) return;
      assignedParagraphs[pair.paragraphIndex] = true;
      if (!largeContainer) assignedBlocks[pair.blockIndex] = true;
      assignments[pair.paragraphIndex] = {
        blockIndex: pair.blockIndex,
        label: entry.block.label || "",
        text: entry.block.text || "",
        rect: largeContainer ? null : entry.rect,
        preserveRect: largeContainer || (sourceRect && entry.rect && area(entry.rect) > area(sourceRect) * 1.8),
      };
    });
    return (paragraphs || []).map(function (paragraph, index) {
      var assignment = assignments[index];
      if (!assignment) return paragraph;
      var rect = assignment.rect;
      if (!rect || assignment.preserveRect) {
        return Object.assign({}, paragraph, {
          recognitionLabel: assignment.label,
          recognitionText: assignment.text,
          recognitionIndex: scaledBlocks[assignment.blockIndex].block.index,
        });
      }
      return Object.assign({}, paragraph, {
        rect: rect,
        textRect: rect,
        recognitionLabel: assignment.label,
        recognitionText: assignment.text,
        recognitionIndex: scaledBlocks[assignment.blockIndex].block.index,
        rows: (paragraph.rows || []).map(function (row) {
          var rowRect = intersection(row && row.rect, rect);
          return Object.assign({}, row, { rect: rowRect, band: rowRect });
        }).filter(function (row) { return Boolean(row.rect); }),
      });
    });
  }

  function sanitizeParagraphs(paragraphs) {
    var source = (paragraphs || []).map(function (paragraph, index) {
      return { index: index, text: paragraph.text, rect: paragraph.textRect || paragraph.rect };
    });
    var clean = sanitize(source);
    return clean.map(function (block) {
      var paragraph = paragraphs[block.index];
      return Object.assign({}, paragraph, {
        rect: block.rect,
        textRect: block.rect,
        rows: (paragraph.rows || []).map(function (row) {
          var rowRect = intersection(row && row.rect, block.rect);
          return Object.assign({}, row, { rect: rowRect, band: rowRect });
        }).filter(function (row) { return Boolean(row.rect); }),
      });
    });
  }

  function visibleTypstText(source) {
    return String(source || "")
      .replace(/#raw\s*\(\s*"((?:\\.|[^"\\])*)"\s*\)/g, function (_match, value) {
        return String(value).replace(/\\"/g, '"');
      })
      .replace(/#(?:strong|emph|linebreak)\s*|[*_`$]/g, "")
      .replace(/[\u005B\u005D]/g, "")
      .replace(/\\([A-Za-z]+)/g, "$1")
      .replace(/\\([\\{}])/g, "$1");
  }

  function fitsTypst(typst, rect, baseSize) {
    if (!typst || !rect || rect.width <= 0 || rect.height <= 0) return false;
    var lines = visibleTypstText(typst).split(/\n+/);
    var widthAtBase = Math.max(5.5, Math.min(Number(baseSize) || 12, rect.height));
    var requiredLines = lines.reduce(function (count, line) {
      var lineWidth = 0;
      Array.from(line).forEach(function (character) {
        lineWidth += /[\u3000-\u9fff\uff00-\uffef]/.test(character) ? 1 : 0.52;
      });
      return count + Math.max(1, Math.ceil(lineWidth * widthAtBase / Math.max(1, rect.width)));
    }, 0);
    return requiredLines * 5.5 * 1.32 <= rect.height;
  }

  function fittingTranslations(paragraphs, translations) {
    var result = {};
    (paragraphs || []).forEach(function (paragraph) {
      var translation = translations && translations[paragraph.id];
      if (!translation) return;
      if (translation.typst && !fitsTypst(translation.typst, paragraph.textRect || paragraph.rect, paragraph.size)) return;
      result[paragraph.id] = translation;
    });
    return result;
  }

  return {
    sanitize: sanitize,
    toFastBlocks: toFastBlocks,
    largestRemainder: largestRemainder,
    fitParagraphs: fitParagraphs,
    sanitizeParagraphs: sanitizeParagraphs,
    isAlgorithmLabel: isAlgorithmLabel,
    fitsTypst: fitsTypst,
    fittingTranslations: fittingTranslations,
  };
});
