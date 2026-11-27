(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageImageView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 每页一层译文图片，贴在 PDFPageView 上，触摸事件透传给底层文档。
  function create() {
    var pages = {};
    var peekHidden = false;

    // 白底与译文各用一层容器：新建区域只往自己的层里追加，
    // 层级天然正确，不再每次显示都遍历全部区域调整前后顺序。
    function ensure(pageNo, pageView) {
      var entry = pages[pageNo];
      if (entry && entry.page === pageView) return { entry: entry, created: false };
      if (entry) detach(pageNo);
      var view = new UIImageView({ x: 0, y: 0, width: 10, height: 10 });
      view.userInteractionEnabled = false;
      view.opaque = false;
      view.accessibilityIdentifier = "top.museday.imtrans.page-overlay";
      pageView.addSubview(view);
      var maskLayer = new UIView({ x: 0, y: 0, width: 10, height: 10 });
      maskLayer.userInteractionEnabled = false;
      maskLayer.opaque = false;
      var textLayer = new UIView({ x: 0, y: 0, width: 10, height: 10 });
      textLayer.userInteractionEnabled = false;
      textLayer.opaque = false;
      view.addSubview(maskLayer);
      view.addSubview(textLayer);
      entry = { view: view, page: pageView, bounds: null, regions: {}, maskLayer: maskLayer, textLayer: textLayer };
      pages[pageNo] = entry;
      return { entry: entry, created: true };
    }

    function syncLayers(entry) {
      if (!entry.bounds) return;
      var frame = { x: 0, y: 0, width: entry.bounds.width, height: entry.bounds.height };
      entry.view.frame = frame;
      entry.maskLayer.frame = frame;
      entry.textLayer.frame = frame;
    }

    // 返回值表示该页的图层是否新建，调用方据此决定是否需要重放缓存图片。
    function attach(pageNo, pageView, bounds) {
      var made = ensure(pageNo, pageView);
      var entry = made.entry;
      entry.bounds = bounds;
      var off;
      try { off = Boolean(entry.view.hidden); } catch (error) { off = false; }
      syncLayers(entry);
      Object.keys(entry.regions).forEach(function (id) { layoutRegion(entry, entry.regions[id]); });
      if (off && Object.keys(entry.regions).length) entry.view.hidden = peekHidden;
      return made.created;
    }

    function layoutRegion(entry, region) {
      if (!entry.bounds) return;
      var r = region.rect, sx = entry.bounds.width / region.media.width, sy = entry.bounds.height / region.media.height;
      var frame = { x: r.x * sx, y: r.y * sy, width: r.width * sx, height: r.height * sy };
      if (region.mask) region.mask.frame = frame;
      region.view.frame = frame;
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
        entry.maskLayer.addSubview(mask);
        var view = new UIImageView({ x: 0, y: 0, width: 1, height: 1 });
        view.userInteractionEnabled = false;
        view.opaque = false;
        entry.textLayer.addSubview(view);
        region = { view: view, mask: mask };
        entry.regions[id] = region;
      }
      region.rect = rect; region.media = media;
      if (region.key !== key) { region.view.image = image; region.key = key; }
      layoutRegion(entry, region);
      entry.view.hidden = peekHidden;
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
        if (entry) entry.view.hidden = peekHidden || !Object.keys(entry.regions).length;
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
      showRegion: showRegion,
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
