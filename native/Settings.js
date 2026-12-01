(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSettings = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var KEY = "top.museday.imtrans.settings";
  var MODES = ["fast", "precise"];
  var VISION_APIS = ["openai", "openai-responses", "anthropic", "gemini", "system-one"];
  // 精准模式的精度档：仅公式把纯文本交给系统翻译，全部交给视觉模型。
  var PRECISION_SCOPES = ["formula", "all"];
  var DEFAULTS = {
    enabled: false,
    provider: "bing",
    fontScale: 0.8,
    panelMode: "workspace",
    peekAnchor: 4,
    mode: "fast",
    visionApi: "openai",
    visionBaseUrl: "",
    visionApiKey: "",
    visionModel: "",
    imageMaxEdge: 1600,
    precisionScope: "formula",
    reasoningPolicy: "auto",
    sourceLang: "en",
    targetLang: "zh-Hans",
    // 选区翻译的两个选项：使用模型与精准渲染。选项从浮层底栏移到面板，
    // 状态仍保存在设置里，浮层只读取。
    selectionModel: true,
    selectionPrecise: false,
    // 选区译文面板是否显示累计用量，默认关闭。
    selectionShowTokens: false,
    // 常显按钮的选区翻译开关：开启后选中即自动翻译。
    selectionActive: false,
  };

  function knownProvider(value) {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    var providers = scope.MNITProviders;
    if (providers && typeof providers.isProvider === "function") return providers.isProvider(value);
    return ["device", "bing", "google"].indexOf(value) >= 0;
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
    settings.provider = knownProvider(source.provider) ? source.provider : DEFAULTS.provider;
    // 旧版本记录的是最小字号比例，读取时按同值迁移到字号上限比例。
    var scale = Number(source.fontScale !== undefined ? source.fontScale : source.minScale);
    settings.fontScale = isFinite(scale) ? Math.max(0.3, Math.min(1, scale)) : DEFAULTS.fontScale;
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
    settings.precisionScope = pickEnum(source.precisionScope, PRECISION_SCOPES, DEFAULTS.precisionScope);
    settings.reasoningPolicy = pickEnum(source.reasoningPolicy, ["auto", "off", "low"], "auto");
    settings.selectionModel = source.selectionModel === undefined ? DEFAULTS.selectionModel : Boolean(source.selectionModel);
    settings.selectionPrecise = Boolean(source.selectionPrecise);
    settings.selectionShowTokens = Boolean(source.selectionShowTokens);
    settings.selectionActive = Boolean(source.selectionActive);
    // 语言代码统一归一为 BCP47；旧版本保存的 zh、zh-TW 等写法在这里迁移。
    var languages = typeof globalThis !== "undefined" ? globalThis.MNITLanguages : null;
    if (languages) {
      settings.sourceLang = languages.source(source.sourceLang, DEFAULTS.sourceLang);
      settings.targetLang = languages.target(source.targetLang, DEFAULTS.targetLang);
    } else {
      settings.sourceLang = text(source.sourceLang, 20).trim() || DEFAULTS.sourceLang;
      settings.targetLang = text(source.targetLang, 20).trim() || DEFAULTS.targetLang;
    }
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
    PRECISION_SCOPES: PRECISION_SCOPES,
    normalize: normalize,
    load: load,
    save: save,
  };
});