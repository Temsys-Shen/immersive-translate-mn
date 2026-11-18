(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITGeometry = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function rect(value) {
    if (!value) return null;
    var result = {};
    ["x", "y", "width", "height"].forEach(function (key) {
      result[key] = Number(value[key]);
    });
    var valid = ["x", "y", "width", "height"].every(function (key) {
      return isFinite(result[key]);
    });
    return valid && result.width > 0 && result.height > 0 ? result : null;
  }

  function nativeRect(value) {
    var direct = rect(value);
    if (direct) return direct;
    var converted;
    try {
      converted = Database.transArrayToJSCompatible([value])[0];
    } catch (error) {
      converted = value;
    }
    direct = rect(converted);
    if (direct) return direct;
    var numbers = String(converted).match(/-?\d+(?:\.\d+)?/g);
    return numbers && numbers.length >= 4
      ? rect({ x: numbers[0], y: numbers[1], width: numbers[2], height: numbers[3] })
      : null;
  }

  function union(rects) {
    var list = (rects || []).filter(Boolean);
    if (!list.length) return null;
    var left = Math.min.apply(null, list.map(function (item) { return item.x; }));
    var bottom = Math.min.apply(null, list.map(function (item) { return item.y; }));
    var right = Math.max.apply(null, list.map(function (item) { return item.x + item.width; }));
    var top = Math.max.apply(null, list.map(function (item) { return item.y + item.height; }));
    return { x: left, y: bottom, width: right - left, height: top - bottom };
  }

  // 两个矩形的交集，不相交时返回空。
  function intersect(left, right) {
    left = rect(left);
    right = rect(right);
    if (!left || !right) return null;
    var x = Math.max(left.x, right.x);
    var y = Math.max(left.y, right.y);
    var far = Math.min(left.x + left.width, right.x + right.width);
    var top = Math.min(left.y + left.height, right.y + right.height);
    if (far <= x || top <= y) return null;
    return { x: x, y: y, width: far - x, height: top - y };
  }

  function toView(box, media, bounds) {
    box = rect(box);
    media = rect(media);
    bounds = rect(bounds);
    if (!box || !media || !bounds) return null;
    var sx = bounds.width / media.width;
    var sy = bounds.height / media.height;
    if (Math.abs(sx / sy - 1) > 0.01) return null;
    return {
      x: bounds.x + (box.x - media.x) * sx,
      y: bounds.y + (media.y + media.height - box.y - box.height) * sy,
      width: box.width * sx,
      height: box.height * sy,
    };
  }

  function median(values) {
    var list = (values || []).filter(function (value) {
      return isFinite(value);
    }).sort(function (a, b) { return a - b; });
    if (!list.length) return 0;
    var middle = Math.floor(list.length / 2);
    return list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  return { rect: rect, nativeRect: nativeRect, union: union, intersect: intersect, toView: toView, median: median, clamp: clamp };
});
