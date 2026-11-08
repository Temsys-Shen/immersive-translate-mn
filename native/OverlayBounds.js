(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITOverlayBounds = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function viewRect(value) {
    if (!value) return null;
    var result = {
      x: Number(value.x),
      y: Number(value.y),
      width: Number(value.width),
      height: Number(value.height),
    };
    if (!isFinite(result.x) || !isFinite(result.y)) return null;
    if (!isFinite(result.width) || !isFinite(result.height)) return null;
    if (result.width <= 0 || result.height <= 0) return null;
    return result;
  }

  function windowOf(view) {
    try {
      if (view.window) return view.window;
    } catch (error) {
      // Fall back to the ancestor walk.
    }
    var current = view;
    while (current) {
      try {
        if (current.window) return current.window;
      } catch (error) {
        // Keep walking.
      }
      current = current.superview;
    }
    return null;
  }

  function convertedRect(view, target) {
    try {
      return viewRect(view.convertRectToView(view.bounds, target));
    } catch (error) {
      return null;
    }
  }

  function windowRect(view) {
    var target = windowOf(view);
    if (!target) return null;
    return convertedRect(view, target);
  }

  function windowBounds(view) {
    var target = windowOf(view);
    if (!target) return null;
    return viewRect(target.bounds);
  }

  function same(left, right) {
    if (!left || !right) return false;
    return Math.abs(left.x - right.x) < 0.01 && Math.abs(left.y - right.y) < 0.01 &&
      Math.abs(left.width - right.width) < 0.01 && Math.abs(left.height - right.height) < 0.01;
  }

  return {
    same: same,
    windowRect: windowRect,
    windowBounds: windowBounds,
  };
});
