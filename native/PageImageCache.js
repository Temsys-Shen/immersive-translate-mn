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

    // 合成页图按 JPEG 存盘：整页 PNG 编码在主线程上要花数百毫秒，
    // JPEG 编码快一个量级、体积约为三分之一，读取端两种格式都能解析。
    function pathOf(key) {
      return root + "/" + key + ".jpg";
    }

    function pngPathOf(key) {
      return root + "/" + key + ".png";
    }

    function legacyPathOf(key) {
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

    function write(name, image) {
      if (!image) return false;
      try {
        ensureDir(root);
        var data = image.jpegData ? image.jpegData(0.92) : null;
        if (!data && image.pngData) data = image.pngData();
        if (!data) return false;
        data.writeToFileAtomically(pathOf(name), true);
        return true;
      } catch (error) {
        return false;
      }
    }

    // 精准译文必须保留透明背景；转成 JPEG 会把空白区域压成白色，
    // 相邻区域交叠时会盖住另一段译文。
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

    function read(name) {
      try {
        return readFile(pathOf(name)) || readFile(legacyPathOf(name));
      } catch (error) {
        return null;
      }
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
      root: root, pathOf: pathOf, pngPathOf: pngPathOf, key: key,
      write: write, writePng: writePng, read: read, readPng: readPng,
      clearPage: clearPage, clearDocument: clearDocument, clear: clear,
    };
  }

  return { create: create };
});
