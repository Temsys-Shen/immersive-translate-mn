(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITDeviceProvider = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 苹果设备翻译：请求由面板网页发往 /translate/device，原生侧只排队与收取回执。
  // 服务标识为 device，面板标签为「Apple 内置」。
  // 是否需要翻译（源语言等于目标语言、原文已是目标语言）由 Providers 统一筛掉，
  // 这里只处理真正要交给系统的段落。
  var SYSTEM_ERRORS = {
    unsupported_os: "当前系统不支持设备翻译",
    not_installed: "系统尚未下载该语言，请按系统提示下载",
    unsupported_pair: "系统不支持这对语言",
    failed: "设备翻译失败",
    unavailable: "当前 MarginNote 版本不提供设备翻译",
    // 插件未在学习集中启用：与设备翻译本身无关，换服务也解决不了。
    inactive: "插件未在学习集中启用，请先在 MarginNote 中启用插件",
  };

  // 设备翻译的埋点走 Trace：控制台始终有输出，开启 MNIT_TRACE 后同时落盘到 trace.log。
  function log(event, detail) {
    if (typeof MNITTrace === "undefined") return;
    MNITTrace.write("device", event, detail);
  }

  // 单条失败不拆分批次，整批失败才拆分，避免系统级错误被拆成逐条重试。
  function failure(message, options) {
    var settings = options || {};
    var error = new Error(message);
    error.kind = settings.kind || "service";
    error.split = Boolean(settings.split);
    return error;
  }

  // 语言代码由 MNITLanguages 统一映射；未装载该模块时按 BCP47 原样发送。
  function mapTarget(targetLang) {
    var module = typeof MNITLanguages !== "undefined" ? MNITLanguages : null;
    if (module) return module.codeFor("device", targetLang);
    var value = String(targetLang || "").trim();
    return value.toLowerCase() === "auto" ? "" : value;
  }

  function preview(text) {
    return String(text || "").replace(/\s+/g, " ").slice(0, 60);
  }

  function translate(texts, options) {
    var settings = options || {};
    var queue = MNITDeviceTranslate;
    if (!queue) return Promise.reject(failure(SYSTEM_ERRORS.unavailable));
    var target = mapTarget(settings.targetLang);
    // 记录这一批的实际内容：系统把中文判成别的语种时，靠这行定位是哪一段。
    log("submit", { target: target, count: texts.length, head: texts.slice(0, 2).map(preview) });
    return queue.submit(texts, target).then(function (result) {
      var items = (result && result.items) || [];
      if (items.length !== texts.length) throw failure("设备翻译结果数量不一致", { kind: "format", split: true });
      var codes = items.map(function (item) {
        return item && item.ok ? "ok" : String((item && item.error) || "failed");
      });
      log("result", { target: target, codes: codes.join(",") });
      return items.map(function (item, index) {
        if (item && item.ok) return String(item.text || "");
        var code = item && item.error ? String(item.error) : "failed";
        // 原文与目标语言相同时系统直接拒绝，按已译处理，保留原文。
        if (code === "same_language") return texts[index];
        // 长度上限与空文本属于单条问题：置 split 让批处理拆到单条，单条仍失败则该段保留原文。
        if (code === "too_long") throw failure("该段超过设备翻译的长度上限", { kind: "format", split: true });
        if (code === "empty") throw failure("设备翻译返回了空结果", { kind: "format", split: true });
        throw failure(SYSTEM_ERRORS[code] || SYSTEM_ERRORS.failed);
      });
    }, function (error) {
      log("failed", { target: target, message: String((error && error.message) || error) });
      throw error;
    });
  }

  function register(registry) {
    if (!registry) return null;
    return registry.registerProvider({
      id: "device",
      label: "Apple 内置",
      capabilities: { batch: true, nativeGlossary: false, context: false },
      limits: { maxBatch: 8, maxChars: 4000 },
      translate: translate,
    });
  }

  return {
    register: register,
    translate: translate,
    mapTarget: mapTarget,
    SYSTEM_ERRORS: SYSTEM_ERRORS,
  };
});
