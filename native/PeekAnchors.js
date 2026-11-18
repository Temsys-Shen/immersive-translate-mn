(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPeekAnchors = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 停靠点索引：0 左上、1 上中、2 右上、3 左中、4 右中、5 左下、6 下中、7 右下。
  var COUNT = 8;
  var DEFAULT_ANCHOR = 4;
  // 上排停靠点在边缘间距基础上再下移，避免贴着顶栏显得拥挤。
  var TOP_EXTRA = 20;

  function clamp(value) {
    var index = Math.round(Number(value));
    if (!isFinite(index)) return DEFAULT_ANCHOR;
    if (index < 0 || index > COUNT - 1) return DEFAULT_ANCHOR;
    return index;
  }

  function points(bounds, size, edge) {
    var left = bounds.x + edge;
    var right = bounds.x + bounds.width - size - edge;
    var top = bounds.y + edge + TOP_EXTRA;
    var bottom = bounds.y + bounds.height - size - edge;
    var middleX = bounds.x + (bounds.width - size) / 2;
    var middleY = bounds.y + (bounds.height - size) / 2;
    return [
      { x: left, y: top },
      { x: middleX, y: top },
      { x: right, y: top },
      { x: left, y: middleY },
      { x: right, y: middleY },
      { x: left, y: bottom },
      { x: middleX, y: bottom },
      { x: right, y: bottom },
    ];
  }

  function overlaps(left, right) {
    return left.x < right.x + right.width && right.x < left.x + left.width &&
      left.y < right.y + right.height && right.y < left.y + left.height;
  }

  // 每个停靠点是否可用：按钮外扩 margin 后与任一避让条带相交即不可用。
  function mask(bounds, size, edge, blocks, margin) {
    var list = points(bounds, size, edge);
    var banned = blocks || [];
    return list.map(function (point) {
      var rect = {
        x: point.x - margin,
        y: point.y - margin,
        width: size + margin * 2,
        height: size + margin * 2,
      };
      for (var index = 0; index < banned.length; index += 1) {
        if (overlaps(rect, banned[index])) return false;
      }
      return true;
    });
  }

  function distance(left, right, size) {
    var dx = left.x + size / 2 - (right.x + size / 2);
    var dy = left.y + size / 2 - (right.y + size / 2);
    return dx * dx + dy * dy;
  }

  // 指定停靠点不可用时，退到距离它最近的可停靠点。
  function resolve(bounds, size, edge, blocks, margin, index) {
    var list = points(bounds, size, edge);
    var usable = mask(bounds, size, edge, blocks, margin);
    if (usable[index]) return index;
    var best = -1;
    var bestDistance = Infinity;
    for (var cursor = 0; cursor < list.length; cursor += 1) {
      if (!usable[cursor]) continue;
      var gap = distance(list[index], list[cursor], size);
      if (gap < bestDistance) {
        bestDistance = gap;
        best = cursor;
      }
    }
    return best >= 0 ? best : index;
  }

  // 拖动松手后吸附到最近的可用停靠点。
  function nearest(bounds, size, edge, blocks, margin, frame) {
    var list = points(bounds, size, edge);
    var usable = mask(bounds, size, edge, blocks, margin);
    var best = DEFAULT_ANCHOR;
    var bestDistance = Infinity;
    for (var index = 0; index < list.length; index += 1) {
      if (!usable[index]) continue;
      var gap = distance(list[index], frame, size);
      if (gap < bestDistance) {
        bestDistance = gap;
        best = index;
      }
    }
    return best;
  }

  return {
    COUNT: COUNT,
    DEFAULT_ANCHOR: DEFAULT_ANCHOR,
    TOP_EXTRA: TOP_EXTRA,
    clamp: clamp,
    points: points,
    mask: mask,
    resolve: resolve,
    nearest: nearest,
  };
});
