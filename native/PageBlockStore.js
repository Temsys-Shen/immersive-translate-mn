(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageBlockStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function documentState(window) {
    try {
      var study = Application.sharedInstance().studyController(window);
      var dc = study && study.readerController ? study.readerController.currentDocumentController : null;
      if (dc && dc.docMd5) return { docMd5: String(dc.docMd5), pageNo: Number(dc.currPageNo) || 0 };
    } catch (error) { /* Document can change while the panel polls. */ }
    return null;
  }

  function create(onChange) {
    var pages = {};
    var order = [];

    function set(payload) {
      var docMd5 = String(payload && payload.docMd5 || "");
      var pageNo = Number(payload && payload.pageNo);
      if (!docMd5 || !isFinite(pageNo) || pageNo < 1) return;
      var key = docMd5 + ":" + pageNo;
      var normalized = payload.status === "ready" && Array.isArray(payload.blocks) ? payload.blocks : [];
      var serialized = JSON.stringify([payload.status, normalized]);
      var digest = MNITTranslationKeys.hash(serialized) + ":" + serialized.length;
      if (pages[key] && pages[key].digest === digest) return;
      pages[key] = {
        digest: digest,
        status: payload.status === "ready" ? "ready" : "unavailable",
        blocks: normalized,
        version: (pages[key] ? pages[key].version : 0) + 1,
      };
      order = order.filter(function (item) { return item !== key; });
      order.push(key);
      while (order.length > 24) delete pages[order.shift()];
      if (onChange) onChange();
    }

    return {
      get: function (docMd5, pageNo) { return pages[String(docMd5) + ":" + pageNo] || null; },
      set: set,
      document: documentState,
    };
  }

  return { create: create, document: documentState };
});
