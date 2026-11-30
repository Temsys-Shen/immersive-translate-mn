(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionLayout = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 浮层落位的纯计算：不触碰原生对象，便于单元测试。
  // 规则见 DESIGN.md 的「选区翻译浮层」一节。

  var SAFE = 12;
  var GAP = 8;
  var PANEL_WIDTH = 300;
  var PANEL_MAX = 320;
  // 宽度跟随选区时，最小值只需容得下底栏两个开关。
  var PANEL_MIN = 120;

  function clamp(value, low, high) {
    if (high < low) return low;
    return Math.max(low, Math.min(value, high));
  }

  function overlaps(left, right) {
    return left.x < right.x + right.width && right.x < left.x + left.width &&
      left.y < right.y + right.height && right.y < left.y + left.height;
  }

  function blocked(frame, blocks) {
    for (var index = 0; index < (blocks || []).length; index += 1) {
      if (overlaps(frame, blocks[index])) return true;
    }
    return false;
  }

  // 面板宽度与选区相同：窄选区不拉伸，宽选区不超出视口。
  // 上限取视口可用宽度，不设固定宽度，否则宽选区会被压窄。
  function panelWidth(viewport, selection) {
    var limit = Math.max(PANEL_MIN, viewport.width - SAFE * 2);
    if (!selection || !(selection.width > 0)) return Math.min(PANEL_WIDTH, limit);
    return Math.max(PANEL_MIN, Math.min(selection.width, limit));
  }

  function horizontal(selection, viewport, width) {
    return clamp(selection.x, SAFE, viewport.width - width - SAFE);
  }

  // 面板紧邻选区正上方：面板底边距选区上边缘 GAP 像素，水平方向与选区左边缘对齐。
  // 上方空间不足时翻到选区下方；两侧都不足时取空间较大的一侧，并把高度压缩到可用空间。
  function panelFrame(selection, viewport, height, blocks) {
    if (!selection || !viewport) return null;
    var width = panelWidth(viewport, selection);
    var wanted = Math.min(Math.max(height, PANEL_MIN), PANEL_MAX);
    var aboveBottom = selection.y - GAP;
    var aboveRoom = aboveBottom - SAFE;
    var belowTop = selection.y + selection.height + GAP;
    var belowRoom = viewport.height - SAFE - belowTop;
    var x = horizontal(selection, viewport, width);
    var options = [
      { y: aboveBottom - wanted, room: aboveRoom },
      { y: belowTop, room: belowRoom },
    ];
    for (var index = 0; index < options.length; index += 1) {
      var option = options[index];
      if (option.room < wanted) continue;
      var frame = { x: x, y: clamp(option.y, SAFE, viewport.height - wanted - SAFE), width: width, height: wanted };
      if (!blocked(frame, blocks)) return frame;
    }
    // 两侧都放不下：取空间较大的一侧，高度按可用空间压缩。
    var above = aboveRoom >= belowRoom;
    var room = Math.max(above ? aboveRoom : belowRoom, 0);
    var finalHeight = Math.min(wanted, room);
    if (finalHeight < PANEL_MIN) return null;
    var y = above ? aboveBottom - finalHeight : belowTop;
    return { x: x, y: clamp(y, SAFE, viewport.height - finalHeight - SAFE), width: width, height: finalHeight };
  }

  return {
    SAFE: SAFE,
    GAP: GAP,
    PANEL_WIDTH: PANEL_WIDTH,
    PANEL_MAX: PANEL_MAX,
    PANEL_MIN: PANEL_MIN,
    panelFrame: panelFrame,
    panelWidth: panelWidth,
  };
});
