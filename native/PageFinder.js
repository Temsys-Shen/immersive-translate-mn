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
    findPage: findPage,
    listPages: listPages,
    layers: layers,
    signature: signature,
  };
});
