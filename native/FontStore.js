(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITFontStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 中文补字字体：随包分发的思源宋体只收常用简体字，繁体与生僻字缺字形，
  // Typst 渲染出来是一排方框。这里在运行时把全字库下载到文档目录缓存，
  // 插件包目录参与认证指纹计算，不能往里写文件。
  var FILE = "NotoSerifSC-Regular.ttf";
  // 完整字库约 15 MB，低于该值视为下载中断。
  var MIN_BYTES = 8 * 1024 * 1024;
  // 两个下载源都失败后隔一段时间再试，避免网络恢复后要重开面板。
  var RETRY_MS = 10 * 60 * 1000;
  // 先走 Google Fonts 的国内镜像，再退到 jsDelivr。
  var SOURCES = [
    "https://fonts.gstatic.cn/s/notoserifsc/v36/H4cyBXePl9DZ0Xe7gG9cyOj7uK2-n-D2rd4FY7SCqyWv847hdQ2B.ttf",
    "https://cdn.jsdelivr.net/npm/@expo-google-fonts/noto-serif-sc@0.4.4/400Regular/NotoSerifSC_400Regular.ttf",
  ];

  function dirOf(config) {
    return MNITTranslationFiles.cacheRoot(config) + "/fonts";
  }

  function pathOf(config) {
    return dirOf(config) + "/" + FILE;
  }

  function ensureDir(path) {
    try {
      NSFileManager.defaultManager().createDirectoryAtPathWithIntermediateDirectoriesAttributes(path, true, null);
    } catch (error) { /* 目录已存在或无需创建 */ }
  }

  function readData(path) {
    try {
      return NSData.dataWithContentsOfFile(path);
    } catch (error) {
      return null;
    }
  }

  function log(event, detail) {
    if (typeof MNITTrace === "undefined") return;
    try { MNITTrace.write("font", event, detail); } catch (error) { /* 埋点失败不影响下载 */ }
  }

  function create(config) {
    var state = { status: "idle", bytes: 0, error: "" };
    var started = false;
    var cached = null;
    var retryAt = 0;
    // 面板真正把字体交给渲染层之后才为真：文件下载完不等于已经在用。
    var loaded = false;

    // 缓存已存在且大小合格：直接进入可用状态，不再联网。
    function inspect() {
      if (cached) return true;
      var data = readData(pathOf(config));
      var size = data && typeof MNITHttpTransport !== "undefined" ? MNITHttpTransport.byteLength(data) : 0;
      if (size < MIN_BYTES) return false;
      cached = data;
      state.status = "ready";
      state.bytes = size;
      state.error = "";
      return true;
    }

    function download(index) {
      if (index >= SOURCES.length) {
        state.status = "failed";
        state.error = state.error || "字体下载失败";
        retryAt = Date.now() + RETRY_MS;
        log("failed", { error: state.error });
        return;
      }
      MNITHttpTransport.download(SOURCES[index], pathOf(config), { timeout: 120 }).then(function (result) {
        if (result && !result.error && Number(result.bytes) >= MIN_BYTES && inspect()) {
          log("ready", { bytes: state.bytes });
          return;
        }
        state.error = (result && result.error) || "字体文件不完整";
        log("retry", { error: state.error });
        download(index + 1);
      });
    }

    // 幂等：面板轮询会反复调用，只有第一次真正发起下载。
    function start() {
      if (started && !(state.status === "failed" && Date.now() > retryAt)) return state;
      started = true;
      if (inspect()) {
        log("cached", { bytes: state.bytes });
        return state;
      }
      ensureDir(dirOf(config));
      state.status = "pending";
      download(0);
      return state;
    }

    // 已经读过一次就留在内存里：每次询问状态都读 15 MB 文件太重。
    // 判定无效之后不再读回同一个文件，等下一次 start 重新下载。
    function data() {
      if (!cached && state.status !== "failed") inspect();
      return cached;
    }

    function markLoaded() {
      loaded = true;
    }

    // 面板发现下载到的内容不是字体：清掉文件，隔一段时间再试。
    function reject(reason) {
      cached = null;
      state.status = "failed";
      state.bytes = 0;
      state.error = String(reason || "字体内容无效");
      retryAt = Date.now() + RETRY_MS;
      try {
        var empty = NSData.data();
        if (empty) empty.writeToFileAtomically(pathOf(config), true);
      } catch (error) { /* 清不掉时下次仍会重新下载 */ }
      log("rejected", { error: state.error });
    }

    function status() {
      return { status: state.status, bytes: state.bytes, error: state.error, loaded: loaded };
    }

    return {
      start: start, status: status, data: data, markLoaded: markLoaded, reject: reject,
      usable: function () { return loaded; },
      path: function () { return pathOf(config); },
    };
  }

  // 当前场景的字体缓存：区域图的缓存键据此区分「有没有补字字形」。
  var active = null;

  function use(store) {
    active = store || null;
  }

  // 只有面板真的把字体交给渲染层，新渲染才带补字字形。
  function usable() {
    return Boolean(active && active.usable());
  }

  return { create: create, use: use, usable: usable, pathOf: pathOf, dirOf: dirOf, MIN_BYTES: MIN_BYTES, SOURCES: SOURCES };
});
