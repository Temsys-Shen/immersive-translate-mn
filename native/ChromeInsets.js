(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITChromeInsets = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 顶栏探测，参照 mn-writer/native/LayoutBridge.js。
  // 返回顶栏各沉浸式元素的实际矩形，用于按横向与纵向的重叠情况判定停靠点。
  var CHROME_NAMES = ["ImmersiveTouchGate", "NavCollapseHandle", "ImmersiveCapsule"];
  var MAX_SCAN_DEPTH = 8;
  var BAR_MIN_HEIGHT = 24;
  var BAR_MAX_HEIGHT = 120;
  var TOP_BAND = 0.33;
  var TOP_FLUSH = 12;
  var lastBars = [];

  function read(target, key) {
    try {
      return target[key];
    } catch (error) {
      return null;
    }
  }

  function className(view) {
    var text = "view";
    try {
      text = typeof view.description === "function" ? String(view.description()) : String(view.description);
    } catch (error) {
      return text;
    }
    var start = text.indexOf("<");
    var end = text.indexOf(":");
    if (start >= 0 && end > start) return text.slice(start + 1, end);
    return text.slice(0, 40);
  }

  function isChrome(view) {
    var name = className(view);
    for (var index = 0; index < CHROME_NAMES.length; index += 1) {
      if (name.indexOf(CHROME_NAMES[index]) >= 0) return true;
    }
    return false;
  }

  function isVisible(view) {
    if (read(view, "hidden") === true) return false;
    var alpha = Number(read(view, "alpha"));
    return !(isFinite(alpha) && alpha <= 0.01);
  }

  function subtitles(view) {
    var list = read(view, "subviews");
    if (!list) return [];
    var out = [];
    var count = typeof list.count === "function" ? Number(list.count()) : Number(list.length || 0);
    for (var index = 0; index < count; index += 1) {
      var sub = typeof list.objectAtIndex === "function" ? list.objectAtIndex(index) : list[index];
      if (sub) out.push(sub);
    }
    return out;
  }

  function rectIn(reference, view) {
    try {
      var value = view.convertRectToView(view.bounds, reference);
      if (!value) return null;
      var x = Number(value.x);
      var y = Number(value.y);
      var width = Number(value.width);
      var height = Number(value.height);
      if (!isFinite(x) || !isFinite(y) || !isFinite(width) || !isFinite(height)) return null;
      if (width <= 0 || height <= 0) return null;
      return { x: x, y: y, width: width, height: height };
    } catch (error) {
      return null;
    }
  }

  function collect(view, depth, out) {
    if (!view || depth > MAX_SCAN_DEPTH) return out;
    var list = subtitles(view);
    for (var index = 0; index < list.length; index += 1) {
      if (!isVisible(list[index])) continue;
      out.push(list[index]);
      collect(list[index], depth + 1, out);
    }
    return out;
  }

  function barRects(reference, root) {
    var height = Number(reference.bounds.height) || 0;
    var width = Number(reference.bounds.width) || 0;
    var maxTop = height * TOP_BAND;
    var out = [];
    var views = collect(root, 0, []);
    for (var index = 0; index < views.length; index += 1) {
      if (!isChrome(views[index])) continue;
      var rect = rectIn(reference, views[index]);
      if (!rect || rect.height < BAR_MIN_HEIGHT || rect.height > BAR_MAX_HEIGHT) continue;
      if (rect.y < -0.5 || rect.y > maxTop) continue;
      out.push(rect);
    }
    if (out.length) return out;
    // 兜底：只看根视图直接子视图里贴顶的矮条。
    var kids = subtitles(root);
    for (var index2 = 0; index2 < kids.length; index2 += 1) {
      var child = kids[index2];
      if (!isVisible(child)) continue;
      var box = rectIn(reference, child);
      if (!box) continue;
      if (box.width > width * 0.95) continue;
      if (box.height < BAR_MIN_HEIGHT || box.height > BAR_MAX_HEIGHT) continue;
      if (box.y > TOP_FLUSH) continue;
      out.push(box);
    }
    return out;
  }

  // 需要避让的顶栏矩形。底栏不参与避让。
  function blocks(reference, root) {
    if (!reference || !root) return [];
    var bars = barRects(reference, root);
    if (bars.length) {
      lastBars = bars;
    } else {
      bars = lastBars;
    }
    return bars.map(function (bar) {
      return { x: bar.x, y: bar.y, width: bar.width, height: bar.height };
    });
  }

  function reset() {
    lastBars = [];
  }

  return { blocks: blocks, reset: reset };
});
