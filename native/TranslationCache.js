(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTranslationCache = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var MAX_ENTRIES = 3000;

  function create(config) {
    var storage = config.storage;
    var cachePath = String(config.cachePath || "");
    var root = String(config.root || "");
    var previousPath = String(config.previousPath || "");
    var store = {};
    var order = [];
    var pages = {};
    var saveTimer = null;
    var dirty = false;

    function normalizePages(input) {
      var out = {};
      Object.keys(input || {}).forEach(function (token) {
        var value = input[token];
        out[token] = Array.isArray(value) ? value.slice() : [];
      });
      return out;
    }

    function parse(raw) {
      if (!raw) return;
      try {
        var parsed = JSON.parse(String(raw));
        if (!parsed || !parsed.entries) return;
        store = parsed.entries;
        order = Object.keys(store);
        pages = normalizePages(parsed.pages);
      } catch (error) {
        store = {};
        order = [];
        pages = {};
      }
    }

    function load() {
      var raw = storage.readFile(cachePath);
      if (raw) {
        parse(raw);
        return;
      }
      // 旧版本把缓存写在插件包内，这里只读取一次，随后写入新位置。
      if (!previousPath || previousPath === cachePath) return;
      var legacy = storage.readFile(previousPath);
      if (!legacy) return;
      parse(legacy);
      if (Object.keys(store).length) scheduleSave();
    }

    function scheduleSave() {
      if (!cachePath) return;
      dirty = true;
      if (saveTimer) return;
      saveTimer = NSTimer.scheduledTimerWithTimeInterval(2, false, function () {
        saveTimer = null;
        save();
      });
    }

    function save() {
      if (!cachePath || !dirty) return;
      dirty = false;
      try {
        var manager = NSFileManager.defaultManager();
        if (!manager.fileExistsAtPath(root)) {
          var created = manager.createDirectoryAtPathWithIntermediateDirectoriesAttributes(root, true, null);
          if (created === false) {
            dirty = true;
            return;
          }
        }
        var payload = JSON.stringify({ version: 2, entries: store, pages: pages });
        var written = NSData.dataWithStringEncoding(payload, 4).writeToFileAtomically(cachePath, true);
        if (written === false) dirty = true;
      } catch (error) {
        // 缓存写入失败不能打断阅读，保留脏标记等待下次重试。
        dirty = true;
      }
    }

    function trim() {
      while (order.length > MAX_ENTRIES) {
        var oldest = order.shift();
        delete store[oldest];
        Object.keys(pages).forEach(function (token) { pages[token] = pages[token].filter(function (key) { return key !== oldest; }); if (!pages[token].length) delete pages[token]; });
      }
    }

    function remember(key, value) {
      store[key] = value;
      order = order.filter(function (entry) { return entry !== key; });
      order.push(key);
      trim();
    }

    function read(key) {
      var value = store[key];
      return value === undefined ? "" : value;
    }

    function raw(key) {
      return store[key];
    }

    function has(key) {
      return Boolean(store[key]);
    }

    function markPage(token, key) {
      var list = Array.isArray(pages[token]) ? pages[token] : [];
      if (key && list.indexOf(key) < 0) list.push(key);
      pages[token] = list;
    }

    // 移除单个键：排版失败的译文不进缓存，修正成功后重新写入。
    function forget(key) {
      if (!key) return false;
      if (store[key] === undefined) return false;
      delete store[key];
      order = order.filter(function (entry) { return entry !== key; });
      scheduleSave();
      return true;
    }

    function removeKeys(keys) {
      var removed = {};
      (keys || []).forEach(function (key) {
        delete store[key];
        removed[key] = true;
      });
      order = order.filter(function (key) { return !removed[key]; });
      return Object.keys(removed).length;
    }

    function persistClear() {
      if (saveTimer) {
        try { saveTimer.invalidate(); } catch (error) { /* ignore */ }
        saveTimer = null;
      }
      dirty = true;
      save();
    }

    function clearPage(docMd5, pageNo) {
      if (!docMd5) return 0;
      var token = String(docMd5) + "|" + String(pageNo);
      var prefix = token + "|";
      var keys = (pages[token] || []).slice();
      Object.keys(store).forEach(function (key) {
        if (key.indexOf(prefix) === 0) keys.push(key);
      });
      var count = removeKeys(keys);
      if (Object.prototype.hasOwnProperty.call(pages, token)) {
        delete pages[token];
        count += 1;
      }
      persistClear();
      return count;
    }

    function clearDocument(docMd5) {
      if (!docMd5) return 0;
      var id = String(docMd5);
      var tokenPrefix = id + "|";
      var keys = [];
      Object.keys(pages).forEach(function (token) {
        if (token.indexOf(tokenPrefix) !== 0) return;
        keys = keys.concat(pages[token] || []);
        delete pages[token];
      });
      Object.keys(store).forEach(function (key) {
        var parts = key.split("|");
        if (parts[0] === id || parts[1] === id) keys.push(key);
      });
      var count = removeKeys(keys);
      persistClear();
      return count;
    }

    function pageCount() {
      return Object.keys(pages).length;
    }

    function clear() {
      store = {};
      order = [];
      pages = {};
      if (saveTimer) {
        try {
          saveTimer.invalidate();
        } catch (error) {
          // 定时器已经失效时忽略。
        }
        saveTimer = null;
      }
      // 写入空缓存而不是删除文件，避免下次启动重新读取插件包内的旧缓存。
      dirty = true;
      save();
    }

    function dispose() {
      if (saveTimer) {
        try {
          saveTimer.invalidate();
        } catch (error) {
          // 定时器已经失效时忽略。
        }
        saveTimer = null;
      }
    }

    return {
      load: load,
      save: save,
      scheduleSave: scheduleSave,
      remember: remember,
      read: read,
      raw: raw,
      has: has,
      markPage: markPage,
      forget: forget,
      clearPage: clearPage,
      clearDocument: clearDocument,
      pageCount: pageCount,
      clear: clear,
      dispose: dispose,
    };
  }

  return { MAX_ENTRIES: MAX_ENTRIES, create: create };
});
