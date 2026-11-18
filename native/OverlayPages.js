(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITOverlayPages = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var MAX_ACTIVE_PAGES = 3;

  function create(config) {
    var renderers = {};
    var rendererOrder = [];

    function rendererFor(pageNo) {
      var key = String(pageNo);
      if (renderers[key]) return renderers[key];
      var renderer = MNITRenderer.create({
        service: config.service,
        getSettings: config.getSettings,
        hud: config.hud,
      });
      renderers[key] = renderer;
      rendererOrder.push(key);
      while (rendererOrder.length > MAX_ACTIVE_PAGES) {
        var oldest = rendererOrder.shift();
        if (!renderers[oldest]) continue;
        renderers[oldest].detach();
        delete renderers[oldest];
      }
      return renderer;
    }

    function release(active) {
      Object.keys(renderers).forEach(function (key) {
        if (active[key]) return;
        renderers[key].detach();
        delete renderers[key];
        rendererOrder = rendererOrder.filter(function (item) { return item !== key; });
      });
    }

    function each(action, argument) {
      Object.keys(renderers).forEach(function (key) {
        var renderer = renderers[key];
        if (!renderer) return;
        try {
          if (argument === undefined) renderer[action]();
          else renderer[action](argument);
        } catch (error) {
          // 单个页面的异常不影响其他页面。
        }
      });
    }

    function clear() {
      each("detach");
      renderers = {};
      rendererOrder = [];
    }

    return {
      rendererFor: rendererFor,
      release: release,
      each: each,
      clear: clear,
    };
  }

  return { create: create, MAX_ACTIVE_PAGES: MAX_ACTIVE_PAGES };
});
