(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageAlignModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 墨迹对齐的纯计算部分：段落聚合、代价函数、顺序分配与保护区切分。
  // 这些函数会以源码形式注入合成页面，因此不能引用模块外部的变量。

  // 把行墨迹按段落聚合：间隔超过 gap 或在 heading 边界处切开。
  function groupRuns(runs, gap, splits) {
    var out = [];
    var cuts = splits || [];
    (runs || []).forEach(function (run) {
      if (!out.length) {
        out.push([run]);
        return;
      }
      var current = out[out.length - 1];
      var previous = current[current.length - 1];
      var broken = run.y0 - previous.y1 - 1 > gap;
      if (!broken) {
        for (var i = 0; i < cuts.length; i += 1) {
          if (previous.y1 < cuts[i] && cuts[i] <= run.y0) {
            broken = true;
            break;
          }
        }
      }
      if (broken) out.push([run]);
      else current.push(run);
    });
    return out;
  }

  // 段首缩进是可靠的段落边界：正文行左边界对齐，段首行向右缩进若干字符。
  // 行距与段距接近时，仅凭纵向间隔无法切开相邻段落，缩进可以补上这个信号。
  function splitIndent(parts, width) {
    var list = parts || [];
    if (list.length < 2) return [list];
    var minX = list[0].x0;
    for (var i = 1; i < list.length; i += 1) if (list[i].x0 < minX) minX = list[i].x0;
    var cut = Math.max(4, width * 0.012);
    var out = [];
    var current = [list[0]];
    for (var k = 1; k < list.length; k += 1) {
      if (list[k].x0 - minX > cut) {
        out.push(current);
        current = [list[k]];
      } else {
        current.push(list[k]);
      }
    }
    out.push(current);
    return out;
  }

  function boxOf(groups, first, last) {
    var g = groups[first];
    var box = { x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1 };
    for (var i = first + 1; i <= last; i += 1) {
      box.x0 = Math.min(box.x0, groups[i].x0);
      box.x1 = Math.max(box.x1, groups[i].x1);
      box.y0 = Math.min(box.y0, groups[i].y0);
      box.y1 = Math.max(box.y1, groups[i].y1);
    }
    return box;
  }

  function mismatch(block, box, width, height) {
    var top = block.y, bottom = top + block.height, centerY = (top + bottom) / 2;
    var centerX = block.x + block.width / 2, boxCenterY = (box.y0 + box.y1) / 2;
    var boxCenterX = (box.x0 + box.x1) / 2, dyTop = (box.y0 - top) / height;
    var dyBottom = (box.y1 - bottom) / height;
    var dyCenter = (boxCenterY - centerY) / height;
    var dxCenter = (boxCenterX - centerX) / width;
    var dh = ((box.y1 - box.y0) - (bottom - top)) / height;
    return 2 * dyTop * dyTop + 2 * dyBottom * dyBottom +
      dyCenter * dyCenter + 0.5 * dxCenter * dxCenter + 2 * dh * dh;
  }

  // DP：按阅读顺序把墨迹段分配给可译块。墨迹段可以无人认领（交给保护逻辑），译文块也可以空着。
  function alignGroups(groups, blocks, width, height, gate) {
    var count = (blocks || []).length;
    var groupCount = (groups || []).length;
    var w = Math.max(1, Number(width) || 1);
    var h = Math.max(1, Number(height) || 1);
    if (!count) return [];
    if (!groupCount) {
      return blocks.map(function (_block, index) {
        return { index: index, first: -1, last: -1 };
      });
    }
    var INF = 1e9;
    // 空块代价明显高于正常匹配误差：坐标漂移时优先按阅读顺序一一对应，只有距离离谱时才允许留空。
    var EMPTY = 0.15;
    // 无人认领的墨迹段代价很低：公式行即使被模型漏报，也不该被相邻正文吞并。
    var SKIP = 0.02;
    var dp = [], from = [], k, r;
    for (k = 0; k <= count; k += 1) {
      dp.push(new Array(groupCount + 1).fill(INF));
      from.push(new Array(groupCount + 1).fill(null));
    }
    dp[0][0] = 0;
    for (k = 1; k <= count; k += 1) {
      for (r = 0; r <= groupCount; r += 1) {
        if (dp[k - 1][r] + EMPTY < dp[k][r]) {
          dp[k][r] = dp[k - 1][r] + EMPTY;
          from[k][r] = { empty: true };
        }
        if (r > 0 && dp[k][r - 1] + SKIP < dp[k][r]) {
          dp[k][r] = dp[k][r - 1] + SKIP;
          from[k][r] = { skip: true };
        }
        for (var i = 0; i < r; i += 1) {
          if (dp[k - 1][i] >= INF) continue;
          if (gate && !gate(blocks[k - 1], groups, i, r - 1)) continue;
          var box = boxOf(groups, i, r - 1);
          var value = dp[k - 1][i] + mismatch(blocks[k - 1], box, w, h);
          if (value < dp[k][r]) {
            dp[k][r] = value;
            from[k][r] = { empty: false, first: i, last: r - 1 };
          }
        }
      }
    }
    if (dp[count][groupCount] >= INF) {
      return blocks.map(function (_block, index) {
        return { index: index, first: -1, last: -1 };
      });
    }
    var placed = [];
    r = groupCount;
    k = count;
    while (k > 0) {
      var step = from[k][r];
      if (!step) break;
      if (step.skip) { r -= 1; continue; }
      if (step.empty) {
        placed.push({ index: k - 1, first: -1, last: -1 });
        k -= 1;
        continue;
      }
      placed.push({ index: k - 1, first: step.first, last: step.last });
      r = step.first;
      k -= 1;
    }
    placed.reverse();
    return placed;
  }

  // 从矩形里挖掉一个保护矩形（公式/图表），返回剩余矩形块。
  function subtractRect(rect, cut) {
    var out = [], x0 = rect.x0, x1 = rect.x1, y0 = rect.y0, y1 = rect.y1;
    if (cut.x1 <= x0 || cut.x0 >= x1 || cut.y1 <= y0 || cut.y0 >= y1) return [rect];
    function add(a, b, c, d) {
      if (b - a > 0.5 && d - c > 0.5) out.push({ x0: a, x1: b, y0: c, y1: d });
    }
    add(x0, x1, y0, Math.min(y1, cut.y0));
    add(x0, x1, Math.max(y0, cut.y1), y1);
    var cy0 = Math.max(y0, cut.y0);
    var cy1 = Math.min(y1, cut.y1);
    add(x0, Math.min(x1, cut.x0), cy0, cy1);
    add(Math.max(x0, cut.x1), x1, cy0, cy1);
    return out;
  }

  return {
    groupRuns: groupRuns,
    splitIndent: splitIndent,
    boxOf: boxOf,
    mismatch: mismatch,
    alignGroups: alignGroups,
    subtractRect: subtractRect,
  };
});
