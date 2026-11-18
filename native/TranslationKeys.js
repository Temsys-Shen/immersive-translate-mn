(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTranslationKeys = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 流水线版本参与缓存键，术语集模型上线后旧键不再命中。
  var PIPELINE_VERSION = "plain-translation-2";

  function hash(text) {
    var value = 2166136261;
    var source = String(text || "");
    for (var index = 0; index < source.length; index++) {
      value ^= source.charCodeAt(index);
      value = Math.imul(value, 16777619);
    }
    return (value >>> 0).toString(16);
  }

  function contentKey(text) {
    var value = String(text || "").replace(/\s+/g, " ").trim();
    return [
      hash(value),
      value.length,
      hash(value.slice(0, 32)),
      hash(value.slice(-32)),
    ].join("-");
  }

  function keyFor(docMd5, glossaryHash, text) {
    return [PIPELINE_VERSION, docMd5, glossaryHash, contentKey(text)].join("|");
  }

  function legacyKeyFor(docMd5, pageNo, text) {
    return [docMd5, pageNo, hash(text)].join("|");
  }

  function messageOf(error) {
    return error && error.message ? error.message : String(error);
  }

  function providerLimits(provider, defaults) {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    var service = scope.MNITProviders;
    if (!service || typeof service.listProviders !== "function") return defaults;
    var list = service.listProviders();
    for (var index = 0; index < list.length; index++) {
      if (list[index].id === provider) return list[index].limits || defaults;
    }
    return defaults;
  }

  return {
    PIPELINE_VERSION: PIPELINE_VERSION,
    hash: hash,
    contentKey: contentKey,
    keyFor: keyFor,
    legacyKeyFor: legacyKeyFor,
    messageOf: messageOf,
    providerLimits: providerLimits,
  };
});
