(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITDeviceCommands = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 设备翻译的命令分发：页面取任务、回执、上报系统支持情况。
  // 返回 null 表示不是本模块的命令，由调用方继续分发。
  var NAMES = ["deviceTake", "deviceDone", "deviceFail", "deviceSupport"];
  // 宿主没有设备翻译入口，或系统版本不够：重试不会改变结果，出现一次就固定下来。
  var FATAL = ["unavailable", "unsupported_os"];

  function fatal(items) {
    return (items || []).some(function (item) {
      var code = item && item.error ? String(item.error) : "";
      return FATAL.indexOf(code) >= 0;
    });
  }

  // 固定为不可用，并把选中的服务回落到 Bing：面板不停在一个点不动的选项上。
  function markUnavailable(addon) {
    addon.deviceSupport = { status: "done", supported: false, reportedAt: Date.now() };
    if (!addon.settings || addon.settings.provider !== "device") return;
    addon.settings.provider = "bing";
    if (typeof MNITSettings !== "undefined") MNITSettings.save(addon.settings);
    if (addon.overlay) addon.overlay.setSettings(addon.settings);
  }

  function latched(addon) {
    return Boolean(addon.deviceSupport && addon.deviceSupport.supported === false);
  }

  function handle(addon, name, payload) {
    if (NAMES.indexOf(name) < 0) return null;
    var data = payload || {};
    if (name === "deviceSupport") {
      // 已经判定不可用就不再接受「支持」的上报，避免刷新页面后选项重新亮起。
      if (data.supported === true && !latched(addon)) {
        addon.deviceSupport = { status: "done", supported: true, reportedAt: Date.now() };
        return { ok: true };
      }
      if (data.supported !== true) markUnavailable(addon);
      return { ok: true };
    }
    var queue = addon.deviceQueue;
    if (!queue) return { error: { code: "NO_QUEUE", message: "设备翻译队列未初始化" } };
    if (name === "deviceTake") {
      var taken = queue.take(data.owner);
      if (!taken) return {};
      return taken;
    }
    var id = data.id;
    if (!id) return { error: { code: "BAD_JOB", message: "缺少任务标识" } };
    if (name === "deviceDone") {
      var settled = queue.done(String(id), data.owner, data.items);
      if (fatal(data.items)) markUnavailable(addon);
      return { ok: settled };
    }
    queue.fail(String(id), data.owner, data.message);
    return { ok: true };
  }

  return { handle: handle, NAMES: NAMES, fatal: fatal };
});
