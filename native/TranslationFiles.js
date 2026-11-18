(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTranslationFiles = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var ADDON_ID = "top.museday.imtrans";
  var CACHE_FILE = "translations.json";

  // 插件包目录参与认证指纹计算，缓存只能写到文档目录下的隐藏插件目录。
  function cacheRoot(config) {
    if (config && config.cacheDirectory) return String(config.cacheDirectory);
    var base;
    try {
      var app = Application.sharedInstance();
      base = app && app.documentPath ? String(app.documentPath) : "";
    } catch (error) {
      base = "";
    }
    if (!base) return "";
    return base + "/.plugin/" + ADDON_ID;
  }

  function legacyCachePath(config) {
    if (config && config.legacyCachePath) return String(config.legacyCachePath);
    var mainPath = config && config.mainPath ? String(config.mainPath) : "";
    return mainPath ? mainPath + "/cache/" + CACHE_FILE : "";
  }

  function readFile(path) {
    if (!path) return "";
    var raw;
    try {
      raw = NSString.stringWithContentsOfFileEncoding(path, 4);
    } catch (error) {
      raw = "";
    }
    if (!raw) {
      try {
        raw = NSString.stringWithContentsOfFile(path);
      } catch (error) {
        raw = "";
      }
    }
    return raw ? String(raw) : "";
  }

  return {
    ADDON_ID: ADDON_ID,
    CACHE_FILE: CACHE_FILE,
    cacheRoot: cacheRoot,
    legacyCachePath: legacyCachePath,
    readFile: readFile,
  };
});
