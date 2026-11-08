(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSettings = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var KEY = "top.museday.imtrans.settings";
  var DEFAULTS = {
    enabled: false,
    provider: "auto",
    minScale: 0.55,
    panelMode: "workspace",
  };

  function normalize(value) {
    var source = value || {};
    var settings = {};
    Object.keys(DEFAULTS).forEach(function (key) { settings[key] = DEFAULTS[key]; });
    settings.enabled = Boolean(source.enabled);
    settings.provider = ["auto", "bing", "google"].indexOf(source.provider) >= 0 ? source.provider : "auto";
    var scale = Number(source.minScale);
    settings.minScale = isFinite(scale) ? Math.max(0.5, Math.min(0.8, scale)) : DEFAULTS.minScale;
    settings.panelMode = source.panelMode === "mini" ? "mini" : "workspace";
    return settings;
  }

  function load() {
    var raw;
    try {
      raw = NSUserDefaults.standardUserDefaults().stringForKey(KEY);
    } catch (error) {
      raw = null;
    }
    if (!raw) return normalize(null);
    try {
      return normalize(JSON.parse(raw));
    } catch (error) {
      return normalize(null);
    }
  }

  function save(settings) {
    try {
      NSUserDefaults.standardUserDefaults().setObjectForKey(JSON.stringify(normalize(settings)), KEY);
    } catch (error) {
      // Persisting is best effort; the in-memory value stays authoritative.
    }
  }

  return { KEY: KEY, DEFAULTS: DEFAULTS, normalize: normalize, load: load, save: save };
});
