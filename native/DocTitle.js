(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITDocTitle = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 文档标题的读取：标题能提示文本所属领域，帮助模型选择恰当的术语。
  // 读取失败时返回空串，提示词按无标题处理。

  var cache = {};
  var LIMIT = 16;

  function read(docController) {
    if (!docController) return "";
    var md5;
    try {
      md5 = String(docController.docMd5 || "");
    } catch (error) {
      md5 = "";
    }
    if (!md5) return "";
    if (Object.prototype.hasOwnProperty.call(cache, md5)) return cache[md5];
    var title;
    try {
      var database = Database.sharedInstance();
      var doc = database ? database.getDocumentById(md5) : null;
      title = doc ? String(doc.docTitle || "").trim() : "";
    } catch (error) {
      title = "";
    }
    if (title) {
      var keys = Object.keys(cache);
      if (keys.length >= LIMIT) delete cache[keys[0]];
      cache[md5] = title;
    }
    return title;
  }

  function clear() {
    cache = {};
  }

  return { read: read, clear: clear, LIMIT: LIMIT };
});
