(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageTranslate = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var RETRY_DELAY = 15000;
  // 合成算法升级时改这个值，旧页图缓存自动失效。
  var LAYOUT_VERSION = "md-8";

  // 编排单页「精准翻译」：取位图 → 视觉模型 → 版面纠正 → 合成整页图 → 缓存 → 显示。
  function create(config) {
    var states = {};

    function signature(page) {
      var s = config.getSettings();
      return MNITTranslationKeys.hash([
        LAYOUT_VERSION, s.mode, s.visionApi, s.visionBaseUrl, s.visionModel,
        String(s.visionApiKey || "").slice(-8), s.imageMaxEdge,
        s.precisionLevel, s.sourceLang, s.targetLang,
        page.docMd5, page.pageNo,
      ].join("|"));
    }

    function failed(pageNo, key, error) {
      states[pageNo] = {
        key: key,
        status: "error",
        error: String((error && error.message) || error).slice(0, 300),
        retryAt: Date.now() + RETRY_DELAY,
      };
    }

    function toPixelBlocks(blocks, width, height) {
      var out = [];
      var count = 0;
      (blocks || []).forEach(function (block) {
        if (!block || !block.bbox) return;
        var b = block.bbox;
        var translatable = Boolean(block.translatable && block.translation);
        out.push({
          rect: { x: b.x * width, y: b.y * height, width: b.width * width, height: b.height * height },
          type: block.type,
          level: Number(block.level) || 0,
          latex: block.latex || "",
          translation: block.translation || "",
          translatable: translatable,
        });
        if (translatable) count += 1;
      });
      return { blocks: out, count: count };
    }

    function run(page, key, name) {
      var recognized = 0;
      var raster = null;
      var captured = MNITPageRaster.capture(page.pageView, page.bounds);
      if (!captured) {
        states[page.pageNo] = { key: key, status: "empty", retryAt: 0 };
        return;
      }
      var settings = config.getSettings();
      MNITPageRaster.toRaster(captured.image, settings.imageMaxEdge, {
        parentView: page.pageView,
        getWindow: config.getWindow,
      })
        .then(function (result) {
          raster = result;
          if (!raster) throw new Error("无法生成页面栅格");
          return MNITVision.translate(raster, { settings: settings });
        })
        .then(function (parsed) {
          var refined = MNITLayoutCorrect.refine(parsed.blocks, { level: settings.precisionLevel });
          // 视觉模型和版面合成都使用同一张已缩放位图，避免把原始大图
          // 重新编码成巨大的 data URL 后再交给 UIWebView 截图。
          var width = raster.width || captured.width;
          var height = raster.height || captured.height;
          var baseImage = raster.image || captured.image;
          var mapped = toPixelBlocks(refined, width, height);
          recognized = mapped.count;
          if (recognized === 0) {
            states[page.pageNo] = { key: key, status: "empty", retryAt: 0 };
            return null;
          }
          return MNITPageComposer.compose(
            baseImage, mapped.blocks, width, height, {
              parentView: page.pageView,
              getWindow: config.getWindow,
            },
          ).then(function (image) {
            if (!image) throw new Error("版面合成失败：截图返回空");
            config.imageCache.write(name, image);
            config.imageView.show(page.pageNo, image, key);
            states[page.pageNo] = {
              key: key, status: "done", image: image,
              translated: recognized, total: recognized, retryAt: 0,
            };
          });
        })
        .catch(function (error) {
          failed(page.pageNo, key, error);
        });
      states[page.pageNo] = { key: key, status: "pending", retryAt: 0 };
    }

    // 返回 {status, translated, total}；status ∈ done|pending|empty|error。
    function request(page) {
      var key = signature(page);
      var name = config.imageCache.key(page.docMd5, page.pageNo, key);
      var state = states[page.pageNo];
      if (state && state.key === key) {
        if (state.status === "done" && state.image) {
          config.imageView.show(page.pageNo, state.image, key);
          return { status: "done", translated: state.translated, total: state.total };
        }
        if (state.status === "pending") return { status: "pending", translated: 0, total: 0 };
        if (state.status === "empty") return { status: "empty", translated: 0, total: 0 };
        if (state.status === "error") {
          if (Date.now() < state.retryAt) {
            return { status: "error", translated: 0, total: 0, error: state.error };
          }
          run(page, key, name);
          return { status: "pending", translated: 0, total: 0 };
        }
      }
      var cached = config.imageCache.read(name);
      if (cached) {
        config.imageView.show(page.pageNo, cached, key);
        states[page.pageNo] = { key: key, status: "done", image: cached, translated: 1, total: 1, retryAt: 0 };
        return { status: "done", translated: 1, total: 1 };
      }
      run(page, key, name);
      return { status: "pending", translated: 0, total: 0 };
    }

    function forget(pageNo) {
      delete states[pageNo];
    }

    function reset() {
      states = {};
    }

    return {
      request: request,
      forget: forget,
      reset: reset,
      signature: signature,
    };
  }

  return { create: create };
});