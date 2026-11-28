(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITDeviceTranslate = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 设备翻译的任务队列：原生侧只排队与派发，HTTP 请求由面板网页发出。
  // /translate/device 是面板本地路由，JavaScriptCore 环境没有 fetch，也看不到这条路由。
  var TIMEOUT_MS = 20000;
  var HEARTBEAT_MS = 6000;

  function create(config) {
    var settings = config || {};
    var timeoutMs = Number(settings.timeoutMs) > 0 ? Number(settings.timeoutMs) : TIMEOUT_MS;
    var jobs = [];
    var nextId = 1;

    function timeoutError() {
      var error = new Error("设备翻译超时");
      // 超时多发生在系统下载语言包期间，面板据此改为给出重试入口而不是错误文案。
      error.code = "DEVICE_TIMEOUT";
      return error;
    }

    function remove(entry, error) {
      jobs = jobs.filter(function (job) { return job !== entry; });
      if (error) entry.reject(error);
    }

    // 原生定时器独立于网页轮询，页面失去响应后仍可终止任务。
    function sweep() {
      var now = Date.now();
      jobs.slice().forEach(function (entry) {
        var expired = now > entry.deadline;
        var silent = Boolean(entry.owner) && now - entry.heartbeat > HEARTBEAT_MS;
        if (expired || silent) remove(entry, timeoutError());
      });
    }

    var watchdog = typeof NSTimer !== "undefined"
      ? NSTimer.scheduledTimerWithTimeInterval(1, true, sweep) : null;

    function notify() {
      if (settings.notify) {
        try { settings.notify(); } catch (error) { /* 通知失败时页面按轮询取任务 */ }
      }
    }

    function submit(texts, target) {
      sweep();
      return new Promise(function (resolve, reject) {
        jobs.push({
          id: "d" + nextId++,
          texts: texts.map(String),
          target: String(target || ""),
          owner: "",
          heartbeat: 0,
          deadline: Date.now() + timeoutMs,
          resolve: resolve,
          reject: reject,
        });
        if (settings.ensureHost) {
          try { settings.ensureHost(); } catch (error) { /* 宿主唤起失败按超时处理 */ }
        }
        notify();
      });
    }

    function take(owner) {
      sweep();
      if (jobs.some(function (entry) { return Boolean(entry.owner); })) return null;
      var entry = jobs[0];
      if (!entry) return null;
      entry.owner = String(owner || "page");
      entry.heartbeat = Date.now();
      entry.deadline = Date.now() + timeoutMs;
      return {
        id: entry.id,
        owner: entry.owner,
        deadline: entry.deadline,
        texts: entry.texts.slice(),
        target: entry.target,
      };
    }

    function owns(entry, owner) {
      return entry.owner === String(owner || "page");
    }

    function heartbeat(id, owner) {
      var entry = jobs.find(function (item) { return item.id === id && owns(item, owner); });
      if (!entry) return false;
      entry.heartbeat = Date.now();
      return true;
    }

    function settle(id, owner, error, items) {
      var entry = jobs.find(function (item) { return item.id === id; });
      if (!entry || !entry.owner || !owns(entry, owner)) return false;
      jobs = jobs.filter(function (item) { return item !== entry; });
      if (error) entry.reject(new Error(String(error)));
      else entry.resolve({ items: items || [] });
      return true;
    }

    return {
      submit: submit,
      take: take,
      heartbeat: heartbeat,
      done: function (id, owner, items) { return settle(id, owner, "", items); },
      fail: function (id, owner, message) { return settle(id, owner, message || "设备翻译失败", []); },
      sweep: sweep,
      pendingCount: function () { sweep(); return jobs.length; },
      dispose: function () {
        if (watchdog) watchdog.invalidate();
        jobs.slice().forEach(function (entry) { remove(entry, new Error("设备翻译已取消")); });
      },
    };
  }

  // 模块级活动队列：Providers 通过 submit 取用，未装配时直接拒绝。
  var active = null;

  function use(queue) { active = queue || null; }

  function submit(texts, target) {
    if (!active) return Promise.reject(new Error("设备翻译不可用"));
    return active.submit(texts, target);
  }

  return {
    create: create,
    use: use,
    active: function () { return active; },
    submit: submit,
    TIMEOUT_MS: TIMEOUT_MS,
  };
});
