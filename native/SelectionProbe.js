(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionProbe = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 联调诊断：把选区浮层每一轮的判定写进用户偏好，便于用 defaults 直接核对。
  // 只在用户偏好打开时写入，正常使用不产生开销。
  // 记录累积成数组：一次点击会经过多个阶段，只留最后一条会丢掉关键上下文。

  var KEY = "top.museday.imtrans.selectionLast";
  var LIMIT = 12;

  function enabled() {
    try {
      return String(NSUserDefaults.standardUserDefaults().stringForKey("top.museday.imtrans.selectionDebug") || "") === "1";
    } catch (error) {
      return false;
    }
  }

  function read() {
    try {
      var raw = NSUserDefaults.standardUserDefaults().stringForKey(KEY);
      if (!raw) return [];
      var value = JSON.parse(raw);
      return value && value.length ? value : [];
    } catch (error) {
      return [];
    }
  }

  function note(stage, detail) {
    if (!enabled()) return;
    try {
      var list = read();
      list.push({ stage: stage, detail: detail, at: new Date().toISOString() });
      if (list.length > LIMIT) list = list.slice(list.length - LIMIT);
      NSUserDefaults.standardUserDefaults().setObjectForKey(JSON.stringify(list).slice(0, 3000), KEY);
    } catch (error) {
      // 诊断写入失败不影响功能。
    }
  }

  function clear() {
    try {
      NSUserDefaults.standardUserDefaults().setObjectForKey("", KEY);
    } catch (error) {
      // 清理失败不影响功能。
    }
  }

  // 选区数据落在哪个对象上尚未确定，这里把候选字段一次读出。
  function document(dc) {
    var out = { className: "" };
    try {
      out.className = String(dc.description ? dc.description() : dc).slice(0, 80);
    } catch (error) {
      out.className = "?";
    }
    ["isSelectionText", "selectionText", "currPageNo", "docMd5"].forEach(function (key) {
      try {
        var value = dc[key];
        out[key] = typeof value === "string" ? value.slice(0, 40) : value;
      } catch (error) {
        out[key] = "!";
      }
    });
    try {
      out.hasImage = typeof dc.imageFromSelection === "function" && Boolean(dc.imageFromSelection());
    } catch (error) {
      out.hasImage = "!";
    }
    return out;
  }

  return { note: note, document: document, clear: clear, KEY: KEY, enabled: enabled };
});
