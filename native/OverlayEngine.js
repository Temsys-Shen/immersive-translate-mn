(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITOverlayEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var STABLE_INTERVAL = 300;
  var CHECK_INTERVAL = 100;

  function create(config) {
    var enabled = false;
    var timer = null;
    var precise = MNITPreciseOverlay.create({
      getSettings: config.getSettings,
      getWindow: config.getWindow,
      mainPath: config.mainPath,
      notify: scheduleRefresh,
      typst: config.typst,
      service: config.service,
      preciseService: config.preciseService,
      currentDoc: function () {
        var study = Application.sharedInstance().studyController(config.getWindow());
        return study && study.readerController ? study.readerController.currentDocumentController : null;
      },
      getPageBlocks: config.getPageBlocks,
    });
    var peek = { place: function () {}, hide: function () {}, detach: function () {} };
    var pageKey = "";
    var lastDocMd5 = "";
    var settleTimer = null;
    var lastGeometry = null;
    var stableSince = 0;
    var status = {
      page: 0,
      totalBlocks: 0,
      translatedBlocks: 0,
      clippedBlocks: 0,
      pending: 0,
      lastError: "",
      lastErrorCode: "",
    };
    var render = MNITOverlayRender.create({
      config: config,
      precise: precise,
      status: status,
    });

    // 忙碌状态只有一条发布通道。写入点与复位点都在本模块，
    // 渲染层不再直接操作按钮，按钮的呼吸因此与真实工作量一致。
    var busy = false;

    function attachPeek(control) {
      if (control) {
        peek = control;
        // 挂载后立即对齐一次：按钮此前可能停在旧的忙碌状态上。
        publishBusy(busy);
      }
    }

    function publishBusy(value) {
      var next = Boolean(value);
      busy = next;
      if (!peek || typeof peek.setBusy !== "function") return;
      try {
        peek.setBusy(next);
      } catch (error) {
        // 按钮可能已随场景释放，失败不影响译文。
      }
    }

    function applyPeek(hidden) {
      precise.peek(hidden ? 1 : 3);
    }

    function cancelSettle() {
      if (!settleTimer) return;
      try {
        settleTimer.invalidate();
      } catch (error) {
        // The timer may already have fired.
      }
      settleTimer = null;
    }

    function scheduleSettle() {
      if (settleTimer) return;
      settleTimer = NSTimer.scheduledTimerWithTimeInterval(CHECK_INTERVAL / 1000, false, function () {
        settleTimer = null;
        refresh();
      });
    }

    // 精准翻译的请求在异步链路上起落，状态一变就安排一次刷新，按钮无需等下一次轮询。
    function scheduleRefresh() {
      if (!timer) return;
      scheduleSettle();
    }

    function reset() {
      cancelSettle();
      lastGeometry = null;
      stableSince = 0;
      precise.clear();
      // 按钮的显隐由 PeekHost 独占，引擎不再改动按钮。
      pageKey = "";
      status.page = 0;
      status.totalBlocks = 0;
      status.translatedBlocks = 0;
      status.clippedBlocks = 0;
      status.pending = 0;
      status.lastError = "";
      status.lastErrorCode = "";
      // 复位必须同时落到按钮：否则停止之后按钮仍停在呼吸状态。
      publishBusy(false);
    }

    function refresh() {
      if (!enabled) {
        publishBusy(false);
        return false;
      }
      var dc = render.currentDoc();
      if (!dc || !dc.document) {
        reset();
        return false;
      }
      if (dc.isSelectionText) {
        precise.detach();
        publishBusy(false);
        return false;
      }
      var pages = MNITPageFinder.listPages(dc.view);
      var viewport = MNITPageFinder.viewport(pages);
      var geometryKey = MNITPageFinder.geometryKey(pages, viewport);
      var changed = lastGeometry === null || geometryKey !== lastGeometry;
      if (changed) {
        lastGeometry = geometryKey;
        stableSince = Date.now();
      }
      var moving = MNITPageFinder.anyMoving(pages);
      if (moving) stableSince = Date.now();
      if (moving || changed || Date.now() - stableSince < STABLE_INTERVAL) {
        scheduleSettle();
        publishBusy(false);
        return false;
      }
      cancelSettle();
      var currentPageNo = Number(dc.currPageNo);
      var docMd5 = String(dc.docMd5);
      var key = docMd5 + ":" + currentPageNo;
      if (docMd5 !== lastDocMd5) {
        // 换文档才清空页缓存与图层；翻页保留缓存，上一页图片还能重放。
        lastDocMd5 = docMd5;
        precise.clear();
      }
      if (key !== pageKey) {
        pageKey = key;
        status.lastError = "";
      }
      var windowBounds = viewport;
      try {
        if (String(NSUserDefaults.standardUserDefaults().stringForKey("top.museday.imtrans.textDump") || "") === "1") {
          MNITTextLayerDump.dump(dc, currentPageNo, String(Application.sharedInstance().documentPath) + "/.plugin/top.museday.imtrans/textlayer-" + currentPageNo + ".json");
        }
      } catch (error) { /* dump */ }
      var candidates = render.scan(pages, windowBounds);
      if (!candidates.length) {
        // 页面全部不可见时只隐藏图层，页缓存留到下次可见。
        precise.detach();
        status.page = 0;
        publishBusy(false);
        return false;
      }
      var rendered = render.renderPages(candidates, currentPageNo, docMd5, windowBounds);
      publishBusy(Boolean(rendered && rendered.pending > 0));
      return true;
    }

    function start() {
      enabled = true;
      refresh();
      if (!timer) timer = NSTimer.scheduledTimerWithTimeInterval(0.6, true, refresh);
    }

    function suspend() {
      cancelSettle();
      if (timer) timer.invalidate();
      timer = null;
      precise.detach();
      // 按钮不随译文卸载：按钮由 PeekHost 独立摆放，但呼吸必须停下。
      publishBusy(false);
      lastGeometry = null;
      stableSince = 0;
    }

    function resume() {
      if (!enabled) return;
      start();
    }

    function stop() {
      cancelSettle();
      enabled = false;
      suspend();
      reset();
    }

    function translationSignature(settings) {
      return [
        settings.mode,
        settings.provider,
        settings.visionApi,
        settings.visionBaseUrl,
        settings.visionModel,
        MNITTranslationKeys.hash(settings.visionApiKey || ""),
        settings.reasoningPolicy,
        settings.sourceLang,
        settings.targetLang,
        settings.imageMaxEdge,
        settings.precisionScope,
      ].join("|");
    }
    var lastTranslationSignature = translationSignature(config.getSettings());

    function setSettings() {
      var settings = config.getSettings();
      var nextSignature = translationSignature(settings);
      if (nextSignature !== lastTranslationSignature) {
        lastTranslationSignature = nextSignature;
        precise.clear();
        status.lastError = "";
        status.lastErrorCode = "";
        status.pending = 0;
        refresh();
      }
    }

    function invalidate() {
      status.lastError = "";
      status.lastErrorCode = "";
      precise.clear();
      pageKey = "";
      // 旧请求作废，按钮不应继续按旧工作量呼吸。
      publishBusy(false);
      refresh();
    }

    function snapshot() {
      return {
        enabled: enabled,
        page: status.page,
        totalBlocks: status.totalBlocks,
        translatedBlocks: status.translatedBlocks,
        clippedBlocks: status.clippedBlocks,
        pending: status.pending,
        provider: config.getSettings().provider,
        lastError: status.lastError,
        lastErrorCode: status.lastErrorCode || "",
        cachePages: config.service.cachePages(),
      };
    }

    return {
      attachPeek: attachPeek,
      applyPeek: applyPeek,
      // 常显按钮：点击与底色由服务层驱动。
      peekControl: function () { return peek; },
      start: start,
      stop: stop,
      suspend: suspend,
      resume: resume,
      refresh: refresh,
      setSettings: setSettings,
      invalidate: invalidate,
      retry: function () { if (precise.retry) precise.retry(); refresh(); },
      snapshot: snapshot,
      isEnabled: function () { return enabled; },
    };
  }

  return { create: create };
});
