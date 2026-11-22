(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageFinder = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function className(object) {
    var description = typeof object.description === "function" ? object.description() : object.description;
    var match = String(description || object).match(/<?([A-Za-z_][A-Za-z0-9_]*)(?:\s*:|\s*>)/);
    return match ? match[1] : "";
  }

  function read(object, key) {
    return object.performSelectorWithObject("valueForKey:", key);
  }

  function descriptionOf(object) {
    try {
      var description = typeof object.description === "function" ? object.description() : object.description;
      return String(description || object);
    } catch (error) {
      return "";
    }
  }

  function flag(object, key) {
    try {
      var value = object[key];
      if (typeof value === "function") value = value();
      if (value !== undefined && value !== null) return Boolean(value);
    } catch (error) {
      return false;
    }
    return false;
  }

  function isScrollView(object) {
    return descriptionOf(object).toLowerCase().indexOf("scrollview") >= 0;
  }

  function panning(object) {
    try {
      var gesture = object.panGestureRecognizer;
      if (typeof gesture === "function") gesture = gesture();
      if (!gesture) return false;
      var state = gesture.state;
      if (typeof state === "function") state = state();
      state = Number(state);
      return state === 1 || state === 2;
    } catch (error) {
      return false;
    }
  }

  function isMoving(page) {
    var current = page;
    var depth = 0;
    while (current && depth++ < 24) {
      if (isScrollView(current)) {
        if (flag(current, "isDragging") || flag(current, "isDecelerating") ||
            flag(current, "isZooming") || flag(current, "isZoomBouncing") ||
            panning(current)) return true;
      }
      current = current.superview;
    }
    return false;
  }

  function anyMoving(pages) {
    for (var index = 0; index < pages.length; index++) {
      if (pages[index] && pages[index].view && isMoving(pages[index].view)) return true;
    }
    return false;
  }

  function viewport(pages) {
    for (var index = 0; index < pages.length; index++) {
      if (!pages[index] || !pages[index].view) continue;
      var bounds = MNITOverlayBounds.windowBounds(pages[index].view);
      if (bounds) return bounds;
    }
    return null;
  }

  function geometryKey(pages, area) {
    var parts = [];
    pages.forEach(function (item) {
      var view = item && item.view;
      if (!view || view.hidden) return;
      var rect = MNITOverlayBounds.windowRect(view);
      if (!rect) return;
      if (area && (rect.y >= area.height || rect.y + rect.height <= 0 ||
          rect.x >= area.width || rect.x + rect.width <= 0)) return;
      var bounds = MNITGeometry.rect(view.bounds);
      parts.push(
        item.pageNo,
        Math.round(rect.x * 100),
        Math.round(rect.y * 100),
        Math.round(rect.width * 100),
        Math.round(rect.height * 100),
        bounds ? Math.round(bounds.x * 100) : 0,
        bounds ? Math.round(bounds.y * 100) : 0,
        bounds ? Math.round(bounds.width * 100) : 0,
        bounds ? Math.round(bounds.height * 100) : 0,
      );
    });
    return parts.join("|");
  }

  function findPage(root, pageNo) {
    var queue = [root];
    var visited = 0;
    while (queue.length && visited++ < 240) {
      var view = queue.shift();
      if (!view || view.hidden) continue;
      if (className(view) === "PDFPageView" && Number(read(view, "pageNo")) === pageNo) return view;
      (view.subviews || []).forEach(function (child) { queue.push(child); });
    }
    return null;
  }

  function listPages(root) {
    var queue = [root];
    var visited = 0;
    var pages = [];
    while (queue.length && visited++ < 240) {
      var view = queue.shift();
      if (!view) continue;
      if (className(view) === "PDFPageView") {
        pages.push({ view: view, pageNo: Number(read(view, "pageNo")) });
      }
      (view.subviews || []).forEach(function (child) { queue.push(child); });
    }
    return pages;
  }

  function layers(page, bounds) {
    return (page.subviews || []).filter(function (view) {
      var name = className(view);
      if (name !== "UIImageView" && name !== "CGPdfTiledView") return false;
      if (view.accessibilityIdentifier === "top.museday.imtrans.page-overlay") return false;
      if (view.hidden || view.alpha === 0) return false;
      return ["x", "y", "width", "height"].every(function (key) {
        return Math.abs(Number(view.frame[key]) - bounds[key]) <= 0.01;
      });
    });
  }

  function signature(page, docMd5, pageNo, list) {
    var geometry = [];
    var view = page;
    for (var index = 0; view && index < 9; index++, view = view.superview) {
      geometry.push([view.frame, view.bounds, view.transform]);
    }
    return String(docMd5) + ":" + pageNo + ":" + JSON.stringify(geometry) + ":" +
      JSON.stringify((list || []).map(function (layer) {
        return [className(layer), layer.frame, layer.bounds, layer.alpha];
      }));
  }

  return {
    className: className,
    read: read,
    isMoving: isMoving,
    anyMoving: anyMoving,
    viewport: viewport,
    geometryKey: geometryKey,
    findPage: findPage,
    listPages: listPages,
    layers: layers,
    signature: signature,
  };
});
