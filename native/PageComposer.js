(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageComposer = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var BG = "#F7F7F7";
  var FG = "#1B1B1B";

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  // 用矩形高度与译文长度估算能塞下的最大字号（中文按全角、西文按半宽近似）。
  function fontFor(text, width, height) {
    var start = Math.max(8, Math.min(30, height));
    for (var size = start; size >= 8; size -= 0.5) {
      var perLine = Math.max(1, Math.floor(width / (size * 0.98)));
      var lines = Math.ceil(String(text || "").length / perLine) || 1;
      if (lines * size * 1.22 <= height + 0.5) return size;
    }
    return 8;
  }

  // blocks: [{rect:{x,y,width,height}(页面像素), translation, translatable}]
  function buildHtml(baseDataUrl, width, height, blocks) {
    var parts = [];
    parts.push('<!doctype html><html><head><meta charset="utf-8">');
    parts.push('<style>html,body{margin:0;padding:0;width:' + width + 'px;height:' + height + 'px;overflow:hidden;background:#fff}');
    parts.push('.page{position:absolute;left:0;top:0;width:' + width + 'px;height:' + height + 'px;z-index:0}');
    parts.push('.cover{position:absolute;z-index:2;background:' + BG + '}');
    parts.push('.blk{position:absolute;overflow:hidden;background:transparent;color:' + FG + ';z-index:3;');
    parts.push('word-break:break-word;line-height:1.22}');
    parts.push('.blk>span{display:block;white-space:pre-wrap}');
    parts.push('.math{font-family:"Times New Roman",serif;white-space:nowrap}');
    parts.push('.math-display{display:block;text-align:center;margin:0.15em 0}');
    parts.push('.m-frac{display:inline-block;vertical-align:middle;text-align:center}');
    parts.push('.m-num{display:block;border-bottom:1px solid currentColor;padding:0 0.15em}');
    parts.push('.m-den{display:block;padding:0 0.15em}');
    parts.push('.m-rad{border-top:1px solid currentColor;padding-left:0.1em}');
    parts.push('.m-up{font-style:normal}.m-sf{font-family:"Helvetica Neue",Arial,sans-serif}');
    parts.push('.m-bf{font-weight:700}.m-it{font-style:italic}');
    parts.push('.m-cal{font-family:"Zapf Chancery","Snell Roundhand",cursive;font-style:italic}');
    parts.push('.m-frak{font-family:"Palatino","Times New Roman",serif;font-style:italic;font-weight:600}');
    parts.push('.m-bb{font-family:"Times New Roman",serif;font-weight:700}');
    parts.push('.blk b,.blk strong{font-weight:700}');
    parts.push('.blk i,.blk em{font-style:italic}');
    parts.push('.blk s,.blk del{text-decoration:line-through}');
    parts.push('.md-code{font-family:"Menlo","Courier New",monospace;font-size:0.94em}');
    parts.push('.math sup,.math sub{font-size:0.72em;line-height:0}');
    parts.push('</style></head><body>');
    parts.push('<script>window.__mnAligned=false;</script>');
    parts.push('<img class="page" src="' + baseDataUrl + '">');
    (blocks || []).forEach(function (block, index) {
      if (!block || !block.translation || block.translatable === false) return;
      var rect = block.rect;
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      var size = fontFor(block.translation, rect.width, rect.height);
      parts.push('<div class="blk" data-index="' + index + '" style="left:' + rect.x + "px;top:" + rect.y +
        "px;width:" + rect.width + "px;height:" + rect.height + "px;font-size:" + size + 'px">');
      // 译文按 Markdown 渲染：粗体/斜体/删除线/代码/列表，公式仍走 LatexText。
      var html = typeof MNITMarkdownText !== "undefined"
        ? MNITMarkdownText.render(block.translation)
        : typeof MNITLatexText !== "undefined"
          ? MNITLatexText.render(block.translation)
          : escapeHtml(block.translation);
      parts.push('<span>' + html + "</span></div>");
    });
    if (typeof MNITPageAligner !== "undefined") {
      parts.push('<script>' + MNITPageAligner.script(width, height, blocks) + '</script>');
    } else {
      parts.push('<script>window.__mnAligned=true;</script>');
    }
    parts.push("</body></html>");
    return parts.join("");
  }

  // 宿主视图优先级：studyController.view → parentView.window → keyWindow → parentView。
  // 视觉模型往返可能超过十秒，原页面容器会被回收出窗口，控制器视图最稳定。
  function parentView(env) {
    var candidates = [];
    try {
      var window = env && env.getWindow ? env.getWindow() : null;
      var controller = Application.sharedInstance().studyController(window);
      if (controller && controller.view) candidates.push(controller.view);
    } catch (error) { /* ignore */ }
    try {
      if (env && env.parentView && env.parentView.window) candidates.push(env.parentView.window);
    } catch (error) { /* ignore */ }
    try {
      var application = UIApplication.sharedApplication();
      if (application && application.keyWindow) candidates.push(application.keyWindow);
    } catch (error) { /* ignore */ }
    if (env && env.parentView) candidates.push(env.parentView);
    for (var i = 0; i < candidates.length; i += 1) {
      if (candidates[i]) return candidates[i];
    }
    return null;
  }

  function detailOf(error) {
    return String((error && error.message) || error || "未知错误").slice(0, 160);
  }

  // 把任意 HTML 渲染成 UIImage（离屏 UIWebView + takeSnapshotWithWidth）。
  // 与 import-everything 的 captureHtmlAsPdf 同路：显式 NSURL、异步查图片、失败重试。
  function snapshotHtml(html, width, height, env) {
    return new Promise(function (resolve, reject) {
      var parent = parentView(env);
      if (!parent) {
        reject(new Error("页面截图失败：找不到可用的宿主视图"));
        return;
      }
      var w = Math.max(1, Math.round(width));
      var h = Math.max(1, Math.round(height));
      var size = w + "×" + h;
      var webview;
      try {
        webview = new UIWebView({ x: -5000, y: 0, width: w, height: h });
        webview.backgroundColor = UIColor.whiteColor();
        webview.scalesPageToFit = false;
        webview.hidden = false;
        webview.userInteractionEnabled = false;
        parent.addSubview(webview);
        webview.loadHTMLStringBaseURL(html, NSURL.URLWithString("about:blank"));
      } catch (error) {
        reject(new Error("页面截图失败：创建离屏网页失败（" + detailOf(error) + "）"));
        return;
      }
      var done = false;
      var ticks = 0;
      var waiting = false;
      var imageTries = 0;
      var snapshotTries = 0;
      function finish(error, image) {
        if (done) return;
        done = true;
        try { webview.removeFromSuperview(); } catch (ignore) { /* ignore */ }
        if (error) reject(error);
        else resolve(image);
      }
      function snapshot() {
        if (done) return;
        snapshotTries += 1;
        try {
          webview.takeSnapshotWithWidth(w, function (image) {
            if (done) return;
            if (image) { finish(null, image); return; }
            if (snapshotTries >= 3) {
              finish(new Error("页面截图失败：takeSnapshot 返回空（" + size + "）"));
            } else {
              waiting = false;
            }
          });
        } catch (error) {
          finish(new Error("页面截图失败：takeSnapshot 异常（" + detailOf(error) + "）"));
        }
      }
      function imagesReady(callback) {
        var script = "(function(){if(window.__mnAligned!==true)return 'false';" +
          "var i=document.images;if(!i.length)return 'true';" +
          "for(var n=0;n<i.length;n++){if(!i[n].complete)return 'false';}return 'true';})()";
        try {
          webview.evaluateJavaScript(script, function (raw) {
            callback(String(raw) === "true");
          });
        } catch (error) {
          callback(false);
        }
      }
      NSTimer.scheduledTimerWithTimeInterval(0.15, true, function (timer) {
        if (done) { timer.invalidate(); return; }
        ticks += 1;
        if (ticks > 200) {
          timer.invalidate();
          finish(new Error("页面截图失败：HTML 加载超时（" + size + "）"));
          return;
        }
        if (waiting) return;
        var loading;
        try { loading = Boolean(webview.loading); } catch (error) { loading = false; }
        if (loading) { imageTries = 0; return; }
        waiting = true;
        imagesReady(function (ready) {
          if (done) return;
          if (!ready) {
            waiting = false;
            imageTries += 1;
            if (imageTries > 200) {
              finish(new Error("页面截图失败：页面底图加载超时（" + size + "）"));
            }
            return;
          }
          try { webview.evaluateJavaScript("window.scrollTo(0,0)", function () {}); } catch (error) { /* ignore */ }
          NSTimer.scheduledTimerWithTimeInterval(0.1, false, function () {
            if (done) return;
            waiting = false;
            snapshot();
          });
        });
      });
    });
  }

  function compose(baseImage, blocks, width, height, env) {
    var dataUrl;
    try {
      dataUrl = "data:image/jpeg;base64," + baseImage.jpegData(0.92).base64Encoding();
    } catch (error) {
      return Promise.reject(new Error("版面合成失败：底图编码失败（" + detailOf(error) + "）"));
    }
    var html;
    try {
      html = buildHtml(dataUrl, Math.round(width), Math.round(height), blocks);
    } catch (error) {
      return Promise.reject(new Error("版面合成失败：生成 HTML 失败（" + detailOf(error) + "）"));
    }
    return snapshotHtml(html, width, height, env);
  }

  return {
    buildHtml: buildHtml,
    fontFor: fontFor,
    snapshotHtml: snapshotHtml,
    compose: compose,
  };
});