(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITOverlay = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var MAX_ACTIVE_PAGES = 3;

  function create(config) {
    var enabled = false;
    var timer = null;
    var renderers = {};
    var rendererOrder = [];
    var blocksCache = {};
    var blocksOrder = [];
    var pageKey = "";
    var lastErrorKey = "";
    var status = {
      page: 0,
      totalBlocks: 0,
      translatedBlocks: 0,
      clippedBlocks: 0,
      pending: 0,
      lastError: "",
    };
    var requests = MNITPageRequests.create({
      service: config.service,
      getSettings: config.getSettings,
      loadBlocks: function (dc, pageNo) {
        var view = MNITPageFinder.findPage(dc.view, pageNo);
        return view ? loadBlocks(dc, pageNo, view) : null;
      },
      onError: function (message, key) {
        status.lastError = message;
        if (!message) return;
        if (lastErrorKey === key) return;
        lastErrorKey = key;
        config.hud("翻译失败：" + message.slice(0, 60));
      },
    });

    function documentController() {
      var study = Application.sharedInstance().studyController(config.getWindow());
      return study && study.readerController ? study.readerController.currentDocumentController : null;
    }

    function rendererFor(pageNo) {
      var key = String(pageNo);
      if (renderers[key]) return renderers[key];
      var renderer = MNITRenderer.create({
        service: config.service,
        getSettings: config.getSettings,
        peekTarget: config.peekTarget,
        hud: config.hud,
      });
      renderers[key] = renderer;
      rendererOrder.push(key);
      while (rendererOrder.length > MAX_ACTIVE_PAGES) {
        var oldest = rendererOrder.shift();
        if (!renderers[oldest]) continue;
        renderers[oldest].detach();
        delete renderers[oldest];
      }
      return renderer;
    }

    function releaseRenderers(active) {
      Object.keys(renderers).forEach(function (key) {
        if (active[key]) return;
        renderers[key].detach();
        delete renderers[key];
        rendererOrder = rendererOrder.filter(function (item) { return item !== key; });
      });
    }

    function eachRenderer(action, argument) {
      Object.keys(renderers).forEach(function (key) {
        var renderer = renderers[key];
        if (!renderer) return;
        try {
          if (argument === undefined) renderer[action]();
          else renderer[action](argument);
        } catch (error) {
          // 单个页面的异常不影响其他页面。
        }
      });
    }

    function reset() {
      eachRenderer("detach");
      renderers = {};
      rendererOrder = [];
      pageKey = "";
      status.page = 0;
      status.totalBlocks = 0;
      status.translatedBlocks = 0;
      status.clippedBlocks = 0;
      status.pending = 0;
    }

    function loadBlocks(dc, pageNo, view) {
      var key = String(dc.docMd5) + ":" + pageNo;
      if (blocksCache[key]) return blocksCache[key];
      var bounds = MNITGeometry.rect(view.bounds);
      var media = bounds
        ? MNITGeometry.nativeRect(MNITPageFinder.read(view, "mediaRect"))
        : null;
      if (!media) return null;
      var rows = dc.document.textContentsForPageNo(pageNo);
      var list = MNITTextBlocks.build(rows, media);
      blocksCache[key] = list;
      blocksOrder.push(key);
      while (blocksOrder.length > 8) delete blocksCache[blocksOrder.shift()];
      return list;
    }

    function refresh() {
      if (!enabled) return false;
      var dc = documentController();
      if (!dc || !dc.document) {
        reset();
        return false;
      }
      if (dc.isSelectionText) {
        eachRenderer("hide");
        return false;
      }
      var currentPageNo = Number(dc.currPageNo);
      var docMd5 = String(dc.docMd5);
      var key = docMd5 + ":" + currentPageNo;
      if (key !== pageKey) {
        requests.cancelPage(pageKey);
        requests.cancelPrefetch();
        pageKey = key;
        status.lastError = "";
      }
      var windowBounds = null;
      var candidates = [];
      MNITPageFinder.listPages(dc.view).forEach(function (item) {
        if (!item.view || item.view.hidden) return;
        var rect = MNITOverlayBounds.windowRect(item.view);
        if (!rect) return;
        if (!windowBounds) windowBounds = MNITOverlayBounds.windowBounds(item.view);
        if (!windowBounds) return;
        if (rect.y >= windowBounds.height) return;
        if (rect.y + rect.height <= 0) return;
        candidates.push({ pageNo: item.pageNo, view: item.view });
      });
      if (!candidates.length) {
        releaseRenderers({});
        status.page = 0;
        return false;
      }
      var active = {};
      var currentBlocks = [];
      candidates.forEach(function (candidate) {
        var pageNo = candidate.pageNo;
        if (!isFinite(pageNo) || pageNo < 1) return;
        var bounds = MNITGeometry.rect(candidate.view.bounds);
        var media = bounds
          ? MNITGeometry.nativeRect(MNITPageFinder.read(candidate.view, "mediaRect"))
          : null;
        if (!bounds || !media) return;
        if (Number(MNITPageFinder.read(candidate.view, "rotation")) !== 0) return;
        var pageBlocks = loadBlocks(dc, pageNo, candidate.view);
        if (!pageBlocks.length) return;
        active[String(pageNo)] = true;
        var renderer = rendererFor(pageNo);
        var layers = MNITPageFinder.layers(candidate.view, bounds);
        var signature = MNITPageFinder.signature(candidate.view, docMd5, pageNo, layers);
        renderer.attach(candidate.view, bounds, signature);
        requests.request(dc, pageNo, pageBlocks);
        var result = renderer.render(pageBlocks, docMd5, pageNo, media, bounds);
        if (pageNo === currentPageNo) {
          currentBlocks = pageBlocks;
          status.page = pageNo;
          status.totalBlocks = pageBlocks.length;
          status.translatedBlocks = result.translated;
          status.clippedBlocks = result.clipped;
        }
      });
      releaseRenderers(active);
      var pending = 0;
      currentBlocks.forEach(function (block) {
        if (!config.service.get(docMd5, currentPageNo, block.text)) pending++;
      });
      status.pending = pending;
      if (!pending) requests.prefetch(dc, currentPageNo + 1);
      return true;
    }

    function start() {
      enabled = true;
      refresh();
      if (!timer) timer = NSTimer.scheduledTimerWithTimeInterval(0.6, true, refresh);
    }

    function suspend() {
      if (timer) timer.invalidate();
      timer = null;
      requests.cancelPage(pageKey);
      eachRenderer("detach");
    }

    function resume() {
      if (!enabled) return;
      start();
    }

    function stop() {
      enabled = false;
      requests.cancelPage(pageKey);
      suspend();
      reset();
    }

    var lastProvider = config.getSettings().provider;

    function setSettings() {
      var settings = config.getSettings();
      if (settings.provider !== lastProvider) {
        lastProvider = settings.provider;
        requests.reset();
        status.lastError = "";
      }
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
      start: start,
      stop: stop,
      suspend: suspend,
      resume: resume,
      refresh: refresh,
      peek: function (state) {
        eachRenderer("peek", Number(state));
      },
      setSettings: setSettings,
      snapshot: snapshot,
      cleanup: stop,
      isEnabled: function () { return enabled; },
    };
  }

  return { create: create };
});
