(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPeekControl = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 原文对照按钮：停靠在文档区的八个位置。长按显示原文；直接拖动改停靠点，拖动期间保持译文可见。
  var SIZE = 40;
  var EDGE = 12;
  var PRESS_ALPHA = 0.7;
  var LONG_PRESS = 0.22;
  var PEEK_MOVE = 12;
  var BLOCK_MARGIN = 10;

  function create(config) {
    config = config || {};
    var host = null;
    var view = null;
    var peekGesture = null;
    var panGesture = null;
    var area = null;
    var blocks = [];
    var anchorIndex = MNITPeekAnchors.DEFAULT_ANCHOR;
    var dragging = false;
    var panStart = null;
    var busy = false;
    var iconView = null;
    var breath = null;

    function surfaceColor(hex) {
      try {
        return UIColor.colorWithHexString(hex);
      } catch (error) {
        return null;
      }
    }

    function buildPeekGesture() {
      if (typeof UILongPressGestureRecognizer === "undefined" || !config.peekTarget) return null;
      try {
        var recognizer = new UILongPressGestureRecognizer(config.peekTarget, "handlePeekGesture:");
        recognizer.minimumPressDuration = LONG_PRESS;
        recognizer.allowableMovement = PEEK_MOVE;
        recognizer.cancelsTouchesInView = true;
        return recognizer;
      } catch (error) {
        return null;
      }
    }

    function buildPanGesture() {
      if (typeof UIPanGestureRecognizer === "undefined" || !config.peekTarget) return null;
      try {
        var recognizer = new UIPanGestureRecognizer(config.peekTarget, "handlePeekPan:");
        try {
          recognizer.minimumNumberOfTouches = 1;
          recognizer.maximumNumberOfTouches = 1;
        } catch (error) {
          // 触点数量限制属于优化项。
        }
        recognizer.cancelsTouchesInView = true;
        return recognizer;
      } catch (error) {
        return null;
      }
    }

    function build() {
      view = new UIView({ x: 0, y: 0, width: SIZE, height: SIZE });
      view.userInteractionEnabled = true;
      view.hidden = true;
      var surface = surfaceColor("#FFFFFF");
      if (surface) view.backgroundColor = surface;
      try {
        view.layer.cornerRadius = SIZE / 2;
        view.layer.borderWidth = 1;
        var border = surfaceColor("#D9D6CC");
        if (border) view.layer.borderColor = border;
        var shadow = surfaceColor("#000000");
        if (shadow) view.layer.shadowColor = shadow;
        view.layer.shadowOpacity = 0.16;
        view.layer.shadowRadius = 5;
        view.layer.shadowOffset = { width: 0, height: 2 };
      } catch (error) {
        // 圆角与阴影属于装饰，缺失时按钮仍可用。
      }
      iconView = MNITPeekIcon.build(config);
      breath = iconView ? MNITPeekBreath.create(iconView) : null;
      if (iconView) {
        var inset = (SIZE - MNITPeekIcon.ICON_SIZE) / 2;
        iconView.frame = { x: inset, y: inset, width: MNITPeekIcon.ICON_SIZE, height: MNITPeekIcon.ICON_SIZE };
        view.addSubview(iconView);
      }
      peekGesture = buildPeekGesture();
      if (peekGesture) view.addGestureRecognizer(peekGesture);
      panGesture = buildPanGesture();
      if (panGesture) view.addGestureRecognizer(panGesture);
      return view;
    }

    function hostBounds() {
      if (area && Number(area.width) > 0 && Number(area.height) > 0) {
        return { x: Number(area.x) || 0, y: Number(area.y) || 0, width: Number(area.width), height: Number(area.height) };
      }
      if (host && host.bounds) {
        var bounds = host.bounds;
        if (isFinite(Number(bounds.width)) && isFinite(Number(bounds.height)) &&
            Number(bounds.width) > 0 && Number(bounds.height) > 0) {
          return { x: Number(bounds.x) || 0, y: Number(bounds.y) || 0, width: Number(bounds.width), height: Number(bounds.height) };
        }
      }
      return { x: 0, y: 0, width: SIZE, height: SIZE };
    }

    function applyAnchor(index) {
      if (!view) return;
      var bounds = hostBounds();
      var resolved = MNITPeekAnchors.resolve(bounds, SIZE, EDGE, blocks, BLOCK_MARGIN, index);
      var list = MNITPeekAnchors.points(bounds, SIZE, EDGE);
      var point = list[resolved] || list[MNITPeekAnchors.DEFAULT_ANCHOR];
      view.frame = { x: point.x, y: point.y, width: SIZE, height: SIZE };
    }

    function mount(nextHost) {
      if (!view) build();
      if (nextHost === host) return;
      if (view.superview && typeof view.removeFromSuperview === "function") {
        try {
          view.removeFromSuperview();
        } catch (error) {
          // 宿主可能已释放该视图。
        }
      }
      host = nextHost;
      if (host && typeof host.addSubview === "function") {
        try {
          host.addSubview(view);
        } catch (error) {
          host = null;
        }
      }
      if (config.getAnchor) {
        try {
          anchorIndex = MNITPeekAnchors.clamp(config.getAnchor());
        } catch (error) {
          anchorIndex = MNITPeekAnchors.DEFAULT_ANCHOR;
        }
      }
    }

    function place(nextHost, region, visible) {
      mount(nextHost);
      if (!view) return;
      if (region && Number(region.width) > 0 && Number(region.height) > 0) {
        area = { x: Number(region.x) || 0, y: Number(region.y) || 0, width: Number(region.width), height: Number(region.height) };
        blocks = region.blocks && region.blocks.length ? region.blocks : [];
      }
      if (!peekGesture || !visible) {
        view.hidden = true;
        return;
      }
      if (!dragging) applyAnchor(anchorIndex);
      view.hidden = false;
      if (busy && !(breath && breath.isRunning())) startBusy();
      if (host && typeof host.bringSubviewToFront === "function") {
        try {
          host.bringSubviewToFront(view);
        } catch (error) {
          // 层级顺序属于显示细节。
        }
      }
    }

    function notifyPeek(hidden) {
      if (!config.onPeek) return;
      try { config.onPeek(hidden); } catch (error) { /* 原文显隐失败不影响按钮位置。 */ }
    }

    function notifyAnchor(index) {
      if (!config.onAnchor) return;
      try { config.onAnchor(index); } catch (error) { /* 停靠点持久化失败不影响本次交互。 */ }
    }

    function setPressed(value) {
      if (!view) return;
      try { view.alpha = value ? PRESS_ALPHA : 1; } catch (error) { /* 不透明度反馈属于装饰。 */ }
    }

    // 长按手势：只负责长按显示原文，不参与拖动。
    function handleGesture(state) {
      if (!view) return;
      if (state === 1) {
        setPressed(true);
        notifyPeek(true);
        return;
      }
      if (state === 3 || state === 4) {
        setPressed(false);
        notifyPeek(false);
      }
    }

    function translationOf(recognizer) {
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

    // 拖动手势：从触摸起点按位移 1:1 移动，拖动开始即时响应，且不隐藏译文。
    function handlePanGesture(state, recognizer) {
      if (!view) return;
      if (state === 1) {
        dragging = true;
        panStart = { x: view.frame.x, y: view.frame.y };
        setPressed(false);
        notifyPeek(false);
        return;
      }
      if (state === 2) {
        if (!dragging || !panStart) return;
        var moved = translationOf(recognizer);
        var bounds = hostBounds();
        var x = Math.max(bounds.x, Math.min(panStart.x + moved.x, bounds.x + bounds.width - SIZE));
        var y = Math.max(bounds.y, Math.min(panStart.y + moved.y, bounds.y + bounds.height - SIZE));
        view.frame = { x: x, y: y, width: SIZE, height: SIZE };
        return;
      }
      if (state === 3 || state === 4) {
        if (!dragging) return;
        dragging = false;
        panStart = null;
        anchorIndex = MNITPeekAnchors.nearest(hostBounds(), SIZE, EDGE, blocks, BLOCK_MARGIN, view.frame);
        applyAnchor(anchorIndex);
        notifyAnchor(anchorIndex);
      }
    }

    function startBusy() {
      if (!breath) return;
      try {
        breath.start();
      } catch (error) {
        // 动画能力缺失时保持图形原样，不影响按钮可用性。
      }
    }

    function stopBusy() {
      if (!breath) return;
      try {
        breath.stop();
      } catch (error) {
        // 停止失败时图形停在中途不透明度，下一次忙碌会重新起表。
      }
    }

    // 刷新循环每 0.6 秒调用一次，忙碌状态相同则不改动计时器，避免计时器叠加。
    function setBusy(value) {
      var next = Boolean(value);
      if (next === busy) return;
      busy = next;
      if (busy) startBusy(); else stopBusy();
    }

    function hide() { if (view) view.hidden = true; }

    function detach() {
      stopBusy();
      busy = false;
      if (view && view.superview && typeof view.removeFromSuperview === "function") {
        try {
          view.removeFromSuperview();
        } catch (error) {
          // 宿主可能已释放该视图。
        }
      }
      host = null;
    }

    return {
      place: place,
      hide: hide,
      setPressed: setPressed,
      setBusy: setBusy,
      handleGesture: handleGesture,
      handlePanGesture: handlePanGesture,
      detach: detach,
      isVisible: function () { return Boolean(view && !view.hidden); },
      getAnchor: function () { return anchorIndex; },
    };
  }

  return { create: create, SIZE: SIZE };
});
