(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITOverlayRender = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function create(deps) {
    var config = deps.config;
    var pool = deps.pool;
    var precise = deps.precise;
    var requests = deps.requests;
    var status = deps.status;
    var blocksCache = {};
    var blocksOrder = [];

    function peek() {
      return deps.getPeek();
    }

    function load(dc, pageNo, view) {
      var key = String(dc.docMd5) + ":" + pageNo;
      if (blocksCache[key]) return blocksCache[key];
      var bounds = MNITGeometry.rect(view.bounds);
      var media = bounds
        ? MNITGeometry.nativeRect(MNITPageFinder.read(view, "mediaRect"))
        : null;
      if (!media) return null;
      var rows = dc.document.textContentsForPageNo(pageNo);
      try {
        if (String(NSUserDefaults.standardUserDefaults().stringForKey("top.museday.imtrans.textDump") || "") === "1") {
          MNITTextLayerDump.dump(dc, pageNo, String(Application.sharedInstance().documentPath) + "/.plugin/top.museday.imtrans/textlayer-" + pageNo + ".json");
        }
      } catch (error) { /* dump */ }
      var list = MNITTextBlocks.build(rows, media);
      try {
        var probe = {
          pageNo: pageNo,
          rowGroups: (rows || []).length,
          firstRowChars: (rows && rows[0] && rows[0].length) || 0,
          firstRowSample: (rows && rows[0] ? rows[0].slice(0, 3).map(function (item) {
            return { char: item.char, rect: MNITGeometry.nativeRect(item.rect) };
          }) : []),
          blocks: list.length,
          sample: list.slice(0, 3).map(function (item) {
            return { text: String(item.text).slice(0, 40), rect: item.rect, height: item.height, lines: item.lines };
          }),
          media: media,
        };
        var base = String(Application.sharedInstance().documentPath) + "/.plugin/top.museday.imtrans/textlayer.log";
        var dir = base.slice(0, base.lastIndexOf("/"));
        try { NSFileManager.defaultManager().createDirectoryAtPathWithIntermediateDirectoriesAttributes(dir, true, null); } catch (error) { /* exists */ }
        var previous = "";
        try { previous = String(NSString.stringWithContentsOfFileEncoding(base, 4) || ""); } catch (error) { previous = ""; }
        var data = NSData.dataWithStringEncoding(previous + JSON.stringify(probe) + "\n", 4);
        if (data) data.writeToFileAtomically(base, true);
      } catch (error) { /* probe */ }
      try {
        var probe = {
          pageNo: pageNo,
          rowGroups: (rows || []).length,
          firstRowChars: (rows && rows[0] && rows[0].length) || 0,
          firstRowSample: (rows && rows[0] ? rows[0].slice(0, 3).map(function (item) {
            return { char: item.char, rect: MNITGeometry.nativeRect(item.rect) };
          }) : []),
          blocks: list.length,
          sample: list.slice(0, 3).map(function (item) {
            return { text: String(item.text).slice(0, 40), rect: item.rect, height: item.height, lines: item.lines };
          }),
          media: media,
        };
        NSUserDefaults.standardUserDefaults().setObjectForKey(JSON.stringify(probe).slice(0, 900), "top.museday.imtrans.textProbe");
      } catch (error) { /* probe */ }
      blocksCache[key] = list;
      blocksOrder.push(key);
      while (blocksOrder.length > 8) delete blocksCache[blocksOrder.shift()];
      return list;
    }

    function currentDoc() {
      var study = Application.sharedInstance().studyController(config.getWindow());
      return study && study.readerController ? study.readerController.currentDocumentController : null;
    }

    function scan(pages, windowBounds) {
      var candidates = [];
      pages.forEach(function (item) {
        if (!item.view || item.view.hidden) return;
        var rect = MNITOverlayBounds.windowRect(item.view);
        if (!rect) return;
        if (rect.y >= windowBounds.height) return;
        if (rect.y + rect.height <= 0) return;
        candidates.push({ pageNo: item.pageNo, view: item.view, rect: rect });
      });
      return candidates;
    }

    function hostWindowOf(candidates) {
      var hostW = null;
      candidates.forEach(function (candidate) {
        if (hostW) return;
        try { if (candidate.view.window) hostW = candidate.view.window; } catch (error) { hostW = null; }
      });
      if (!hostW) {
        try {
          var study = Application.sharedInstance().studyController(config.getWindow());
          hostW = study && study.view;
        } catch (error) { hostW = null; }
      }
      return hostW;
    }

    function renderPrecise(candidates, currentPageNo, docMd5, windowBounds) {
      var pr = precise.update(candidates, currentPageNo, docMd5);
      pool.release({});
      status.page = currentPageNo;
      if (pr.current) {
        status.totalBlocks = pr.current.total;
        status.translatedBlocks = pr.current.translated;
        status.clippedBlocks = 0;
      }
      status.pending = pr.pending;
      // 成功重试后清掉残留的错误提示，避免面板长期挂着旧失败。
      status.lastError = pr.error || "";
      var hostW = hostWindowOf(candidates);
      var region = MNITOverlayRegion.compute(candidates, windowBounds, hostW, hostW);
      var busy = pr.pending > 0;
      var button = peek();
      button.place(hostW, region, pr.translated > 0 || busy);
      if (typeof button.setBusy === "function") button.setBusy(busy);
      return true;
    }

    function renderFast(candidates, dc, currentPageNo, docMd5, windowBounds) {
      var active = {};
      var currentBlocks = [];
      var translatedSum = 0;
      var hostWindow = null;
      candidates.forEach(function (candidate) {
        var pageNo = candidate.pageNo;
        if (!isFinite(pageNo) || pageNo < 1) return;
        var bounds = MNITGeometry.rect(candidate.view.bounds);
        var media = bounds
          ? MNITGeometry.nativeRect(MNITPageFinder.read(candidate.view, "mediaRect"))
          : null;
        if (!bounds || !media) return;
        if (Number(MNITPageFinder.read(candidate.view, "rotation")) !== 0) return;
        var recognized = config.getPageBlocks
          ? config.getPageBlocks(docMd5, pageNo)
          : null;
        if (!recognized || recognized.status !== "ready") return;
        var pageBlocks = MNITPageBlocks.toFastBlocks(recognized.blocks);
        if (!pageBlocks.length) return;
        active[String(pageNo)] = true;
        var renderer = pool.rendererFor(pageNo);
        var layers = MNITPageFinder.layers(candidate.view, bounds);
        var signature = MNITPageFinder.signature(candidate.view, docMd5, pageNo, layers);
        renderer.attach(candidate.view, bounds, signature);
        if (requests) requests.request(dc, pageNo, pageBlocks);
        var result = renderer.render(pageBlocks, docMd5, pageNo, media, bounds);
        translatedSum += result.translated;
        if (!hostWindow) {
          try {
            if (candidate.view.window) hostWindow = candidate.view.window;
          } catch (error) {
            hostWindow = null;
          }
        }
        if (pageNo === currentPageNo) {
          currentBlocks = pageBlocks;
          status.page = pageNo;
          status.totalBlocks = pageBlocks.length;
          status.translatedBlocks = result.translated;
          status.clippedBlocks = result.clipped;
        }
      });
      pool.release(active);
      var studyView;
      try {
        var study = Application.sharedInstance().studyController(config.getWindow());
        studyView = study && study.view;
      } catch (error) { studyView = null; }
      if (!hostWindow) hostWindow = studyView;
      var region = MNITOverlayRegion.compute(candidates, windowBounds, hostWindow, studyView);
      var button = peek();
      button.place(hostWindow, region, translatedSum > 0);
      // 快速模式不承担页面级进度，切换模式后眼睛立即停止往复变化。
      if (typeof button.setBusy === "function") button.setBusy(false);
      var pending = 0;
      currentBlocks.forEach(function (block) {
        if (!config.service.get(docMd5, currentPageNo, block.text)) pending++;
      });
      status.pending = pending;
      return true;
    }

    function setRequests(value) {
      requests = value;
    }

    function resetCache() {
      blocksCache = {};
      blocksOrder = [];
    }

    return {
      load: load,
      currentDoc: currentDoc,
      scan: scan,
      renderPrecise: renderPrecise,
      renderFast: renderFast,
      setRequests: setRequests,
      resetCache: resetCache,
    };
  }

  return { create: create };
});
