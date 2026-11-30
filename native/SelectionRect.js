(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionRect = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 选区矩形的取值与坐标换算。
  //
  // 选区矩形取自实例变量 lastSelectionRect。
  // 宿主内部另有 mn_selectionRectInView:，但该选择器不在导出协议里，
  // 经 performSelector 调用会让进程崩溃，因此不使用。

  var MIN_SIDE = 1;

  function usable(rect) {
    return Boolean(rect) && isFinite(rect.x) && isFinite(rect.y) &&
      isFinite(rect.width) && isFinite(rect.height) &&
      rect.width >= MIN_SIDE && rect.height >= MIN_SIDE;
  }

  function area(rect) {
    return usable(rect) ? rect.width * rect.height : 0;
  }

  // CGRect 经桥接可能是 NSValue、结构体对象或字符串描述。
  function readRect(value) {
    if (!value) return null;
    if (typeof value.CGRectValue === "function") {
      try {
        var unwrapped = value.CGRectValue();
        if (usable(unwrapped)) return unwrapped;
      } catch (error) {
        // 继续尝试其他形态。
      }
    }
    var direct;
    try {
      direct = MNITGeometry.nativeRect(value);
    } catch (error) {
      direct = null;
    }
    return usable(direct) ? direct : null;
  }

  function fromVariable(docController) {
    if (!docController) return null;
    var value;
    try {
      value = MNITPageFinder.read(docController, "lastSelectionRect");
    } catch (error) {
      return null;
    }
    return readRect(value);
  }

  function raw(docController) {
    return fromVariable(docController);
  }

  function windowOf(view) {
    try {
      if (view && view.window) return view.window;
    } catch (error) {
      return null;
    }
    return null;
  }

  function toWindow(rect, view) {
    if (!usable(rect) || !view) return null;
    var target = windowOf(view);
    if (!target) return null;
    try {
      var next = readRect(view.convertRectToView(rect, target));
      return usable(next) ? next : null;
    } catch (error) {
      return null;
    }
  }

  // 窗口坐标换算到宿主视图坐标：浮层以宿主视图为坐标系摆放。
  function toHost(rect, host) {
    if (!usable(rect) || !host) return null;
    var source = windowOf(host);
    if (!source) return null;
    try {
      var next = readRect(host.convertRectFromView(rect, source));
      return usable(next) ? next : null;
    } catch (error) {
      return null;
    }
  }

  function visibleArea(rect, viewport) {
    if (!usable(rect) || !viewport) return 0;
    return area(MNITGeometry.intersect(rect, viewport));
  }

  // 两种解释里取与视口相交面积较大的一种。
  function resolve(docController, pageView, viewport) {
    var source = raw(docController);
    if (!source) return null;
    var asWindow = source;
    var asPage = toWindow(source, pageView);
    var windowScore = visibleArea(asWindow, viewport);
    var pageScore = visibleArea(asPage, viewport);
    if (windowScore <= 0 && pageScore <= 0) return null;
    return windowScore >= pageScore
      ? { rect: asWindow, space: "window", raw: source }
      : { rect: asPage, space: "page", raw: source };
  }

  function inspect(docController, pageView, viewport) {
    var source = raw(docController);
    var asPage = toWindow(source, pageView);
    return {
      raw: source,
      asWindow: source,
      asPage: asPage,
      windowArea: visibleArea(source, viewport),
      pageArea: visibleArea(asPage, viewport),
      viewport: viewport || null,
    };
  }

  return {
    raw: raw,
    resolve: resolve,
    inspect: inspect,
    readRect: readRect,
    toWindow: toWindow,
    toHost: toHost,
  };
});
