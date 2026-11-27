(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageImageCache = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function ensureDir(path) {
    try {
      NSFileManager.defaultManager().createDirectoryAtPathWithIntermediateDirectoriesAttributes(path, true, null);
    } catch (error) { /* 目录已存在或无需创建 */ }
  }

  function create(config) {
    var root = MNITTranslationFiles.cacheRoot(config) + "/pages";
    ensureDir(root);

    function pngPathOf(key) {
      return root + "/" + key + ".png";
    }

    function docPrefix(docMd5) {
      return String(docMd5 || "doc") + "_";
    }

    function pagePrefix(docMd5, pageNo) {
      return docPrefix(docMd5) + String(pageNo) + "_";
    }

    function key(docMd5, pageNo, hash) {
      return pagePrefix(docMd5, pageNo) + String(hash || "0");
    }

    // 区域译文必须保留透明背景：空白压成白色会盖住相邻译文。
    function writePng(name, image) {
      if (!image || typeof image.pngData !== "function") return false;
      try {
        ensureDir(root);
        var data = image.pngData();
        if (!data) return false;
        data.writeToFileAtomically(pngPathOf(name), true);
        return true;
      } catch (error) {
        return false;
      }
    }

    function readFile(file) {
      if (!NSFileManager.defaultManager().fileExistsAtPath(file)) return null;
      var data = NSData.dataWithContentsOfFile(file);
      if (!data) return null;
      return UIImage.imageWithData(data) || null;
    }

    function readPng(name) {
      try {
        return readFile(pngPathOf(name));
      } catch (error) {
        return null;
      }
    }

    function files() {
      try {
        return NSFileManager.defaultManager().contentsOfDirectoryAtPath(root) || [];
      } catch (error) {
        return [];
      }
    }

    // JSB 没有导出 removeItemAtPath:，删除改用空数据覆写；read 会把它当作未命中。
    function blank(file) {
      try {
        var empty = NSData.data();
        return Boolean(empty && empty.writeToFileAtomically(file, true));
      } catch (error) {
        return false;
      }
    }

    function clearMatching(prefix) {
      var count = 0;
      files().forEach(function (name) {
        var text = String(name || "");
        if (prefix && text.indexOf(prefix) !== 0) return;
        if (blank(root + "/" + text)) count += 1;
      });
      return count;
    }

    function clearPage(docMd5, pageNo) {
      if (!docMd5) return 0;
      return clearMatching(pagePrefix(docMd5, pageNo));
    }

    function clearDocument(docMd5) {
      if (!docMd5) return 0;
      return clearMatching(docPrefix(docMd5));
    }

    function clear() {
      var count = clearMatching("");
      ensureDir(root);
      return count;
    }

    return {
      root: root, pngPathOf: pngPathOf, key: key,
      writePng: writePng, readPng: readPng,
      clearPage: clearPage, clearDocument: clearDocument, clear: clear,
    };
  }

  return { create: create };
});
