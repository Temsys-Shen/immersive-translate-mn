(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITFontFiles = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 字体在磁盘上的位置与读写：路径判定集中在此处，下载器只管状态与顺序。
  //
  // 插件包目录参与认证指纹计算，写入任何文件都会让插件失去认证。字体只能写到
  // 文档目录下的隐藏插件目录，与翻译缓存、页图缓存、日志同一个根。
  function trimSlash(path) {
    return String(path || "").replace(/\/+$/, "");
  }

  // 路径是否落在某个目录之内。
  function inside(parent, path) {
    var base = trimSlash(parent);
    var target = String(path || "");
    if (!base || !target) return false;
    return target === base || target.indexOf(base + "/") === 0;
  }

  // 字体目录。取不到缓存根目录、或解析结果落在插件包内时返回空串。
  function dirOf(config) {
    var root;
    try {
      root = MNITTranslationFiles.cacheRoot(config);
    } catch (error) {
      root = "";
    }
    if (!root) return "";
    var dir = String(root) + "/fonts";
    if (config && config.mainPath && inside(config.mainPath, dir)) return "";
    return dir;
  }

  function pathOf(config, file) {
    var dir = dirOf(config);
    return dir ? dir + "/" + String(file || "") : "";
  }

  function ensureDir(path) {
    if (!path) return;
    try {
      NSFileManager.defaultManager().createDirectoryAtPathWithIntermediateDirectoriesAttributes(path, true, null);
    } catch (error) { /* 目录已存在或无需创建 */ }
  }

  function read(path) {
    if (!path) return null;
    try {
      return NSData.dataWithContentsOfFile(path);
    } catch (error) {
      return null;
    }
  }

  function byteLength(data) {
    if (!data || typeof MNITHttpTransport === "undefined") return 0;
    try {
      return MNITHttpTransport.byteLength(data);
    } catch (error) {
      return 0;
    }
  }

  // 桥接没有提供删除文件的方法，写入空数据即可：大小低于下限，下次按未缓存处理。
  function truncate(path) {
    if (!path) return;
    try {
      var empty = NSData.data();
      if (empty) empty.writeToFileAtomically(path, true);
    } catch (error) { /* 文件不存在时无需处理 */ }
  }

  return {
    inside: inside,
    dirOf: dirOf,
    pathOf: pathOf,
    ensureDir: ensureDir,
    read: read,
    byteLength: byteLength,
    truncate: truncate,
  };
});
