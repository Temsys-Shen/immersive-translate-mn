(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITComposeQueue = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 渲染任务队列：原生侧只负责截取页面与生成块数据，
  // 耗时的 WASM 编译与栅格化交给面板网页执行，避免阻塞主程序。
  //
  // 宿主环境没有 setTimeout，超时靠惰性清扫：每次取任务时检查创建时间。
  var STALE_MS = 90000;
  var DEFAULT_TIMEOUT_MS = 240000;

  function create(config) {
    var nextId = 1;
    var jobs = [];
    var lastPollAt = 0;

    function log(tag, payload) {
      try { console.log("[ComposeQueue]", tag, payload); } catch (error) { /* ignore */ }
    }

    function drop(index, message) {
      var entry = jobs[index];
      jobs.splice(index, 1);
      log("expire", { id: entry.id, message: message, pending: jobs.length });
      entry.reject(new Error(message));
    }

    // 清扫超时任务。取任务与提交任务时都会调用。
    function sweep() {
      var now = Date.now();
      for (var index = jobs.length - 1; index >= 0; index -= 1) {
        var entry = jobs[index];
        if (now - entry.createdAt > (entry.timeoutMs || DEFAULT_TIMEOUT_MS)) {
          drop(index, "页面渲染超时，请确认插件面板处于打开状态");
        }
      }
    }

    function pendingCount() {
      sweep();
      return jobs.length;
    }

    function lastPolledAt() {
      return lastPollAt;
    }

    function silentFor() {
      return lastPollAt ? Date.now() - lastPollAt : Infinity;
    }

    function submit(job, options) {
      sweep();
      var timeoutMs = (options && options.timeoutMs) || DEFAULT_TIMEOUT_MS;
      return new Promise(function (resolve, reject) {
        var entry = {
          id: "job" + nextId,
          job: job,
          resolve: resolve,
          reject: reject,
          takenAt: 0,
          createdAt: Date.now(),
          timeoutMs: timeoutMs,
        };
        nextId += 1;
        jobs.push(entry);
        log("submit", {
          id: entry.id,
          blocks: job && job.blocks ? job.blocks.length : 0,
          pending: jobs.length,
        });
        if (config && config.notify) config.notify();
      });
    }

    // 取最早的任务。被取走的任务在 STALE_MS 之后重新可被取。
    function take() {
      sweep();
      var now = Date.now();
      lastPollAt = now;
      for (var index = 0; index < jobs.length; index += 1) {
        var entry = jobs[index];
        if (entry.takenAt && now - entry.takenAt < STALE_MS) continue;
        entry.takenAt = now;
        log("take", { id: entry.id, pending: jobs.length });
        return { id: entry.id, job: entry.job };
      }
      return null;
    }

    function settle(id, error, base64) {
      for (var index = 0; index < jobs.length; index += 1) {
        if (jobs[index].id !== id) continue;
        var entry = jobs[index];
        jobs.splice(index, 1);
        log(error ? "fail" : "done", { id: id, pending: jobs.length, error: error || "" });
        if (error) entry.reject(new Error(String(error)));
        else entry.resolve(String(base64 || ""));
        return true;
      }
      log("settle.missing", { id: id, pending: jobs.length });
      return false;
    }

    function done(id, base64) {
      return settle(id, "", base64);
    }

    function fail(id, message) {
      return settle(id, message || "页面渲染失败", "");
    }

    return {
      submit: submit,
      take: take,
      done: done,
      fail: fail,
      pendingCount: pendingCount,
      lastPolledAt: lastPolledAt,
      silentFor: silentFor,
    };
  }

  return { create: create };
});
