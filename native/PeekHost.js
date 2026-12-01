(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPeekHost = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 常显浮动按钮的落位。
  //
  // 按钮与全文翻译解耦：全文翻译关闭时按钮仍然存在，此时点击切换选区翻译。
  // 落位只依赖当前文档与可见页面，引擎不参与按钮的显隐。

  function currentDoc(getWindow) {
    var study = Application.sharedInstance().studyController(getWindow());
    return study && study.readerController ? study.readerController.currentDocumentController : null;
  }

  // 可见页面：取未隐藏且能换算出窗口矩形的页面。
  // 单页换算失败只跳过该页，不影响其余页面与按钮。
  function visiblePages(dc) {
    var pages = [];
    if (!dc || !dc.view) return pages;
    MNITPageFinder.listPages(dc.view).forEach(function (item) {
      if (!item.view || item.view.hidden) return;
      var rect = MNITOverlayBounds.windowRect(item.view);
      if (!rect) return;
      pages.push({ pageNo: item.pageNo, view: item.view, rect: rect });
    });
    return pages;
  }

  // 宿主窗口：页面的窗口，逐级向上找到带 window 的祖先。
  function hostWindowOf(pages) {
    var hostW = null;
    pages.forEach(function (page) {
      if (hostW || !page.view) return;
      hostW = MNITOverlayBounds.windowOf(page.view);
    });
    return hostW;
  }

  // 摆放按钮。文档或页面不可用时隐藏按钮，返回失败原因，便于联调定位。
  function attempt(peek, getWindow) {
    var dc = currentDoc(getWindow);
    if (!dc || !dc.document) return { ok: false, reason: "no-document" };
    var pages = visiblePages(dc);
    if (!pages.length) return { ok: false, reason: "no-visible-page" };
    var bounds = MNITPageFinder.viewport(pages);
    if (!bounds) return { ok: false, reason: "no-viewport", pages: pages.length };
    var hostW = hostWindowOf(pages);
    if (!hostW) return { ok: false, reason: "no-window", pages: pages.length };
    var region = MNITOverlayRegion.compute(pages, bounds, hostW, hostW);
    if (!region) return { ok: false, reason: "no-region", pages: pages.length };
    // 停靠与拖动都以窗口为边界：窗口缩放后按新尺寸重新取点，按钮不会跑偏。
    // 文档区只用来取避让条带，不参与停靠点计算。
    peek.place(hostW, {
      x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
      blocks: region.blocks || [],
    }, true);
    return { ok: true, reason: "placed", region: region };
  }

  function place(peek, getWindow) {
    var result = attempt(peek, getWindow);
    if (!result.ok) peek.hide();
    return result;
  }

  return { place: place, attempt: attempt, currentDoc: currentDoc, visiblePages: visiblePages };
});
