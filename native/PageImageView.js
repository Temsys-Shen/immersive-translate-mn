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
      view.opaque = false;
      view.accessibilityIdentifier = "top.museday.imtrans.page-overlay";
      pageView.addSubview(view);
      entry = { view: view, page: pageView, bounds: null, key: "", regions: {} };
      pages[pageNo] = entry;
      return entry;
    }

    function attach(pageNo, pageView, bounds) {
      var entry = ensure(pageNo, pageView);
      entry.bounds = bounds;
      var off;
      try { off = Boolean(entry.view.hidden); } catch (error) { off = false; }
      entry.view.frame = { x: 0, y: 0, width: bounds.width, height: bounds.height };
      Object.keys(entry.regions).forEach(function (id) { layoutRegion(entry, entry.regions[id]); });
      if (off && (entry.view.image || Object.keys(entry.regions).length)) entry.view.hidden = peekHidden;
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

    function layoutRegion(entry, region) {
      if (!entry.bounds) return;
      var r = region.rect, sx = entry.bounds.width / region.media.width, sy = entry.bounds.height / region.media.height;
      var frame = { x: r.x * sx, y: r.y * sy, width: r.width * sx, height: r.height * sy };
      if (region.mask) region.mask.frame = frame;
      region.view.frame = frame;
    }
    function raiseRegions(entry) {
      Object.keys(entry.regions).forEach(function (id) {
        try { entry.view.bringSubviewToFront(entry.regions[id].view); } catch (error) { /* z-order */ }
      });
    }
    function showRegion(pageNo, id, image, rect, media, key) {
      var entry = pages[pageNo];
      if (!entry || !image) return false;
      var region = entry.regions[id];
      if (!region) {
        // 白底和后合成的透明译文分开存放。相邻段落允许轻微信封交叠，
        // 所有白底保持在译文下方后，交叠不会再裁掉上一段文字。
        var mask = new UIView({ x: 0, y: 0, width: 1, height: 1 });
        mask.userInteractionEnabled = false;
        mask.opaque = true;
        mask.backgroundColor = UIColor.whiteColor();
        entry.view.addSubview(mask);
        var view = new UIImageView({ x: 0, y: 0, width: 1, height: 1 });
        view.userInteractionEnabled = false;
        view.opaque = false;
        entry.view.addSubview(view);
        region = { view: view, mask: mask };
        entry.regions[id] = region;
      }
      region.rect = rect; region.media = media;
      if (region.key !== key) { region.view.image = image; region.key = key; }
      layoutRegion(entry, region);
      entry.view.hidden = peekHidden;
      // 后到达的白底不能盖住已有译文。
      raiseRegions(entry);
      return true;
    }

    function hide(pageNo) {
      var entry = pages[pageNo];
      if (entry) {
        entry.view.hidden = true;
        Object.keys(entry.regions).forEach(function (id) {
          try { entry.regions[id].view.removeFromSuperview(); } catch (error) { /* detached */ }
          try { entry.regions[id].mask.removeFromSuperview(); } catch (error) { /* detached */ }
        });
        entry.regions = {};
      }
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
        if (entry) entry.view.hidden = peekHidden || (!entry.view.image && !Object.keys(entry.regions).length);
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
      show: show, showRegion: showRegion,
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
