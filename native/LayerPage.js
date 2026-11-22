(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITLayerPage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 文本层整页翻译：坐标与原文都来自宿主文本层，译文按原坐标落位。
  //
  // 流程：取页面位图 → 读文本层 → 重建段落 → 段落整体送译 →
  //       段落原位重排，公式段落整段取回原始像素。
  function create(config) {
    var states = {};

    function log(tag, payload) {
      try { console.log("[LayerPage]", tag, payload); } catch (error) { /* ignore */ }
    }

    function mediaOf(view) {
      var bounds = MNITGeometry.rect(view.bounds);
      if (!bounds) return null;
      return MNITGeometry.nativeRect(MNITPageFinder.read(view, "mediaRect"));
    }

    // 全页正文字号：文本层里出现次数最多的字符高度。
    function bodyHeightOf(rows) {
      var counts = {};
      var best = 0;
      var bestCount = 0;
      (rows || []).forEach(function (row) {
        (row || []).forEach(function (item) {
          var height = item && item.rect ? Number(item.rect.height) : 0;
          if (!isFinite(height) || height <= 0) return;
          var key = Math.round(height * 4) / 4;
          counts[key] = (counts[key] || 0) + 1;
          if (counts[key] > bestCount) {
            bestCount = counts[key];
            best = key;
          }
        });
      });
      return best;
    }

    function paragraphsOf(dc, pageNo, view) {
      var rows = dc.document.textContentsForPageNo(pageNo);
      if (!rows || !rows.length) return null;
      var lines = MNITTextLayer.build(rows);
      if (!lines.length) return null;
      return MNITTextParagraphs.groupLines(lines, mediaOf(view));
    }

    function toPixels(rect, media, scale) {
      if (!rect) return null;
      return {
        x: (rect.x - media.x) * scale,
        y: (media.y + media.height - rect.y - rect.height) * scale,
        width: rect.width * scale,
        height: rect.height * scale,
      };
    }

    // 段落 → 像素坐标。段落记录正文范围、公式范围与原文字号。
    function toPixelParagraphs(paragraphs, media, width) {
      var scale = media && media.width ? width / media.width : 1;
      // 全页正文字号：文字带高度的中位数。个别段落的文字带偏高时按正文收敛。
      var bodySize = config.bodySize || 0;
      return paragraphs.map(function (paragraph) {
        return {
          id: paragraph.id,
          text: paragraph.text,
          recognitionLabel: paragraph.recognitionLabel || "",
          recognitionText: paragraph.recognitionText || "",
          recognitionIndex: paragraph.recognitionIndex,
          rect: toPixels(paragraph.rect, media, scale),
          band: toPixels(paragraph.band, media, scale),
          textRect: toPixels(paragraph.textRect, media, scale),
          mathRects: (paragraph.mathRects || []).map(function (rect) {
            return toPixels(rect, media, scale);
          }).filter(Boolean),
          rows: (paragraph.rows || []).map(function (row) {
            return {
              text: row.text,
              rect: toPixels(row.rect, media, scale),
              band: toPixels(row.band, media, scale),
              indent: row.rect && paragraph.rect ? Math.max(0, row.rect.x - paragraph.rect.x) * scale : 0,
              symbols: (row.symbols || []).map(function (rect) {
                return toPixels(rect, media, scale);
              }).filter(Boolean),
              height: row.height * scale,
            };
          }),
          // 字号取文字带高度，并收敛到正文尺寸的 1.3 倍以内。
          size: Math.min(
            paragraph.band ? paragraph.band.height : paragraph.height,
            bodySize > 0 ? bodySize : 40
          ) * scale,
          height: paragraph.height * scale,
          heading: paragraph.heading,
          bullet: paragraph.bullet,
          sparse: paragraph.sparse,
          letters: paragraph.letters,
        };
      });
    }

    // 需要翻译的段落：公式段落、图区短标签与过短段落整段保留原始像素。
    function isTranslatable(paragraph) {
      if (!paragraph || paragraph.letters < 3) return false;
      if (MNITPageBlocks.isAlgorithmLabel(paragraph.recognitionLabel)) return true;
      if (paragraph.mathRects && paragraph.mathRects.length && paragraph.letters < 12) return false;
      if (paragraph.sparse) return false;
      var compact = String(paragraph.text || "").replace(/\s+/g, " ").trim();
      var words = compact.split(" ").filter(Boolean);
      // 图区的状态标签是没有句读的短词，翻译之后会盖住图形。
      if (compact.length < 25 && !/[.;:!?]/.test(compact)) return false;
      if (words.length <= 2 && compact.length <= 14 && !/^\d/.test(compact)) return false;
      return true;
    }

    function currentState(pageNo, key) {
      return states[pageNo] && states[pageNo].key === key;
    }

    function run(page, key, name, pageBlocks) {
      var dc = config.currentDoc();
      if (!dc || !dc.document) throw new Error("未找到当前文档");
      var captured = MNITPageRaster.capture(page.pageView, page.bounds);
      if (!captured) throw new Error("无法获取页面位图");
      var settings = config.getSettings();
      return MNITPageRaster.toRaster(captured.image, settings.imageMaxEdge, {
        parentView: page.pageView,
        getWindow: config.getWindow,
      }).then(function (raster) {
        if (!raster) throw new Error("无法生成页面栅格");
        var media = mediaOf(page.pageView);
        if (!media) throw new Error("无法读取页面尺寸");
        var rawRows = dc.document.textContentsForPageNo(page.pageNo);
        config.bodySize = bodyHeightOf(rawRows);
        var paragraphs = paragraphsOf(dc, page.pageNo, page.pageView);
        if (!paragraphs || !paragraphs.length) throw new Error("文本层没有可用段落");
        var scaled = toPixelParagraphs(paragraphs, media, raster.width);
        var cleanBlocks = pageBlocks.status === "ready"
          ? MNITPageBlocks.sanitize(pageBlocks.blocks)
          : [];
        if (cleanBlocks.length) {
          var scale = media.width ? raster.width / media.width : 1;
          scaled = MNITPageBlocks.fitParagraphs(scaled, cleanBlocks, function (rect) {
            return toPixels(rect, media, scale);
          });
        }
        scaled = MNITPageBlocks.sanitizeParagraphs(scaled);
        var targets = scaled.filter(isTranslatable);
        log("page.paragraphs", {
          page: page.pageNo,
          total: scaled.length,
          targets: targets.length,
          raster: { width: raster.width, height: raster.height },
        });
        if (!targets.length) throw new Error("没有可翻译的段落");
        var items = targets.map(function (paragraph) {
          return { id: paragraph.id, text: paragraph.text };
        });
        function render(translations) {
          if (!currentState(page.pageNo, key)) return Promise.resolve(null);
          if (settings.mode === "precise") {
            translations = MNITPageBlocks.fittingTranslations(scaled, translations);
          }
          var blocks = MNITLayerCompose.composeBlocks(scaled, translations);
          var translated = Object.keys(translations).length;
          if (!translated) throw new Error("段落翻译结果为空");
          if (!config.typst) throw new Error("Typst 渲染通道未初始化");
          var env = { parentView: page.pageView, getWindow: config.getWindow };
          return config.typst.compose(raster.image, blocks, raster.width, raster.height, env)
            .then(function (image) {
              if (!image) throw new Error("版面合成失败：渲染返回空");
              if (!currentState(page.pageNo, key)) return null;
              config.imageCache.write(name, image);
              config.imageView.show(page.pageNo, image, key);
              states[page.pageNo] = {
                key: key, status: "done", image: image,
                translated: translated, total: translated, retryAt: 0,
              };
              if (config.notify) config.notify();
              return image;
            });
        }
        var translationRequest;
        if (settings.mode === "precise") {
          if (!config.translateTypst) throw new Error("视觉模型翻译通道未初始化");
          var visionItems = targets.map(function (paragraph) {
            return {
              id: paragraph.id,
              label: paragraph.recognitionLabel,
              text: paragraph.text,
              rows: MNITPageBlocks.isAlgorithmLabel(paragraph.recognitionLabel)
                ? (paragraph.rows || []).map(function (row) { return { indent: Math.round(row.indent || 0) }; })
                : [],
            };
          });
          log("translation.started", { page: page.pageNo, mode: "precise", targets: visionItems.length });
          translationRequest = config.translateTypst(raster, visionItems, settings).then(function (result) {
            if (currentState(page.pageNo, key)) states[page.pageNo].finalPending = true;
            log("translation.received", {
              page: page.pageNo,
              translated: Object.keys(result && result.translations ? result.translations : {}).length,
            });
            return { typst: result && result.translations ? result.translations : {}, error: "" };
          });
        } else {
          translationRequest = config.service.translateBlocks(items, {
            docMd5: page.docMd5,
            pageNo: page.pageNo,
            provider: settings.provider,
          }).then(function (result) {
            if (result && result.error) throw new Error(result.error);
            var plain = {};
            items.forEach(function (item) {
              var value = config.service.get(page.docMd5, page.pageNo, item.text);
              if (value) plain[item.id] = MNITLayerTranslate.cleanTofu(value);
            });
            return { plain: plain };
          });
        }
        return translationRequest.then(function (result) {
          var translations = {};
          if (result.plain) {
            Object.keys(result.plain).forEach(function (id) {
              translations[id] = { translation: result.plain[id], kind: "body" };
            });
          }
          if (result.typst) {
            Object.keys(result.typst).forEach(function (id) {
              translations[id] = { typst: result.typst[id], kind: "rich" };
            });
          }
          return render(translations);
        }).then(function (image) {
          if (!image) return { status: "stale", translated: 0, total: 0 };
          var translated = states[page.pageNo].translated;
          log("page.translated", { page: page.pageNo, translated: translated });
          return { status: "done", translated: translated, total: translated };
        });
      }).catch(function (error) {
        if (!currentState(page.pageNo, key)) return { status: "stale", translated: 0, total: 0 };
        states[page.pageNo] = {
          key: key, status: "error",
          error: String((error && error.message) || error).slice(0, 300),
          retryAt: Date.now() + 15000,
        };
        config.imageView.hide(page.pageNo);
        log("page.failed", { page: page.pageNo, error: String((error && error.message) || error).slice(0, 200) });
        if (config.notify) config.notify();
        return { status: "error", translated: 0, total: 0, error: states[page.pageNo].error };
      });
    }

    function request(page) {
      var pageBlocks = config.getPageBlocks(page.docMd5, page.pageNo);
      if (!pageBlocks) return { status: "pending", translated: 0, total: 0 };
      var settings = config.getSettings();
      var modeSettings = settings.mode === "precise"
        ? [settings.visionApi, settings.visionBaseUrl, settings.visionModel,
          MNITTranslationKeys.hash(settings.visionApiKey || ""), MNITVisionPrompt.TYPST_VERSION]
        : [settings.provider];
      var key = String(page.docMd5) + ":" + page.pageNo + ":v14:" + [
        pageBlocks.version,
        settings.mode,
        settings.sourceLang,
        settings.targetLang,
        settings.imageMaxEdge,
        modeSettings.join("|"),
      ].join(":");
      var state = states[page.pageNo];
      if (state && state.key === key) {
        if (state.status === "done" && state.image) {
          config.imageView.show(page.pageNo, state.image, key);
          return { status: "done", translated: state.translated, total: state.total };
        }
        if (state.status === "pending") return { status: "pending", translated: 0, total: 0 };
        if (state.status === "error" && Date.now() < (state.retryAt || 0)) {
          return { status: "error", translated: 0, total: 0, error: state.error };
        }
      }
      if (state && state.key !== key) config.imageView.hide(page.pageNo);
      var name = config.imageCache.key(page.docMd5, page.pageNo, key);
      states[page.pageNo] = { key: key, status: "pending", retryAt: 0 };
      if (config.notify) config.notify();
      run(page, key, name, pageBlocks);
      return { status: "pending", translated: 0, total: 0 };
    }

    function reset() {
      states = {};
    }

    return { request: request, reset: reset };
  }

  return { create: create };
});
