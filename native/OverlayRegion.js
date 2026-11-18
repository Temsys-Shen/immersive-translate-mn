(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITOverlayRegion = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 文档区：可见页面矩形与窗口边界的交集，并附带需要避让的顶栏、底栏条带。
  function compute(candidates, windowBounds, reference, rootView) {
    if (!candidates || !candidates.length || !windowBounds) return null;
    var rects = [];
    candidates.forEach(function (candidate) {
      var within = MNITGeometry.intersect(candidate.rect, windowBounds);
      if (within) rects.push(within);
    });
    var area = MNITGeometry.union(rects);
    if (!area || area.width <= 0 || area.height <= 0) return null;
    var blocks = [];
    if (reference && rootView) {
      try {
        blocks = MNITChromeInsets.blocks(reference, rootView);
      } catch (error) {
        blocks = [];
      }
    }
    return { x: area.x, y: area.y, width: area.width, height: area.height, blocks: blocks };
  }

  return { compute: compute };
});
