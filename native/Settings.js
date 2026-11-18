(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSettings = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var KEY = "top.museday.imtrans.settings";
  var MODES = ["fast", "precise"];
  var VISION_APIS = ["openai", "openai-responses", "anthropic", "gemini", "system-one"];
  var PRECISION_LEVELS = ["standard", "corrected", "accurate"];
  var DEFAULTS = {
    enabled: false,
    provider: "auto",
    minScale: 0.55,
    panelMode: "workspace",
    peekAnchor: 4,
    mode: "fast",
    visionApi: "openai",
    visionBaseUrl: "",
    visionApiKey: "",
    visionModel: "",
    imageMaxEdge: 1600,
    precisionLevel: "standard",
    sourceLang: "auto",
    targetLang: "zh",
  };

  function knownProvider(value) {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    var providers = scope.MNITProviders;
    if (providers && typeof providers.isProvider === "function") return providers.isProvider(value);
    return ["auto", "bing", "google"].indexOf(value) >= 0;
  }

  function pickEnum(value, allowed, fallback) {
    return allowed.indexOf(value) >= 0 ? value : fallback;
  }

  function text(value, limit) {
    var result = value === undefined || value === null ? "" : String(value);
    if (result.length > limit) result = result.slice(0, limit);
    return result;
  }

  function normalize(value) {
    var source = value || {};
    var settings = {};
    Object.keys(DEFAULTS).forEach(function (key) { settings[key] = DEFAULTS[key]; });
    settings.enabled = Boolean(source.enabled);
    settings.provider = knownProvider(source.provider) ? source.provider : "auto";
    var scale = Number(source.minScale);
    settings.minScale = isFinite(scale) ? Math.max(0.5, Math.min(0.8, scale)) : DEFAULTS.minScale;
    settings.panelMode = source.panelMode === "mini" ? "mini" : "workspace";
    var anchor = Math.round(Number(source.peekAnchor));
    settings.peekAnchor = isFinite(anchor) && anchor >= 0 && anchor <= 7 ? anchor : DEFAULTS.peekAnchor;
    settings.mode = pickEnum(source.mode, MODES, DEFAULTS.mode);
    settings.visionApi = pickEnum(source.visionApi, VISION_APIS, DEFAULTS.visionApi);
    settings.visionBaseUrl = text(source.visionBaseUrl, 400).trim();
    settings.visionApiKey = text(source.visionApiKey, 4000).trim();
    settings.visionModel = text(source.visionModel, 200).trim();
    var edge = Math.round(Number(source.imageMaxEdge));
    settings.imageMaxEdge = isFinite(edge) ? Math.max(800, Math.min(3000, edge)) : DEFAULTS.imageMaxEdge;
    settings.precisionLevel = pickEnum(source.precisionLevel, PRECISION_LEVELS, DEFAULTS.precisionLevel);
    settings.sourceLang = text(source.sourceLang, 20).trim() || DEFAULTS.sourceLang;
    settings.targetLang = text(source.targetLang, 20).trim() || DEFAULTS.targetLang;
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

  return {
    KEY: KEY,
    DEFAULTS: DEFAULTS,
    MODES: MODES,
    VISION_APIS: VISION_APIS,
    PRECISION_LEVELS: PRECISION_LEVELS,
    normalize: normalize,
    load: load,
    save: save,
  };
});
