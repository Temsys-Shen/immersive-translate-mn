(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPeekAnchor = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 按钮的停靠位：八个位置，按文档区边界取点。

  var SIZE = 40;
  var EDGE = 12;
  var BLOCK_MARGIN = 10;

  // 文档区边界：优先取按钮所在区域，其次取宿主视图的边界。
  function boundsOf(area, host) {
    if (area && Number(area.width) > 0 && Number(area.height) > 0) {
      return { x: Number(area.x) || 0, y: Number(area.y) || 0, width: Number(area.width), height: Number(area.height) };
    }
    if (host && host.bounds) {
      var box = host.bounds;
      if (isFinite(Number(box.width)) && isFinite(Number(box.height)) &&
          Number(box.width) > 0 && Number(box.height) > 0) {
        return { x: Number(box.x) || 0, y: Number(box.y) || 0, width: Number(box.width), height: Number(box.height) };
      }
    }
    return { x: 0, y: 0, width: SIZE, height: SIZE };
  }

  // 停靠点对应的按钮矩形。
  function frame(bounds, blocks, index) {
    var resolved = MNITPeekAnchors.resolve(bounds, SIZE, EDGE, blocks, BLOCK_MARGIN, index);
    var list = MNITPeekAnchors.points(bounds, SIZE, EDGE);
    var point = list[resolved] || list[MNITPeekAnchors.DEFAULT_ANCHOR];
    return { x: point.x, y: point.y, width: SIZE, height: SIZE };
  }

  // 离当前位置最近的停靠位。
  function nearest(bounds, blocks, current) {
    return MNITPeekAnchors.nearest(bounds, SIZE, EDGE, blocks, BLOCK_MARGIN, current);
  }

  return { boundsOf: boundsOf, frame: frame, nearest: nearest, SIZE: SIZE, EDGE: EDGE, BLOCK_MARGIN: BLOCK_MARGIN };
});
