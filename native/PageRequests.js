(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageRequests = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var RETRY_DELAY = 15000;

  function create(config) {
    var pending = {};
    var tokens = {};
    var failedAt = {};
    var prefetched = {};
    var prefetchKey = "";

    function cancelPage(key) {
      if (!key) return;
      var parts = String(key).split(":");
      var pageNo = Number(parts.pop());
      var docMd5 = parts.join(":");
      if (docMd5 && isFinite(pageNo)) config.service.cancelPage(docMd5, pageNo);
    }

    function request(dc, pageNo, blocks) {
      blocks = blocks || [];
      if (!blocks.length) return true;
      var docMd5 = String(dc.docMd5);
      var key = docMd5 + ":" + pageNo;
      var missing = blocks.filter(function (block) {
        return !config.service.get(docMd5, pageNo, block.text);
      });
      if (!missing.length) {
        delete pending[key];
        return true;
      }
      if (pending[key]) return false;
      if (failedAt[key] && Date.now() - failedAt[key] < RETRY_DELAY) return false;
      pending[key] = true;
      var token = (tokens[key] || 0) + 1;
      tokens[key] = token;
      config.service.translateBlocks(missing, {
        docMd5: docMd5,
        pageNo: pageNo,
        provider: config.getSettings().provider,
      }).then(function (result) {
        if (tokens[key] !== token) return;
        delete pending[key];
        if (result.error) {
          failedAt[key] = Date.now();
          config.onError(result.error, key);
        } else {
          delete failedAt[key];
          config.onError("", key);
        }
      }).catch(function (error) {
        if (tokens[key] !== token) return;
        delete pending[key];
        failedAt[key] = Date.now();
        config.onError(error && error.message ? error.message : String(error), key);
      });
      return true;
    }

    function prefetch(dc, nextPage) {
      if (!nextPage || nextPage > Number(dc.document.pageCount)) return;
      var docMd5 = String(dc.docMd5);
      var key = docMd5 + ":" + nextPage;
      if (prefetched[key]) return;
      prefetched[key] = true;
      prefetchKey = key;
      var list;
      try {
        list = config.loadBlocks(dc, nextPage);
      } catch (error) {
        return;
      }
      if (!list) return;
      var missing = list.filter(function (block) {
        return !config.service.get(docMd5, nextPage, block.text);
      });
      if (!missing.length) return;
      config.service.translateBlocks(missing, {
        docMd5: docMd5,
        pageNo: nextPage,
        provider: config.getSettings().provider,
      }).then(function () {
        if (prefetchKey === key) prefetchKey = "";
      }).catch(function () {
        if (prefetchKey === key) prefetchKey = "";
        prefetched[key] = false;
      });
    }

    function cancelPrefetch() {
      if (!prefetchKey) return;
      cancelPage(prefetchKey);
      prefetched[prefetchKey] = false;
      prefetchKey = "";
    }

    function reset() {
      pending = {};
      tokens = {};
      failedAt = {};
      prefetched = {};
      prefetchKey = "";
    }

    return {
      request: request,
      prefetch: prefetch,
      cancelPage: cancelPage,
      cancelPrefetch: cancelPrefetch,
      reset: reset,
    };
  }

  return { create: create };
});
