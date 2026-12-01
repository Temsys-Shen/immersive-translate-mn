(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 译文呈现：译文由服务层取回，这里负责排版、修正与画。
  //
  // 快速渲染直接显示纯文本，精准渲染交给 Typst 排版。
  // 排版失败时带着原图、错误译文与编译错误请模型修正，最多三次。
  // 选区不走机翻兜底：开关写着「使用模型」，失败就如实报告。

  function create(config) {
    var presenter = config.presenter;
    var options = config.options;
    var renderer = MNITSelectionRender.create({
      typst: config.typst,
      getSettings: config.getSettings,
      queue: config.queue,
    });

    // 用量只在设置里开启时显示，默认关闭。
    // 不用模型时请求走翻译服务，不产生 Token，即使开关为真也不显示。
    function costText() {
      var settings = config.getSettings ? config.getSettings() : null;
      if (!settings || !settings.selectionShowTokens) return "";
      if (!options.current().model) return "";
      return MNITSelectionUsage.text();
    }

    function meta() {
      return { cost: costText() };
    }

    // 快速渲染：直接显示纯文本，不经过排版。
    function plain(anchor, text, token, isCurrent) {
      if (!isCurrent(token) || !anchor) return;
      presenter.show(anchor, "text", text, meta());
    }

    // 记录用量：修正过程的用量已在修正循环里累计，这里只提交一次总数。
    function addUsage(result) {
      if (!result || !result.usage) return;
      MNITSelectionUsage.add(result.usage);
    }

    // 排版失败后的修正：把错误带回模型重试，最多三次。
    // 成功时返回修正后的译文与图片，失败时返回空。
    function repair(anchor, markdown, failure, token, isCurrent) {
      var source = anchor && anchor.source;
      if (!source || !source.image) return Promise.resolve(null);
      return MNITSelectionRequest.repair({
        settings: config.getSettings ? config.getSettings() : null,
        raster: source.image,
        markdown: markdown,
        error: failure,
        verify: function (next) {
          // 只有编译通过才算修正成功，失败的译文不进入后续流程。
          // 校验时排好的图片一并返回，调用方直接使用，不再重复排版。
          return renderer.compose(next, presenter.renderAnchor(anchor)).then(function (result) {
            return {
              failure: result && result.image ? "" : String((result && result.failure) || "排版失败"),
              value: (result && result.image) || null,
            };
          });
        },
      }).then(function (result) {
        if (!result || !result.text) return null;
        if (!isCurrent(token)) return null;
        addUsage(result);
        return result;
      });
    }

    // 精准渲染：交给 Typst 排版，公式按数学模式显示。
    // 排版失败时请模型修正三次；三次都失败则报告错误，面板给出重试入口。
    function typeset(anchor, text, token, isCurrent) {
      var target = presenter.renderAnchor(anchor);
      renderer.compose(text, target).then(function (result) {
        if (!isCurrent(token) || !anchor) return;
        if (result && result.image) {
          presenter.showPicture(anchor, result.image, meta());
          return;
        }
        // 排版失败：请模型带着原图与编译错误修正，期间显示占位。
        presenter.show(anchor, "loading", "", { cost: "" });
        repair(anchor, text, result && result.failure, token, isCurrent).then(function (fixed) {
          if (!isCurrent(token) || !anchor) return;
          if (fixed && fixed.value) {
            presenter.showPicture(anchor, fixed.value, meta());
            if (config.onTranslated) config.onTranslated(anchor, fixed.text);
            return;
          }
          // 三次修正都没有通过排版：如实报告，不切换到翻译服务。
          presenter.show(anchor, "error", "译文排版失败，可重试", meta());
        });
      });
    }

    function render(anchor, text, token, isCurrent) {
      if (!anchor || !text) return;
      if (options.current().precise) typeset(anchor, text, token, isCurrent);
      else plain(anchor, text, token, isCurrent);
    }

    // 加载中不显示成本：本次请求尚未产生用量，显示上一轮的数值会误导。
    function loading(anchor) {
      presenter.show(anchor, "loading", "", { cost: "" });
    }

    function failure(anchor, message) {
      presenter.show(anchor, "error", message, meta());
    }

    return { render: render, loading: loading, failure: failure, meta: meta };
  }

  return { create: create };
});
