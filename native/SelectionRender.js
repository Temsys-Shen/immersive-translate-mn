(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionRender = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 选区译文的排版：与全局翻译共用同一条 Typst 管线。
  //
  // 全局翻译把译文切成版面块，每块按原文字号交给 Typst 排版。
  // 选区把整段译文交给同一条管线，字号与字体栈都取自同一处。

  var DEFAULT_SIZE = 13;

  function create(config) {
    config = config || {};
    var generation = 0;

    function targetLang() {
      var settings = config.getSettings ? config.getSettings() : null;
      var target = (settings && settings.targetLang) || "zh-Hans";
      return typeof MNITLanguages !== "undefined" ? MNITLanguages.typstLang(target) : target;
    }

    function fontStack(target) {
      var catalog = typeof MNITFontCatalog !== "undefined" ? MNITFontCatalog : null;
      var loaded = typeof MNITFontStore !== "undefined" && typeof MNITFontStore.loadedIds === "function"
        ? MNITFontStore.loadedIds() : [];
      return catalog ? catalog.stackFor(target, loaded) : "";
    }

    // 排版一段译文：返回 { image, failure }。
    // failure 为编译错误文本，供修正提示词使用；跳过与空结果都按失败处理。
    // 排版区域取面板正文区，不是选区矩形：选区可能只有一行，
    // 按选区尺寸排版会让图片又小又挤。
    function compose(markdown, anchor) {
      var typst = config.typst;
      if (!typst || typeof typst.composeRegion !== "function" || !anchor) {
        return Promise.resolve({ image: null, failure: "排版通道不可用" });
      }
      var text = String(markdown || "");
      if (!text) return Promise.resolve({ image: null, failure: "译文为空" });
      var width = Math.max(40, Number(anchor.bodyWidth) || 272);
      var height = Math.max(24, Number(anchor.bodyHeight) || 160);
      var region = {
        id: "selection",
        rect: { x: 0, y: 0, width: width, height: height },
        media: { x: 0, y: 0, width: width, height: height },
        size: DEFAULT_SIZE,
        topInset: 0,
      };
      var target = targetLang();
      generation += 1;
      return typst.composeRegion({
        region: region,
        value: { markdown: text, literals: [], plain: false },
        media: region.media,
        targetLang: target,
        generation: generation,
        sourceKey: "selection:" + generation,
        // 选区排版与页面翻译共用一条队列，页面任务排满时需要更长的期限。
        timeoutMs: 120000,
        fontStack: fontStack(target),
        dir: typeof MNITFontCatalog !== "undefined" ? MNITFontCatalog.directionFor(target) : "",
      }).then(function (image) {
        if (image && image.skipped) {
          var reason = String(image.reason || "译文无法放入该区域");
          MNITSelectionProbe.note("typeset-skipped", { reason: reason });
          return { image: null, failure: reason };
        }
        if (!image) {
          MNITSelectionProbe.note("typeset-empty", { width: width, height: height });
          return { image: null, failure: "排版没有返回结果" };
        }
        MNITSelectionProbe.note("typeset-ok", { width: width, height: height });
        return { image: image, failure: "" };
      }).catch(function (error) {
        var queue = config.queue;
        MNITSelectionProbe.note("typeset-fail", {
          message: String((error && error.message) || error).slice(0, 160),
          width: width,
          height: height,
          pending: queue && queue.pendingCount ? queue.pendingCount() : -1,
          silentFor: queue && queue.silentFor ? queue.silentFor() : -1,
        });
        return { image: null, failure: String((error && error.message) || error || "排版失败") };
      });
    }

    return { compose: compose };
  }

  return { create: create, DEFAULT_SIZE: DEFAULT_SIZE };
});