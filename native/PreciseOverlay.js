(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPreciseOverlay = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 精准翻译的页面级编排与显示：逐页取位图、跑视觉模型、合成整页图并贴回页面。
  function create(config) {
    var imageCache = MNITPageImageCache.create({ mainPath: config.mainPath });
    var imageView = MNITPageImageView.create();
    var engine = MNITLayerPage.create({
      getSettings: config.getSettings,
      getWindow: config.getWindow,
      imageCache: imageCache,
      imageView: imageView,
      notify: config.notify,
      typst: config.typst,
      service: config.service,
      translateTypst: config.translateTypst,
      currentDoc: config.currentDoc,
      getPageBlocks: config.getPageBlocks,
    });

    function update(candidates, currentPageNo, docMd5) {
      var active = {};
      var translated = 0;
      var pending = 0;
      var error = "";
      var current = null;
      (candidates || []).forEach(function (candidate) {
        var pageNo = candidate.pageNo;
        if (!isFinite(pageNo) || pageNo < 1 || pageNo !== currentPageNo) return;
        var bounds = MNITGeometry.rect(candidate.view.bounds);
        if (!bounds) return;
        if (Number(MNITPageFinder.read(candidate.view, "rotation")) !== 0) return;
        active[String(pageNo)] = true;
        imageView.attach(pageNo, candidate.view, bounds);
        var result = engine.request({
          docMd5: docMd5, pageNo: pageNo, pageView: candidate.view, bounds: bounds,
        });
        if (result.status === "done") {
          translated += 1;
          if (pageNo === currentPageNo) current = { translated: 1, total: 1 };
        } else if (result.status === "pending") {
          pending += 1;
        } else if (result.status === "empty" && pageNo === currentPageNo) {
          current = { translated: 0, total: 0 };
        } else if (result.status === "error" && !error) {
          error = result.error || "";
        }
      });
      imageView.release(active);
      return { translated: translated, pending: pending, error: error, current: current };
    }

    // 临时隐藏译文：显隐状态交给图片层记录，刷新、换页与页图到达都按同一状态落地。
    function peek(state) {
      imageView.peek(state);
    }

    function detach() {
      imageView.each(function (entry) { entry.view.hidden = true; });
    }

    function clear() {
      imageView.clear();
      engine.reset();
    }

    return {
      update: update,
      peek: peek,
      detach: detach,
      clear: clear,
    };
  }

  return { create: create };
});
