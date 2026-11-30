(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPeekDrag = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 按钮的拖动：从触摸起点按位移 1:1 移动，拖动开始即时响应。
  // 拖动结束按最近的停靠位归位，停靠位写回设置。

  var SIZE = 40;
  var EDGE = 12;
  var BLOCK_MARGIN = 10;

  function translationOf(recognizer, host, view) {
    var moved = null;
    if (recognizer && typeof recognizer.translationInView === "function") {
      try { moved = recognizer.translationInView(host); } catch (error) { moved = null; }
      if (!moved) { try { moved = recognizer.translationInView(view); } catch (error) { moved = null; } }
    }
    if (!moved) return { x: 0, y: 0 };
    var x = Number(moved.x);
    var y = Number(moved.y);
    return { x: isFinite(x) ? x : 0, y: isFinite(y) ? y : 0 };
  }

  function create(hooks) {
    var dragging = false;
    var panStart = null;

    function begin() {
      dragging = true;
      panStart = { x: hooks.frame().x, y: hooks.frame().y };
      hooks.onDragStart();
    }

    function move(recognizer) {
      if (!dragging || !panStart) return;
      var moved = translationOf(recognizer, hooks.host(), hooks.view());
      var bounds = hooks.bounds();
      var x = Math.max(bounds.x, Math.min(panStart.x + moved.x, bounds.x + bounds.width - SIZE));
      var y = Math.max(bounds.y, Math.min(panStart.y + moved.y, bounds.y + bounds.height - SIZE));
      hooks.setFrame({ x: x, y: y, width: SIZE, height: SIZE });
    }

    function end() {
      if (!dragging) return;
      dragging = false;
      panStart = null;
      var index = MNITPeekAnchors.nearest(hooks.bounds(), SIZE, EDGE, hooks.blocks(), BLOCK_MARGIN, hooks.frame());
      hooks.applyAnchor(index);
      hooks.onAnchor(index);
    }

    return {
      begin: begin,
      move: move,
      end: end,
      isDragging: function () { return dragging; },
    };
  }

  return { create: create, translationOf: translationOf };
});
