(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITProviderRegistry = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var providers = {};
  var routes = {};

  function registerProvider(definition) {
    if (!definition || !definition.id || typeof definition.translate !== "function") {
      throw new Error("provider 定义不完整");
    }
    var limits = definition.limits || {};
    var capabilities = definition.capabilities || {};
    providers[definition.id] = {
      id: String(definition.id),
      label: definition.label ? String(definition.label) : String(definition.id),
      capabilities: {
        batch: Boolean(capabilities.batch),
        nativeGlossary: Boolean(capabilities.nativeGlossary),
        context: Boolean(capabilities.context),
      },
      limits: {
        maxBatch: Math.max(1, Number(limits.maxBatch) || 1),
        maxChars: Math.max(1, Number(limits.maxChars) || 4000),
      },
      translate: definition.translate,
    };
    return providers[definition.id];
  }

  function registerRoute(id, providerIds) {
    if (!id || !Array.isArray(providerIds) || !providerIds.length) {
      throw new Error("route 定义不完整");
    }
    routes[id] = providerIds.map(String);
  }

  function isProvider(id) {
    return Boolean(id && (providers[id] || routes[id]));
  }

  function resolve(id) {
    if (routes[id]) {
      return routes[id].map(function (providerId) {
        return providers[providerId];
      }).filter(Boolean);
    }
    return providers[id] ? [providers[id]] : [];
  }

  function listProviders() {
    return Object.keys(providers).map(function (id) {
      return providers[id];
    });
  }

  function translate(texts, id, options) {
    if (!texts.length) return Promise.resolve([]);
    var chain = resolve(id);
    if (!chain.length) chain = resolve("auto");
    if (!chain.length) return Promise.reject(new Error("没有可用的翻译服务"));
    var cursor = 0;

    function next(lastError) {
      if (cursor >= chain.length) {
        return Promise.reject(lastError || new Error("没有可用的翻译服务"));
      }
      var provider = chain[cursor++];
      return Promise.resolve()
        .then(function () { return provider.translate(texts, options); })
        .catch(function (error) { return next(error); });
    }

    return next(null);
  }

  return {
    registerProvider: registerProvider,
    registerRoute: registerRoute,
    isProvider: isProvider,
    resolve: resolve,
    listProviders: listProviders,
    translate: translate,
  };
});
