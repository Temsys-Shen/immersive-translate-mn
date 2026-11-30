(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionScene = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 场景查询：把「当前学习控制器、文档控制器、宿主视图、视口、避让条带、页面视图」
  // 这几项读取集中在一处，供服务层与调试命令共用。

  function studyController(win) {
    try {
      return Application.sharedInstance().studyController(win);
    } catch (error) {
      return null;
    }
  }

  function docController(study) {
    try {
      var reader = study && study.readerController;
      return reader ? reader.currentDocumentController : null;
    } catch (error) {
      return null;
    }
  }

  // 浮层挂在文档页视图层上，与既有的原文对照按钮同一层级：
  // 窗口层的触摸会被文档视图接管，页视图层才能稳定收到点击。
  function hostView(study, pageNo) {
    var page = pageViewFor(study, pageNo);
    if (page) return page;
    if (!study) return null;
    try {
      return study.view || null;
    } catch (error) {
      return null;
    }
  }

  // 视口取宿主自身的边界。宿主是页面视图，浮层与选区同在页面坐标中比较。
  function viewportOf(host) {
    if (!host) return null;
    try {
      return MNITGeometry.rect(host.bounds);
    } catch (error) {
      return null;
    }
  }

  // 页面视图的滚动位置：浮层挂在页面视图上会随页面移动，
  // 这里读取内容偏移，用于判断页面是否已经滚动。
  function scrollOffset(host) {
    if (!host) return null;
    try {
      var scroll = host.superview;
      while (scroll) {
        var offset = scroll.contentOffset;
        if (offset) return { x: Number(offset.x) || 0, y: Number(offset.y) || 0 };
        scroll = scroll.superview;
      }
    } catch (error) {
      return null;
    }
    return null;
  }

  // 选区矩形的坐标空间判定需要窗口视口，浮层摆放使用宿主坐标。
  function windowViewport(host) {
    if (!host) return null;
    var bounds = MNITOverlayBounds.windowBounds(host);
    if (bounds) return bounds;
    try {
      return MNITGeometry.rect(host.bounds);
    } catch (error) {
      return null;
    }
  }

  // 选区矩形统一换算到宿主（页面视图）坐标。
  // resolve 返回的矩形一律是窗口坐标，浮层挂在页面视图上，需要换算一次。
  function toHostSpace(resolved, host) {
    if (!resolved) return null;
    return MNITSelectionRect.toHost(resolved.rect, host) || resolved.rect;
  }

  // 页面媒体尺寸：版面块坐标以它为基准。
  function pageMedia(pageView) {
    if (!pageView) return null;
    try {
      var value = MNITPageFinder.read(pageView, "mediaRect");
      return MNITGeometry.nativeRect(value);
    } catch (error) {
      return null;
    }
  }

  // 宿主坐标换算到媒体坐标：版面块以媒体尺寸为基准。
  function toMediaSpace(rect, pageView, media) {
    if (!rect || !pageView || !media) return null;
    try {
      var bounds = MNITGeometry.rect(pageView.bounds);
      if (!bounds || !(bounds.width > 0) || !(bounds.height > 0)) return null;
      return {
        x: (rect.x - bounds.x) * media.width / bounds.width,
        y: (rect.y - bounds.y) * media.height / bounds.height,
        width: rect.width * media.width / bounds.width,
        height: rect.height * media.height / bounds.height,
      };
    } catch (error) {
      return null;
    }
  }

  function pageViewFor(study, pageNo) {
    if (!study || !study.readerController) return null;
    try {
      var root = study.readerController.view;
      if (!root) return null;
      return MNITPageFinder.findPage(root, pageNo);
    } catch (error) {
      return null;
    }
  }

  // 避让条带按窗口坐标计算：顶栏属于窗口层，与页面视图坐标不同源。
  // 浮层挂在页面视图上时，条带坐标先换算到页面视图，避免误挡按钮。
  function chromeBlocks(host) {
    if (!host) return [];
    var bars;
    try {
      bars = MNITChromeInsets.blocks(host, host);
    } catch (error) {
      bars = [];
    }
    if (!bars.length) return bars;
    var window = null;
    try {
      window = host.window || null;
    } catch (error) {
      window = null;
    }
    if (!window) return [];
    return bars.map(function (bar) {
      try {
        var value = host.convertRectFromView(bar, window);
        if (!value) return bar;
        var rect = MNITGeometry.rect(value);
        return rect || bar;
      } catch (error) {
        return bar;
      }
    });
  }

  // 窗口层宿主：浮层挂在窗口上，不随页面视图的排版与缩放移动。
  // 页面视图是宿主管理的 PDF 内容层，挂在其上的子视图会被重新布局挪走。
  function windowHost(study, pageNo) {
    var page = pageViewFor(study, pageNo);
    if (!page) return null;
    try {
      return page.window || null;
    } catch (error) {
      return null;
    }
  }

  // 窗口层避让条带：浮层挂在窗口层时，条带坐标须与之一致。
  function windowBlocks(windowHost) {
    if (!windowHost) return [];
    try {
      return MNITChromeInsets.blocks(windowHost, windowHost);
    } catch (error) {
      return [];
    }
  }

  // 阅读区：当前页在窗口中的可见部分。按钮全局浮动，落在该区域右下角。
  function readingArea(pageView, windowHost) {
    if (!pageView) return null;
    var rect;
    try {
      rect = MNITOverlayBounds.windowRect(pageView);
    } catch (error) {
      rect = null;
    }
    if (!rect || !windowHost) return rect;
    var bounds;
    try {
      bounds = MNITOverlayBounds.windowBounds(windowHost);
    } catch (error) {
      bounds = null;
    }
    if (!bounds) return rect;
    return MNITGeometry.intersect(rect, bounds) || rect;
  }

  // 页面视图锚点：矩形读取失败时，退到可见页面右上角，保证按钮仍可出现。
  function pageAnchor(study, viewport) {
    if (!viewport) return null;
    var root;
    try {
      root = study && study.readerController ? study.readerController.view : null;
    } catch (error) {
      root = null;
    }
    if (!root) return null;
    var pages;
    try {
      pages = MNITPageFinder.listPages(root);
    } catch (error) {
      pages = [];
    }
    var best = null;
    for (var index = 0; index < pages.length; index += 1) {
      var page = pages[index];
      if (!page || !page.view || page.view.hidden) continue;
      var rect = MNITGeometry.rect(page.view.bounds);
      if (!rect) continue;
      if (!best || rect.width * rect.height > best.width * best.height) best = rect;
    }
    if (!best) return null;
    return { x: best.width * 0.7, y: 40, width: 1, height: 1 };
  }

  return {
    studyController: studyController,
    docController: docController,
    hostView: hostView,
    windowHost: windowHost,
    windowBlocks: windowBlocks,
    readingArea: readingArea,
    viewportOf: viewportOf,
    scrollOffset: scrollOffset,
    windowViewport: windowViewport,
    pageViewFor: pageViewFor,
    pageMedia: pageMedia,
    toMediaSpace: toMediaSpace,
    toHostSpace: toHostSpace,
    chromeBlocks: chromeBlocks,
    pageAnchor: pageAnchor,
  };
});