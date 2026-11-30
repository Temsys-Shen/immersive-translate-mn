(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionButton = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 选区旁的翻译按钮：圆角表面加一个「译」字。
  // 16 像素见方放不下可辨认的译文图形，中文界面里单字更直接。

  var SIZE = 28;
  var SURFACE = "#FFFFFF";
  var RULE = "#D9D6CC";
  var INK = "#3A3A38";

  function color(hex) {
    try {
      return UIColor.colorWithHexString(hex);
    } catch (error) {
      return null;
    }
  }

  function buildGlyph() {
    var label = new UILabel({ x: 0, y: 0, width: SIZE, height: SIZE });
    label.text = "译";
    label.numberOfLines = 1;
    label.textAlignment = 1;
    try { label.font = UIFont.systemFontOfSize(14); } catch (error) { /* 默认字体。 */ }
    var ink = color(INK);
    if (ink) label.textColor = ink;
    try { label.backgroundColor = UIColor.clearColor(); } catch (error) { /* 透明背景。 */ }
    label.userInteractionEnabled = false;
    return label;
  }

  // 触摸事件用控件自身的 target-action 接收。
  // 实测点击手势在文档页视图层收不到回调，控件事件更可靠。
  // 按下与抬起都要知道：按住期间不能隐藏按钮，否则抬起事件会丢失。
  var TOUCH_DOWN = 1;
  var TOUCH_UP_INSIDE = 64;
  var TOUCH_UP_OUTSIDE = 128;
  var TOUCH_CANCEL = 256;

  function bind(view, target, action, events) {
    if (!target || typeof view.addTargetActionForControlEvents !== "function") return false;
    try {
      view.addTargetActionForControlEvents(target, action, events);
      return true;
    } catch (error) {
      return false;
    }
  }

  function bindTap(view, config) {
    if (!config.tapTarget) return false;
    var ok = bind(view, config.tapTarget, config.tapAction || "handleSelectionTap:", TOUCH_UP_INSIDE);
    // 按下与移出、取消只用于掌握触摸状态，不触发业务动作。
    bind(view, config.tapTarget, config.downAction || "handleSelectionTouchDown:", TOUCH_DOWN);
    bind(view, config.tapTarget, config.endAction || "handleSelectionTouchEnd:", TOUCH_UP_OUTSIDE + TOUCH_CANCEL);
    return ok;
  }

  function create(config) {
    config = config || {};
    var view = null;
    var host = null;
    var gesture = null;

    function build() {
      // 用按钮承载触摸：控件事件不依赖手势识别器。
      view = new UIButton({ x: 0, y: 0, width: SIZE, height: SIZE });
      view.hidden = true;
      view.userInteractionEnabled = true;
      var surface = color(SURFACE);
      if (surface) view.backgroundColor = surface;
      try {
        view.layer.cornerRadius = SIZE / 2;
        view.layer.borderWidth = 1;
        var border = color(RULE);
        if (border) view.layer.borderColor = border;
        var shadow = color("#000000");
        if (shadow) view.layer.shadowColor = shadow;
        view.layer.shadowOpacity = 0.16;
        view.layer.shadowRadius = 5;
        view.layer.shadowOffset = { width: 0, height: 2 };
      } catch (error) {
        // 圆角与阴影属于装饰。
      }
      view.accessibilityIdentifier = "top.museday.imtrans.selection-button";
      view.addSubview(buildGlyph());
      // 关闭控件自带的高亮与图片调整，外观完全由本模块决定。
      try {
        view.adjustsImageWhenHighlighted = false;
        view.showsTouchWhenHighlighted = false;
      } catch (error) {
        // 外观调整属于细节。
      }
      gesture = bindTap(view, config);
      return view;
    }

    function mount(nextHost) {
      if (!view) build();
      if (nextHost === host) return;
      if (view.superview && typeof view.removeFromSuperview === "function") {
        try { view.removeFromSuperview(); } catch (error) { /* 宿主可能已释放。 */ }
      }
      host = nextHost;
      if (host && typeof host.addSubview === "function") {
        try { host.addSubview(view); } catch (error) { host = null; }
      }
    }

    function place(nextHost, frame, visible) {
      mount(nextHost);
      if (!view) return false;
      if (!frame || !visible) {
        view.hidden = true;
        return false;
      }
      view.frame = frame;
      view.hidden = false;
      if (host && typeof host.bringSubviewToFront === "function") {
        try { host.bringSubviewToFront(view); } catch (error) { /* 层级属于显示细节。 */ }
      }
      return true;
    }

    function setPressed(value) {
      if (!view) return;
      try { view.alpha = value ? 0.7 : 1; } catch (error) { /* 反馈属于装饰。 */ }
    }

    function hide() {
      if (view) view.hidden = true;
    }

    function detach() {
      if (view && view.superview && typeof view.removeFromSuperview === "function") {
        try { view.removeFromSuperview(); } catch (error) { /* 宿主可能已释放。 */ }
      }
      host = null;
    }

    return {
      build: build,
      place: place,
      setPressed: setPressed,
      hide: hide,
      detach: detach,
      isVisible: function () { return Boolean(view && !view.hidden); },
      hasGesture: function () { return Boolean(gesture); },
      frame: function () { return view ? view.frame : null; },
    };
  }

  return { create: create, SIZE: SIZE };
});