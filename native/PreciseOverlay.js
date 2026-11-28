(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPreciseOverlay = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 精准翻译按区域规划、翻译与显示；受保护区域始终保留原文。
  function create(config) {
    var imageCache = MNITPageImageCache.create({ mainPath: config.mainPath });
    var imageView = MNITPageImageView.create();
    var engine = MNITPrecisePage.create({
      preciseService: config.preciseService,
      getSettings: config.getSettings,
      getWindow: config.getWindow,
      imageCache: imageCache,
      imageView: imageView,
      notify: config.notify,
      typst: config.typst,
      service: config.service,
      currentDoc: config.currentDoc,
      getPageBlocks: config.getPageBlocks,
    });

    function update(candidates, currentPageNo, docMd5) {
      var active = {};
      var translated = 0;
      var pending = 0;
      var error = "";
      var errorCode = "";
      var status = "";
      var current = null;
      (candidates || []).forEach(function (candidate) {
        var pageNo = candidate.pageNo;
        if (!isFinite(pageNo) || pageNo < 1) return;
        var bounds = MNITGeometry.rect(candidate.view.bounds);
        if (!bounds) return;
        if (Number(MNITPageFinder.read(candidate.view, "rotation")) !== 0) return;
        active[String(pageNo)] = true;
        var created = imageView.attach(pageNo, candidate.view, bounds);
        // 非当前页的可见页：重放已经渲染好的区域图片，翻页时上一页不再消失。
        if (pageNo !== currentPageNo) {
          engine.replay({ docMd5: docMd5, pageNo: pageNo, pageView: candidate.view, bounds: bounds });
          return;
        }
        // 当前页的图层新建时先贴一次缓存，页面视图被宿主回收后不必等渲染。
        if (created) engine.replay({ docMd5: docMd5, pageNo: pageNo, pageView: candidate.view, bounds: bounds });
        var result = engine.request({
          docMd5: docMd5, pageNo: pageNo, pageView: candidate.view, bounds: bounds,
        });
        status = result.status || "";
        translated += result.translated > 0 ? 1 : 0;
        current = { translated: result.translated || 0, total: result.total || 0 };
        if (result.status === "pending") pending += 1;
        if (result.error && !error) { error = result.error; errorCode = result.errorCode || ""; }
      });
      imageView.release(active);
      return { status: status, translated: translated, pending: pending, error: error,
        errorCode: errorCode, current: current };
    }

    // 临时隐藏译文：显隐状态交给图片层记录，刷新、换页与页图到达都按同一状态落地。
    function peek(state) {
      imageView.peek(state);
    }

    function detach() {
      engine.reset();
      imageView.each(function (entry) { entry.view.hidden = true; });
    }

    function clear() {
      imageView.clear();
      engine.clear();
    }

    return {
      update: update,
      peek: peek,
      detach: detach,
      clear: clear, retry: function () { if (engine.retry) engine.retry(); },
    };
  }

  return { create: create };
});
