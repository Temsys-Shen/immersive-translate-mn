(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionTarget = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 选区到落位：读取场景、解析矩形、算出按钮位置。
  // 只做取值与计算，不改动任何视图。

  function inspect(scene, window) {
    var study = scene.studyController(window);
    var dc = scene.docController(study);
    if (!dc) return { ok: false, reason: "no-document" };
    var pageNo = Number(dc.currPageNo) || 0;
    var pageView = scene.pageViewFor(study, pageNo);
    var host = scene.hostView(study, pageNo);
    var viewport = scene.viewportOf(host);
    if (!host || !viewport) return { ok: false, reason: "no-host", dc: dc };
    return {
      ok: true,
      dc: dc,
      study: study,
      pageNo: pageNo,
      pageView: pageView,
      host: host,
      viewport: viewport,
      space: scene.windowViewport(host),
    };
  }

  // 选区矩形换算到宿主坐标；取不到时退到页面锚点。
  function resolve(scene, target) {
    var found = MNITSelectionRect.resolve(target.dc, target.pageView, target.space);
    if (found) {
      return { rect: scene.toHostSpace(found, target.host), space: found.space, raw: found.raw };
    }
    var rect = scene.pageAnchor(target.study, target.viewport);
    return rect ? { rect: rect, space: "anchor", raw: null } : null;
  }

  // 联调报告：能否取到选区、选区矩形落在哪个坐标空间、按钮当前位置。
  // 只读取，不改变任何状态。
  function report(scene, window, frameOf) {
    var target = inspect(scene, window);
    if (!target.ok) return { available: false, reason: target.reason };
    return {
      available: true,
      pageNo: target.pageNo,
      viewport: target.viewport,
      rect: MNITSelectionRect.inspect(target.dc, target.pageView, target.viewport),
      button: frameOf ? frameOf() : null,
    };
  }

  return { inspect: inspect, resolve: resolve, report: report };
});
