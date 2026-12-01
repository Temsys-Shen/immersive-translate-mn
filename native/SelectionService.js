(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionService = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 选区翻译浮层的编排：读取选区、放置面板、发起请求、处理生命周期。
  // 事件风暴用尾部防抖，静默一段时间后只处理最后一次。

  var DEBOUNCE = 0.2;
  // 选区状态晚于通知写入时的重试次数与间隔。
  var RETRIES = 4;
  var RETRY_DELAY = 0.12;
  // 点击后选区被取消的宽限时间，单位毫秒。
  var GRACE = 1500;
  // 空选区后延迟隐藏按钮的时间，单位秒。
  var HIDE_DELAY = 0.35;

  function create(config) {
    config = config || {};
    var scene = MNITSelectionScene;
    // 选区翻译不另建按钮：常显的浮动按钮承载两种行为，此处只保留面板与请求链路。
    var button = { hide: function () {}, detach: function () {}, frame: function () { return null; } };
    var panel = MNITSelectionPanel.create({
      retryTarget: config.target,
      retryAction: config.retryAction || "handleSelectionRetry:",
    });
    // 底栏由面板自己创建并挂在面板内部，这里不再另建一份：
    // 两份底栏会各自接收点击，状态与画面因此对不上。
    var presenter = MNITSelectionPresenter.create({ panel: panel });
    // 两组开关状态：使用模型、精准渲染。选区不读写译文缓存。
    var options = MNITSelectionOptions.create({
      getSettings: getSettings,
      saveSelection: config.saveSelection,
    });
    // 修正成功或机翻成功时才写入缓存：失败的译文不进缓存。
    // 选区本身每次展开都重新翻译，这里的缓存只用于重绘时复用已确认的译文。
    var view = MNITSelectionView.create({
      presenter: presenter, options: options, preciseService: config.preciseService,
      getSettings: getSettings, typst: config.typst, getPageBlocks: config.getPageBlocks, queue: config.queue,
      onTranslated: function (target, text) {
        if (target === anchor) latest = text;
      },
    });
    var timer = null;
    var busy = false;
    var expanded = false;
    var anchor = null;
    var requestToken = 0;
    var lastKey = "";
    var attempt = 0;
    var anchors = MNITSelectionAnchor.create({});
    var status = { state: "idle", message: "", source: "" };
    // 最近一次译文，切换呈现或渲染方式时据此重绘，不再请求。
    var latest = "";

    // 诊断记录走独立模块，这里只做短别名，保持判定分支紧凑。
    var note = MNITSelectionProbe.note;

    function getSettings() {
      try {
        return config.getSettings ? config.getSettings() : null;
      } catch (error) {
        return null;
      }
    }

    // 门槛：填写了模型名称，并且协议为 System One 或已填写密钥。
    // 与面板 Workspace.tsx 的 needsVisionConfig 判定保持一致。
    function modelReady() {
      var value = getSettings();
      if (!value || !value.visionModel) return false;
      return value.visionApi === "system-one" || Boolean(value.visionApiKey);
    }

    // 全文翻译开启时选区浮层让位：译文已经覆盖全部段落，
    // 单段入口属于重复操作，按钮与面板一并收起。
    function globalOn() {
      return MNITSelectionMode.globalOn(getSettings());
    }

    // 选区翻译开关：由常显按钮点击切换，开启后选区变化会自动重新翻译。
    function selectionActive() {
      return MNITSelectionMode.active(getSettings());
    }

    function toggleActive() {
      var next = MNITSelectionMode.next(getSettings());
      if (config.saveSelection) config.saveSelection({ selectionActive: next });
      if (config.onActiveChange) config.onActiveChange(next);
      refresh();
      return next;
    }

    // 选区状态可能晚于通知写入，短延迟后再判定一次。
    function retryLater() {
      if (typeof NSTimer === "undefined" || typeof NSTimer.scheduledTimerWithTimeInterval !== "function") return;
      NSTimer.scheduledTimerWithTimeInterval(RETRY_DELAY, false, function () {
        refresh();
      });
    }

    function hideAll() {
      anchors.clear();
      attempt = 0; busy = false; expanded = false;
      anchor = null;
      // 清空选区键：收起之后的下一次选中要能重新走完整流程。
      lastKey = "";
      requestToken += 1;
      button.hide(); panel.hide();
      status = { state: "idle", message: "", source: "" };
    }

    function sameToken(token) { return token === requestToken; }

    // 面板改动选项后同步浮层。
    // 切换「使用模型」要重新取译文，切换「精准渲染」只重绘，
    // 因此这里按选项变化与否决定走哪条分支。
    var lastOptions = options.current();

    function reloadOptions() {
      var next = options.current();
      var changedModel = next.model !== lastOptions.model;
      lastOptions = next;
      if (!anchor) return { changed: false };
      if (changedModel) {
        requestTranslation(anchor.source);
        return { changed: true, refetch: true };
      }
      view.render(anchor, latest, requestToken, sameToken);
      return { changed: true, refetch: false };
    }

    function requestTranslation(source) {
      var token = requestToken + 1;
      requestToken = token;
      busy = true;
      status = { state: "loading", message: "", source: "request" };
      view.loading(anchor);
      return MNITSelectionRequest.forward({
        source: source,
        settings: getSettings(),
        service: config.preciseService,
        title: anchor ? anchor.title : "",
        docMd5: anchor ? anchor.docMd5 : "",
        pageNo: anchor ? anchor.pageNo : 0,
        useModel: options.current().model,
      }).then(function (result) {
          if (token !== requestToken) return;
          busy = false;
          if (result.usage) MNITSelectionUsage.add(result.usage);
          latest = result.text;
          status = { state: "done", message: "", source: "request" };
          view.render(anchor, latest, requestToken, sameToken);
        })
        .catch(function (error) {
          if (token !== requestToken) return;
          busy = false;
          var message = String((error && error.message) || error || "请求失败").slice(0, 80);
          status = { state: "error", message: message, source: "request" };
          view.failure(anchor, message);
        });
    }

    // 点击按钮：未展开时展开并取译文，已展开时收起。
    function toggle() {
      anchors.press(false);
      try {
        return toggleOnce();
      } catch (error) {
        note("tap-error", { message: String((error && error.message) || error) });
        return { expanded: false, error: true };
      }
    }

    function toggleOnce() {
      note("tap", { expanded: expanded, hasAnchor: Boolean(anchor) });
      if (expanded) {
        expanded = false;
        panel.hide();
        return { expanded: false };
      }
      // 点击瞬间选区可能已被取消，用最近一次锚点兜底。
      anchor = anchors.resolve();
      if (!anchor) {
        note("tap-no-anchor", { hasRecent: anchors.hasRecent(), gap: anchors.gap() });
        return { expanded: false };
      }
      // 选区不走缓存：每次展开都重新翻译，避免取到别的段落或别的文档的结果。
      note("tap", { kind: anchor.source.kind, space: anchor.space });
      requestTranslation(anchor.source);
      return { expanded: true, cached: false };
    }

    function touchDown() { anchors.press(true); }
    function touchEnd() { anchors.press(false); if (!anchor && !expanded) hideAll(); }
    function retry() {
      anchor = anchors.resolve();
      if (!anchor) return { retried: false };
      requestTranslation(anchor.source);
      return { retried: true };
    }

    // 选区变化后的布局：门槛不满足、选区为空、矩形取不到时一律收起。
    function refresh() {
      // 全文翻译开启时选区浮层整体收起，不再读取选区，也不发起请求。
      // 常显按钮此时走长按显示原文的分支。
      if (globalOn()) {
        note("gate-global", { enabled: true });
        hideAll();
        return false;
      }
      var study = scene.studyController(config.getWindow()), dc = scene.docController(study);
      if (!dc || !modelReady()) {
        note("gate", { doc: Boolean(dc), ready: modelReady() });
        hideAll();
        return false;
      }
      var source = dc ? MNITSelectionSource.read(dc, config.maxImageBytes) : null;
      if (!source) {
        // 仅当手指正按在按钮上时暂缓，避免抬起事件丢失。
        if (anchor && anchors.isPressing()) {
          note("empty-held", { gap: anchors.gap() });
          return false;
        }
        note("empty-text", MNITSelectionProbe.document(dc));
        // 重试只用于「选区刚建立、状态尚未写入」的情形。
        // 按钮已经显示过，说明这是取消选区，必须立即取消翻译。
        if (attempt < RETRIES && !lastKey) {
          attempt += 1;
          retryLater();
          return false;
        }
        // 选区为空即取消翻译：面板、按钮与进行中的请求一并收起。
        hideAll();
        return false;
      }
      attempt = 0;
      var target = MNITSelectionTarget.inspect(scene, config.getWindow());
      if (!target.ok) {
        note("no-host", { reason: target.reason });
        hideAll();
        return false;
      }
      var host = target.host, viewport = target.viewport, pageNo = target.pageNo;
      var resolved = MNITSelectionTarget.resolve(scene, target);
      if (!resolved) {
        note("no-rect", { pageNo: pageNo, viewport: viewport, raw: MNITSelectionRect.raw(dc) });
        hideAll();
        return false;
      }
      var hostRect = scene.toHostSpace(resolved, host);
      // 按钮由常显浮动按钮承载，这里只准备面板落位所需的避让条带。
      var windowHost = scene.windowHost(study, pageNo);
      var blocks = scene.windowBlocks(windowHost);
      note("placed", {
        space: resolved.space,
        rect: hostRect,
        kind: source.kind,
        blocks: blocks.length,
      });
      var media = scene.pageMedia(target.pageView);
      anchor = MNITSelectionAnchor.build({
        source: source,
        title: MNITDocTitle.read(dc),
        docMd5: String(dc.docMd5 || ""),
        media: media,
        mediaRect: scene.toMediaSpace(hostRect, target.pageView, media),
        rect: hostRect, space: resolved.space, viewport: viewport, host: host,
        blocks: blocks, pageNo: pageNo,
        panelWidth: MNITSelectionLayout.panelWidth(viewport, hostRect),
      });
      anchors.set(anchor);
      // 选区变化时收起已展开的面板，避免面板内容与选区错位。
      var key = source.key;
      var changed = key !== lastKey;
      if (changed) {
        lastKey = key;
        if (expanded) {
          expanded = false;
          panel.hide();
        }
        requestToken += 1;
        busy = false;
      }
      // 选区翻译开启时，选区一出现就自动翻译并展开面板；选区变了同样自动重译。
      if (selectionActive()) {
        expanded = true;
        requestTranslation(source);
        return true;
      }
      status = { state: "idle", message: "", source: "" };
      return true;
    }

    function schedule() {
      if (timer) {
        try { timer.invalidate(); } catch (error) { /* 计时器可能已失效。 */ }
      }
      if (typeof NSTimer === "undefined" || typeof NSTimer.scheduledTimerWithTimeInterval !== "function") {
        refresh();
        return;
      }
      timer = NSTimer.scheduledTimerWithTimeInterval(DEBOUNCE, false, function () {
        timer = null;
        refresh();
      });
    }

    function stop() {
      if (timer) {
        try { timer.invalidate(); } catch (error) { /* 计时器可能已失效。 */ }
        timer = null;
      }
      hideAll();
      button.detach();
      panel.detach();
    }

    function snapshot() {
      var box = anchor ? anchor.rect : null;
      return { ready: modelReady(), global: globalOn(), state: status.state, message: status.message, source: status.source,
        expanded: expanded, busy: busy, options: options.current(),
        anchor: box ? { x: box.x, y: box.y, width: box.width, height: box.height, page: anchor.pageNo, space: anchor.space } : null };
    }

    return {
      schedule: schedule,
      refresh: refresh,
      toggle: toggle,
      // 常显按钮点击：切换选区翻译开关，返回切换后的状态。
      toggleActive: toggleActive,
      active: selectionActive,
      touchDown: touchDown,
      touchEnd: touchEnd,
      // 面板改了选项之后调用：重绘当前译文，选项变了按新取值重新取译文。
      reload: reloadOptions,
      retry: retry,
      hide: hideAll,
      stop: stop,
      snapshot: snapshot,
      // 调试入口：报告当前能否取到选区、矩形与按钮位置。
      inspect: function () {
        var report = MNITSelectionTarget.report(scene, config.getWindow(), button.frame);
        report.ready = modelReady(); report.global = globalOn();
        return report;
      },
      modelReady: modelReady,
    };
  }

  return { create: create, DEBOUNCE: DEBOUNCE, RETRIES: RETRIES, RETRY_DELAY: RETRY_DELAY, GRACE: GRACE, HIDE_DELAY: HIDE_DELAY };
});