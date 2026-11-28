(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITComposeHost = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 渲染宿主：面板关闭时仍需要一个网页环境执行 WASM 渲染。
  //
  // 隐藏面板的视图默认不挂载，页面脚本不会执行。做法是先把面板显示出来，
  // 等页面脚本回报就绪之后再隐藏。立即隐藏会让视图在加载完成前销毁，
  // 表现为任务提交后一直无人认领。
  function create(config) {
    var host = null;
    var shown = false;

    function log(tag, payload) {
      try { console.log("[ComposeHost]", tag, payload); } catch (error) { /* ignore */ }
      if (config && config.log) {
        var text;
        try { text = tag + " " + JSON.stringify(payload); } catch (error) { text = tag + " " + String(payload); }
        config.log("host " + text);
      }
    }

    function alive() {
      return Boolean(host);
    }

    // 渲染宿主常驻，不主动隐藏：隐藏会销毁网页视图，轮询随之中断。
    function hide() {
      return undefined;
    }

    function ensure() {
      if (host) {
        return true;
      }
      var created;
      try {
        created = AddonWebPanel.panel();
      } catch (error) {
        log("panel.failed", { message: String((error && error.message) || error) });
        return false;
      }
      if (!created) {
        log("panel.empty", {});
        return false;
      }
      try {
        // 面板需要一直存在，隐藏会销毁网页视图并中断轮询。
        // 尺寸压到最小，减少对阅读界面的干扰。
        created.panelWidth = 60;
        created.maxContentHeight = 60;
        created.onMessage = function (name, payload) {
          if (name === "composeRole") return { renderOnly: true };
          return config.onMessage(name, payload);
        };
      } catch (error) {
        log("panel.setup-failed", { message: String((error && error.message) || error) });
      }
      var loaded = false;
      try {
        loaded = Boolean(created.loadPanel());
      } catch (error) {
        log("panel.load-failed", { message: String((error && error.message) || error) });
      }
      if (!loaded) {
        try { created.teardown(); } catch (error) { /* ignore */ }
        return false;
      }
      host = created;
      log("panel.ready", {});
      try {
        var study = Application.sharedInstance().studyController(config.getWindow());
        if (study && created.showFloatingInMode) {
          created.showFloatingInMode(study, "workspace");
          shown = true;
          log("panel.shown", {});
        }
      } catch (error) {
        log("panel.show-failed", { message: String((error && error.message) || error) });
      }
      try {
        created.post("composePing", {});
      } catch (error) {
        log("panel.post-failed", { message: String((error && error.message) || error) });
      }
      return true;
    }

    // 隐藏宿主同样可以接收推送，设备翻译的任务在面板关闭时走这条路径。
    function post(event, payload) {
      if (!host) return false;
      try {
        host.post(String(event), payload || {});
        return true;
      } catch (error) {
        return false;
      }
    }

    // 同一个面板实例对同一个键只放一次，轮询时不再重复搬运十几 MB。
    // 键可以有多条：不同目标语言的字体各占一条。
    function putMedia(key, data, type) {
      if (!host) return false;
      var name = String(key);
      if (host.mediaKeys && host.mediaKeys[name]) return true;
      try {
        host.putMedia(name, data, String(type || "application/octet-stream"));
        if (!host.mediaKeys) host.mediaKeys = {};
        host.mediaKeys[name] = true;
        return true;
      } catch (error) {
        return false;
      }
    }

    // 面板判定内容无效时忘掉这个键：重新下载到的字节才能再放一次。
    function dropMedia(key) {
      if (!host || !host.mediaKeys) return;
      delete host.mediaKeys[String(key)];
    }

    function teardown() {
      if (!host) return;
      try { host.teardown(); } catch (error) { /* ignore */ }
      host = null;
      shown = false;
    }

    return { ensure: ensure, alive: alive, hide: hide, post: post, putMedia: putMedia, dropMedia: dropMedia, teardown: teardown };
  }

  return { create: create };
});
