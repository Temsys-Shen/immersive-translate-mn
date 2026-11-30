(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionLayout = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 浮层落位的纯计算：不触碰原生对象，便于单元测试。
  // 规则见 DESIGN.md 的「选区翻译浮层」一节。

  var SAFE = 12;
  var GAP = 8;
  var BUTTON = 28;
  var PANEL_WIDTH = 300;
  var PANEL_MAX = 320;
  // 宽度跟随选区时，最小值只需容得下底栏两个开关。
  var PANEL_MIN = 120;
  // 按钮与选区边缘的间隙，比面板的间距小，两者靠得太远会显得脱节。
  var BUTTON_GAP = 4;
  // 按钮落在选区右下角内侧时，与右边缘、下边缘各留的距离。
  var BUTTON_INSET = 4;
  // 选区过矮时按钮上沿允许高出选区上边缘的距离。
  var BUTTON_OVERSHOOT = 8;
  // 选区宽度小于该值时，右下角内侧放不下按钮，退回外侧候选位。
  var BUTTON_MIN_WIDTH = BUTTON + BUTTON_INSET;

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

  // 选区右下角内侧的按钮矩形：右边缘与下边缘各内缩 4 像素。
  // 选区过窄时返回空。选区过矮时按钮放不进选区，
  // 按钮整体下移，上沿最多高出选区 8 像素。
  function innerFrame(selection) {
    if (!selection || !(selection.width >= BUTTON_MIN_WIDTH)) return null;
    var x = selection.x + selection.width - BUTTON - BUTTON_INSET;
    var bottom = selection.y + selection.height;
    var top = bottom - BUTTON - BUTTON_INSET;
    var topLimit = selection.y - BUTTON_OVERSHOOT;
    if (top < topLimit) top = topLimit;
    return { x: x, y: top, width: BUTTON, height: BUTTON };
  }

  // 按钮优先落在选区右下角内侧，横向与纵向都按视口安全边距夹紧。
  // 内侧位置被避让条带挡住，或选区窄到放不下按钮时，退回外侧候选位：
  // 右下外侧、左下外侧、右上外侧、左上外侧。四个候选位都落空时返回空。
  function buttonFrame(selection, viewport, blocks) {
    if (!selection || !viewport) return null;
    var maxX = viewport.width - BUTTON - SAFE;
    var maxY = viewport.height - BUTTON - SAFE;
    var inner = innerFrame(selection);
    if (inner) {
      var box = {
        x: clamp(inner.x, SAFE, maxX),
        y: clamp(inner.y, SAFE, maxY),
        width: BUTTON,
        height: BUTTON,
      };
      if (!blocked(box, blocks)) return box;
    }
    var below = selection.y + selection.height + BUTTON_GAP;
    var right = selection.x + selection.width + BUTTON_GAP;
    var left = selection.x - BUTTON_GAP - BUTTON;
    var candidates = [
      { x: right, y: below },
      { x: left, y: below },
      { x: right, y: selection.y - BUTTON_GAP - BUTTON },
      { x: left, y: selection.y - BUTTON_GAP - BUTTON },
    ];
    // 先找完全落在安全边距内的候选位；夹紧会掩盖越界，因此越界的候选位直接跳过。
    for (var index = 0; index < candidates.length; index += 1) {
      var spot = candidates[index];
      if (spot.x < SAFE || spot.x > maxX || spot.y < SAFE || spot.y > maxY) continue;
      var frame = { x: spot.x, y: spot.y, width: BUTTON, height: BUTTON };
      if (!blocked(frame, blocks)) return frame;
    }
    // 四个候选位都放不下时，按第一个候选位夹紧，保证按钮仍可见。
    var fallback = {
      x: clamp(candidates[0].x, SAFE, maxX),
      y: clamp(candidates[0].y, SAFE, maxY),
      width: BUTTON,
      height: BUTTON,
    };
    return blocked(fallback, blocks) ? null : fallback;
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

  // 面板优先在选区下方展开；下方空间不足时翻到上方；
  // 两侧都不足时取空间较大的一侧，并把高度压缩到可用空间。
  // 翻到上方时底边让开按钮上沿，避免按钮压住面板。
  function panelFrame(selection, viewport, height, blocks, reserved) {
    if (!selection || !viewport) return null;
    var width = panelWidth(viewport, selection);
    var wanted = Math.min(Math.max(height, PANEL_MIN), PANEL_MAX);
    var belowTop = selection.y + selection.height + GAP;
    var belowRoom = viewport.height - SAFE - belowTop;
    var aboveBottom = selection.y - GAP;
    if (reserved) aboveBottom = Math.min(aboveBottom, reserved.y - GAP);
    var aboveRoom = aboveBottom - SAFE;
    var x = horizontal(selection, viewport, width);
    var options = [
      { y: belowTop, room: belowRoom },
      { y: aboveBottom - wanted, room: aboveRoom },
    ];
    for (var index = 0; index < options.length; index += 1) {
      var option = options[index];
      if (option.room < wanted) continue;
      var frame = { x: x, y: clamp(option.y, SAFE, viewport.height - wanted - SAFE), width: width, height: wanted };
      if (!blocked(frame, blocks)) return frame;
    }
    // 两侧都放不下：取空间较大的一侧，高度按可用空间压缩。
    var below = belowRoom >= aboveRoom;
    var room = Math.max(below ? belowRoom : aboveRoom, 0);
    var finalHeight = Math.min(wanted, room);
    if (finalHeight < PANEL_MIN) return null;
    var y = below ? belowTop : aboveBottom - finalHeight;
    return { x: x, y: clamp(y, SAFE, viewport.height - finalHeight - SAFE), width: width, height: finalHeight };
  }

  return {
    SAFE: SAFE,
    GAP: GAP,
    BUTTON: BUTTON,
    BUTTON_GAP: BUTTON_GAP,
    BUTTON_INSET: BUTTON_INSET,
    BUTTON_OVERSHOOT: BUTTON_OVERSHOOT,
    BUTTON_MIN_WIDTH: BUTTON_MIN_WIDTH,
    PANEL_WIDTH: PANEL_WIDTH,
    PANEL_MAX: PANEL_MAX,
    PANEL_MIN: PANEL_MIN,
    buttonFrame: buttonFrame,
    panelFrame: panelFrame,
    panelWidth: panelWidth,
  };
});
