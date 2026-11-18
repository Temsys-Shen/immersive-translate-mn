(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITLayout = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var fonts = {};
  var measureLabel = null;

  // 译文使用系统默认字体。「苹方-简」缺少希腊字母、数学运算符与数学字母数字等字形，
  // 宿主会把这些字符渲染成问号，系统字体包含这些字形。
  function fontAtSize(size) {
    var key = size.toFixed(1);
    if (fonts[key]) return fonts[key];
    var font;
    try {
      font = UIFont.systemFontOfSize(size);
    } catch (error) {
      font = null;
    }
    if (!font) {
      try {
        font = UIFont.fontWithNameSize("PingFangSC-Regular", size);
      } catch (error) {
        font = null;
      }
    }
    fonts[key] = font;
    return font;
  }

  function estimateSize(charHeight) {
    return Math.max(7, Math.min(26, Number(charHeight || 0) * 1.2));
  }

  function measureNative(text, width, size) {
    if (!measureLabel) {
      measureLabel = new UILabel({ x: 0, y: 0, width: 10, height: 10 });
      measureLabel.numberOfLines = 0;
      measureLabel.lineBreakMode = 0;
    }
    measureLabel.font = fontAtSize(size);
    measureLabel.text = text;
    var measured = measureLabel.sizeThatFits({
      width: Math.max(4, width),
      height: 100000,
    });
    return Number(measured.height);
  }

  function fit(text, width, height, startSize, minScale, measure) {
    var start = Math.max(5, Number(startSize) || 10);
    var floor = Math.max(4, start * (Number(minScale) || 0.55));
    var limit = Math.max(1, Number(height) || 1);
    var initial = measure(text, width, start);
    if (initial <= limit + 0.5) {
      return { size: round(start), height: initial, clipped: false };
    }
    var low = floor;
    var high = start;
    var best = null;
    for (var step = 0; step < 8; step++) {
      var middle = (low + high) / 2;
      var measured = measure(text, width, middle);
      if (measured <= limit + 0.5) {
        best = { size: middle, height: measured };
        low = middle;
      } else {
        high = middle;
      }
    }
    if (best) return { size: round(best.size), height: best.height, clipped: false };
    return { size: round(floor), height: measure(text, width, floor), clipped: true };
  }

  function round(size) {
    return Math.max(4, Math.round(size * 2) / 2);
  }

  return {
    fontAtSize: fontAtSize,
    estimateSize: estimateSize,
    measureNative: measureNative,
    fit: fit,
  };
});
