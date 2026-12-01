(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionPanel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 译文面板：同一时刻只呈现占位、译文、错误三种形态之一。
  // 视图创建一次后复用，收起只是隐藏，避免反复创建。

  var RADIUS = 12;
  // 左右内边距各 7，比原先减半，译文可用宽度随之增加。
  var PAD = 7;
  var BAR_HEIGHT = 12;
  var BAR_GAP = 8;
  var WIDE = 0.7;
  var NARROW = 0.45;
  var FADE = 0.16;
  var ERROR_LINE = 20;

  var SURFACE = "#FFFFFF";
  var RULE = "#D9D6CC";
  var INK = "#3A3A38";
  var INK_2 = "#777B82";
  var SKELETON = "#E8E5DD";
  var SHEEN = "#FFFFFF";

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

  function decorate(view) {
    try {
      view.layer.cornerRadius = RADIUS;
      view.layer.borderWidth = 1;
      var border = color(RULE);
      if (border) view.layer.borderColor = border;
      var shadow = color("#000000");
      if (shadow) view.layer.shadowColor = shadow;
      view.layer.shadowOpacity = 0.16;
      view.layer.shadowRadius = 6;
      view.layer.shadowOffset = { width: 0, height: 2 };
    } catch (error) {
      // 圆角与阴影属于装饰。
    }
  }

  function create(config) {
    config = config || {};
    var view = null;
    var textView = null;
    var skeleton = null;
    var bars = [];
    var sheen = null;
    var errorBox = null;
    var errorLabel = null;
    var retry = null;
    var loading = null;
    var picture = null;
    var footer = null;
    var cost = "";
    var current = { width: 300, height: 100 };
    var mode = "hidden";

    function buildText() {
      // 译文用 UILabel 承载。UITextView 在本宿主上不能按矩形构造，
      // 而 UILabel 已验证可用，多行显示同样支持。
      textView = new UILabel({ x: PAD, y: PAD, width: 10, height: 10 });
      textView.numberOfLines = 0;
      textView.lineBreakMode = 0;
      fill(textView, SURFACE);
      var ink = color(INK);
      if (ink) textView.textColor = ink;
      try { textView.font = UIFont.systemFontOfSize(13); } catch (error) { /* 默认字体。 */ }
      textView.userInteractionEnabled = false;
      textView.hidden = true;
      view.addSubview(textView);
    }

    function buildSkeleton() {
      skeleton = new UIView({ x: PAD, y: PAD, width: 10, height: BAR_HEIGHT * 2 + BAR_GAP });
      skeleton.userInteractionEnabled = false;
      bars = [WIDE, NARROW].map(function (ratio, index) {
        var bar = new UIView({ x: 0, y: index * (BAR_HEIGHT + BAR_GAP), width: 10, height: BAR_HEIGHT });
        bar.userInteractionEnabled = false;
        fill(bar, SKELETON);
        try { bar.layer.cornerRadius = BAR_HEIGHT / 2; } catch (error) { /* 圆角属于装饰。 */ }
        skeleton.addSubview(bar);
        return bar;
      });
      sheen = new UIView({ x: -60, y: 0, width: 60, height: BAR_HEIGHT * 2 + BAR_GAP });
      sheen.userInteractionEnabled = false;
      fill(sheen, SHEEN);
      try { sheen.alpha = 0.55; } catch (error) { /* 透明度属于装饰。 */ }
      skeleton.addSubview(sheen);
      skeleton.hidden = true;
      view.addSubview(skeleton);
      // 动画只改扫光位置与整体透明度，这两个写入落到骨架视图上。
      loading = MNITSelectionLoading.create({
        get bounds() { return skeleton.bounds; },
        set sweepFrame(value) { sheen.frame = value; },
        get alpha() { return skeleton.alpha; },
        set alpha(value) { skeleton.alpha = value; },
      });
    }

    function buildError() {
      errorBox = new UIView({ x: PAD, y: PAD, width: 10, height: ERROR_LINE });
      errorBox.userInteractionEnabled = true;
      errorBox.hidden = true;
      errorLabel = new UILabel({ x: 0, y: 0, width: 10, height: ERROR_LINE });
      errorLabel.numberOfLines = 1;
      var ink2 = color(INK_2);
      if (ink2) errorLabel.textColor = ink2;
      try { errorLabel.font = UIFont.systemFontOfSize(12); } catch (error) { /* 默认字体。 */ }
      errorBox.addSubview(errorLabel);
      // 重试用按钮承载触摸，与底栏两个开关同一做法。
      // 手势识别器在文档页视图层会把手势让给底层，点击因此取消选区并关掉面板。
      retry = new UIButton({ x: 0, y: 0, width: 32, height: ERROR_LINE });
      retry.userInteractionEnabled = true;
      var ink = color(INK);
      var retryLabel = new UILabel({ x: 0, y: 0, width: 32, height: ERROR_LINE });
      retryLabel.text = "重试";
      retryLabel.numberOfLines = 1;
      retryLabel.textAlignment = 1;
      retryLabel.userInteractionEnabled = false;
      if (ink) retryLabel.textColor = ink;
      try { retryLabel.font = UIFont.systemFontOfSize(12); } catch (error) { /* 默认字体。 */ }
      retry.addSubview(retryLabel);
      try {
        retry.adjustsImageWhenHighlighted = false;
        retry.showsTouchWhenHighlighted = false;
      } catch (error) {
        // 外观调整属于细节。
      }
      if (config.retryTarget && typeof retry.addTargetActionForControlEvents === "function") {
        try {
          retry.addTargetActionForControlEvents(config.retryTarget, config.retryAction || "handleSelectionRetry:", 64);
        } catch (error) {
          // 控件事件不可用时不提供重试入口。
        }
      }
      errorBox.addSubview(retry);
      view.addSubview(errorBox);
    }

    function build() {
      view = new UIView({ x: 0, y: 0, width: 10, height: 10 });
      view.hidden = true;
      view.userInteractionEnabled = true;
      fill(view, SURFACE);
      decorate(view);
      view.accessibilityIdentifier = "top.museday.imtrans.selection-panel";
      // 精准渲染的图片层，与文本层互斥显示。
      picture = new UIImageView({ x: PAD, y: PAD, width: 10, height: 10 });
      picture.userInteractionEnabled = false;
      // 等比适应：矩形已按比例算好，该设置是兜底，尺寸算错时图片留白而不被压扁。
      try { picture.contentMode = 1; } catch (error) { /* 缩放模式属于显示细节。 */ }
      picture.hidden = true;
      view.addSubview(picture);
      buildText();
      buildSkeleton();
      buildError();
      // 底栏贴在面板底部，只承载累计用量；选项在设置面板里。
      footer = MNITSelectionFooter.create({});
      view.addSubview(footer.build());
      return view;
    }

    function innerWidth(width) {
      return Math.max(10, width - PAD * 2);
    }

    // 写入渲染结果：图片交给图片层，文本交给文本层。
    // 尺寸由 present 按当前形态摆放，此处只负责赋值与互斥。
    function showPicture(image) {
      // 首次直接出图时视图尚未建好，这里补建，避免整块面板不出现。
      if (!view) build();
      if (!picture) return false;
      if (!image) {
        picture.hidden = true;
        return false;
      }
      try {
        picture.image = image;
      } catch (error) {
        return false;
      }
      picture.hidden = false;
      if (textView) textView.hidden = true;
      return true;
    }

    // 清除渲染结果：切换渲染方式时避免旧结果留在面板里。
    function clearPicture() {
      if (picture) {
        picture.hidden = true;
        try { picture.image = null; } catch (error) { /* 图片可能已释放。 */ }
      }
    }

    function applyMode(next) {
      mode = next;
      // 图片模式与文本模式互斥：切到其中一种时另一种收起，
      // 避免切换渲染方式后旧的结果留在面板里。
      if (next !== "image" && picture) picture.hidden = true;
      if (next !== "text" && textView) textView.hidden = true;
      if (skeleton) skeleton.hidden = next !== "loading";
      if (errorBox) errorBox.hidden = next !== "error";
      if (next === "loading" && !skeleton) mode = "text";
      if (next === "loading") {
        if (loading) loading.start();
      } else if (loading) {
        loading.stop();
      }
    }

    function layoutSkeleton(frame) {
      if (!skeleton || bars.length < 2 || !sheen) return;
      var width = innerWidth(frame.width);
      bars[0].frame = { x: 0, y: 0, width: Math.round(width * WIDE), height: BAR_HEIGHT };
      bars[1].frame = { x: 0, y: BAR_HEIGHT + BAR_GAP, width: Math.round(width * NARROW), height: BAR_HEIGHT };
      skeleton.frame = { x: PAD, y: PAD, width: width, height: BAR_HEIGHT * 2 + BAR_GAP };
      sheen.frame = { x: -60, y: 0, width: 60, height: BAR_HEIGHT * 2 + BAR_GAP };
    }

    function layoutError(frame) {
      if (!errorBox || !errorLabel || !retry) return;
      var width = innerWidth(frame.width);
      errorBox.frame = { x: PAD, y: PAD, width: width, height: ERROR_LINE };
      retry.frame = { x: width - 32, y: 0, width: 32, height: ERROR_LINE };
      errorLabel.frame = { x: 0, y: 0, width: Math.max(10, width - 40), height: ERROR_LINE };
    }

    // 高度与当前形态无关地计算，调用方先量高再摆位，避免读到上一形态的尺寸。
    // meta 必须先写入再量高：用量文字决定底栏是否占位，按上一轮的量高会少算一行。
    // 底栏宽度取内宽，与 present 摆放底栏时同源，折行结论才不会分叉。
    function heightFor(next, content, width, meta) {
      setMeta(meta);
      var base = PAD * 2 + footerHeight(innerWidth(width));
      if (next === "loading") return base + BAR_HEIGHT * 2 + BAR_GAP;
      if (next === "error") return base + ERROR_LINE;
      // 图片模式：高度按图片原始比例与可用宽度计算。
      // 图片高度按原始比例换算，不截断：高度截断而宽度不变会让图片变形。
      if (next === "image") return base + Math.ceil(MNITSelectionImage.naturalHeight(picture && picture.image, innerWidth(width)));
      if (!textView) return base + ERROR_LINE;
      var size;
      try {
        // 先写入文本再量高：UILabel 的 sizeThatFits 依据当前文本计算。
        textView.text = String(content || "");
        size = textView.sizeThatFits({ width: innerWidth(width), height: 4000 });
      } catch (error) {
        size = null;
      }
      var textHeight = size && isFinite(size.height) ? size.height : 40;
      return Math.ceil(textHeight + base);
    }

    // 底栏高度：没有用量文字时不占位置。
    function footerHeight(width) {
      if (footer && typeof footer.measure === "function") return footer.measure(width, cost);
      return cost ? MNITSelectionFooter.HEIGHT : 0;
    }

    // 用量文字先写入再量高：底栏是否占位取决于该文字是否存在。
    // 传空值表示本次不显示用量，显式清空，避免沿用上一轮的结论。
    function setMeta(next) {
      if (!next) return;
      if (typeof next.cost === "string") cost = next.cost;
    }

    function present(frame, next, content, meta) {
      setMeta(meta);
      if (!view) build();
      if (!frame) return null;
      applyMode(next);
      view.frame = frame;
      current = frame;
      var width = innerWidth(frame.width);
      var bodyHeight = Math.max(10, frame.height - PAD * 2 - footerHeight(width));
      if (next === "text") {
        if (textView) {
          textView.text = String(content || "");
          textView.frame = { x: PAD, y: PAD, width: width, height: bodyHeight };
          textView.hidden = false;
        }
      } else if (next === "image") {
        if (picture) {
          // 图片按原始比例摆放，宽度不足时水平居中。
          var box = MNITSelectionImage.fit(picture.image, width, bodyHeight);
          picture.frame = {
            x: PAD + Math.max(0, (width - box.width) / 2),
            y: PAD,
            width: box.width,
            height: box.height,
          };
          picture.hidden = false;
        }
      } else if (next === "error") {
        errorLabel.text = String(content || "请求失败");
        layoutError(frame);
      } else {
        layoutSkeleton(frame);
      }
      // 底栏贴在面板底部，与译文之间留出分隔。没有用量文字时不占位置。
      if (footer) {
        var barHeight = footerHeight(width);
        if (barHeight > 0) {
          var box = footer.present({ width: width, height: barHeight }, cost);
          if (box) box.frame = { x: PAD, y: frame.height - PAD - barHeight, width: width, height: barHeight };
        } else {
          footer.hide();
        }
      }
      view.hidden = false;
      view.alpha = 1;
      return view;
    }

    function hide() {
      if (loading) loading.stop();
      if (view) view.hidden = true;
    }

    function detach() {
      if (loading) loading.stop();
      if (view && view.superview && typeof view.removeFromSuperview === "function") {
        try { view.removeFromSuperview(); } catch (error) { /* 宿主可能已释放。 */ }
      }
    }

    return {
      build: build,
      present: present,
      heightFor: heightFor,
      hide: hide,
      detach: detach,
      mode: function () { return mode; },
      view: function () { return view; },
      showPicture: showPicture,
      clearPicture: clearPicture,

      loading: function () { return loading; },
    };
  }

  return { create: create, PAD: PAD, RADIUS: RADIUS, FADE: FADE, ERROR_LINE: ERROR_LINE };
});