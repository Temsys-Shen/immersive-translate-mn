(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITProviders = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 翻译服务注册与分发。请求层见 HttpTransport，语言映射见 Languages。
  var BING_API = "https://edge.microsoft.com/translate/translatetext";
  var GOOGLE_API = "https://translate-pa.googleapis.com/v1/translateHtml";
  var GOOGLE_KEY = "AIzaSyATBXajvzQLTDHEQbcpq0Ihe0vWDHmO520";

  function scope() {
    return typeof globalThis !== "undefined" ? globalThis : this;
  }

  function registry() { return scope().MNITProviderRegistry || null; }
  function http() { return scope().MNITHttpTransport || null; }
  function languages() { return scope().MNITLanguages || null; }
  function codec() { return scope().MNITTextCodec || null; }

  function transportError(message, status) {
    var module = http();
    return module ? module.transportError(message, status) : new Error(message);
  }

  function formatError(message) {
    var module = http();
    return module ? module.formatError(message) : new Error(message);
  }

  // 语言对来自通用设置：源语言可为自动，目标语言始终是具体语言。
  function pairFor(service, options) {
    var settings = options || {};
    var module = languages();
    if (!module) return { from: "en", to: "zh-Hans" };
    return {
      from: module.codeFor(service, settings.sourceLang),
      to: module.codeFor(service, settings.targetLang),
    };
  }

  function bingUrl(options) {
    var pair = pairFor("bing", options);
    var query = [];
    if (pair.from) query.push("from=" + encodeURIComponent(pair.from));
    query.push("to=" + encodeURIComponent(pair.to || "zh-Hans"));
    return BING_API + "?" + query.join("&");
  }

  function googlePair(options) {
    var pair = pairFor("google", options);
    return { from: pair.from || "auto", to: pair.to || "zh-CN" };
  }

  function request(url, options) {
    var module = http();
    if (!module) return Promise.resolve({ error: "网络层不可用" });
    return module.request(url, options);
  }

  function jsonRequest(url, options) {
    var module = http();
    if (!module) return Promise.reject(new Error("网络层不可用"));
    return module.jsonRequest(url, options);
  }

  function parseBing(json) {
    if (!Array.isArray(json)) return [];
    return json.map(function (item) {
      var translations = item && item.translations;
      return translations && translations[0] && translations[0].text ? String(translations[0].text) : "";
    });
  }

  function parseGoogle(json) {
    if (!Array.isArray(json) || !Array.isArray(json[0])) return "";
    var segments = json[0];
    if (segments.every(function (item) { return typeof item === "string"; })) {
      return segments.join("");
    }
    return segments.map(function (segment) {
      return segment && segment[0] ? String(segment[0]) : "";
    }).join("");
  }

  function bingTranslate(texts, options) {
    return request(bingUrl(options), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(texts),
      timeout: 20,
    }).then(function (result) {
      if (result.error) throw transportError(result.error, result.status);
      var json;
      try {
        json = JSON.parse(result.text);
      } catch {
        throw formatError("翻译服务返回了无法解析的内容");
      }
      var parsed = parseBing(json);
      if (parsed.length !== texts.length) throw formatError("翻译结果数量不一致");
      return parsed;
    });
  }

  function delay(milliseconds) {
    return new Promise(function (resolve) {
      NSTimer.scheduledTimerWithTimeInterval(milliseconds / 1000, false, function () {
        resolve();
      });
    });
  }

  function googleTranslate(texts, options) {
    var results = [];
    var chain = Promise.resolve();
    var pair = googlePair(options);
    texts.forEach(function (text, index) {
      chain = chain.then(function () {
        var wait = index === 0 ? Promise.resolve() : delay(120);
        return wait.then(function () {
          return jsonRequest(GOOGLE_API, {
            method: "POST",
            headers: {
              "Content-Type": "application/json+protobuf",
              "X-Goog-API-Key": GOOGLE_KEY,
            },
            body: JSON.stringify([[[text], pair.from, pair.to], "wt_lib"]),
            timeout: 20,
          });
        }).then(function (json) {
          var value = parseGoogle(json);
          if (!value) throw formatError("翻译服务返回了空结果");
          results.push(value);
        });
      });
    });
    return chain.then(function () { return results; });
  }

  var registered = registry();
  if (registered) {
    registered.registerProvider({
      id: "bing",
      label: "Bing",
      capabilities: { batch: true, nativeGlossary: false, context: false },
      limits: { maxBatch: 20, maxChars: 4000 },
      translate: bingTranslate,
    });
    registered.registerProvider({
      id: "google",
      label: "Google",
      capabilities: { batch: false, nativeGlossary: false, context: false },
      limits: { maxBatch: 1, maxChars: 4000 },
      translate: googleTranslate,
    });
    // 苹果设备翻译：请求由面板网页发出，原生侧只排队与收取回执。
    if (typeof MNITDeviceProvider !== "undefined") MNITDeviceProvider.register(registered);
  }

  function note(event, detail) {
    if (typeof MNITTrace === "undefined") return;
    MNITTrace.write("translate", event, detail);
  }

  // 不必翻译的段落直接沿用原文：源语言与目标语言相同，或原文已是目标语言。
  // 公式密集的中文段落曾被系统的语种识别判成土耳其语，跳过这一步可以避免。
  function partition(texts, options) {
    var module = languages();
    var settings = options || {};
    if (!module || typeof module.needsTranslation !== "function") {
      return { pending: texts.slice(), slots: texts.map(function (_, index) { return index; }) };
    }
    var pending = [], slots = [];
    texts.forEach(function (text, index) {
      if (!module.needsTranslation(text, settings.sourceLang, settings.targetLang)) {
        note("skip", { han: Number(module.hanShare(text).toFixed(2)), prose: Number(module.proseShare(text).toFixed(2)),
          head: String(text).replace(/\s+/g, " ").slice(0, 40) });
        return;
      }
      pending.push(text);
      slots.push(index);
    });
    return { pending: pending, slots: slots };
  }

  // 不做服务间自动回退：选中的服务失败即报错，由面板提示用户切换。
  function translate(texts, provider, options) {
    if (!texts.length) return Promise.resolve([]);
    var split = partition(texts, options);
    if (!split.pending.length) return Promise.resolve(texts.map(String));
    var current = registry();
    var job = current
      ? current.translate(split.pending, provider, options)
      : (provider === "google" ? googleTranslate(split.pending, options) : bingTranslate(split.pending, options));
    return job.then(function (values) {
      var output = texts.map(String);
      split.slots.forEach(function (index, order) { output[index] = values[order]; });
      return output;
    });
  }

  function isProvider(id) {
    var current = registry();
    return current ? current.isProvider(id) : ["device", "bing", "google"].indexOf(id) >= 0;
  }

  function listProviders() {
    var current = registry();
    return current ? current.listProviders() : [];
  }

  return {
    request: request,
    translate: translate,
    isProvider: isProvider,
    listProviders: listProviders,
    parseBing: parseBing,
    parseGoogle: parseGoogle,
    bingUrl: bingUrl,
    googlePair: googlePair,
    jwtExpiry: function (value) {
      var module = codec();
      return module ? module.jwtExpiry(value) : 0;
    },
    base64ToBytes: function (source) {
      var module = codec();
      return module ? module.base64ToBytes(source) : [];
    },
    utf8ToString: function (bytes) {
      var module = codec();
      return module ? module.utf8ToString(bytes) : "";
    },
  };
});
