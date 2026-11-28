(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTranslationBlocks = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function scope() {
    return typeof globalThis !== "undefined" ? globalThis : this;
  }

  function protection() {
    return scope().MNITTextProtection || null;
  }

  // 保护文本：只替换术语，数学内容按普通文本翻译。
  function protectText(text, glossaryEntries) {
    var shield = protection();
    if (!shield || typeof shield.protectGlossary !== "function") {
      return { text: text, tokens: [], skipped: false };
    }
    var glossaryOnly = shield.protectGlossary(text, glossaryEntries || []);
    return {
      text: glossaryOnly.text,
      tokens: glossaryOnly.tokens,
      skipped: glossaryOnly.skipped,
    };
  }

  // 还原译文：占位符必须恰好出现一次，缺失或重复都视为失败。
  function restore(item, value) {
    var shield = protection();
    if (!item.tokens.length) return { ok: true, text: value };
    if (!shield || typeof shield.restoreDetailed !== "function") {
      return { ok: true, text: value };
    }
    return shield.restoreDetailed(value, item.tokens);
  }

  function create(config) {
    var cache = config.cache;
    var map = config.map;
    var docMd5 = config.docMd5;
    var pageNo = config.pageNo;
    var provider = config.provider;
    var options = config.options || {};

    function remember(item, value) {
      cache.remember(item.key, value);
      cache.markPage(docMd5 + "|" + pageNo, item.key);
      item.ids.forEach(function (id) { map[id] = value; });
    }

    // 术语占位符丢失时按原文重新请求一次。
    function retryUnprotected(items) {
      var chain = Promise.resolve();
      items.forEach(function (item) {
        chain = chain.then(function () {
          var source = item.originalText;
          return scope().MNITProviders.translate([source], provider, options).then(function (values) {
            var value = values && values[0];
            if (!value) throw new Error("翻译服务返回了空结果");
            remember(item, value);
          });
        });
      });
      return chain;
    }

    function commit(item, value) {
      var restored = restore(item, value);
      if (!restored.ok) return false;
      remember(item, restored.text);
      return true;
    }

    function apply(result) {
      var restoreFailures = [];
      result.results.forEach(function (entry) {
        if (commit(entry.item, entry.value)) return;
        restoreFailures.push(entry.item);
      });
      if (!restoreFailures.length) return Promise.resolve();
      return retryUnprotected(restoreFailures);
    }

    return {
      commit: commit,
      apply: apply,
    };
  }

  return {
    create: create,
    protectText: protectText,
    restore: restore,
  };
});
