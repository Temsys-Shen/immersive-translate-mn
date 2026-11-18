(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTextFilters = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function geometry() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITGeometry || null;
  }

  function math() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITMathText || null;
  }

  function startsMetadata(text) {
    return /^(CCS Concepts:|Additional Key Words and Phrases:|ACM Reference format:|Authors['’] address:|Permission to make digital|Copyright|All rights reserved|ISSN|ISBN|©|https?:\/\/doi\.org\/|ACM Trans\.|\d{4}-\d{3,4}\/)/i
      .test(String(text || "").trim());
  }

  function startsBullet(text) {
    return /^[•●▪◦‣·*\-–—]\s+/.test(String(text || "").trim());
  }

  function startsCaption(text) {
    return /^(Table|Figure)\s+\d+/i.test(String(text || "").trim());
  }

  function startsTableCaption(text) {
    return /^Table\s+[IVXLCDM0-9]+[.:]/i.test(String(text || "").trim());
  }

  function startsSectionHeading(text) {
    var value = String(text || "").trim();
    return value.length < 100 && /^([A-Z]\.|\d+(?:\.\d+)*\.?)\s+\S/.test(value);
  }

  function dropNoise(rows, media) {
    var G = geometry();
    if (!rows.length) return rows;
    var medianHeight = G.median(rows.map(function (row) { return row.height; }));
    var heights = rows.map(function (row) { return row.height; }).sort(function (a, b) { return a - b; });
    var typicalHeight = heights[Math.floor((heights.length - 1) * 0.75)] || medianHeight;
    var topZone = media ? media.y + media.height * 0.91 : Infinity;
    var bottomZone = media ? media.y + media.height * 0.22 : -Infinity;
    return rows.filter(function (row) {
      var compact = row.text.replace(/\s+/g, "");
      var trimmed = row.text.trim();
      var inTopZone = row.rect.y + row.rect.height > topZone;
      if (/^[\dIVXLCDMivxlcdm.,\-–—()]+$/.test(compact)) return false;
      if (/^(ACM Trans\.|©|Copyright|All rights reserved|Permission to make digital|https?:\/\/doi\.org\/)/i.test(trimmed)) {
        return false;
      }
      if (row.height < typicalHeight * 0.95 && inTopZone) return false;
      if (row.height < typicalHeight * 0.95 && row.rect.y < (media ? media.y + media.height * 0.09 : -Infinity)) {
        return false;
      }
      if (row.height < medianHeight * 0.6 && row.rect.y < bottomZone) return false;
      return true;
    });
  }

  function dropShortLists(blocks, media) {
    var G = geometry();
    if (blocks.length < 4) return blocks;
    var lineHeight = G.median(blocks.map(function (block) { return block.height; }));
    var limit = media && media.width ? media.width * 0.6 : Infinity;
    var sorted = blocks.slice().sort(function (a, b) {
      return (b.rect.y + b.rect.height) - (a.rect.y + a.rect.height);
    });
    var dropped = [];
    var cluster = [];

    function flush() {
      if (cluster.length >= 4) dropped = dropped.concat(cluster);
      cluster = [];
    }

    sorted.forEach(function (block) {
      var shortLine = block.lines === 1 &&
        block.text.length <= 80 &&
        block.rect.width <= limit &&
        !startsBullet(block.text) &&
        !startsMetadata(block.text);
      if (!shortLine) {
        flush();
        return;
      }
      var previous = cluster.length ? cluster[cluster.length - 1] : null;
      var gap = previous ? previous.rect.y - (block.rect.y + block.rect.height) : 0;
      var aligned = previous ? Math.abs(previous.rect.x - block.rect.x) <= Math.max(2, lineHeight * 0.5) : true;
      if (previous && (gap < -lineHeight || gap > lineHeight * 1.4 || !aligned)) flush();
      cluster.push(block);
    });
    flush();
    return blocks.filter(function (block) { return dropped.indexOf(block) < 0; });
  }

  function dropTableBands(blocks, media) {
    if (!media || !blocks.length) return blocks;
    var dropped = [];
    blocks.forEach(function (caption) {
      if (!startsTableCaption(caption.text)) return;
      dropped.push(caption);
      var center = caption.rect.x + caption.rect.width / 2;
      var radius = media.width * 0.3;
      var floor = caption.rect.y - media.height * 0.5;
      var ordered = blocks.slice().sort(function (a, b) { return b.rect.y - a.rect.y; });
      for (var index = 0; index < ordered.length; index++) {
        var block = ordered[index];
        if (block === caption) continue;
        var blockCenter = block.rect.x + block.rect.width / 2;
        if (blockCenter < center - radius || blockCenter > center + radius) continue;
        if (block.rect.y >= caption.rect.y - 1 || block.rect.y <= floor) continue;
        if (startsSectionHeading(block.text)) break;
        if (block.rect.width >= media.width * 0.5) continue;
        dropped.push(block);
      }
    });
    return blocks.filter(function (block) { return dropped.indexOf(block) < 0; });
  }

  function dropDenseTables(blocks, media) {
    if (!media || blocks.length < 6) return blocks;
    var G = geometry();
    var lineHeight = G.median(blocks.map(function (block) { return block.height; }));
    var eligible = blocks.filter(function (block) {
      return block.lines <= 3 &&
        block.text.length <= 80 &&
        block.rect.width < media.width * 0.45 &&
        !startsBullet(block.text) &&
        !startsMetadata(block.text) &&
        !startsSectionHeading(block.text);
    });
    var sorted = eligible.slice().sort(function (a, b) {
      return (b.rect.y + b.rect.height) - (a.rect.y + a.rect.height);
    });
    var dropped = [];
    var cluster = [];

    function flush() {
      if (cluster.length < 6) {
        cluster = [];
        return;
      }
      var centers = {};
      cluster.forEach(function (block) {
        centers[Math.floor((block.rect.x + block.rect.width / 2) / Math.max(20, media.width * 0.1))] = true;
      });
      var top = cluster[0].rect.y + cluster[0].rect.height;
      var bottom = cluster[cluster.length - 1].rect.y;
      if (Object.keys(centers).length >= 2 && top - bottom < media.height * 0.5) {
        dropped = dropped.concat(cluster);
      }
      cluster = [];
    }

    sorted.forEach(function (block) {
      var previous = cluster.length ? cluster[cluster.length - 1] : null;
      var gap = previous ? previous.rect.y - (block.rect.y + block.rect.height) : 0;
      if (previous && (gap < -lineHeight * 2 || gap > lineHeight * 2.2)) flush();
      cluster.push(block);
    });
    flush();
    return blocks.filter(function (block) { return dropped.indexOf(block) < 0; });
  }

  function dropNarrowColumns(blocks, media) {
    if (!media) return blocks;
    return blocks.filter(function (block) {
      return !(block.rect.width < media.width * 0.15 &&
        block.lines >= 3 &&
        block.text.length <= 120);
    });
  }

  function pageStats(blocks, media) {
    var G = geometry();
    var width = media && media.width ? media.width : 0;
    var lineHeight = G.median(blocks.map(function (block) { return block.height; })) || 1;
    var eligible = blocks.filter(function (block) {
      return block.lines <= 3 &&
        block.text.length <= 80 &&
        block.rect.width < width * 0.45 &&
        !startsBullet(block.text) &&
        !startsMetadata(block.text) &&
        !startsSectionHeading(block.text);
    });
    var sorted = eligible.slice().sort(function (left, right) {
      return (right.rect.y + right.rect.height) - (left.rect.y + left.rect.height);
    });
    var maxCluster = 0;
    var maxCenters = 0;
    var cluster = [];

    function flush() {
      if (cluster.length > maxCluster) maxCluster = cluster.length;
      var centers = {};
      cluster.forEach(function (block) {
        centers[Math.floor((block.rect.x + block.rect.width / 2) / Math.max(20, width * 0.1))] = true;
      });
      var count = Object.keys(centers).length;
      if (count > maxCenters) maxCenters = count;
      cluster = [];
    }

    sorted.forEach(function (block) {
      var previous = cluster.length ? cluster[cluster.length - 1] : null;
      var gap = previous ? previous.rect.y - (block.rect.y + block.rect.height) : 0;
      if (previous && (gap < -lineHeight * 2 || gap > lineHeight * 2.2)) flush();
      cluster.push(block);
    });
    flush();
    return { columnCenters: maxCenters, clusterSize: maxCluster };
  }

  // 公式判定：数学字符密度结合括号、公式编号与居中信息。
  function isFormulaLike(block, media) {
    var M = math();
    if (!M) return false;
    var width = media && media.width ? media.width : 0;
    var center = block.rect.x + block.rect.width / 2;
    var pageCenter = media ? media.x + width / 2 : center;
    var centered = Boolean(width) && Math.abs(center - pageCenter) < width * 0.12;
    return M.isFormulaText(block.text, { centered: centered, lines: block.lines });
  }

  function isReferenceHeading(text) {
    return /^(References|Bibliography|参考文献)$/i.test(String(text || "").trim());
  }

  function isReferenceLike(block, stats) {
    if (stats.referencesStarted) return true;
    var text = String(block.text || "").trim();
    return /^\[[0-9]+\]/.test(text) || /^\([0-9]{4}\)/.test(text);
  }

  function classifyBlock(block, media, stats) {
    var width = media && media.width ? media.width : 0;
    if (startsMetadata(block.text)) return "noise";
    if (startsCaption(block.text)) return "caption";
    if (isFormulaLike(block, media)) return "formula";
    if (isReferenceLike(block, stats)) return "reference";
    if (startsSectionHeading(block.text)) return "heading";
    if (block.lines <= 3 &&
      block.text.length <= 80 &&
      block.rect.width < width * 0.45 &&
      stats.columnCenters >= 2 &&
      stats.clusterSize >= 6) return "table";
    return "body";
  }

  function classify(blocks, media) {
    var stats = pageStats(blocks, media);
    var referencesStarted = false;
    blocks.forEach(function (block) {
      var region = classifyBlock(block, media, {
        columnCenters: stats.columnCenters,
        clusterSize: stats.clusterSize,
        referencesStarted: referencesStarted,
      });
      if (isReferenceHeading(block.text)) {
        region = "heading";
        referencesStarted = true;
      }
      block.region = region;
    });
    return blocks;
  }

  function filterFormulas(blocks, media) {
    return classify(blocks, media).filter(function (block) {
      return block.region !== "formula";
    });
  }

  return {
    startsMetadata: startsMetadata,
    startsBullet: startsBullet,
    startsCaption: startsCaption,
    startsTableCaption: startsTableCaption,
    startsSectionHeading: startsSectionHeading,
    dropNoise: dropNoise,
    dropShortLists: dropShortLists,
    dropTableBands: dropTableBands,
    dropDenseTables: dropDenseTables,
    dropNarrowColumns: dropNarrowColumns,
    pageStats: pageStats,
    classify: classify,
    filterFormulas: filterFormulas,
  };
});
