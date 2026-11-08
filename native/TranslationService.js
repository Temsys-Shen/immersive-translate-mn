(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTranslationService = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var MAX_ENTRIES = 3000;
  var MAX_BATCH = 20;
  var MAX_CHARS = 4000;
  var ADDON_ID = "top.museday.imtrans";
  var CACHE_FILE = "translations.json";

  function hash(text) {
    var blocks = typeof globalThis !== "undefined" ? globalThis.MNITTextBlocks : null;
    return blocks ? blocks.hash(text) : String(text).length;
  }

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

  function create(config) {
    var root = cacheRoot(config);
    var cachePath = root ? root + "/" + CACHE_FILE : "";
    var previousPath = legacyCachePath(config);
    var store = {};
    var order = [];
    var pages = {};
    var saveTimer = null;
    var dirty = false;
    var queue = Promise.resolve();
    var cancelVersion = {};
    var cacheGeneration = 0;

    function keyOf(docMd5, pageNo, text) {
      return docMd5 + "|" + pageNo + "|" + hash(text);
    }

    function parse(raw) {
      if (!raw) return;
      try {
        var parsed = JSON.parse(String(raw));
        if (!parsed || !parsed.entries) return;
        store = parsed.entries;
        order = Object.keys(store);
        pages = parsed.pages || {};
      } catch (error) {
        store = {};
        order = [];
        pages = {};
      }
    }

    function load() {
      var raw = readFile(cachePath);
      if (raw) {
        parse(raw);
        return;
      }
      // 旧版本把缓存写在插件包内，这里只读取一次，随后写入新位置。
      if (!previousPath || previousPath === cachePath) return;
      var legacy = readFile(previousPath);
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
        var payload = JSON.stringify({ version: 1, entries: store, pages: pages });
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
      }
    }

    function chunk(items) {
      var chunks = [];
      var current = [];
      var characters = 0;
      items.forEach(function (item) {
        if (current.length >= MAX_BATCH || (current.length && characters + item.text.length > MAX_CHARS)) {
          chunks.push(current);
          current = [];
          characters = 0;
        }
        current.push(item);
        characters += item.text.length;
      });
      if (current.length) chunks.push(current);
      return chunks;
    }

    function get(docMd5, pageNo, text) {
      return store[keyOf(docMd5, pageNo, text)] || "";
    }

    function translateBlocks(blocks, context) {
      var provider = context.provider;
      var docMd5 = context.docMd5;
      var pageNo = context.pageNo;
      var token = docMd5 + "|" + pageNo;
      var version = cancelVersion[token] || 0;
      var generation = cacheGeneration;
      var pending = [];
      var seen = {};
      blocks.forEach(function (block) {
        var key = keyOf(docMd5, pageNo, block.text);
        if (store[key]) return;
        if (seen[key]) {
          seen[key].ids.push(block.id);
          return;
        }
        seen[key] = { key: key, text: block.text, ids: [block.id] };
        pending.push(seen[key]);
      });
      if (!pending.length) return Promise.resolve({ map: {}, error: "" });
      var map = {};
      var firstError = "";

      function run() {
        var live = pending.filter(function (item) { return !store[item.key]; });
        var batches = chunk(live);
        var chain = Promise.resolve();
        batches.forEach(function (batch) {
          chain = chain.then(function () {
            if ((cancelVersion[token] || 0) !== version) return;
            return MNITProviders.translate(batch.map(function (item) { return item.text; }), provider)
              .then(function (values) {
                if (generation !== cacheGeneration) return;
                batch.forEach(function (item, index) {
                  var value = values[index];
                  if (!value) return;
                  store[item.key] = value;
                  order.push(item.key);
                  pages[docMd5 + "|" + pageNo] = true;
                  item.ids.forEach(function (id) { map[id] = value; });
                });
              })
              .catch(function (error) {
                if (!firstError) firstError = error && error.message ? error.message : String(error);
              });
          });
        });
        return chain.then(function () {
          trim();
          if (Object.keys(map).length) scheduleSave();
          return { map: map, error: firstError };
        });
      }

      var job = queue.then(run, run);
      queue = job.catch(function () {});
      return job;
    }

    function cancelPage(docMd5, pageNo) {
      var token = docMd5 + "|" + pageNo;
      cancelVersion[token] = (cancelVersion[token] || 0) + 1;
    }

    function clear() {
      cacheGeneration++;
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

    function cachePages() {
      return Object.keys(pages).length;
    }

    load();
    return {
      get: get,
      translateBlocks: translateBlocks,
      clear: clear,
      cancelPage: cancelPage,
      cachePages: cachePages,
      save: save,
    };
  }

  return { create: create, MAX_BATCH: MAX_BATCH, MAX_CHARS: MAX_CHARS };
});
