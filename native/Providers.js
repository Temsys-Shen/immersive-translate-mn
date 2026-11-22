(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITProviders = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var BING_API = "https://edge.microsoft.com/translate/translatetext?from=en&to=zh-Hans";
  var GOOGLE_API = "https://translate-pa.googleapis.com/v1/translateHtml";
  var GOOGLE_KEY = "AIzaSyATBXajvzQLTDHEQbcpq0Ihe0vWDHmO520";

  function registry() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITProviderRegistry || null;
  }

  function serviceError(message, options) {
    var error = new Error(message);
    var settings = options || {};
    error.kind = settings.kind || "service";
    error.status = Number(settings.status || 0);
    error.split = Boolean(settings.split);
    return error;
  }

  function transportError(message, status) {
    return serviceError(message, { kind: "transport", status: status, split: false });
  }

  function formatError(message) {
    return serviceError(message, { kind: "format", split: true });
  }

  function base64ToBytes(source) {
    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var table = {};
    for (var index = 0; index < alphabet.length; index++) table[alphabet[index]] = index;
    var plain = String(source).replace(/-/g, "+").replace(/_/g, "/");
    var bytes = [];
    var buffer = 0;
    var bits = 0;
    for (var cursor = 0; cursor < plain.length; cursor++) {
      var character = plain[cursor];
      if (character === "=") break;
      var value = table[character];
      if (value === undefined) continue;
      buffer = (buffer << 6) | value;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bytes.push((buffer >> bits) & 0xff);
      }
    }
    return bytes;
  }

  function utf8ToString(bytes) {
    var text = "";
    var index = 0;
    while (index < bytes.length) {
      var first = bytes[index++];
      if (first < 0x80) {
        text += String.fromCharCode(first);
      } else if (first < 0xe0) {
        text += String.fromCharCode(((first & 0x1f) << 6) | (bytes[index++] & 0x3f));
      } else if (first < 0xf0) {
        text += String.fromCharCode(
          ((first & 0x0f) << 12) | ((bytes[index++] & 0x3f) << 6) | (bytes[index++] & 0x3f),
        );
      } else {
        var point = ((first & 0x07) << 18) |
          ((bytes[index++] & 0x3f) << 12) |
          ((bytes[index++] & 0x3f) << 6) |
          (bytes[index++] & 0x3f);
        point -= 0x10000;
        text += String.fromCharCode(0xd800 + (point >> 10), 0xdc00 + (point & 0x3ff));
      }
    }
    return text;
  }

  function dataToString(data) {
    if (!data) return "";
    try {
      var direct = NSString.stringWithContentsOfData(data);
      if (direct) return String(direct);
    } catch (error) {
      // Fall back to base64 decoding below.
    }
    try {
      return utf8ToString(base64ToBytes(String(data.base64Encoding())));
    } catch (error) {
      return "";
    }
  }

  function request(url, options) {
    var settings = options || {};
    return new Promise(function (resolve) {
      var settled = false;
      var watchdog = null;
      function finish(result) {
        if (settled) return;
        settled = true;
        try {
          if (watchdog && typeof watchdog.invalidate === "function") watchdog.invalidate();
        } catch (ignored) {
          // Timer cleanup must not block the network result.
        }
        resolve(result);
      }
      var timeout = Number(settings.timeout) > 0 ? Number(settings.timeout) : 12;
      try {
        if (typeof NSTimer !== "undefined" && NSTimer.scheduledTimerWithTimeInterval) {
          watchdog = NSTimer.scheduledTimerWithTimeInterval(timeout + 5, false, function () {
            if (settled) return;
            try {
              console.log("[MNIT][network] request.timeout", { method: settings.method || "GET", timeout: timeout });
            } catch (ignored) { /* Logging must not affect the request. */ }
            finish({ error: "网络请求等待超时（" + timeout + " 秒）" });
          });
        }
      } catch (ignored) {
        watchdog = null;
      }
      var req = NSMutableURLRequest.requestWithURL(NSURL.URLWithString(url));
      req.setHTTPMethod(settings.method || "GET");
      req.setTimeoutInterval(timeout);
      var headers = settings.headers || {};
      Object.keys(headers).forEach(function (key) {
        req.setValueForHTTPHeaderField(headers[key], key);
      });
      if (settings.body !== undefined && settings.body !== null) {
        req.setHTTPBody(NSData.dataWithStringEncoding(String(settings.body), 4));
      }
      NSURLConnection.sendAsynchronousRequestQueueCompletionHandler(
        req,
        NSOperationQueue.mainQueue(),
        function (response, data, error) {
          var message = "";
          try {
            if (error && error.localizedDescription) message = String(error.localizedDescription);
          } catch (ignored) {
            message = "";
          }
          if (message) {
            finish({ error: message });
            return;
          }
          var status;
          try {
            status = response && response.statusCode ? Number(response.statusCode()) : 0;
          } catch (ignored) {
            status = 0;
          }
          var text = dataToString(data);
          if (status >= 400) {
            finish({
              error: "HTTP " + status + (text ? " " + text.slice(0, 160) : ""),
              status: status,
              text: text,
            });
            return;
          }
          finish({ status: status, text: text });
        },
      );
    });
  }

  function jsonRequest(url, options) {
    return request(url, options).then(function (result) {
      if (result.error) throw transportError(result.error, result.status);
      try {
        return JSON.parse(result.text);
      } catch {
        throw formatError("翻译服务返回了无法解析的内容");
      }
    });
  }

  function jwtExpiry(value) {
    var parts = String(value || "").split(".");
    if (parts.length < 2) return 0;
    try {
      var payload = JSON.parse(utf8ToString(base64ToBytes(parts[1])));
      return Number(payload.exp || 0) * 1000;
    } catch (error) {
      return 0;
    }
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

  function bingTranslate(texts) {
    return request(BING_API, {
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

  function googleTranslate(texts) {
    var results = [];
    var chain = Promise.resolve();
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
            body: JSON.stringify([[[text], "en", "zh-CN"], "wt_lib"]),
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
    registered.registerRoute("auto", ["bing", "google"]);
  }

  function translate(texts, provider, options) {
    if (!texts.length) return Promise.resolve([]);
    var current = registry();
    if (current) return current.translate(texts, provider, options);
    if (provider === "google") return googleTranslate(texts);
    if (provider === "bing") return bingTranslate(texts);
    return bingTranslate(texts).catch(function () {
      return googleTranslate(texts);
    });
  }

  function isProvider(id) {
    var current = registry();
    return current ? current.isProvider(id) : ["auto", "bing", "google"].indexOf(id) >= 0;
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
    jwtExpiry: jwtExpiry,
    base64ToBytes: base64ToBytes,
    utf8ToString: utf8ToString,
  };
});
