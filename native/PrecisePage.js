(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPrecisePage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 快速模式与精准模式共用：区域取自宿主版面块，译文交给 Typst 渲染成区域图片。
  // 纯文本可走系统翻译，含公式的块走视觉模型；快速模式全部走系统翻译。
  function create(config) {
    var state = null, generation = 0, idleTimer = null;
    // 已渲染页的区域图片：翻页后上一页仍留在视口内，需要原样重放。
    var pageCache = {}, pageOrder = [], PAGE_CACHE_LIMIT = 4;
    // 预取顺序：下一页在前、上一页在后，与阅读方向一致。
    var PREFETCH_OFFSETS = [1, -1];
    function stopTimer() { if (idleTimer) idleTimer.invalidate(); idleTimer = null; }
    function mediaOf(view) { return MNITGeometry.nativeRect(MNITPageFinder.read(view, "mediaRect")); }
    function changed(s) { if (s && s.silent) return; if (config.notify) config.notify(); }
    // 预取用的影子状态不上屏，但仍然参与翻译与渲染，校验只看代号。
    function valid(s) { return Boolean(s) && s.generation === generation && (s === state || Boolean(s.silent)); }
    function result(s) {
      return { status: s.pending ? "pending" : s.error ? "error" : s.total ? "done" : "empty",
        translated: Object.keys(s.images).length, total: s.total, error: s.error || "",
        errorCode: s.errorCode || "" };
    }
    // 每页的区域图片记在页缓存里：当前页、预取页与翻过去的页都能重放。
    function remember(s, region, image, key) {
      var cacheKey = s.page.docMd5 + ":" + s.page.pageNo;
      var entry = pageCache[cacheKey];
      if (!entry) {
        entry = { docMd5: s.page.docMd5, pageNo: s.page.pageNo, media: s.plan.media, items: [] };
        pageCache[cacheKey] = entry;
        pageOrder.push(cacheKey);
        while (pageOrder.length > PAGE_CACHE_LIMIT) delete pageCache[pageOrder.shift()];
      }
      entry.items = entry.items.filter(function (item) { return item.id !== region.id; });
      entry.items.push({ id: region.id, image: image, rect: region.rect, key: key });
    }
    function show(s, region, image, key) {
      if (!valid(s)) return;
      var fresh = !s.images[region.id];
      s.images[region.id] = { image: image, region: region, key: key };
      remember(s, region, image, key);
      // 预取的区域图片只进缓存，不上屏。
      if (s.silent) return;
      config.imageView.showRegion(s.page.pageNo, region.id, image, region.rect, s.plan.media, key);
      delete s.failed[region.id]; if (fresh) changed(s);
    }
    // 排版一段译文：返回 { image } 或 { failure, skipped }。
    // failure 是编译错误原文，skipped 表示译文放不进该区域。
    function compose(s, region, value) {
      if (!valid(s)) return Promise.resolve({ failure: "任务已取消" });
      // Typst 的 lang 只认主语言标签，区域变体交给字体回退处理。
      var target = s.settings.targetLang;
      var lang = typeof MNITLanguages !== "undefined" ? MNITLanguages.typstLang(target) : target;
      // 语言专用字体与书写方向随目标语言变化，每次渲染重新计算。
      var catalog = typeof MNITFontCatalog !== "undefined" ? MNITFontCatalog : null;
      var loaded = typeof MNITFontStore !== "undefined" && typeof MNITFontStore.loadedIds === "function"
        ? MNITFontStore.loadedIds() : [];
      return config.typst.composeRegion({ region: region, value: value, media: s.plan.media,
        targetLang: lang, generation: s.generation, sourceKey: s.key,
        fontStack: catalog ? catalog.stackFor(target, loaded) : "",
        dir: catalog ? catalog.directionFor(target) : "" }).then(function (image) {
        if (image && image.skipped) return { failure: String(image.reason || "译文无法放入该区域"), skipped: true };
        if (!image) return { failure: "排版没有返回结果" };
        return { image: image };
      }, function (error) {
        return { failure: String((error && error.message) || error || "排版失败") };
      });
    }
    // 区域图片的缓存键带上已装载的字体集合：缺字体时渲染出的方框不能一直留在缓存里。
    function imageKey(s, region, value) {
      var fonts = typeof MNITFontStore !== "undefined" && typeof MNITFontStore.signature === "function"
        ? MNITFontStore.signature() : "fonts:none";
      return config.imageCache.key(s.page.docMd5, s.page.pageNo, MNITTranslationKeys.contentKey(JSON.stringify([
        "block-region", fonts, s.key, region, value])));
    }
    // 排版并显示一段译文：成功时写图片缓存与译文缓存，失败时返回错误原文。
    // 这一层不占用渲染标记，修正与机翻回退都会走到这里。
    function renderValue(s, region, value) {
      var key = imageKey(s, region, value);
      var cached = config.imageCache.readPng(key);
      // 缓存键由翻译服务写在区域上，译文对象本身保持原样。
      var cacheKey = region.key;
      function done(image) {
        if (!cached) config.imageCache.writePng(key, image);
        // 排版成功才把译文写进缓存；失败的段落下次仍然重新翻译。
        if (cacheKey && config.preciseService.commit) config.preciseService.commit(cacheKey, value);
        show(s, region, image, key);
        return { image: image };
      }
      if (cached) return Promise.resolve(done(cached));
      return compose(s, region, value).then(function (result) {
        if (result && result.image) return done(result.image);
        // 排版失败：这次译文不进缓存。
        if (cacheKey && config.preciseService.drop) config.preciseService.drop(cacheKey);
        return { failure: String((result && result.failure) || "排版失败"), skipped: Boolean(result && result.skipped) };
      });
    }
    // 排版失败后的修正：把原文、上一次译文与编译错误交回模型，最多三次。
    // 三次都失败才改用翻译服务。
    function repair(s, region, value, failure) {
      var service = config.preciseService;
      if (!service || typeof service.repair !== "function" || !valid(s)) return Promise.resolve(null);
      return MNITRepairLoop.run({
        markdown: (value && value.markdown) || "",
        error: failure,
        ask: function (markdown, error) {
          return service.repair(region, markdown, error, s.settings).then(function (text) {
            return text ? { text: text } : null;
          });
        },
        verify: function (markdown) {
          // 修正后的译文按同一区域重新排版，通过就采用这一张图片。
          var next = { markdown: markdown, literals: [], plain: false };
          return compose(s, region, next).then(function (result) {
            return { failure: result && result.image ? "" : String((result && result.failure) || "排版失败"),
              value: result && result.image ? { image: result.image, value: next } : null };
          });
        },
      }).then(function (result) {
        if (!result || !result.value || !valid(s)) return null;
        // 修正成功的译文替换掉失败的那一份，随后进缓存。
        s.values[region.id] = result.value.value;
        return result.value.image;
      }, function () { return null; });
    }
    // 排版放弃时改用机翻：区域留着原文不如给出系统翻译的纯文本译文。
    // 返回是否拿到了机翻图片。
    function fallback(s, region, reason) {
      if (!valid(s)) return Promise.resolve(false);
      if (s.fallback[region.id] || !config.preciseService.machine) {
        s.skipped[region.id] = reason; delete s.failed[region.id]; return Promise.resolve(false);
      }
      s.fallback[region.id] = true;
      s.pending++;
      return config.preciseService.machine(region, { docMd5: s.page.docMd5, pageNo: s.page.pageNo }, s.settings)
        .then(function (value) {
          if (!valid(s)) return false;
          if (!value) { s.skipped[region.id] = reason; delete s.failed[region.id]; return false; }
          s.values[region.id] = value;
          delete s.skipped[region.id];
          return renderValue(s, region, value).then(function (result) {
            return Boolean(result && result.image);
          });
        }, function () {
          if (valid(s)) { s.skipped[region.id] = reason; delete s.failed[region.id]; }
          return false;
        }).then(function (shown) { s.pending--; changed(s); return shown; });
    }
    function render(s, region, value) {
      if (!valid(s) || s.rendering[region.id]) return Promise.resolve(false);
      s.rendering[region.id] = true; s.pending++;
      function finish(shown) {
        s.pending--; s.rendering[region.id] = false;
        changed(s);
        // 区域渲染结束后再看一眼相邻页：版面块可能比译文后到。
        prefetch(s);
        return shown;
      }
      return renderValue(s, region, value).then(function (result) {
        if (!valid(s)) return false;
        if (result && result.image) return true;
        var failure = String((result && result.failure) || "排版失败");
        var skipped = Boolean(result && result.skipped);
        // 机翻结果本身是纯文本，排版再失败时不再请模型修正，避免来回循环。
        if (value && value.plain) {
          if (skipped) { s.skipped[region.id] = failure; delete s.failed[region.id]; return false; }
          s.failed[region.id] = region; s.error = failure.slice(0, 200); return false;
        }
        // 失败处理：模型修正三次，仍不通过才改用翻译服务。
        return repair(s, region, value, failure).then(function (image) {
          if (image) {
            if (region.key && config.preciseService.commit) config.preciseService.commit(region.key, s.values[region.id]);
            show(s, region, image, imageKey(s, region, s.values[region.id]));
            return true;
          }
          return fallback(s, region, failure).then(function (shown) {
            if (shown) return true;
            if (skipped) { s.skipped[region.id] = failure; delete s.failed[region.id]; return false; }
            s.failed[region.id] = region;
            s.error = failure.slice(0, 200);
            return false;
          });
        });
      }).then(finish, function () { return finish(false); });
    }
    function translate(s, regions) {
      if (!regions.length || !valid(s)) return Promise.resolve();
      s.pending++;
      var renders = [];
      return config.preciseService.translate(regions, { settings: s.settings, docMd5: s.page.docMd5, pageNo: s.page.pageNo,
        systemOnly: s.settings.mode === "fast",
        // 影子状态发起的请求是预取，调度器按最低优先级排队。
        prefetch: Boolean(s.silent),
        valid: function () { return valid(s); },
        onResult: function (region, value) { s.values[region.id] = value; renders.push(render(s, region, value)); },
        onSkip: function (region, reason) { if (valid(s)) { s.skipped[region.id] = reason; delete s.failed[region.id]; } },
        onError: function (region, message, code) {
          if (!valid(s)) return;
          s.failed[region.id] = region;
          s.error = message;
          s.errorCode = code || "";
        },
      }).then(function () { return Promise.all(renders); }).then(function () {
        s.pending--; changed(s); prefetch(s);
      }, function (error) { s.pending--; if (valid(s)) s.error = String(error.message || error); changed(s); });
    }
    // 相邻页：已经拿到版面块、且还没有预取过的页码。
    function prefetchTargets(s) {
      var targets = [];
      PREFETCH_OFFSETS.forEach(function (offset) {
        var pageNo = s.page.pageNo + offset;
        if (pageNo < 1 || s.prefetched[pageNo]) return;
        var blocks;
        try { blocks = config.getPageBlocks(s.page.docMd5, pageNo); } catch (error) { return; }
        if (!blocks || blocks.status !== "ready") return;
        targets.push({ pageNo: pageNo, blocks: blocks });
      });
      return targets;
    }
    // 当前页完成且服务空闲后预取相邻页：翻译、渲染、写图片缓存，全部不上屏。
    // 翻页时区域图片直接从缓存取出，阅读过程连续。
    function prefetch(s) {
      if (idleTimer || s.silent) return;
      if (!valid(s) || s.pending) return;
      if (!prefetchTargets(s).length) return;
      idleTimer = NSTimer.scheduledTimerWithTimeInterval(1, false, function () {
        idleTimer = null;
        if (!valid(s) || s.pending) return;
        if (!config.preciseService.idle()) { prefetch(s); return; }
        prefetchTargets(s).forEach(function (target) {
          s.prefetched[target.pageNo] = true;
          var plan;
          try { plan = MNITPrecisePlan.make(target.blocks, s.plan.media); } catch (error) { return; }
          if (!plan.regions.length) return;
          var shadow = {
            identity: s.identity + ":prefetch:" + target.pageNo,
            key: s.key + ":prefetch:" + target.pageNo,
            plan: plan,
            page: { docMd5: s.page.docMd5, pageNo: target.pageNo, pageView: s.page.pageView, bounds: s.page.bounds },
            settings: s.settings,
            generation: s.generation,
            total: plan.regions.length,
            pending: 0, images: {}, values: {}, failed: {}, skipped: {}, rendering: {}, fallback: {},
            error: "", prefetched: {}, silent: true,
          };
          translate(shadow, plan.regions).catch(function () {});
        });
      });
    }
    // 非当前页的可见页：把已经渲染好的区域图片重新贴回页面视图。
    function replay(page) {
      var entry = pageCache[String(page.docMd5) + ":" + page.pageNo];
      if (!entry || entry.docMd5 !== String(page.docMd5)) return 0;
      entry.items.forEach(function (item) {
        config.imageView.showRegion(page.pageNo, item.id, item.image, item.rect, entry.media, item.key);
      });
      return entry.items.length;
    }
    function clear() {
      pageCache = {};
      pageOrder = [];
      reset();
    }
    function request(page) {
      var media = mediaOf(page.pageView);
      if (!media) return { status: "empty", total: 0, translated: 0 };
      var settings = config.getSettings();
      var blocks = config.getPageBlocks(page.docMd5, page.pageNo);
      if (!blocks || blocks.status !== "ready") return { status: "empty", total: 0, translated: 0 };
      var identity = [page.docMd5, page.pageNo, settings.mode, config.preciseService.signature(settings),
        settings.imageMaxEdge, settings.precisionScope, settings.provider, blocks.digest].join(":");
      if (state && state.identity === identity) {
        // 图层内容由页缓存负责重放，这里只更新页面引用与预取。
        state.page = page;
        prefetch(state); return result(state);
      }
      reset();
      var plan;
      try { plan = MNITPrecisePlan.make(blocks, media); }
      catch (error) { return { status: "error", translated: 0, total: 0, error: String(error.message || error) }; }
      var s = { identity: identity, key: identity, plan: plan, page: page, settings: settings,
        generation: generation, total: plan.regions.length, pending: 0, images: {}, values: {}, failed: {}, skipped: {}, rendering: {}, fallback: {},
        error: "", prefetched: {} };
      state = s;
      if (!plan.regions.length) return result(s);
      s.pending++;
      translate(s, plan.regions).then(function () { s.pending--; changed(s); prefetch(s); });
      return result(s);
    }
    function reset() {
      stopTimer(); generation++;
      // 翻页时不隐藏上一页：上一页仍在视口内，区域图片由页缓存重放。
      if (state && config.typst && config.typst.cancel) config.typst.cancel(state.generation);
      state = null;
      config.preciseService.prune();
    }
    function retry() {
      var s = state;
      if (!s || s.pending) return;
      s.error = ""; s.errorCode = ""; s.fallback = {}; s.skipped = {};
      var failed = Object.keys(s.failed).map(function (id) { return s.failed[id]; });
      var text = failed.filter(function (region) { return !s.values[region.id]; });
      failed.filter(function (region) { return s.values[region.id]; }).forEach(function (region) { render(s, region, s.values[region.id]); });
      if (text.length) translate(s, text);
    }
    return { request: request, replay: replay, reset: reset, clear: clear, retry: retry };
  }

  return { create: create };
});
