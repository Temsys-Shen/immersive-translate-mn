(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITFontCommands = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 补字字体的命令分发：面板询问进度，就绪后由宿主把字体字节交给面板。
  // 返回 null 表示不是本模块的命令，由调用方继续分发。
  var NAMES = ["fontState", "fontLoaded", "fontReject"];
  var MEDIA_KEY = "cjk-font";
  var MEDIA_TYPE = "font/ttf";

  // 面板只认 /media/<键>：大文件不走 JSON，也不做 base64 往返。
  // 面板自己记住放过的键，轮询时重复调用不会重复搬运。
  function publish(addon) {
    var store = addon.fontStore;
    var data = store ? store.data() : null;
    if (!data) return false;
    var sent = false;
    [addon.panelBridge, addon.composeHost].forEach(function (panel) {
      if (!panel || typeof panel.putMedia !== "function") return;
      try {
        if (panel.putMedia(MEDIA_KEY, data, MEDIA_TYPE)) sent = true;
      } catch (error) { /* 面板已销毁时跳过 */ }
    });
    return sent;
  }

  function handle(addon, name, payload) {
    if (NAMES.indexOf(name) < 0) return null;
    var store = addon.fontStore;
    if (!store) return { status: "failed", bytes: 0, error: "字体缓存未初始化" };
    if (name === "fontLoaded") {
      // 每个面板各自装载字体：正式面板与隐藏宿主是两个网页，字体数组不共享。
      // 某个面板第一次装载字体后，它渲染的区域图才带补字字形，旧图要重做。
      store.markLoaded();
      var owner = String((payload && payload.owner) || "panel");
      addon.fontOwners = addon.fontOwners || {};
      if (addon.fontOwners[owner]) return { ok: true };
      addon.fontOwners[owner] = true;
      // 缺字体时写下的区域图按旧缓存键存在，改键之后自然不再命中。
      if (addon.overlay) addon.overlay.invalidate();
      return { ok: true };
    }
    if (name === "fontReject") {
      store.reject(payload && payload.reason);
      return store.status();
    }
    store.start();
    var state = store.status();
    // 每轮都把字节重新放回媒体缓存：宿主可能换过面板实例。
    if (state.status === "ready") state.media = publish(addon);
    return state;
  }

  return { handle: handle, NAMES: NAMES, MEDIA_KEY: MEDIA_KEY, publish: publish };
});
