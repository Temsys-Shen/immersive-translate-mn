/* eslint max-lines: ["error", 380] */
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
    // 列表：条目之间收紧行距，标记做悬挂缩进，续行与正文左边界对齐。
    parts.push('.md-list{display:block}');
    parts.push('.md-li{display:block;position:relative;padding-left:1.6em;text-indent:-1.6em;line-height:1.42}');
    parts.push('.md-li+.md-li{margin-top:0.22em}');
    parts.push('.md-li.md-lv1{padding-left:3.2em;text-indent:-1.6em;margin-left:1.6em}');
    parts.push('.md-li.md-lv2{padding-left:4.8em;text-indent:-1.6em;margin-left:3.2em}');
    parts.push('.md-li.md-lv3{padding-left:6.4em;text-indent:-1.6em;margin-left:4.8em}');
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
  //
  // 合成任务串行执行：一次只保留一个离屏网页。多个网页同时解码整页底图，
  // 在 iPad 上会同时压满主线程与内存，表现就是「HTML 加载超时」。
  var snapshotPending = [];
  var snapshotBusy = false;

  function snapshotHtml(html, width, height, env) {
    return new Promise(function (resolve, reject) {
      snapshotPending.push({ html: html, width: width, height: height, env: env, resolve: resolve, reject: reject });
      drainSnapshots();
    });
  }

  // 首个任务同步启动，其余排队等待，保证同一时刻只有一个离屏网页。
  function drainSnapshots() {
    if (snapshotBusy || !snapshotPending.length) return;
    snapshotBusy = true;
    var job = snapshotPending.shift();
    snapshotAttempt(job.html, job.width, job.height, job.env, 0).then(function (image) {
      snapshotBusy = false;
      job.resolve(image);
      drainSnapshots();
    }, function (error) {
      snapshotBusy = false;
      job.reject(error);
      drainSnapshots();
    });
  }

  // 加载超时说明离屏网页本身没有起来，换一个新的网页重试一次。
  function snapshotAttempt(html, width, height, env, retries) {
    return renderHtml(html, width, height, env).catch(function (error) {
      var message = String((error && error.message) || error);
      if (retries >= 1 || message.indexOf("加载超时") < 0) throw error;
      return snapshotAttempt(html, width, height, env, retries + 1);
    });
  }

  function renderHtml(html, width, height, env) {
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
      var waiting = false;
      var imageTries = 0;
      var snapshotTries = 0;
      var phase = "load";
      var phaseTicks = 0;
      var totalTicks = 0;
      // 每个阶段单独计时，避免加载阶段的等待吃掉后面的配额。
      var PHASE_LIMIT = { load: 100, image: 160, snapshot: 60 };
      function finish(error, image) {
        if (done) return;
        done = true;
        try { webview.removeFromSuperview(); } catch (ignore) { /* ignore */ }
        if (error) reject(error);
        else resolve(image);
      }
      function setPhase(next) {
        if (phase === next) return;
        phase = next;
        phaseTicks = 0;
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
        // UIWebView 的 JavaScript 返回值在不同系统版本上表现不一致。统一返回
        // JSON 状态，保留旧版测试与宿主可能返回的 true 字符串兼容性。
        var script = "(function(){" +
          "var i=document.images&&document.images[0];" +
          "var result={readyState:document.readyState||''," +
          "aligned:window.__mnAligned===true," +
          "stage:window.__mnAlignStage||''," +
          "error:window.__mnAlignError||''," +
          "complete:i?i.complete:true," +
          "naturalWidth:i?i.naturalWidth:0," +
          "naturalHeight:i?i.naturalHeight:0};" +
          "return JSON.stringify(result);})()";
        try {
          webview.evaluateJavaScript(script, function (raw) {
            var text = String(raw || "");
            if (text === "true") { callback(true); return; }
            var status;
            try { status = JSON.parse(text); } catch (error) { /* keep status empty */ }
            if (status && typeof MNITTrace !== "undefined" && MNITTrace.write) {
              MNITTrace.write("compose", "align.status", {
                stage: status.stage,
                error: status.error,
                readyState: status.readyState,
                aligned: status.aligned,
                complete: status.complete,
                naturalWidth: status.naturalWidth,
                naturalHeight: status.naturalHeight,
                phase: phase,
                phaseTicks: phaseTicks,
                totalTicks: totalTicks,
              });
            }
            callback(Boolean(status && status.aligned && status.complete));
          });
        } catch (error) {
          callback(false);
        }
      }
      NSTimer.scheduledTimerWithTimeInterval(0.15, true, function (timer) {
        if (done) { timer.invalidate(); return; }
        totalTicks += 1;
        phaseTicks += 1;
        if (totalTicks > 700) {
          timer.invalidate();
          finish(new Error("页面截图失败：渲染总超时（" + size + "）"));
          return;
        }
        if (phaseTicks > (PHASE_LIMIT[phase] || 160)) {
          timer.invalidate();
          finish(new Error("页面截图失败：" +
            (phase === "load" ? "离屏网页加载超时" : phase === "image" ? "页面底图与版面脚本超时" : "截图超时") +
            "（" + size + "）"));
          return;
        }
        if (waiting) return;
        var loading;
        try { loading = Boolean(webview.loading); } catch (error) { loading = false; }
        if (loading) return;
        setPhase("image");
        waiting = true;
        imagesReady(function (ready) {
          if (done) return;
          if (!ready) {
            waiting = false;
            imageTries += 1;
            return;
          }
          setPhase("snapshot");
          try { webview.evaluateJavaScript("window.scrollTo(0,0)", function () {}); } catch (error) { /* ignore */ }
          // 读回对齐诊断数据并记日志，便于核对模型框与最终落位的偏差。
          try {
            webview.evaluateJavaScript(
              "(function(){var d=document.getElementById('mn-diag');return d?d.textContent:'';})()",
              function (raw) {
                var text = String(raw || "");
                if (!text) return;
                try {
                  var data = JSON.parse(text);
                  MNITTrace.write("align", "placement", data);
                } catch (error) {
                  MNITTrace.write("align", "placement.raw", { text: text.slice(0, 400) });
                }
              }
            );
          } catch (error) { /* ignore */ }
          NSTimer.scheduledTimerWithTimeInterval(0.1, false, function () {
            if (done) return;
            waiting = false;
            snapshot();
          });
        });
      });
    });
  }

  // cachedUrl 是视觉识别时已经编码过的同一张底图，传入即可省掉一次整页 JPEG 编码。
  function compose(baseImage, blocks, width, height, env, cachedUrl) {
    var trace = typeof MNITTrace !== "undefined" && MNITTrace.begin
      ? MNITTrace.begin("compose", "encode", { width: Math.round(width), height: Math.round(height) })
      : null;
    var dataUrl = cachedUrl || "";
    if (!dataUrl) {
      try {
        dataUrl = "data:image/jpeg;base64," + baseImage.jpegData(0.92).base64Encoding();
      } catch (error) {
        return Promise.reject(new Error("版面合成失败：底图编码失败（" + detailOf(error) + "）"));
      }
    }
    var html;
    try {
      html = buildHtml(dataUrl, Math.round(width), Math.round(height), blocks);
    } catch (error) {
      return Promise.reject(new Error("版面合成失败：生成 HTML 失败（" + detailOf(error) + "）"));
    }
    if (trace) trace.mark("html.ready", { bytes: html.length });
    return snapshotHtml(html, width, height, env).then(function (image) {
      if (trace) trace.mark("snapshot.done");
      return image;
    }, function (error) {
      if (trace) trace.mark("snapshot.failed", { error: detailOf(error) });
      throw error;
    });
  }

  return {
    buildHtml: buildHtml,
    fontFor: fontFor,
    snapshotHtml: snapshotHtml,
    compose: compose,
  };
});
