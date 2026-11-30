(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTypstRender = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // Typst 渲染通道的原生侧：截取页面底图、整理块数据，然后交给面板网页渲染。
  //
  // WASM 编译与栅格化在面板网页的工作线程里执行，原生侧只做编码与解码，
  // 主程序不被长任务占用。面板未打开时任务留在队列里等待。

  function create(config) {
    var enabled = true;

    function logPath() {
      try {
        var base = Application.sharedInstance().documentPath;
        if (base) return String(base) + "/.plugin/top.museday.imtrans/typst.log";
      } catch (error) { /* try fallback */ }
      return "";
    }

    function appendLog(line) {
      var path = logPath();
      if (!path) return;
      try {
        var dir = path.slice(0, path.lastIndexOf("/"));
        if (typeof NSFileManager !== "undefined" && dir) {
          try {
            NSFileManager.defaultManager().createDirectoryAtPathWithIntermediateDirectoriesAttributes(dir, true, null);
          } catch (error) { /* 目录已存在 */ }
        }
        var previous = "";
        try { previous = String(NSString.stringWithContentsOfFileEncoding(path, 4) || ""); } catch (error) { previous = ""; }
        var payload = String(previous.slice(-64000) + line + "\n");
        var data = NSData.dataWithStringEncoding(payload, 4);
        if (data) data.writeToFileAtomically(path, true);
      } catch (error) { /* 日志失败不影响渲染 */ }
    }

    function logObject(tag, payload) {
      var time = new Date().toISOString();
      try { console.log("[Typst]", tag, payload); } catch (error) { /* ignore */ }
      var text;
      try { text = JSON.stringify(payload); } catch (error) { text = String(payload); }
      try { NSUserDefaults.standardUserDefaults().setObjectForKey((time + " [" + tag + "] " + text).slice(0, 400), "top.museday.imtrans.typstLastLog"); } catch (error) { /* ignore */ }
      appendLog(time + " [" + tag + "] " + text);
    }

    function detailOf(error) {
      return {
        message: String((error && error.message) || error || "未知错误"),
        stack: String((error && error.stack) || "").slice(0, 1200),
      };
    }

    function base64ToBytes(source) {
      var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      var clean = String(source || "").replace(/[^A-Za-z0-9+/=]/g, "");
      var bytes = [];
      for (var i = 0; i < clean.length; i += 4) {
        var a = alphabet.indexOf(clean[i]);
        var b = alphabet.indexOf(clean[i + 1]);
        var c = alphabet.indexOf(clean[i + 2]);
        var d = alphabet.indexOf(clean[i + 3]);
        if (a < 0 || b < 0) continue;
        bytes.push((a << 2) | (b >> 4));
        if (c >= 0) bytes.push(((b & 15) << 4) | (c >> 2));
        if (d >= 0) bytes.push(((c & 3) << 6) | d);
      }
      return bytes;
    }

    function decodePng(base64) {
      var bytes = base64ToBytes(base64);
      logObject("decode.bytes", { bytes: bytes.length });
      var binary = "";
      for (var index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
      var data = NSData.dataWithStringEncoding(binary, 5);
      if (!data) throw new Error("PNG 数据构造失败");
      var image = UIImage.imageWithData(data);
      if (!image) throw new Error("PNG 解码失败");
      return image;
    }

    // 擦除块与还原块原样传给渲染模块，正文块做一次过滤。
    function toBlocks(blocks) {
      var out = [];
      (blocks || []).forEach(function (block) {
        if (!block) return;
        var sourceRect = block.rect;
        if (!sourceRect || sourceRect.width <= 0 || sourceRect.height <= 0) return;
        if (block.kind === "erase" || block.kind === "restore") {
          out.push({
            kind: block.kind,
            rect: { x: sourceRect.x, y: sourceRect.y, width: sourceRect.width, height: sourceRect.height },
            text: block.text || "",
          });
          return;
        }
        if ((!block.translation && !block.typst) || block.translatable === false) return;
        var text = String(block.translation).trim();
        if (!block.typst && (/^\d{1,4}$/.test(text) || /^第?\s*\d+\s*页$/.test(text))) return;
        if (!block.typst && (/\\begin\{|\\frac|\\sum|\\int|\\mathrel/.test(text) || text.indexOf("$") >= 0 || text.indexOf("\\") >= 0)) return;
        out.push({
          kind: block.kind || (block.type === "title" ? "heading" : block.type === "list" ? "list" : "body"),
          rect: { x: sourceRect.x, y: sourceRect.y, width: sourceRect.width, height: sourceRect.height },
          translation: block.translation,
          typst: block.typst,
          size: block.size,
        });
      });
      return out;
    }

    function compose(baseImage, blocks, width, height, env) {
      return new Promise(function (resolve, reject) {
        var started = Date.now();
        var list = toBlocks(blocks);
        logObject("compose.start", {
          pageWidth: Math.round(width),
          pageHeight: Math.round(height),
          sourceBlocks: (blocks || []).length,
          renderBlocks: list.length,
        });
        if (!list.length) {
          logObject("compose.empty", { message: "没有可渲染的译文块" });
          reject(new Error("没有可渲染的译文块"));
          return;
        }
        if (!config.queue) {
          logObject("compose.queue-missing", {});
          reject(new Error("渲染队列未初始化"));
          return;
        }
        var encoded;
        try {
          encoded = String(baseImage.jpegData(0.92).base64Encoding());
          logObject("compose.base-encoded", { base64Length: encoded.length });
        } catch (error) {
          var encodeDetail = detailOf(error);
          logObject("compose.base-encode-failed", encodeDetail);
          reject(new Error("底图编码失败：" + encodeDetail.message));
          return;
        }
        var job = {
          width: Math.round(width),
          height: Math.round(height),
          blocks: list,
          base64Image: encoded,
        };
        logObject("compose.submit", { width: job.width, height: job.height, blocks: list.length });
        config.queue.submit(job).then(function (pngBase64) {
          var length = String(pngBase64 || "").length;
          if (!length) throw new Error("网页渲染未返回 PNG");
          logObject("compose.done", { pngBase64Length: length, elapsedMs: Date.now() - started });
          var image = decodePng(pngBase64);
          logObject("compose.decoded", {
            width: Math.round(image.size ? image.size.width : 0),
            height: Math.round(image.size ? image.size.height : 0),
            elapsedMs: Date.now() - started,
          });
          resolve(image);
        }).catch(function (error) {
          var detail = detailOf(error);
          logObject("compose.failed", { message: detail.message, elapsedMs: Date.now() - started });
          reject(new Error(detail.message));
        });
      });
    }

    function composeRegion(options) {
      if (!enabled) return Promise.reject(new Error("渲染通道已关闭"));
      var r = options.region, scale = 2;
      var job = { width: Math.ceil(r.rect.width * scale), height: Math.ceil(r.rect.height * scale), blocks: [], base64Image: "",
        sourceKey: options.sourceKey,
        region: { markdown: options.value.markdown,
          literals: options.value.literals || [],
          plain: Boolean(options.value.plain),
          size: Math.max(1, r.size * scale),
          topInset: (r.topInset || 0) * scale, lang: options.targetLang || "zh",
          // 目标语言专用字体与书写方向由宿主给出，缺省沿用随包字体栈。
          fontStack: String(options.fontStack || ""), dir: options.dir === "rtl" ? "rtl" : "" } };
      return config.queue.submit(job, { generation: options.generation, timeoutMs: options.timeoutMs }).then(function (result) {
        return result && result.skipped ? result : decodePng(result);
      });
    }

    function selfTest() {
      return Promise.reject(new Error("自检已迁移到面板网页"));
    }

    function setEnabled(value) {
      enabled = value !== false;
    }

    function dispose() {
      enabled = false;
    }

    return { composeRegion: composeRegion, cancel: function (generation) { if (config.queue.cancel) config.queue.cancel(generation); }, compose: compose, selfTest: selfTest, setEnabled: setEnabled, dispose: dispose };
  }

  return { create: create };
});