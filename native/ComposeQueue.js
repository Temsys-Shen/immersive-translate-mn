(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITComposeQueue = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function create(config) {
    config = config || {};
    var jobs = [], nextId = 1, lastPollAt = 0, warm = false;
    function remove(entry, message) {
      jobs = jobs.filter(function (job) { return job !== entry; });
      entry.reject(new Error(message));
    }
    function sweep() {
      var now = Date.now();
      jobs.slice().forEach(function (entry) {
        var orphaned = !entry.owner && now > entry.deadline && !jobs.some(function (job) { return Boolean(job.owner); });
        if (orphaned || (entry.owner && (now > entry.deadline || now - entry.heartbeat > 6000))) {
          remove(entry, "区域渲染超时，可重试失败区域");
          if (config.onTimeout) config.onTimeout(entry.owner);
        }
      });
    }
    // 原生定时器独立于网页轮询运行，网页失去响应后仍可终止任务。
    var watchdog = typeof NSTimer !== "undefined"
      ? NSTimer.scheduledTimerWithTimeInterval(1, true, sweep) : null;
    function submit(job, options) {
      sweep();
      return new Promise(function (resolve, reject) {
        jobs.push({ id: "job" + nextId++, job: job, resolve: resolve, reject: reject,
          generation: options && options.generation, owner: "", heartbeat: 0,
          deadline: Date.now() + ((options && options.timeoutMs) || 30000) });
        if (config.notify) config.notify();
      });
    }
    function take(owner) {
      sweep();
      lastPollAt = Date.now();
      // 只允许一个编译任务运行，不重复发放已经认领的任务。
      if (jobs.some(function (entry) { return Boolean(entry.owner); })) return null;
      var entry = jobs[0];
      if (!entry) return null;
      entry.owner = String(owner || "legacy");
      entry.heartbeat = Date.now();
      entry.deadline = Date.now() + (warm ? 15000 : 30000);
      return { id: entry.id, owner: entry.owner, deadline: entry.deadline, job: entry.job };
    }
    function heartbeat(id, owner) {
      var entry = jobs.find(function (item) { return item.id === id && item.owner === owner; });
      if (!entry) return false;
      entry.heartbeat = Date.now();
      return true;
    }
    function settle(id, error, base64, owner) {
      var entry = jobs.find(function (item) { return item.id === id; });
      if (!entry || !entry.owner || entry.owner !== String(owner || "legacy")) return false;
      jobs = jobs.filter(function (item) { return item !== entry; });
      if (error) entry.reject(new Error(String(error)));
      else { warm = true; entry.resolve(base64 && base64.skipped === true && entry.job.region ? { skipped: true, reason: String(base64.reason || "该区域保留原文") } : String(base64 || "")); }
      return true;
    }
    function cancel(generation) {
      jobs.slice().forEach(function (entry) {
        if (generation !== undefined && entry.generation !== generation) return;
        remove(entry, "渲染任务已取消");
        if (entry.owner && config.onTimeout) config.onTimeout(entry.owner);
      });
    }
    return {
      submit: submit, take: take, heartbeat: heartbeat, sweep: sweep, cancel: cancel,
      done: function (id, base64, owner) { return settle(id, "", base64, owner); },
      fail: function (id, message, owner) { return settle(id, message || "区域渲染失败", "", owner); },
      pendingCount: function () { sweep(); return jobs.length; },
      lastPolledAt: function () { return lastPollAt; },
      silentFor: function () { return lastPollAt ? Date.now() - lastPollAt : Infinity; },
      dispose: function () { cancel(); if (watchdog) watchdog.invalidate(); },
    };
  }
  return { create: create };
});
