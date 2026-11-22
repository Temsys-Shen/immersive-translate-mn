(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTrace = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 翻译全流程埋点：native 侧用 console.log 记录各阶段耗时与关键输出，
  // 便于在 MarginNote 的日志里核对视觉识别、版面合成与最终落位。
  //
  // 开关：MNIT_TRACE=1 时启用；调试面板不需要该开关，开销只在埋点打开时产生。

  var KEY = "top.museday.imtrans.trace";

  var ENABLED = (function () {
    try {
      if (typeof NSProcessInfo !== "undefined") {
        var env = NSProcessInfo.processInfo().environment();
        if (env && env.objectForKey) {
          var value = env.objectForKey("MNIT_TRACE");
          if (value) return true;
        }
      }
    } catch (error) {
      // 环境变量不可读时按关闭处理。
    }
    // 用户偏好开关：defaults write top.museday.imtrans.trace 1 即可临时打开，
    // 改回 0 关闭，无需重新构建插件。
    try {
      if (typeof NSUserDefaults !== "undefined") {
        var flag = NSUserDefaults.standardUserDefaults().stringForKey(KEY);
        if (flag === "1" || flag === "true") return true;
      }
    } catch (error) {
      // 用户偏好不可读时按关闭处理。
    }
    return false;
  })();

  function stamp() {
    return Number(new Date()).toString();
  }

  // 统一格式：[MNIT][阶段] 事件 | 耗时=123ms | 关键字段
  function write(stage, event, detail) {
    var parts = ["[MNIT][" + stage + "]", event];
    if (detail && typeof detail === "object") {
      Object.keys(detail).forEach(function (key) {
        var value = detail[key];
        if (value === undefined || value === null) return;
        if (typeof value === "object") {
          try {
            value = JSON.stringify(value);
          } catch (error) {
            value = String(value);
          }
        }
        parts.push(key + "=" + String(value).slice(0, 200));
      });
    }
    var line = parts.join(" | ");
    buffer.push(line);
    while (buffer.length > MAX_LINES) buffer.shift();
    try {
      if (typeof console !== "undefined" && console && typeof console.log === "function") {
        console.log(line);
      }
    } catch (error) {
      // 日志输出失败不影响翻译流程。
    }
    return line;
  }

  // 日志同时落盘：部分宿主环境没有 console，或日志滚出控制台窗口，
  // 落盘文件供事后核对每个阶段的耗时与模型原始输出。
  var MAX_LINES = 4000;
  var buffer = [];

  function logPath() {
    try {
      var app = Application.sharedInstance();
      var base = app && app.documentPath ? String(app.documentPath) : "";
      if (!base) return "";
      return base + "/.plugin/top.museday.imtrans/trace.log";
    } catch (error) {
      return "";
    }
  }

  function flush() {
    if (!ENABLED || !buffer.length) return false;
    var path = logPath();
    if (!path) return false;
    var dir = path.slice(0, path.lastIndexOf("/"));
    try {
      if (typeof NSFileManager !== "undefined" && dir) {
        NSFileManager.defaultManager().createDirectoryAtPathWithIntermediateDirectoriesAttributesError(dir, true, null, null);
      }
    } catch (error) {
      // 目录已存在时忽略。
    }
    try {
      if (typeof NSString !== "undefined") {
        NSString.stringWithString(buffer.join("\n")).writeToFileAtomicallyEncodingError(path, true, 4, null);
        return true;
      }
    } catch (error) {
      // 落盘失败时保留内存缓冲。
    }
    return false;
  }

  // 计时器：begin 返回一个带 mark() 的句柄，mark 计算自 begin 以来的毫秒数。
  function begin(stage, event, detail) {
    var started = Date.now();
    if (ENABLED) write(stage, event, detail);
    return {
      stage: stage,
      event: event,
      started: started,
      log: function (name, extra) {
        if (ENABLED) write(stage, name, extra);
      },
      mark: function (name, extra) {
        var elapsed = Date.now() - started;
        var payload = { ms: elapsed };
        if (extra && typeof extra === "object") {
          Object.keys(extra).forEach(function (key) { payload[key] = extra[key]; });
        }
        if (ENABLED) write(stage, name || (event + ".done"), payload);
        return elapsed;
      },
    };
  }

  // 计时器结束并输出总耗时。
  function end(timer, name, extra) {
    if (!timer) return 0;
    return timer.mark(name || (timer.event + ".done"), extra);
  }

  return {
    ENABLED: ENABLED,
    write: write,
    begin: begin,
    end: end,
    flush: flush,
    stamp: stamp,
  };
});
