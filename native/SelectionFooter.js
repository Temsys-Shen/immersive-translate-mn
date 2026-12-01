(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionFooter = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 面板底栏：只承载累计用量一行。
  //
  // 两个选项（使用模型、精准渲染）已经移到设置面板，
  // 浮层不再放开关：阅读时的浮层只回答「译文是什么」，
  // 选项属于配置，放在面板里改一次即可。

  var ROW = 16;
  var GAP = 8;
  var PAD = 8;

  var MUTED = "#777B82";

  function color(hex) {
    try {
      return UIColor.colorWithHexString(hex);
    } catch (error) {
      return null;
    }
  }

  function create() {
    var view = null;
    var costLabel = null;
    var cost = "";

    function build() {
      view = new UIView({ x: 0, y: 0, width: 10, height: ROW });
      view.userInteractionEnabled = false;
      try { view.backgroundColor = UIColor.clearColor(); } catch (error) { /* 透明背景。 */ }
      costLabel = new UILabel({ x: 0, y: 0, width: 10, height: ROW });
      costLabel.numberOfLines = 1;
      var muted = color(MUTED);
      if (muted) costLabel.textColor = muted;
      try { costLabel.font = UIFont.systemFontOfSize(10); } catch (error) { /* 默认字体。 */ }
      costLabel.userInteractionEnabled = false;
      costLabel.hidden = true;
      view.addSubview(costLabel);
      return view;
    }

    function textWidth(text, height) {
      try {
        var size = NSString.stringWithString(text).sizeWithAttributes(null);
        if (size && isFinite(size.width)) return Number(size.width);
      } catch (error) {
        // 退回按字数估算。
      }
      return String(text || "").length * 10;
    }

    // 底栏高度：没有用量文字时不占位置。
    function measure(width, costText) {
      var text = String(costText === undefined ? cost : costText || "");
      if (!text) return 0;
      return textWidth(text, ROW) <= Math.max(10, width) ? ROW : ROW * 2;
    }

    function present(frame, costText) {
      if (!view) build();
      if (!frame) return null;
      cost = String(costText || "");
      var width = Math.max(10, frame.width);
      var height = measure(width, cost);
      costLabel.hidden = !cost;
      costLabel.text = cost;
      costLabel.frame = { x: 0, y: 0, width: width, height: height };
      view.frame = { x: 0, y: 0, width: width, height: height };
      view.hidden = false;
      return view;
    }

    function height() {
      return cost ? ROW : 0;
    }

    function hide() {
      if (view) view.hidden = true;
    }

    function current() {
      return { cost: cost };
    }

    return {
      build: build,
      present: present,
      height: height,
      measure: measure,
      hide: hide,
      current: current,
      view: function () { return view; },
    };
  }

  return { create: create, HEIGHT: ROW, ROW: ROW, GAP: GAP };
});
