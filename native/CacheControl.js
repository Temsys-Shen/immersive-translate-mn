(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITCacheControl = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 读取当前文档与页码；清除缓存只需要这两个宿主标识。
  function current(addon) {
    var docMd5 = "";
    var pageNo = 0;
    try {
      var study = Application.sharedInstance().studyController(addon.window);
      var document = study && study.readerController
        ? study.readerController.currentDocumentController
        : null;
      if (document && document.docMd5) docMd5 = String(document.docMd5);
      var value = document ? Number(document.currPageNo) : 0;
      if (isFinite(value) && value >= 1) pageNo = value;
    } catch (error) {
      docMd5 = "";
      pageNo = 0;
    }
    return { docMd5: docMd5, pageNo: pageNo };
  }

  function hud(addon, message) {
    try {
      Application.sharedInstance().showHUD(message, addon.window, 2);
    } catch (error) { /* HUD 失败不影响清理 */ }
  }

  // scope = "page" | "document"；同时清文本缓存与精准翻译页图缓存。
  function clear(addon, scope) {
    var target = current(addon);
    if (scope === "all") {
      if (addon.preciseService) addon.preciseService.clear("all");
      if (addon.service) addon.service.clear();
      MNITPageImageCache.create({ mainPath: addon.mainPath }).clear();
      // 运行时下载的字体一并清理，下次使用按语言重新下载。
      if (addon.fontStore) addon.fontStore.clear();
      if (addon.overlay) addon.overlay.invalidate();
      return { scope: "all", docMd5: "", pageNo: 0 };
    }
    if (!target.docMd5) {
      hud(addon, "当前没有打开的文档");
      return { scope: "none", docMd5: "", pageNo: 0 };
    }
    var documentScope = scope === "document";
    if (!documentScope && target.pageNo < 1) {
      hud(addon, "当前没有打开的文档");
      return { scope: "none", docMd5: target.docMd5, pageNo: 0 };
    }
    if (addon.preciseService) addon.preciseService.clear(documentScope ? "document" : "page", target.docMd5, target.pageNo);
    if (addon.service) {
      try {
        if (documentScope) addon.service.clearDocument(target.docMd5);
        else addon.service.clearPage(target.docMd5, target.pageNo);
      } catch (error) { /* 文本缓存失败不阻断页图清理 */ }
    }
    try {
      var images = MNITPageImageCache.create({ mainPath: addon.mainPath });
      if (documentScope) images.clearDocument(target.docMd5);
      else images.clearPage(target.docMd5, target.pageNo);
    } catch (error) { /* 页图缓存可能尚未建立 */ }
    if (addon.overlay) addon.overlay.invalidate();
    hud(addon, documentScope ? "已清除整个文档缓存" : "已清除当前页缓存，长按清除整个文档缓存");
    return {
      scope: documentScope ? "document" : "page",
      docMd5: target.docMd5,
      pageNo: target.pageNo,
    };
  }

  return { current: current, clear: clear };
});
