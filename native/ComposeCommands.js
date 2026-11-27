(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITComposeCommands = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 渲染队列的命令处理：网页侧取任务、回传结果。
  // 返回 null 表示不是本模块的命令，由调用方继续分发。

  function logPathOf() {
    try {
      var base = Application.sharedInstance().documentPath;
      if (base) return String(base) + "/.plugin/top.museday.imtrans/typst.log";
    } catch (error) { /* 取不到文档路径时放弃写日志 */ }
    return "";
  }

  function appendLog(config, message) {
    var path = logPathOf();
    if (!path) return;
    try {
      var previous = "";
      try { previous = String(NSString.stringWithContentsOfFileEncoding(path, 4) || ""); } catch (error) { previous = ""; }
      var line = new Date().toISOString() + " [web] " + String(message).slice(0, 400) + "\n";
      var data = NSData.dataWithStringEncoding(String(previous.slice(-64000) + line), 4);
      if (data) data.writeToFileAtomically(path, true);
    } catch (error) { /* 日志失败不影响渲染 */ }
  }

  function handle(addon, name, payload) {
    if (name === "composeRole") return { renderOnly: false };
    if (name !== "composeHeartbeat" && name !== "composeTake" && name !== "composeDone" && name !== "composeFail" && name !== "composeLog") {
      return null;
    }
    if (!addon.composeQueue) {
      return { error: { code: "NO_QUEUE", message: "渲染队列未初始化" } };
    }
    if (name === "composeLog") {
      var note = String((payload && payload.message) || "");
      appendLog(addon, note);
      // 页面脚本就绪之后才收起隐藏宿主，避免视图在加载完成前销毁。
      if (note.indexOf("runner.start") === 0 && addon.composeHost) {
        addon.composeHost.hide();
      }
      return { ok: true };
    }
    if (name === "composeHeartbeat") return { ok: addon.composeQueue.heartbeat(payload.id, payload.owner) };
    if (name === "composeTake") {
      if (payload && payload.worker === false && !payload.renderOnly) {
        if (addon.composeHost) addon.composeHost.ensure();
        return {};
      }
      var taken = addon.composeQueue.take(payload && payload.owner);
      return taken || {};
    }
    var id = payload && payload.id;
    if (!id) {
      return { error: { code: "BAD_JOB", message: "缺少任务标识" } };
    }
    if (name === "composeDone") {
      return { ok: addon.composeQueue.done(String(id), payload && payload.skipped ? { skipped: true, reason: String(payload.reason || "该区域保留原文") } : payload && payload.base64, payload && payload.owner) };
    }
    addon.composeQueue.fail(String(id), payload && payload.message, payload && payload.owner);
    return { ok: true };
  }

  // 装配渲染队列与隐藏宿主。提交任务时若面板长时间未轮询，拉起隐藏宿主。
  function setup(addon, dispatch) {
    // 面板每秒刷新一次即可：区域渲染任务整页几十个，逐次重排面板会拖慢主线程。
    var notifyTimer = null;
    function notifyPanel() {
      if (notifyTimer) return;
      notifyTimer = NSTimer.scheduledTimerWithTimeInterval(1, false, function () {
        notifyTimer = null;
        if (addon.panelBridge) addon.panelBridge.refresh();
      });
    }
    var queue = MNITComposeQueue.create({
      onTimeout: function () { if (addon.composeHost) addon.composeHost.teardown(); },
      notify: notifyPanel,
    });
    var host = MNITComposeHost.create({
      getWindow: function () { return addon.window; },
      onMessage: function (name, payload) { return dispatch(name, payload); },
      log: function (message) { appendLog(addon, "host " + message); },
    });
    var submit = queue.submit;
    queue.submit = function (job, options) {
      if (queue.silentFor() > 3000) {
        try { host.ensure(); } catch (error) { appendLog(addon, "宿主唤起失败：" + String(error && error.message)); }
      }
      return submit(job, options);
    };
    addon.composeQueue = queue;
    addon.composeHost = host;
    return queue;
  }

  return { handle: handle, setup: setup };
});
