(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPreciseScheduler = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function create() {
    var waiting = [], active = 0, vision = 0, sequence = 0;
    function pump() {
      waiting.sort(function (a, b) { return a.priority - b.priority || a.sequence - b.sequence; });
      while (active < 2) {
        var index = waiting.findIndex(function (job) { return !job.vision || vision < 1; });
        if (index < 0) return;
        var entry = waiting.splice(index, 1)[0];
        if (entry.valid && !entry.valid()) { entry.reject(new Error("任务已取消")); continue; }
        active += 1;
        if (entry.vision) vision += 1;
        (function (job) {
          Promise.resolve().then(job.run).then(job.resolve, job.reject).then(function () {
            // 不可中止的原生网络请求必须实际结束后才归还并发额度。
            active -= 1;
            if (job.vision) vision -= 1;
            pump();
          });
        })(entry);
      }
    }
    return {
      submit: function (run, options) {
        return new Promise(function (resolve, reject) {
          waiting.push({ run: run, resolve: resolve, reject: reject, priority: options.priority || 0,
            vision: Boolean(options.vision), valid: options.valid, sequence: sequence++ });
          pump();
        });
      },
      prune: function () {
        waiting = waiting.filter(function (job) {
          if (!job.valid || job.valid()) return true;
          job.reject(new Error("任务已取消"));
          return false;
        });
      },
      idle: function () { return active === 0 && waiting.length === 0; },
    };
  }
  return { create: create };
});
