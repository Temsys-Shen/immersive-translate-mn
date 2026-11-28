(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTranslationKeys = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 流水线版本参与缓存键，译文随目标语言变化后旧键不再命中。
  var PIPELINE_VERSION = "plain-translation-3";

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

  // variant 承载随服务变化的条件，例如目标语言；缺省时为空串，键形保持不变。
  function keyFor(docMd5, glossaryHash, text, variant) {
    return [PIPELINE_VERSION, docMd5, glossaryHash, String(variant || ""), contentKey(text)].join("|");
  }

  function legacyKeyFor(docMd5, pageNo, text) {
    return [docMd5, pageNo, hash(text)].join("|");
  }

  function messageOf(error) {
    return error && error.message ? error.message : String(error);
  }

  // 错误码供面板区分处理：设备翻译超时改为就地给出重试入口，不显示错误文案。
  function codeOf(error) {
    return error && error.code ? String(error.code) : "";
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
    codeOf: codeOf,
    providerLimits: providerLimits,
  };
});
