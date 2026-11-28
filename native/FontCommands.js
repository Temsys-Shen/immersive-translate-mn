(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITFontCommands = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 补字字体的命令分发：面板询问状态，就绪后由宿主把字体字节放进媒体缓存。
  // 返回 null 表示不是本模块的命令，由调用方继续分发。
  var NAMES = ["fontState", "fontLoaded", "fontReject", "fontRetry"];
  var MEDIA_PREFIX = "font-";

  function keyOf(id) {
    return MEDIA_PREFIX + String(id || "");
  }

  // 面板只认 /media/<键>：大文件不走 JSON，也不做 base64 往返。
  // 面板自己记住放过的键，轮询时重复调用不会重复搬运。
  function publish(addon, id) {
    var store = addon.fontStore;
    if (!store || typeof store.data !== "function") return false;
    var data = store.data(id);
    if (!data) return false;
    var type = typeof store.mediaType === "function" ? store.mediaType() : "font/ttf";
    var sent = false;
    [addon.panelBridge, addon.composeHost].forEach(function (panel) {
      if (!panel || typeof panel.putMedia !== "function") return;
      try {
        if (panel.putMedia(keyOf(id), data, type)) sent = true;
      } catch (error) { /* 面板已销毁时跳过 */ }
    });
    return sent;
  }

  // 只把当前目标语言需要的字体交给面板：一款字体十几兆，全部交出会占用两份内存。
  function handle(addon, name, payload) {
    if (NAMES.indexOf(name) < 0) return null;
    var store = addon.fontStore;
    if (!store) return { generation: 0, entries: [], error: "字体缓存未初始化" };
    if (name === "fontLoaded") {
      var id = String((payload && payload.id) || "");
      var owner = String((payload && payload.owner) || "panel");
      // 某个面板第一次装载字体后，它渲染的区域图才带补字字形，旧图要重做。
      if (store.markLoaded(id, owner) && addon.overlay) addon.overlay.invalidate();
      return { ok: true };
    }
    if (name === "fontReject") {
      var rejected = String((payload && payload.id) || "");
      // 面板已经把无效字节取走过一次，重新下载的字节必须能再放一次。
      [addon.panelBridge, addon.composeHost].forEach(function (panel) {
        if (panel && typeof panel.dropMedia === "function") panel.dropMedia(keyOf(rejected));
      });
      return store.reject(rejected, payload && payload.reason);
    }
    if (name === "fontRetry") store.retry();
    var settings = addon.settings || {};
    store.ensure([settings.targetLang]);
    var state = store.state();
    state.entries.forEach(function (entry) {
      if (entry.status !== "ready") return;
      // 每轮都把字节重新放回媒体缓存：宿主可能换过面板实例。
      entry.media = publish(addon, entry.id);
      entry.key = keyOf(entry.id);
    });
    return state;
  }

  return { handle: handle, NAMES: NAMES, keyOf: keyOf, publish: publish };
});
