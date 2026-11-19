(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageTranslate = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 失败退避：4 秒、12 秒、30 秒，之后固定 30 秒。
  var RETRY_DELAYS = [4000, 12000, 30000];
  // 合成算法升级时改这个值，旧页图缓存自动失效。
  var LAYOUT_VERSION = "md-10";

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

    // 状态变化后立即通知界面：按钮的忙碌提示从发起请求那一刻开始，不等到下一次轮询。
    function setState(pageNo, next) {
      states[pageNo] = next;
      if (!config.notify) return;
      try {
        config.notify();
      } catch (error) {
        // 界面刷新失败不影响翻译流程。
      }
    }

    // 重试按次数退避：单页失败后先等 4 秒，再 12 秒、30 秒，同时提高条带数。
    function failed(pageNo, key, error) {
      var previous = states[pageNo];
      var attempts = ((previous && previous.attempts) || 0) + 1;
      setState(pageNo, {
        key: key,
        status: "error",
        attempts: attempts,
        error: String((error && error.message) || error).slice(0, 300),
        retryAt: Date.now() + RETRY_DELAYS[Math.min(attempts - 1, RETRY_DELAYS.length - 1)],
      });
    }

    // 整页一次识别；失败后按条带切分并并行重试，条带结果换算回整页坐标。
    function recognize(page, raster, settings, bands) {
      if (bands <= 1) {
        return MNITVision.translate(raster, { settings: settings }).then(function (parsed) {
          return { blocks: (parsed && parsed.blocks) || [], truncated: Boolean(parsed && parsed.truncated) };
        });
      }
      var plan = MNITPageBands.plan(bands, raster.height);
      var truncated = false;
      var jobs = plan.map(function (band) {
        return MNITPageRaster.cropToBand(raster, band, {
          parentView: page.pageView,
          getWindow: config.getWindow,
        }).then(function (bandRaster) {
          if (!bandRaster) throw new Error("无法生成页面条带");
          return MNITVision.translate(bandRaster, {
            settings: settings,
            meta: { band: band.index + 1, bands: plan.length },
          });
        }).then(function (parsed) {
          if (parsed && parsed.truncated) truncated = true;
          return ((parsed && parsed.blocks) || []).map(function (block) {
            return MNITPageBands.mapBlock(block, band, raster.height);
          });
        });
      });
      return Promise.all(jobs).then(function (groups) {
        var blocks = [];
        groups.forEach(function (list) { blocks = blocks.concat(list); });
        blocks.forEach(function (block, index) { block.order = index; });
        return { blocks: blocks, truncated: truncated };
      });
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
        setState(page.pageNo, { key: key, status: "empty", retryAt: 0 });
        return;
      }
      var settings = config.getSettings();
      var attempts = (states[page.pageNo] && states[page.pageNo].attempts) || 0;
      var bands = Math.min(MNITPageBands.MAX_BANDS, attempts + 1);
      // 先登记忙碌再发起异步链路：视觉模型调用是整条链路耗时的主要部分。
      setState(page.pageNo, { key: key, status: "pending", attempts: attempts, bands: bands, retryAt: 0 });
      MNITPageRaster.toRaster(captured.image, settings.imageMaxEdge, {
        parentView: page.pageView,
        getWindow: config.getWindow,
      })
        .then(function (result) {
          raster = result;
          if (!raster) throw new Error("无法生成页面栅格");
          return recognize(page, raster, settings, bands);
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
            // 有版面块却没有可译文本时按失败处理，交给条带切分换一次机会。
            if (parsed.blocks.length) throw new Error("识别结果缺少可翻译文本");
            setState(page.pageNo, { key: key, status: "empty", retryAt: 0 });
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
            setState(page.pageNo, {
              key: key, status: "done", image: image,
              translated: recognized, total: recognized,
              partial: Boolean(parsed && parsed.truncated), retryAt: 0,
            });
          });
        })
        .catch(function (error) {
          failed(page.pageNo, key, error);
        });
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