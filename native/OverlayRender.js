(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITOverlayRender = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 两种模式共用一条渲染链路：宿主版面块 → 区域 → 译文 → Typst 区域图片 → 页面图片层。
  // 快速模式与精准模式的差别只在翻译路由，不再有第二套逐块标签渲染器。
  function create(deps) {
    var config = deps.config;
    var precise = deps.precise;
    var status = deps.status;

    function peek() {
      return deps.getPeek();
    }

    function currentDoc() {
      var study = Application.sharedInstance().studyController(config.getWindow());
      return study && study.readerController ? study.readerController.currentDocumentController : null;
    }

    function scan(pages, windowBounds) {
      var candidates = [];
      pages.forEach(function (item) {
        if (!item.view || item.view.hidden) return;
        var rect = MNITOverlayBounds.windowRect(item.view);
        if (!rect) return;
        if (rect.y >= windowBounds.height) return;
        if (rect.y + rect.height <= 0) return;
        candidates.push({ pageNo: item.pageNo, view: item.view, rect: rect });
      });
      return candidates;
    }

    function hostWindowOf(candidates) {
      var hostW = null;
      candidates.forEach(function (candidate) {
        if (hostW) return;
        try { if (candidate.view.window) hostW = candidate.view.window; } catch (error) { hostW = null; }
      });
      if (!hostW) {
        try {
          var study = Application.sharedInstance().studyController(config.getWindow());
          hostW = study && study.view;
        } catch (error) { hostW = null; }
      }
      return hostW;
    }

    function renderPages(candidates, currentPageNo, docMd5, windowBounds) {
      var pr = precise.update(candidates, currentPageNo, docMd5);
      status.page = currentPageNo;
      if (pr.current) {
        status.totalBlocks = pr.current.total;
        status.translatedBlocks = pr.current.translated;
        status.clippedBlocks = 0;
      }
      status.pending = pr.pending;
      // 成功重试后清掉残留的错误提示，避免面板长期挂着旧失败。
      status.lastError = pr.error || "";
      status.lastErrorCode = pr.errorCode || "";
      var hostW = hostWindowOf(candidates);
      var region = MNITOverlayRegion.compute(candidates, windowBounds, hostW, hostW);
      var busy = pr.pending > 0;
      var button = peek();
      button.place(hostW, region, pr.translated > 0 || busy || pr.status === "pending" ||
        Boolean(pr.current && pr.current.total > 0));
      if (typeof button.setBusy === "function") button.setBusy(busy);
      return true;
    }

    return {
      currentDoc: currentDoc,
      scan: scan,
      renderPages: renderPages,
    };
  }

  return { create: create };
});
