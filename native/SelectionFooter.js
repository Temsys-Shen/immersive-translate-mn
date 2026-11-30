(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionFooter = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 面板底栏：一行成本文字，一行三组开关。
  // 开关按下为绿，再按为白，文字本身即状态说明，不另加标签。

  var ROW = 22;
  var COST = 14;
  var GAP = 8;
  var PAD = 8;
  var HEIGHT = COST + GAP + ROW;

  var ON_BG = "#1F9D55";
  var ON_INK = "#FFFFFF";
  var OFF_BG = "#FFFFFF";
  var OFF_INK = "#3A3A38";
  var RULE = "#D9D6CC";
  var MUTED = "#777B82";

  function color(hex) {
    try {
      return UIColor.colorWithHexString(hex);
    } catch (error) {
      return null;
    }
  }

  function fill(view, hex) {
    var value = color(hex);
    if (value) view.backgroundColor = value;
  }

  function create(config) {
    config = config || {};
    var view = null;
    var costLabel = null;
    var switches = [];
    var state = { model: true, precise: false };
    var cost = "";

    // 触摸用控件自身的 target-action 接收。
    // 实测点击手势在文档页视图层收不到回调，控件事件才可靠。
    var TOUCH_UP_INSIDE = 64;

    function bindTap(view, target, action) {
      if (!target || typeof view.addTargetActionForControlEvents !== "function") return false;
      try {
        view.addTargetActionForControlEvents(target, action, TOUCH_UP_INSIDE);
        return true;
      } catch (error) {
        return false;
      }
    }

    function buildSwitch(spec, index) {
      var label = new UILabel({ x: 0, y: 0, width: 10, height: ROW });
      label.numberOfLines = 1;
      label.textAlignment = 1;
      label.userInteractionEnabled = false;
      try { label.font = UIFont.systemFontOfSize(10); } catch (error) { /* 默认字体。 */ }
      // 开关用按钮承载触摸。
      var box = new UIButton({ x: 0, y: 0, width: 10, height: ROW });
      box.userInteractionEnabled = true;
      try { box.layer.cornerRadius = ROW / 2; box.layer.borderWidth = 1; } catch (error) { /* 装饰。 */ }
      try {
        box.adjustsImageWhenHighlighted = false;
        box.showsTouchWhenHighlighted = false;
      } catch (error) {
        // 外观调整属于细节。
      }
      box.addSubview(label);
      if (config.tapTarget) {
        bindTap(box, config.tapTarget, config.tapAction || "handleSelectionFooterTap:");
        box.tag = index;
      }
      return { spec: spec, box: box, label: label, width: 10 };
    }

    function build() {
      view = new UIView({ x: 0, y: 0, width: 10, height: HEIGHT });
      view.userInteractionEnabled = true;
      try { view.backgroundColor = UIColor.clearColor(); } catch (error) { /* 透明背景。 */ }

      costLabel = new UILabel({ x: 0, y: 0, width: 10, height: COST });
      costLabel.numberOfLines = 1;
      var muted = color(MUTED);
      if (muted) costLabel.textColor = muted;
      try { costLabel.font = UIFont.systemFontOfSize(10); } catch (error) { /* 默认字体。 */ }
      costLabel.hidden = true;
      view.addSubview(costLabel);

      switches = [
        { key: "model", on: "使用模型", off: "不用模型" },
        { key: "precise", on: "精准渲染", off: "快速渲染" },
      ].map(buildSwitch);
      switches.forEach(function (item) { view.addSubview(item.box); });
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

    function applySwitch(item, active) {
      var text = active ? item.spec.on : item.spec.off;
      item.label.text = text;
      fill(item.box, active ? ON_BG : OFF_BG);
      var ink = color(active ? ON_INK : OFF_INK);
      if (ink) item.label.textColor = ink;
      try {
        var border = color(RULE);
        if (border) item.box.layer.borderColor = border;
      } catch (error) {
        // 边框属于装饰。
      }
      item.width = Math.ceil(textWidth(text, ROW)) + PAD * 2;
      item.label.frame = { x: 0, y: 0, width: item.width, height: ROW };
    }

    // 开关的总宽：按当前文字计算，供测量与排布共用。
    function switchesWidth() {
      var total = 0;
      switches.forEach(function (item) { total += item.width + GAP; });
      return total;
    }

    // 成本文字与开关能否并排：两者宽度之和不超过可用宽即可同行。
    function fitsOneRow(width) {
      if (!cost) return true;
      var costWidth = Math.ceil(textWidth(cost, COST)) + GAP;
      return costWidth + switchesWidth() <= width;
    }

    // 底栏高度：成本与开关同行时为一行，空间不足时分成两行。
    function measure(width, costText) {
      var text = String(costText === undefined ? cost : costText || "");
      if (!text) return ROW;
      var costWidth = Math.ceil(textWidth(text, COST)) + GAP;
      return costWidth + switchesWidth() <= Math.max(10, width) ? ROW : HEIGHT;
    }

    // 从右往左排列开关，右侧贴齐可用宽。
    // 成本与开关同行时两者垂直居中对齐，空间不足时成本单独占上一行。
    function layoutSwitches(width, oneRow) {
      var right = width;
      var top = oneRow ? 0 : COST + GAP;
      for (var index = switches.length - 1; index >= 0; index -= 1) {
        var item = switches[index];
        right -= item.width;
        item.box.frame = { x: right, y: top, width: item.width, height: ROW };
        right -= GAP;
      }
    }

    function present(frame, costText, next) {
      if (!view) build();
      if (!frame) return null;
      state = next || state;
      cost = costText || "";
      var width = Math.max(10, frame.width);
      var hasCost = Boolean(cost);
      costLabel.hidden = !hasCost;
      costLabel.text = hasCost ? String(cost) : "";
      switches.forEach(function (item) { applySwitch(item, Boolean(state[item.spec.key])); });
      var oneRow = fitsOneRow(width);
      // 同行时成本与开关垂直居中：成本行高 COST，开关行高 ROW，差值取一半。
      var costY = oneRow ? Math.round((ROW - COST) / 2) : 0;
      costLabel.frame = { x: 0, y: costY, width: Math.max(10, width - (oneRow ? switchesWidth() : 0)), height: COST };
      layoutSwitches(width, oneRow);
      view.frame = { x: 0, y: 0, width: width, height: hasCost ? (oneRow ? ROW : HEIGHT) : ROW };
      view.hidden = false;
      return view;
    }

    // 无宽度信息时按最宽情形给出高度，调用方有宽度时应改用 measure。
    function height() {
      return cost ? HEIGHT : ROW;
    }

    function hide() {
      if (view) view.hidden = true;
    }

    function current() {
      return { model: Boolean(state.model), precise: Boolean(state.precise) };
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

  return { create: create, HEIGHT: HEIGHT, COST: COST, ROW: ROW, GAP: GAP };
});