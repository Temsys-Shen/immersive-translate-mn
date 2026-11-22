/* eslint-disable max-lines -- provider request formats share response parsing and translation behavior. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITVision = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var APIS = ["openai", "openai-responses", "anthropic", "gemini", "system-one"];
  var BASE_HINTS = {
    openai: "https://api.openai.com/v1",
    "openai-responses": "https://api.openai.com/v1",
    anthropic: "https://api.anthropic.com/v1",
    gemini: "https://generativelanguage.googleapis.com/v1beta",
    "system-one": "https://.../v1",
  };
  function baseOf(settings) {
    var base = String((settings && settings.visionBaseUrl) || "").trim();
    if (!base) throw new Error("请填写接口地址");
    return base;
  }

  // 官方 API 根地址有带版本和不带版本两种写法，这里统一补齐版本段再拼接口。
  function withVersion(base, version, path) {
    var root = String(base || "").replace(/\s+/g, "").replace(/\/+$/, "");
    if (!/\/v\d+(?:beta|alpha)?$/i.test(root)) root += "/" + version;
    return root + (path.charAt(0) === "/" ? path : "/" + path);
  }

  // 提示词单独维护在 VisionPrompt 模块，这里只做取用，避免两处文本不一致。
  function prompt(settings, meta) {
    if (typeof MNITVisionPrompt === "undefined" || !MNITVisionPrompt) return "";
    if (meta && meta.operation === "typst" && typeof MNITVisionPrompt.typstPrompt === "function") {
      return MNITVisionPrompt.typstPrompt(settings || {}, meta.blocks || []);
    }
    return MNITVisionPrompt.prompt(settings || {}, meta);
  }

  function bodyFor(api, settings, raster, meta) {
    var model = settings.visionModel;
    if (!model) throw new Error("未设置视觉模型名称");
    var text = prompt(settings, meta);
    var base = baseOf(settings);
    if (api === "anthropic") {
      return {
        url: withVersion(base, "v1", "/messages"),
        headers: {
          "Content-Type": "application/json",
          "x-api-key": settings.visionApiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: model,
          max_tokens: 4096,
          messages: [{
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: raster.mediaType, data: raster.base64 } },
              { type: "text", text: text },
            ],
          }],
        }),
      };
    }
    if (api === "gemini") {
      return {
        url: withVersion(base, "v1beta", "/models/" + model + ":generateContent") +
          "?key=" + encodeURIComponent(settings.visionApiKey),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [
            { text: text },
            { inline_data: { mime_type: raster.mediaType, data: raster.base64 } },
          ] }],
          generationConfig: { temperature: 0, maxOutputTokens: 4096 },
        }),
      };
    }
    if (api === "openai-responses") {
      return {
        url: withVersion(base, "v1", "/responses"),
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + settings.visionApiKey },
        body: JSON.stringify({
          model: model,
          max_output_tokens: 4096,
          input: [{ role: "user", content: [
            { type: "input_text", text: text },
            { type: "input_image", image_url: raster.dataUrl },
          ] }],
        }),
      };
    }
    // openai / system-one：OpenAI 兼容的 chat completions。
    return {
      url: withVersion(base, "v1", "/chat/completions"),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + settings.visionApiKey },
      body: JSON.stringify({
        model: model,
        temperature: 0,
        max_tokens: 4096,
        messages: [{ role: "user", content: [
          { type: "text", text: text },
          { type: "image_url", image_url: { url: raster.dataUrl } },
        ] }],
      }),
    };
  }

  function joinParts(parts) {
    return (parts || []).map(function (part) {
      return part && part.text ? String(part.text) : "";
    }).join("");
  }

  function extractText(api, json) {
    if (!json) return "";
    if (api === "anthropic") return joinParts(json.content);
    if (api === "gemini") {
      var candidates = json.candidates || [];
      return candidates.length ? joinParts(candidates[0].content && candidates[0].content.parts) : "";
    }
    if (api === "openai-responses") {
      if (typeof json.output_text === "string") return json.output_text;
      var text = "";
      (json.output || []).forEach(function (item) { text += joinParts(item.content); });
      return text;
    }
    var choice = (json.choices || [])[0];
    var message = choice && choice.message;
    if (!message) return "";
    if (typeof message.content === "string") return message.content;
    return joinParts(message.content);
  }

  function modelsRequest(api, settings) {
    var base = baseOf(settings);
    var key = String(settings.visionApiKey || "");
    if (api === "gemini") {
      return {
        url: withVersion(base, "v1beta", "/models") + "?key=" + encodeURIComponent(key),
        headers: { "Content-Type": "application/json" },
      };
    }
    if (api === "anthropic") {
      return {
        url: withVersion(base, "v1", "/models"),
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
      };
    }
    return {
      url: withVersion(base, "v1", "/models"),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    };
  }

  function parseModels(api, json) {
    var names = [];
    if (!json) return names;
    if (api === "gemini") {
      (json.models || []).forEach(function (item) {
        var name = String((item && item.name) || "");
        if (name.indexOf("models/") === 0) name = name.slice(7);
        if (name) names.push(name);
      });
      return names;
    }
    (json.data || []).forEach(function (item) {
      if (item && item.id) names.push(String(item.id));
    });
    return names;
  }

  function listModels(settings) {
    var options = settings || {};
    var api = APIS.indexOf(options.visionApi) >= 0 ? options.visionApi : "openai";
    if (api !== "system-one" && !options.visionApiKey) {
      return Promise.reject(new Error("未配置 API 密钥"));
    }
    var spec;
    try { spec = modelsRequest(api, options); } catch (error) { return Promise.reject(error); }
    return MNITProviders.request(spec.url, {
      method: "GET",
      headers: spec.headers,
      timeout: 20,
    }).then(function (result) {
      if (result.error) throw new Error("获取模型失败：" + String(result.error).slice(0, 120));
      var json;
      try {
        json = JSON.parse(result.text);
      } catch (error) {
        throw new Error("模型列表无法解析", { cause: error });
      }
      return parseModels(api, json);
    });
  }

  function startModels(addon, payload) {
    var options = payload || {};
    addon.visionModels = { status: "pending", models: [], error: "" };
    var query = {
      visionApi: options.visionApi || addon.settings.visionApi,
      visionBaseUrl: options.visionBaseUrl !== undefined ? options.visionBaseUrl : addon.settings.visionBaseUrl,
      visionApiKey: options.visionApiKey !== undefined ? options.visionApiKey : addon.settings.visionApiKey,
    };
    listModels(query).then(function (models) {
      addon.visionModels = { status: "done", models: models, error: "" };
    }).catch(function (error) {
      addon.visionModels = {
        status: "done",
        models: [],
        error: String((error && error.message) || error).slice(0, 120),
      };
    });
  }

  function translate(raster, options) {
    var settings = (options && options.settings) || {};
    var api = APIS.indexOf(settings.visionApi) >= 0 ? settings.visionApi : "openai";
    if (api !== "system-one" && !settings.visionApiKey) {
      return Promise.reject(new Error("未配置视觉模型密钥"));
    }
    var spec;
    try {
      spec = bodyFor(api, settings, raster, options && options.meta);
    } catch (error) {
      return Promise.reject(error);
    }
    var meta = options && options.meta;
    var requestStarted = Date.now();
    var requestInfo = {
      api: api, model: String(settings.visionModel || ""),
      band: meta && meta.band ? meta.band + "/" + meta.bands : "1/1",
      image: (raster && raster.width) + "x" + (raster && raster.height),
      promptChars: prompt(settings, meta).length,
    };
    MNITTrace.write("vision", "request.start", requestInfo);
    return MNITProviders.request(spec.url, {
      method: "POST",
      headers: spec.headers,
      body: spec.body,
      timeout: 90,
    }).then(function (result) {
      MNITTrace.write("vision", "request.response", {
        ms: Date.now() - requestStarted,
        status: result.status || 0,
        error: result.error ? String(result.error).slice(0, 160) : "",
        responseChars: String(result.text || "").length,
      });
      if (result.error) {
        throw new Error("视觉服务请求失败：" + String(result.error).slice(0, 120));
      }
      var json;
      try {
        json = JSON.parse(result.text);
      } catch (error) {
        throw new Error("视觉服务返回了无法解析的内容", { cause: error });
      }
      var text = extractText(api, json);
      if (!text) throw new Error("视觉服务返回了空结果");
      MNITTrace.write("vision", "request.parsed", {
        ms: Date.now() - requestStarted,
        chars: text.length,
      });
      // 原始返回完整落盘，便于核对模型的块划分与提示词约束是否生效。
      MNITTrace.write("vision", "raw.output", { text: text });
      if (meta && meta.operation === "typst") {
        var expectedIds = (meta.blocks || []).map(function (block) { return String(block.id || ""); });
        var translations = MNITVisionSchema.parseTypstTranslations(text, expectedIds);
        MNITTrace.write("vision", "request.typst", { blocks: Object.keys(translations).length });
        return { translations: translations };
      }
      var parsed = MNITVisionSchema.parseBlocks(text);
      MNITTrace.write("vision", "parsed.blocks", {
        blocks: parsed.blocks.length,
        truncated: Boolean(parsed.truncated),
        types: parsed.blocks.map(function (block) { return block.type; }).join(","),
      });
      return parsed;
    }).catch(function (error) {
      MNITTrace.write("vision", "request.failed", {
        ms: Date.now() - requestStarted,
        error: String((error && error.message) || error).slice(0, 200),
      });
      throw error;
    });
  }

  // 连通性测试只发一条纯文本 ping，不携带图片，也不要求 OCR JSON。
  function pingRequest(api, settings) {
    var model = settings.visionModel;
    if (!model) throw new Error("未设置视觉模型名称");
    var base = baseOf(settings);
    var text = "Reply with OK.";
    var url;
    var headers = { "Content-Type": "application/json" };
    var body;
    if (api === "anthropic") {
      url = withVersion(base, "v1", "/messages");
      headers["x-api-key"] = settings.visionApiKey;
      headers["anthropic-version"] = "2023-06-01";
      body = { model: model, max_tokens: 8, messages: [{ role: "user", content: [{ type: "text", text: text }] }] };
    } else if (api === "gemini") {
      url = withVersion(base, "v1beta", "/models/" + model + ":generateContent") + "?key=" + encodeURIComponent(settings.visionApiKey);
      body = { contents: [{ parts: [{ text: text }] }], generationConfig: { temperature: 0, maxOutputTokens: 8 } };
    } else if (api === "openai-responses") {
      url = withVersion(base, "v1", "/responses");
      headers.Authorization = "Bearer " + settings.visionApiKey;
      body = { model: model, input: [{ role: "user", content: [{ type: "input_text", text: text }] }] };
    } else {
      url = withVersion(base, "v1", "/chat/completions");
      headers.Authorization = "Bearer " + settings.visionApiKey;
      body = { model: model, temperature: 0, messages: [{ role: "user", content: text }] };
    }
    return { url: url, headers: headers, body: JSON.stringify(body) };
  }

  function test(settings) {
    var api = APIS.indexOf(settings.visionApi) >= 0 ? settings.visionApi : "openai";
    if (api !== "system-one" && !settings.visionApiKey) return Promise.reject(new Error("未配置视觉模型密钥"));
    var spec;
    try { spec = pingRequest(api, settings); } catch (error) { return Promise.reject(error); }
    var started = Date.now();
    return MNITProviders.request(spec.url, {
      method: "POST",
      headers: spec.headers,
      body: spec.body,
      timeout: 20,
    }).then(function (result) {
      if (result.error) throw new Error("连接测试失败：" + String(result.error).slice(0, 120));
      return { ok: true, latencyMs: Date.now() - started };
    });
  }

  return {
    APIS: APIS, BASE_HINTS: BASE_HINTS, prompt: prompt, buildRequest: bodyFor, extractText: extractText,
    parseModels: parseModels, modelsRequest: modelsRequest, listModels: listModels,
    startModels: startModels, pingRequest: pingRequest, translate: translate, test: test,
  };
});
