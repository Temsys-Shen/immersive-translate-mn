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
  // 宽度跟随选区时，最小值只需容得下底栏的用量文字。
  var PANEL_MIN = 120;

  function clamp(value, low, high) {
    if (high < low) return low;
    return Math.max(low, Math.min(value, high));
  }

  function overlaps(left, right) {
    return left.x < right.x + right.width && right.x < left.x + left.width &&
      left.y < right.y + right.height && right.y < left.y + left.height;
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

  // 顶边与选区齐平，高度按内容向下展开。
  // 命中避让条带时下移到条带底边之下，再判定一次，避免连续条带叠加。
  // 最后按视口夹紧：对齐让位于不越界。
  function topFor(selection, viewport, frame, blocks) {
    var top = selection.y;
    var list = blocks || [];
    for (var pass = 0; pass < 2; pass += 1) {
      var moved = false;
      for (var index = 0; index < list.length; index += 1) {
        var bar = list[index];
        if (!bar) continue;
        var box = { x: frame.x, y: top, width: frame.width, height: frame.height };
        if (!overlaps(box, bar)) continue;
        var below = bar.y + bar.height + GAP;
        if (below > top) {
          top = below;
          moved = true;
        }
      }
      if (!moved) break;
    }
    return clamp(top, SAFE, viewport.height - frame.height - SAFE);
  }

  // limit 为形态自身的高度上限。图片面板按图片比例定高，不受 320 约束，
  // 因此由调用方传 0 表示只受视口可用高度限制；省略时沿用 PANEL_MAX。
  function panelFrame(selection, viewport, height, blocks, limit) {
    if (!selection || !viewport) return null;
    var cap = limit === undefined ? PANEL_MAX : Number(limit);
    var width = panelWidth(viewport, selection);
    var room = viewport.height - SAFE * 2;
    if (room < PANEL_MIN) return null;
    var wanted = Math.max(height, PANEL_MIN);
    if (isFinite(cap) && cap > 0) wanted = Math.min(wanted, cap);
    var finalHeight = Math.min(wanted, room);
    var x = horizontal(selection, viewport, width);
    var y = topFor(selection, viewport, { x: x, width: width, height: finalHeight }, blocks);
    return { x: x, y: y, width: width, height: finalHeight };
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
