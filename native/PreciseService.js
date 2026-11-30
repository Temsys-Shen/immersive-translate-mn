(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPreciseService = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function split(text, limit, tokens) {
    var sentences = String(text).match(/[^.!?。！？\n]+[.!?。！？\n]*|[.!?。！？\n]+/g) || [text];
    var out = [], part = "";
    sentences.forEach(function (sentence) {
      if (part.length + sentence.length > limit && part) { out.push(part); part = ""; }
      while (sentence.length > limit) {
        var boundary = sentence.lastIndexOf(" ", limit);
        if (boundary < limit / 2) boundary = limit;
        (tokens || []).forEach(function (item) {
          var offset = sentence.indexOf(item.token);
          if (offset >= 0 && offset < boundary && offset + item.token.length > boundary) boundary = offset || offset + item.token.length;
        });
        if (boundary > 0 && /[\uD800-\uDBFF]/.test(sentence.charAt(boundary - 1))) boundary--;
        out.push(sentence.slice(0, boundary)); sentence = sentence.slice(boundary);
      }
      part += sentence;
    });
    if (part) out.push(part);
    return out;
  }
  function batches(items) {
    var out = [], current = [], chars = 0;
    items.forEach(function (item) {
      var first = out.length === 0, count = first ? 2 : 4, limit = first ? 1000 : 2000;
      if (current.length && (current.length >= count || chars + item.text.length > limit)) {
        out.push(current); current = []; chars = 0;
      }
      current.push(item); chars += item.text.length;
    });
    if (current.length) out.push(current);
    return out;
  }
  // 语言对由通用设置给出，系统翻译按设置的语言对请求，不再限制为英译中。
  function systemable() {
    return true;
  }
  function create(config) {
    var scheduler = MNITPreciseScheduler.create(), inflight = {}, epoch = 0;
    var root = MNITTranslationFiles.cacheRoot(config);
    function cache(name) {
      var value = MNITTranslationCache.create({ root: root, cachePath: root ? root + "/" + name + "-v2.json" : "", storage: MNITTranslationFiles });
      value.load(); return value;
    }
    var translations = cache("precise-translations");
    // 已翻译但尚未排版成功的译文先留在内存里，排版通过之后才写入缓存。
    // 排版失败的段落不落盘，下次打开仍然重新翻译。
    var staged = {};
    function signature(settings, glossary) {
      return MNITTranslationKeys.contentKey(JSON.stringify(["precise-block-1", settings.visionApi, settings.visionBaseUrl,
        settings.visionModel, MNITTranslationKeys.hash(settings.visionApiKey), settings.reasoningPolicy || "auto",
        settings.sourceLang, settings.targetLang, glossary]));
    }
    function glossary() { return config.glossaryProvider ? config.glossaryProvider() : []; }
    function stage(key, value) { if (key) staged[key] = value; }
    // 读取顺序：内存里待确认的译文优先，其次才是已落盘的缓存。
    function savedOf(key) { return staged[key] !== undefined ? staged[key] : translations.raw(key); }
    // 排版成功：这次译文可以进缓存了。
    function commit(key, value) {
      if (!key) return false;
      var stagedValue = staged[key];
      delete staged[key];
      translations.remember(key, value || stagedValue || null);
      translations.scheduleSave();
      return true;
    }
    // 排版失败：这次译文不进缓存。
    function drop(key) { if (key) delete staged[key]; return true; }
    function keyFor(text, settings, entries) { return signature(settings, entries) + "|" + MNITTranslationKeys.contentKey(text); }
    // 机翻回退：模型给不出译文时改用系统翻译，区域不留原文。
    function machine(region, options, settings) {
      var system = config.system;
      if (!system || !systemable(settings)) return Promise.resolve(null);
      var docMd5 = options.docMd5, pageNo = options.pageNo;
      function read() { return system.get(docMd5, pageNo, region.text); }
      var cached = read();
      if (cached) return Promise.resolve({ markdown: cached, literals: [], plain: true });
      return system.translateBlocks([{ id: region.id, text: region.text }],
        {
          docMd5: docMd5,
          pageNo: pageNo,
          provider: (settings && settings.provider) || "bing",
          sourceLang: settings && settings.sourceLang,
          targetLang: settings && settings.targetLang,
        })
        .then(function () {
          var text = read();
          return text ? { markdown: text, literals: [], plain: true } : null;
        })["catch"](function () { return null; });
    }
    // 纯文本：交给系统翻译服务，译文为纯文本，渲染时按字面排版。
    function translateSystem(list, options, settings) {
      var system = config.system, docMd5 = options.docMd5, pageNo = options.pageNo;
      var missing = [];
      list.forEach(function (region) {
        if (!system.get(docMd5, pageNo, region.text)) missing.push({ id: region.id, text: region.text });
      });
      var request = missing.length
        ? system.translateBlocks(missing, {
          docMd5: docMd5,
          pageNo: pageNo,
          provider: settings.provider || "bing",
          sourceLang: settings.sourceLang,
          targetLang: settings.targetLang,
        })
        : Promise.resolve({ map: {}, error: "", code: "" });
      return request.then(function (result) {
        list.forEach(function (region) {
          if (options.valid && !options.valid()) return;
          var text = system.get(docMd5, pageNo, region.text);
          if (!text) {
            if (options.onError) {
              options.onError(region, (result && result.error) || "系统翻译未返回结果", (result && result.code) || "");
            }
            return;
          }
          if (options.onResult) options.onResult(region, { markdown: text, literals: [], plain: true });
        });
      });
    }
    function translateAi(regions, options, settings, entries) {
      var runEpoch = epoch;
      // 文档标题供提示词使用，读取失败时为空，提示词自动省略该行。
      var docTitle = "";
      try {
        docTitle = typeof MNITDocTitle !== "undefined" ? MNITDocTitle.read({ docMd5: options.docMd5 }) : "";
      } catch (error) {
        docTitle = "";
      }
      var parts = [], records = {}, pending = [], fallbacks = [];
      function valid() { return epoch === runEpoch && (!options.valid || options.valid()); }
      // 模型拒绝或校验失败时先回退到机翻，机翻也不可用才保留原文。
      function skip(region, key, reason) {
        var job = machine(region, options, settings).then(function (value) {
          if (value) {
            // 缓存键记在区域上：译文对象保持原样，调用方的格式不受影响。
            region.key = key;
            if (epoch === runEpoch) stage(key, value);
            if (valid() && options.onResult) options.onResult(region, value);
            return;
          }
          var missing = { skipped: true, reason: reason };
          if (epoch === runEpoch) { translations.remember(key, missing); translations.scheduleSave(); }
          if (valid() && options.onSkip) options.onSkip(region, reason);
        });
        fallbacks.push(job);
        return job;
      }
      regions.forEach(function (region, index) {
        var key = keyFor(region.text, settings, entries), saved = savedOf(key);
        translations.markPage(options.docMd5 + "|" + options.pageNo, key);
        if (saved) {
          if (saved.skipped) skip(region, key, saved.reason);
          else options.onResult(region, saved);
          return;
        }
        var protectedText = MNITTextProtection.protectGlossary(region.text, entries);
        if (protectedText.skipped) { skip(region, key, "术语占位符无法安全生成"); return; }
        var pieces = split(protectedText.text, 1000, protectedText.tokens);
        records[region.id] = { region: region, key: key, tokens: protectedText.tokens, pieces: pieces, values: {}, failed: false };
        pieces.forEach(function (text, chunk) {
          parts.push({ id: region.id + ":" + chunk, text: text, parent: region.id, chunk: chunk, complex: region.complex,
            context: [regions[index - 1] && regions[index - 1].text, regions[index + 1] && regions[index + 1].text].filter(Boolean).join("\n").slice(0, 1200) });
        });
      });
      function commit(item, text) {
        var record = records[item.parent]; record.values[item.chunk] = text;
        if (Object.keys(record.values).length !== record.pieces.length || record.failed) return;
        var joined = record.pieces.map(function (_, index) { return record.values[index]; }).join("\n");
        var checked = MNITTextProtection.restoreDetailed(joined, record.tokens);
        if (!checked.ok) throw new Error("术语占位符校验失败");
        var value = {
          markdown: joined,
          literals: record.tokens.map(function (token) { return { token: token.token, target: token.target }; }),
        };
        record.region.key = record.key;
        if (epoch === runEpoch) stage(record.key, value);
        if (valid()) options.onResult(record.region, value);
      }
      function sendBatch(batch, attempt) {
        if (!valid()) return Promise.resolve();
        var expected = batch.map(function (item) { return item.id; });
        var prompt = MNITVisionPrompt.markdownPrompt(settings, {
          // 标题参与提示词，帮助模型按文献所属领域选择术语。
          title: docTitle,
          context: [batch[0].context, batch[batch.length - 1].context].filter(function (text, index, all) {
            return text && all.indexOf(text) === index;
          }).join("\n").slice(0, 2000),
          items: batch.map(function (item) { return { id: item.id, text: item.text }; }),
        });
        var networkKey = signature(settings, entries) + "|" + MNITTranslationKeys.contentKey(prompt);
        var shared = inflight[networkKey];
        if (!shared || (!shared.started && !shared.valid())) {
          shared = { started: false, valid: valid };
          shared.promise = scheduler.submit(function () { shared.started = true; return MNITPreciseProvider.send(settings, prompt, null,
            { budget: Math.min(8000, Math.max(1200, batch.reduce(function (n, item) { return n + item.text.length * 2; }, 300))) });
          }, { priority: options.prefetch ? 2 : batch[0].complex ? 1 : 0, valid: valid });
          inflight[networkKey] = shared;
          function forget() { if (inflight[networkKey] === shared) delete inflight[networkKey]; }
          shared.promise.then(forget, forget);
        }
        return shared.promise.then(function (result) {
          var parsed = MNITPreciseProvider.parse(result.text, expected), failed = [];
          batch.forEach(function (item) {
            try {
              if (!parsed[item.id]) throw new Error("模型结果缺少区域");
              var record = records[item.parent];
              if (record.failed) return;
              if (parsed[item.id].skipped) {
                // 含公式的块允许模型明确拒绝并保留原文；普通正文拒绝按失败重试。
                if (!record.region.complex) throw new Error("普通正文被模型拒绝翻译");
                record.failed = true; skip(record.region, record.key, parsed[item.id].reason); return;
              }
              var tokens = record.tokens.filter(function (token) { return item.text.indexOf(token.token) >= 0; });
              if (!MNITTextProtection.restoreDetailed(parsed[item.id].markdown, tokens).ok) throw new Error("占位符校验失败");
              commit(item, parsed[item.id].markdown);
            } catch (error) { failed.push(item); }
          });
          if (failed.length) return retry(failed, attempt, "模型结果未通过区域校验");
        }).catch(function (error) { return retry(batch, attempt, String(error.message || error)); });
      }
      function retry(batch, attempt, message) {
        if (!valid()) return Promise.resolve();
        batch = batch.filter(function (item) { return !records[item.parent].failed; });
        if (!attempt) return Promise.all(batch.map(function (item) { return sendBatch([item], 1); }));
        var jobs = [];
        batch.forEach(function (item) {
          var record = records[item.parent];
          if (record.failed) return;
          record.failed = true;
          // 重试仍然失败时回退到机翻，机翻也不可用才报错。
          jobs.push(machine(record.region, options, settings).then(function (value) {
            if (value) {
              record.region.key = record.key;
              if (epoch === runEpoch) stage(record.key, value);
              if (valid() && options.onResult) options.onResult(record.region, value);
              return;
            }
            if (valid() && options.onError) options.onError(record.region, message);
          }));
        });
        return Promise.all(jobs);
      }
      [false, true].forEach(function (complex) {
        batches(parts.filter(function (part) { return Boolean(part.complex) === complex; }))
          .forEach(function (batch) { pending.push(sendBatch(batch, 0)); });
      });
      return Promise.all(pending).then(function () { return Promise.all(fallbacks); });
    }
    // 修正译文：把原文、上一次的译文与编译错误交给模型，取回修正后的 Markdown。
    // 整页翻译没有整页位图，模型靠区域原文还原公式，提示词只给受影响的那一块。
    function repairRegion(region, markdown, error, settings) {
      if (!region) return Promise.resolve("");
      var prompt = MNITVisionPrompt.markdownRepairPrompt(settings, {
        items: [{ id: region.id, text: region.text }],
        error: error,
      });
      return MNITPreciseProvider.send(settings, prompt, null, { budget: 8000 }).then(function (result) {
        var parsed = MNITPreciseProvider.parse(result.text, [region.id]);
        var item = parsed[region.id];
        return item && item.markdown ? item.markdown : "";
      }, function () { return ""; });
    }
    function translate(regions, options) {
      var settings = options.settings, entries = glossary();
      // 快速模式只走系统翻译：全部区域按纯文本排版，不请求视觉模型。
      if (options.systemOnly && config.system) {
        return translateSystem(regions || [], options, settings);
      }
      var scope = settings.precisionScope === "formula" ? "formula" : "all";
      var useSystem = Boolean(config.system) && scope === "formula" && systemable(settings);
      var ai = [], plain = [];
      (regions || []).forEach(function (region) {
        if (region.formula || !useSystem) ai.push(region);
        else plain.push(region);
      });
      var jobs = [];
      if (plain.length) jobs.push(translateSystem(plain, options, settings));
      if (ai.length) jobs.push(translateAi(ai, options, settings, entries));
      return Promise.all(jobs);
    }
    function clear(scope, doc, page) {
      epoch++; scheduler.prune(); inflight = {};
      if (scope === "all") translations.clear();
      else if (scope === "document") translations.clearDocument(doc);
      else translations.clearPage(doc, page);
    }
    return { translate: translate, machine: machine, commit: commit, drop: drop, repair: repairRegion,
      signature: function (settings) { return signature(settings, glossary()); },
      idle: scheduler.idle, prune: scheduler.prune, clear: clear,
      dispose: function () { epoch++; scheduler.prune(); translations.save(); translations.dispose(); } };
  }
  return { create: create, batches: batches, split: split };
});