(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPeekControl = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 常显的浮动按钮：停靠在文档区的八个位置，可直接拖动改停靠点。
  // 全文翻译开启时长按临时显示原文；关闭时点击切换选区翻译。
  var SIZE = 40;
  var EDGE = 12;
  var PRESS_ALPHA = 0.7;
  var LONG_PRESS = 0.22;
  var PEEK_MOVE = 12;
  var BLOCK_MARGIN = 10;
  // 选区翻译开启时的底色，与选区面板底栏的开关同色。
  var ACTIVE_BG = "#1F9D55";
  var SURFACE = "#FFFFFF";

  function create(config) {
    config = config || {};
    var host = null;
    var view = null;
    var peekGesture = null;
    var panGesture = null;
    var area = null;
    var blocks = [];
    var anchorIndex = MNITPeekAnchors.DEFAULT_ANCHOR;
    var busy = false;
    var iconView = null;
    var breath = null;
    // 选区翻译开启时底色变绿；全文翻译决定点击走哪条分支。
    var active = false;
    var peekMode = true;
    var tapGesture = null;
    // 拖动逻辑独立成模块，按钮只负责提供视图与边界。
    var drag = MNITPeekDrag.create({
      frame: function () { return view ? view.frame : { x: 0, y: 0, width: SIZE, height: SIZE }; },
      setFrame: function (next) { if (view) view.frame = next; },
      host: function () { return host; },
      view: function () { return view; },
      bounds: hostBounds,
      blocks: function () { return blocks; },
      applyAnchor: function (index) { anchorIndex = index; applyAnchor(index); },
      onAnchor: notifyAnchor,
      onDragStart: function () { /* 拖动状态由拖动模块自行记录。 */ },
    });

    function surfaceColor(hex) {
      try {
        return UIColor.colorWithHexString(hex);
      } catch (error) {
        return null;
      }
    }

    function buildTapGesture() {
      if (typeof UITapGestureRecognizer === "undefined" || !config.peekTarget) return null;
      try { return new UITapGestureRecognizer(config.peekTarget, "handlePeekTap:"); } catch (error) { return null; }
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

    function buildIcon() {
      if (!view) return;
      if (iconView && typeof iconView.removeFromSuperview === "function") {
        try { iconView.removeFromSuperview(); } catch (error) { /* 视图可能已释放。 */ }
      }
      if (breath) { try { breath.stop(); } catch (error) { /* 停止失败不影响换图。 */ } }
      var glyph = MNITPeekGlyph.build(config, peekMode);
      iconView = glyph.view;
      breath = glyph.breath;
      if (!iconView) return;
      MNITPeekGlyph.center(iconView, SIZE);
      view.addSubview(iconView);
      // 换图后按当前状态重新起表：呼吸只由 applyBusy 一处判定。
      applyBusy();
    }

    function build() {
      view = new UIView({ x: 0, y: 0, width: SIZE, height: SIZE });
      view.userInteractionEnabled = true;
      view.hidden = true;
      var surface = surfaceColor(SURFACE);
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
      buildIcon();
      peekGesture = buildPeekGesture();
      if (peekGesture) view.addGestureRecognizer(peekGesture);
      tapGesture = buildTapGesture();
      if (tapGesture) view.addGestureRecognizer(tapGesture);
      panGesture = buildPanGesture();
      if (panGesture) view.addGestureRecognizer(panGesture);
      applyActive();
      return view;
    }

    function hostBounds() {
      return MNITPeekAnchor.boundsOf(area, host);
    }

    function applyAnchor(index) {
      if (!view) return;
      view.frame = MNITPeekAnchor.frame(hostBounds(), blocks, index);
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
      // 按钮的显隐只看调用方给的 visible：
      // 手势缺失时按钮仍应出现，只是少了长按或拖动能力。
      if (!visible) {
        view.hidden = true;
        return;
      }
      if (!drag.isDragging()) applyAnchor(anchorIndex);
      view.hidden = false;
      applyBusy();
      if (host && typeof host.bringSubviewToFront === "function") {
        try {
          host.bringSubviewToFront(view);
        } catch (error) {
          // 层级顺序属于显示细节。
        }
      }
    }

    // 底色只有两态：active 为真时绿，否则白。
    // 什么时候该为绿由 SelectionMode 统一换算，按钮只按给定的值上色。
    function applyActive() {
      if (!view) return;
      var value = surfaceColor(active ? ACTIVE_BG : SURFACE);
      if (!value) return;
      try { view.backgroundColor = value; } catch (error) { /* 底色属于装饰。 */ }
    }

    // 由服务层设置：全文翻译开关决定图标与点击分支，active 决定底色。
    function setMode(options) {
      options = options || {};
      if (options.peekMode !== undefined && Boolean(options.peekMode) !== peekMode) {
        peekMode = Boolean(options.peekMode);
        // 换图之后呼吸按新状态重新判定：关闭全文翻译立即停表。
        buildIcon();
      }
      if (options.active !== undefined && Boolean(options.active) !== active) {
        active = Boolean(options.active);
        applyActive();
      }
    }

    // 点击：全文翻译关闭时切换选区翻译。
    function handleTap() {
      if (peekMode) return;
      if (!config.onToggle) return;
      try { config.onToggle(); } catch (error) { /* 切换失败不影响按钮可用。 */ }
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
    // 全文翻译关闭时该分支不生效，长按不再隐藏译文。
    function handleGesture(state) {
      if (!view) return;
      if (!peekMode) return;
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
        drag.begin();
        setPressed(false);
        notifyPeek(false);
        return;
      }
      if (state === 2) {
        drag.move(recognizer);
        return;
      }
      if (state === 3 || state === 4) {
        drag.end();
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

    // 呼吸只在全文翻译开启时成立：此时按钮表达的是全文译文的生成进度。
    // 全文翻译关闭时按钮不承载该进度，即使忙碌标志仍为真也不呼吸。
    // 该函数是呼吸启停的唯一判定点，图标重建、摆放与状态上报都经由此处。
    function applyBusy() {
      if (busy && peekMode) {
        if (!(breath && breath.isRunning())) startBusy();
        return;
      }
      stopBusy();
    }

    // 刷新循环每 0.6 秒调用一次。忙碌状态相同也走一遍判定：
    // applyBusy 自己保证计时器不叠加，这样重复上报不会漏掉状态切换。
    function setBusy(value) {
      busy = Boolean(value);
      applyBusy();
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
      setMode: setMode,
      handleGesture: handleGesture,
      handleTap: handleTap,
      handlePanGesture: handlePanGesture,
      detach: detach,
      isVisible: function () { return Boolean(view && !view.hidden); },
      getAnchor: function () { return anchorIndex; },
    };
  }

  return { create: create, SIZE: SIZE };
});
