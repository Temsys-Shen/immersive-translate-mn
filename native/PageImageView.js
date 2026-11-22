(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageImageView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 每页一张合成好的整页图片，贴在 PDFPageView 上，触摸事件透传给底层文档。
  function create() {
    var pages = {};
    var peekHidden = false;

    function ensure(pageNo, pageView) {
      var entry = pages[pageNo];
      if (entry && entry.page === pageView) return entry;
      if (entry) detach(pageNo);
      var view = new UIImageView({ x: 0, y: 0, width: 10, height: 10 });
      view.userInteractionEnabled = false;
      view.opaque = true;
      view.accessibilityIdentifier = "top.museday.imtrans.page-overlay";
      pageView.addSubview(view);
      entry = { view: view, page: pageView, bounds: null, key: "" };
      pages[pageNo] = entry;
      return entry;
    }

    function attach(pageNo, pageView, bounds) {
      var entry = ensure(pageNo, pageView);
      entry.bounds = bounds;
      var off;
      try { off = Boolean(entry.view.hidden); } catch (error) { off = false; }
      entry.view.frame = { x: 0, y: 0, width: bounds.width, height: bounds.height };
      if (off && entry.view.image) entry.view.hidden = peekHidden;
      return entry;
    }

    function show(pageNo, image, key) {
      var entry = pages[pageNo];
      if (!entry || !image) return false;
      if (entry.bounds) {
        entry.view.frame = { x: 0, y: 0, width: entry.bounds.width, height: entry.bounds.height };
      }
      if (entry.key !== key) {
        entry.view.image = image;
        entry.key = key;
      }
      entry.view.hidden = peekHidden;
      try {
        if (typeof entry.page.bringSubviewToFront === "function") {
          entry.page.bringSubviewToFront(entry.view);
        }
      } catch (error) { /* ignore */ }
      return true;
    }

    function hide(pageNo) {
      var entry = pages[pageNo];
      if (entry) entry.view.hidden = true;
    }

    function detach(pageNo) {
      var entry = pages[pageNo];
      if (!entry) return;
      try { entry.view.removeFromSuperview(); } catch (error) { /* ignore */ }
      delete pages[pageNo];
    }

    function release(active) {
      Object.keys(pages).forEach(function (pageNo) {
        if (!active[pageNo]) detach(pageNo);
      });
    }

    function peek(state) {
      peekHidden = state === 1 || state === 2;
      Object.keys(pages).forEach(function (pageNo) {
        var entry = pages[pageNo];
        if (entry) entry.view.hidden = peekHidden || !entry.view.image;
      });
    }

    function each(action, arg) {
      Object.keys(pages).forEach(function (pageNo) {
        try { action(pages[pageNo], pageNo, arg); } catch (error) { /* ignore */ }
      });
    }

    function clear() {
      Object.keys(pages).forEach(detach);
      pages = {};
    }

    return {
      attach: attach,
      show: show,
      hide: hide,
      detach: detach,
      release: release,
      peek: peek,
      each: each,
      clear: clear,
      has: function (pageNo) { return Boolean(pages[pageNo]); },
    };
  }

  return { create: create };
});
