(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITFontStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 补字字体的下载与缓存：按目标语言准备字体，字体落在插件包之外的数据目录。
  // 路径判定与文件读写在 MNITFontFiles 中，这里只管状态与下载顺序。
  //
  // 下载串行执行：三款字体各占十几兆，同时下载会拖慢整个面板的请求。
  var RETRY_MS = 10 * 60 * 1000;
  var MEDIA_TYPE = "font/ttf";

  function catalog() {
    return typeof MNITFontCatalog !== "undefined" ? MNITFontCatalog : null;
  }

  function files() {
    return MNITFontFiles;
  }

  function log(event, detail) {
    if (typeof MNITTrace === "undefined") return;
    try { MNITTrace.write("font", event, detail); } catch (error) { /* 埋点失败不影响下载 */ }
  }

  function create(config) {
    var slots = {};
    var wanted = [];
    // 最近一次请求的语言：重试与清理都按同一批语言重新计算。
    var lastLanguages = [];
    var queue = [];
    var running = false;
    // 字体集合每变化一次加一：区域图的缓存键据此区分「有没有补字字形」。
    var generation = 0;
    // 每个面板各自装载字体：正式面板与隐藏宿主是两个网页，字体数组不共享。
    var owners = {};

    function slotFor(entry) {
      var slot = slots[entry.id];
      if (slot) return slot;
      slot = { entry: entry, status: "idle", bytes: 0, error: "", retryAt: 0, loaded: false, data: null };
      slots[entry.id] = slot;
      return slot;
    }

    // 面板可能先回报装载结果再询问状态：按标识从字体表补一条槽位。
    function slotById(id) {
      var key = String(id || "");
      if (slots[key]) return slots[key];
      var table = catalog();
      var entry = table ? table.byId(key) : null;
      return entry ? slotFor(entry) : null;
    }

    function fail(slot, reason) {
      slot.status = "failed";
      slot.bytes = 0;
      slot.error = String(reason || "字体下载失败");
      slot.retryAt = Date.now() + RETRY_MS;
      log("failed", { id: slot.entry.id, error: slot.error });
    }

    // 缓存已存在且大小合格：直接进入可用状态，不再联网。
    function inspect(slot) {
      if (slot.data) return true;
      var path = files().pathOf(config, slot.entry.file);
      if (!path) return false;
      var data = files().read(path);
      var size = files().byteLength(data);
      if (size < slot.entry.minBytes) return false;
      slot.data = data;
      slot.status = "ready";
      slot.bytes = size;
      slot.error = "";
      slot.retryAt = 0;
      return true;
    }

    function pump() {
      if (running) return;
      while (queue.length) {
        var slot = slots[queue.shift()];
        if (!slot || slot.status === "ready" || slot.status === "failed") continue;
        running = true;
        download(slot, 0);
        return;
      }
    }

    function next(slot, index) {
      slot.error = slot.error || "字体下载失败";
      log("retry", { id: slot.entry.id, error: slot.error });
      download(slot, index + 1);
    }

    function download(slot, index) {
      var sources = slot.entry.sources || [];
      if (index >= sources.length) {
        fail(slot, slot.error);
        running = false;
        pump();
        return;
      }
      var path = files().pathOf(config, slot.entry.file);
      if (!path) {
        fail(slot, "字体目录不可用");
        running = false;
        pump();
        return;
      }
      MNITHttpTransport.download(sources[index], path, { timeout: 120 }).then(function (result) {
        if (result && !result.error && Number(result.bytes) >= slot.entry.minBytes && inspect(slot)) {
          log("ready", { id: slot.entry.id, bytes: slot.bytes });
          running = false;
          pump();
          return;
        }
        slot.error = (result && result.error) || "字体文件不完整";
        next(slot, index);
      }, function (error) {
        // 请求本身抛出异常时同样换下一个源：单个源的故障不该让字体整体不可用。
        slot.error = String((error && error.message) || error || "字体下载失败");
        next(slot, index);
      });
    }

    function enqueue(slot) {
      if (queue.indexOf(slot.entry.id) >= 0) return;
      queue.push(slot.entry.id);
    }

    // 幂等：面板轮询会反复调用，只有第一次真正发起下载。
    function ensure(languages) {
      var table = catalog();
      var entries = table ? table.forLanguages(languages || []) : [];
      var dir = files().dirOf(config);
      lastLanguages = (languages || []).slice();
      wanted = entries.map(function (entry) { return entry.id; });
      entries.forEach(function (entry) {
        var slot = slotFor(entry);
        if (slot.status === "ready") return;
        if (!dir) {
          if (slot.status !== "failed") fail(slot, "字体目录不可用");
          return;
        }
        if (slot.status === "pending") return;
        // 失败之后仍先看磁盘：文件可能已经写完整，状态只是上一轮判断错了。
        if (inspect(slot)) {
          log("cached", { id: entry.id, bytes: slot.bytes });
          return;
        }
        if (slot.status === "failed" && Date.now() < slot.retryAt) return;
        files().ensureDir(dir);
        slot.status = "pending";
        slot.error = "";
        enqueue(slot);
      });
      pump();
      return entries;
    }

    function state() {
      var entries = wanted.map(function (id) { return slots[id]; }).filter(Boolean).map(function (slot) {
        return {
          id: slot.entry.id,
          family: slot.entry.family,
          label: slot.entry.label,
          file: slot.entry.file,
          status: slot.status,
          bytes: slot.bytes,
          error: slot.error,
        };
      });
      return { generation: generation, entries: entries };
    }

    // 已经读过一次就留在内存里：每次询问状态都读十几兆文件太重。
    function data(id) {
      var slot = slotById(id);
      if (!slot) return null;
      if (!slot.data && slot.status !== "failed") inspect(slot);
      return slot.data;
    }

    // 面板真正装载字体之后才为真：文件下载完不等于已经在用。
    function markLoaded(id, owner) {
      var slot = slotById(id);
      if (!slot) return false;
      slot.loaded = true;
      generation++;
      var key = String(owner || "panel");
      var set = owners[key] || (owners[key] = {});
      if (set[slot.entry.id]) return false;
      set[slot.entry.id] = true;
      return true;
    }

    function loadedIds() {
      return Object.keys(slots).filter(function (id) { return slots[id].loaded; }).sort();
    }

    function signature() {
      var ids = loadedIds();
      return "fonts:" + (ids.length ? ids.join("+") : "none");
    }

    // 面板发现下载到的内容不是字体：清掉文件，隔一段时间再试。
    function reject(id, reason) {
      var slot = slotById(id);
      if (!slot) return null;
      slot.data = null;
      slot.loaded = false;
      slot.status = "failed";
      slot.bytes = 0;
      slot.error = String(reason || "字体内容无效");
      slot.retryAt = Date.now() + RETRY_MS;
      files().truncate(files().pathOf(config, slot.entry.file));
      log("rejected", { id: slot.entry.id, error: slot.error });
      return state();
    }

    // 界面上的重试入口：清掉重试计时，立即重新开始。
    function retry() {
      wanted.forEach(function (id) {
        var slot = slots[id];
        if (!slot || slot.status !== "failed") return;
        slot.status = "idle";
        slot.retryAt = 0;
      });
      return ensure(lastLanguages);
    }

    function clear() {
      var table = catalog();
      var list = table ? table.FONTS : [];
      list.forEach(function (entry) {
        files().truncate(files().pathOf(config, entry.file));
        delete slots[entry.id];
      });
      wanted = [];
      lastLanguages = [];
      queue = [];
      running = false;
      generation++;
      owners = {};
    }

    return {
      ensure: ensure,
      state: state,
      data: data,
      markLoaded: markLoaded,
      loadedIds: loadedIds,
      signature: signature,
      reject: reject,
      retry: retry,
      clear: clear,
      generation: function () { return generation; },
      pathOf: function (id) {
        var slot = slots[String(id || "")];
        return slot ? files().pathOf(config, slot.entry.file) : "";
      },
      mediaType: function () { return MEDIA_TYPE; },
    };
  }

  // 当前场景的字体缓存：区域图的缓存键据此区分「有没有补字字形」。
  var active = null;

  function use(store) {
    active = store || null;
  }

  function signature() {
    return active ? active.signature() : "fonts:none";
  }

  function loadedIds() {
    return active ? active.loadedIds() : [];
  }

  return {
    create: create,
    use: use,
    signature: signature,
    loadedIds: loadedIds,
    MEDIA_TYPE: MEDIA_TYPE,
    RETRY_MS: RETRY_MS,
  };
});
