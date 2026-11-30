(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITHttpTransport = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 网络层：统一的请求、超时看守与错误分类。翻译服务只关心语言对与结果解析。
  function codec() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITTextCodec || null;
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

  function dataToString(data) {
    if (!data) return "";
    var text = codec();
    try {
      var direct = NSString.stringWithContentsOfData(data);
      if (direct) return String(direct);
    } catch (error) {
      // Fall back to base64 decoding below.
    }
    try {
      return text ? text.utf8ToString(text.base64ToBytes(String(data.base64Encoding()))) : "";
    } catch (error) {
      return "";
    }
  }

  // NSData 的 length 在不同桥接版本上有方法与属性两种形态，两种都读。
  function byteLength(data) {
    if (!data) return 0;
    try {
      var value = data.length;
      var size = Number(typeof value === "function" ? value.call(data) : value);
      return isFinite(size) && size > 0 ? size : 0;
    } catch (error) {
      return 0;
    }
  }

  // 发送与超时看守：收尾交给调用方，文本与二进制共用同一条链路。
  function send(url, settings, handle) {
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
          var status;
          try {
            status = response && response.statusCode ? Number(response.statusCode()) : 0;
          } catch (ignored) {
            status = 0;
          }
          finish(handle(status, data, message));
        },
      );
    });
  }

  function request(url, options) {
    return send(url, options || {}, function (status, data, message) {
      if (message) return { error: message };
      var text = dataToString(data);
      if (status >= 400) {
        return {
          error: "HTTP " + status + (text ? " " + text.slice(0, 160) : ""),
          status: status,
          text: text,
        };
      }
      return { status: status, text: text };
    });
  }

  // 二进制下载：数据直接落盘，不经过 JSON，也不做 base64 往返。
  function download(url, filePath, options) {
    return send(url, options || {}, function (status, data, message) {
      if (message) return { error: message };
      if (status >= 400) return { error: "HTTP " + status, status: status };
      var bytes = byteLength(data);
      if (!bytes) return { error: "下载内容为空", status: status };
      // 桥接的 writeToFileAtomically 不返回值，只有明确返回 false 才算失败。
      var written;
      try {
        written = data ? data.writeToFileAtomically(filePath, true) : false;
      } catch (error) {
        written = false;
      }
      if (written === false) return { error: "文件写入失败", status: status };
      return { status: status, bytes: bytes };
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

  return {
    request: request,
    download: download,
    jsonRequest: jsonRequest,
    serviceError: serviceError,
    transportError: transportError,
    formatError: formatError,
    dataToString: dataToString,
    byteLength: byteLength,
  };
});
