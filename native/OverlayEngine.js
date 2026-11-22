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
    var pool = MNITOverlayPages.create({
      service: config.service,
      translateTypst: config.translateTypst,
      getSettings: config.getSettings,
      hud: config.hud,
    });
    var precise = MNITPreciseOverlay.create({
      getSettings: config.getSettings,
      getWindow: config.getWindow,
      mainPath: config.mainPath,
      notify: scheduleRefresh,
      typst: config.typst,
      service: config.service,
      translateTypst: config.translateTypst,
      currentDoc: function () {
        var study = Application.sharedInstance().studyController(config.getWindow());
        return study && study.readerController ? study.readerController.currentDocumentController : null;
      },
      getPageBlocks: config.getPageBlocks,
    });
    var peek = { place: function () {}, hide: function () {}, detach: function () {} };
    var pageKey = "";
    var lastErrorKey = "";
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
    };
    var render = MNITOverlayRender.create({
      config: config,
      pool: pool,
      precise: precise,
      requests: null,
      status: status,
      getPeek: function () { return peek; },
    });
    var requests = MNITPageRequests.create({
      service: config.service,
      getSettings: config.getSettings,
      loadBlocks: function (dc, pageNo) {
        var view = MNITPageFinder.findPage(dc.view, pageNo);
        return view ? render.load(dc, pageNo, view) : null;
      },
      onError: function (message, key) {
        status.lastError = message;
        if (!message) return;
        if (lastErrorKey === key) return;
        lastErrorKey = key;
        config.hud("翻译失败：" + message.slice(0, 60));
      },
    });
    render.setRequests(requests);

    function attachPeek(control) {
      if (control) peek = control;
    }

    function applyPeek(hidden) {
      pool.each("peek", hidden ? 1 : 3);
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
      pool.clear();
      precise.clear();
      render.resetCache();
      peek.detach();
      pageKey = "";
      status.page = 0;
      status.totalBlocks = 0;
      status.translatedBlocks = 0;
      status.clippedBlocks = 0;
      status.pending = 0;
    }

    function refresh() {
      if (!enabled) {
        peek.hide();
        return false;
      }
      var dc = render.currentDoc();
      if (!dc || !dc.document) {
        reset();
        return false;
      }
      if (dc.isSelectionText) {
        pool.each("hide");
        peek.hide();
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
        return false;
      }
      cancelSettle();
      var currentPageNo = Number(dc.currPageNo);
      var docMd5 = String(dc.docMd5);
      var key = docMd5 + ":" + currentPageNo;
      if (key !== pageKey) {
        requests.cancelPage(pageKey);
        requests.cancelPrefetch();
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
        pool.release({});
        peek.hide();
        status.page = 0;
        return false;
      }
      if (config.getSettings().mode === "precise") {
        return render.renderPrecise(candidates, currentPageNo, docMd5, windowBounds);
      }
      return render.renderFast(candidates, dc, currentPageNo, docMd5, windowBounds);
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
      requests.cancelPage(pageKey);
      pool.each("detach");
      precise.detach();
      peek.detach();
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
      requests.cancelPage(pageKey);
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
        String(settings.visionApiKey || "").slice(-6),
        settings.sourceLang,
        settings.targetLang,
        settings.imageMaxEdge,
      ].join("|");
    }
    var lastTranslationSignature = translationSignature(config.getSettings());

    function setSettings() {
      var settings = config.getSettings();
      var nextSignature = translationSignature(settings);
      if (nextSignature !== lastTranslationSignature) {
        lastTranslationSignature = nextSignature;
        requests.reset();
        pool.clear();
        precise.clear();
        status.lastError = "";
        status.pending = 0;
        refresh();
      }
    }

    function invalidate() {
      requests.reset();
      status.lastError = "";
      lastErrorKey = "";
      pool.clear();
      precise.clear();
      render.resetCache();
      pageKey = "";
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
        cachePages: config.service.cachePages(),
      };
    }

    return {
      attachPeek: attachPeek,
      applyPeek: applyPeek,
      start: start,
      stop: stop,
      suspend: suspend,
      resume: resume,
      refresh: refresh,
      setSettings: setSettings,
      invalidate: invalidate,
      snapshot: snapshot,
      isEnabled: function () { return enabled; },
    };
  }

  return { create: create };
});
