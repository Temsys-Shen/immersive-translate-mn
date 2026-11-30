(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPreciseProvider = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var capabilities = {};
  function capabilityKey(settings) {
    return [settings.visionApi, settings.visionBaseUrl, settings.visionModel,
      MNITTranslationKeys.hash(settings.visionApiKey)].join("|");
  }
  function reasoning(body, settings) {
    var policy = settings.reasoningPolicy || "auto", api = settings.visionApi;
    var low = policy === "low";
    if (api === "openai-responses") body.reasoning = { effort: low ? "low" : "none" };
    else if (api === "anthropic") {
      body.thinking = low ? { type: "enabled", budget_tokens: 1024 } : { type: "disabled" };
      if (low) body.max_tokens = Math.max(2048, body.max_tokens);
    }
    else if (api === "gemini") {
      body.generationConfig.thinkingConfig = /gemini-3/i.test(settings.visionModel)
        ? { thinkingLevel: "low" } : { thinkingBudget: low ? 1024 : 0 };
    } else if (/deepseek|ds-mm/i.test(settings.visionModel)) {
      body.thinking = { type: low ? "enabled" : "disabled" };
      if (low) body.reasoning_effort = "low";
    } else body.reasoning_effort = low ? "low" : "none";
  }
  function request(settings, text, raster, options) {
    var api = settings.visionApi, spec = MNITVision.pingRequest(api, settings);
    var body = JSON.parse(spec.body), budget = options.budget || 4096;
    if (api === "gemini") {
      body.contents = [{ parts: [{ text: text }].concat(raster ? [{ inline_data: { mime_type: raster.mediaType, data: raster.base64 } }] : []) }];
      body.generationConfig.maxOutputTokens = budget;
    } else if (api === "openai-responses") {
      body.input = [{ role: "user", content: [{ type: "input_text", text: text }].concat(raster ? [{ type: "input_image", image_url: raster.dataUrl }] : []) }];
      body.max_output_tokens = budget;
    } else {
      body.messages = [{ role: "user", content: api === "anthropic"
        ? [{ type: "text", text: text }].concat(raster ? [{ type: "image", source: { type: "base64", media_type: raster.mediaType, data: raster.base64 } }] : [])
        : [{ type: "text", text: text }].concat(raster ? [{ type: "image_url", image_url: { url: raster.dataUrl } }] : []) }];
      body.max_tokens = budget;
    }
    if (options.controls !== false && capabilities[capabilityKey(settings)] !== "unsupported") reasoning(body, settings);
    // 推理模型对温度有不同限制，沿用模型默认值。
    delete body.temperature;
    if (body.generationConfig) delete body.generationConfig.temperature;
    spec.body = JSON.stringify(body);
    return spec;
  }
  function usageOf(api, json) {
    var usage = json.usage || json.usageMetadata || {};
    var details = usage.completion_tokens_details || usage.output_tokens_details || {};
    var tokens = details.reasoning_tokens;
    if (tokens === undefined) tokens = usage.thoughtsTokenCount;
    var choice = (json.choices || [])[0] || {}, candidate = (json.candidates || [])[0] || {};
    // 各家的计数字段命名不同，按顺序取第一个可用的。
    var input = usage.prompt_tokens;
    if (input === undefined) input = usage.input_tokens;
    if (input === undefined) input = usage.promptTokenCount;
    var output = usage.completion_tokens;
    if (output === undefined) output = usage.output_tokens;
    if (output === undefined) output = usage.candidatesTokenCount;
    return { reasoningTokens: typeof tokens === "number" ? tokens : null,
      inputTokens: typeof input === "number" ? input : null,
      outputTokens: typeof output === "number" ? output : null,
      truncated: choice.finish_reason === "length" || json.status === "incomplete" ||
        json.stop_reason === "max_tokens" || candidate.finishReason === "MAX_TOKENS" };
  }
  function send(settings, prompt, raster, options) {
    options = options || {};
    if (settings.visionApi !== "system-one" && !settings.visionApiKey) return Promise.reject(new Error("未配置视觉模型密钥"));
    var started = Date.now(), key = capabilityKey(settings);
    function perform(controls) {
      var spec;
      try { spec = request(settings, prompt, raster, { budget: options.budget, controls: controls }); }
      catch (error) { return Promise.reject(error); }
      return MNITProviders.request(spec.url, { method: "POST", headers: spec.headers, body: spec.body, timeout: 60 }).then(function (result) {
        var failed = result.error || result.status >= 400;
        if (failed && controls && (result.status === 400 || result.status === 422) &&
          /reasoning|thinking|unsupported.parameter|unknown.parameter|temperature/i.test(String(result.text || result.error))) {
          capabilities[key] = "unsupported";
          return perform(false);
        }
        if (failed) throw new Error("模型请求失败：" + String(result.status || result.error).slice(0, 120));
        var json;
        try { json = JSON.parse(result.text); } catch (error) { throw new Error("模型返回内容无法解析", { cause: error }); }
        if (json.error) throw new Error("模型返回错误：" + String(json.error.message || "未知错误").slice(0, 150));
        var usage = usageOf(settings.visionApi, json);
        var text = MNITVision.extractText(settings.visionApi, json);
        if (!text) throw new Error("模型返回结果为空");
        return { text: text, reasoningTokens: usage.reasoningTokens, truncated: usage.truncated,
          inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
          reasoningSupport: capabilities[key] === "unsupported" ? "unsupported" : usage.reasoningTokens === 0 ? "effective" : "unknown",
          latencyMs: Date.now() - started };
      });
    }
    return perform(capabilities[key] !== "unsupported");
  }
  function parse(text, expected) {
    var raw = String(text).replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
    var data;
    try { data = JSON.parse(raw); } catch (error) {
      // 截断时只接收完整对象，未完成区域留给局部重试。
      data = (raw.match(/\{(?:[^{}"\\]|"(?:[^"\\]|\\.)*")*\}/g) || []).map(function (item) {
        try { return JSON.parse(item); } catch (ignored) { return null; }
      });
    }
    var list = Array.isArray(data) ? data : data && data.blocks;
    var out = Object.create(null), seen = Object.create(null);
    (Array.isArray(list) ? list : []).forEach(function (item) {
      if (!item || typeof item.id !== "string" || expected.indexOf(item.id) < 0) return;
      if (seen[item.id]) { delete out[item.id]; return; }
      seen[item.id] = true;
      if (item.skipped === true && item.markdown === undefined) {
        out[item.id] = { skipped: true, reason: String(item.reason || "该区域无法用受支持的 Markdown 表达").slice(0, 160) };
      } else if (item.skipped !== true && typeof item.markdown === "string" && item.markdown.trim()) {
        out[item.id] = { markdown: item.markdown.trim() };
      }
    });
    return out;
  }
  return { send: send, parse: parse, request: request, usageOf: usageOf, VERSION: "markdown-2" };
});
