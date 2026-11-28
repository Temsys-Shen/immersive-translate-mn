(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTranslationService = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var MAX_ENTRIES = 3000;
  var MAX_BATCH = 20;
  var MAX_CHARS = 4000;
  var GLOSSARY_FILE = "glossary.json";

  function scope() {
    return typeof globalThis !== "undefined" ? globalThis : this;
  }

  function files() {
    return scope().MNITTranslationFiles;
  }

  function glossaryModule() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITGlossary || null;
  }

  function academicModule() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITAcademicGlossary || null;
  }

  function protection() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITTextProtection || null;
  }

  function mathModule() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITMathText || null;
  }

  function keys() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITTranslationKeys;
  }

  function create(config) {
    var storage = files();
    var root = storage.cacheRoot(config);
    var cachePath = root ? root + "/" + storage.CACHE_FILE : "";
    var previousPath = storage.legacyCachePath(config);
    var cache = scope().MNITTranslationCache.create({
      storage: storage,
      root: root,
      cachePath: cachePath,
      previousPath: previousPath,
    });
    var queue = Promise.resolve();
    var cancelVersion = {};
    var cacheGeneration = 0;
    var glossary = glossaryModule();
    var glossaryEntries = [];
    var userGlossaryEntries = [];
    var glossaryHash = "";
    var userGlossaryHash = "";
    var scopeResolver = config && typeof config.scopeResolver === "function"
      ? config.scopeResolver
      : function () { return { scope: "none", key: "", label: "" }; };
    var legacyGlossaryPath = config && config.glossaryPath
      ? String(config.glossaryPath)
      : (root ? root + "/" + GLOSSARY_FILE : "");

    function builtinEntries() {
      if (config && Array.isArray(config.builtinGlossaryEntries)) {
        return config.builtinGlossaryEntries;
      }
      if (config && config.includeBuiltinGlossary === false) return [];
      var academic = academicModule();
      return academic && Array.isArray(academic.entries) ? academic.entries : [];
    }

    function reloadGlossary() {
      var userEntries;
      if (config && typeof config.glossaryProvider === "function") {
        userEntries = config.glossaryProvider() || [];
      } else if (config && Array.isArray(config.glossaryEntries)) {
        userEntries = config.glossaryEntries;
      } else if (legacyGlossaryPath) {
        userEntries = glossary ? glossary.read(legacyGlossaryPath) : [];
      } else {
        userEntries = [];
      }
      userGlossaryEntries = glossary ? glossary.normalize(userEntries) : [];
      glossaryEntries = glossary ? glossary.merge(builtinEntries(), userEntries) : [];
      glossaryHash = glossary ? glossary.fingerprint(glossaryEntries) : "";
      userGlossaryHash = glossary ? glossary.fingerprint(userGlossaryEntries) : "";
    }

    // 目标语言参与缓存键：换语言后旧译文不再命中。
    function sourceVariant() {
      var settings = config && typeof config.getSettings === "function" ? config.getSettings() : null;
      return settings ? settings.sourceLang : "";
    }

    function targetVariant() {
      var settings = config && typeof config.getSettings === "function" ? config.getSettings() : null;
      return settings && settings.targetLang ? String(settings.targetLang) : "";
    }

    function keyOf(docMd5, text) {
      return keys().keyFor(docMd5, glossaryHash, text, targetVariant());
    }

    function get(docMd5, pageNo, text) {
      var value = cache.read(keyOf(docMd5, text));
      if (value) return value;
      if (!legacyAllowed(text)) return "";
      return cache.read(keys().legacyKeyFor(docMd5, pageNo, text));
    }

    function legacyAllowed(text) {
      if (userGlossaryHash) return false;
      // 含数学片段的文本不读取旧页级缓存，旧译文的公式可能已被替换为问号。
      var M = mathModule();
      if (M && typeof M.spans === "function" && M.spans(text).length) return false;
      return !(glossary && glossary.matches(text, glossaryEntries));
    }

    function translateBlocks(blocks, context) {
      var provider = context.provider;
      var docMd5 = context.docMd5;
      var pageNo = context.pageNo;
      var token = docMd5 + "|" + pageNo;
      var version = cancelVersion[token] || 0;
      var generation = cacheGeneration;
      var pending = [];
      var seen = {};
      blocks.forEach(function (block) {
        var originalText = String(block.text || "");
        var key = keyOf(docMd5, originalText);
        if (cache.has(key)) return;
        if (legacyAllowed(originalText) &&
          cache.has(keys().legacyKeyFor(docMd5, pageNo, originalText))) return;
        if (seen[key]) {
          seen[key].ids.push(block.id);
          return;
        }
        var protectedResult = MNITTranslationBlocks.protectText(
          originalText,
          glossaryEntries,
        );
        seen[key] = {
          key: key,
          originalText: originalText,
          text: protectedResult.text,
          tokens: protectedResult.tokens,
          skipped: protectedResult.skipped,
          ids: [block.id],
        };
        pending.push(seen[key]);
      });
      if (!pending.length) return Promise.resolve({ map: {}, error: "" });
      var map = {};
      var firstError = "";
      var firstCode = "";
      var worker = MNITTranslationBlocks.create({
        cache: cache,
        map: map,
        docMd5: docMd5,
        pageNo: pageNo,
        provider: provider,
        options: { sourceLang: sourceVariant(), targetLang: targetVariant() },
      });

      function run() {
        var live = pending.filter(function (item) {
          return !cache.has(item.key) &&
            !(legacyAllowed(item.originalText) &&
              cache.has(keys().legacyKeyFor(docMd5, pageNo, item.originalText)));
        });
        if (!live.length) return { map: map, error: "", code: "" };
        var batches = MNITTranslationBatches.create({
          provider: provider,
          limits: keys().providerLimits(provider, { maxBatch: MAX_BATCH, maxChars: MAX_CHARS }),
          translate: function (texts) {
            var settings = config && typeof config.getSettings === "function" ? config.getSettings() : null;
            return MNITProviders.translate(texts, provider, {
              sourceLang: settings && settings.sourceLang,
              targetLang: settings && settings.targetLang,
            });
          },
        });
        return batches.run(live).then(function (result) {
          if ((cancelVersion[token] || 0) !== version || generation !== cacheGeneration) {
            return { map: {}, error: "" };
          }
          result.failures.forEach(function (entry) {
            if (!firstError) firstError = keys().messageOf(entry.error);
            if (!firstCode) firstCode = keys().codeOf(entry.error);
          });
          return worker.apply(result).catch(function (error) {
            if (!firstError) firstError = keys().messageOf(error);
            if (!firstCode) firstCode = keys().codeOf(error);
          });
        }).then(function () {
          if (Object.keys(map).length) cache.scheduleSave();
          return { map: map, error: firstError, code: firstCode };
        });
      }

      var job = queue.then(run, run);
      queue = job.catch(function () {});
      return job;
    }

    function cancelPage(docMd5, pageNo) {
      var token = docMd5 + "|" + pageNo;
      cancelVersion[token] = (cancelVersion[token] || 0) + 1;
    }

    function clear() {
      cacheGeneration++;
      cache.clear();
    }

    function clearPage(docMd5, pageNo) {
      if (!docMd5) return 0;
      cacheGeneration++;
      cancelPage(docMd5, pageNo);
      return cache.clearPage(docMd5, pageNo);
    }

    function clearDocument(docMd5) {
      if (!docMd5) return 0;
      cacheGeneration++;
      return cache.clearDocument(docMd5);
    }

    function cachePages() {
      return cache.pageCount();
    }

    function glossaryState() {
      var scope = typeof globalThis !== "undefined" ? globalThis : this;
      var state = scope.MNITGlossaryState;
      if (!state || typeof state.read !== "function") {
        return {
          available: false,
          scope: "none",
          scopeKey: "",
          revision: "",
          activeSetId: "",
          entries: [],
        };
      }
      return state.read(scopeResolver, legacyGlossaryPath);
    }

    function saveGlossary(payload) {
      var scope = typeof globalThis !== "undefined" ? globalThis : this;
      var state = scope.MNITGlossaryState;
      if (!state || typeof state.save !== "function") {
        return { error: { code: "NO_MODULE", message: "术语存储不可用" } };
      }
      var result = state.save(scopeResolver, payload || {}, legacyGlossaryPath);
      if (result && result.error) return result;
      reloadGlossary();
      return result;
    }

    reloadGlossary();
    cache.load();
    return {
      get: get,
      translateBlocks: translateBlocks,
      clear: clear,
      clearPage: clearPage,
      clearDocument: clearDocument,
      cancelPage: cancelPage,
      cachePages: cachePages,
      save: cache.save,
      reloadGlossary: reloadGlossary,
      glossaryFingerprint: function () { return glossaryHash; },
      glossaryState: glossaryState,
      saveGlossary: saveGlossary,
      glossaryScopeKey: function () {
        var target = scopeResolver();
        return target ? target.key : "";
      },
    };
  }

  return { create: create, MAX_BATCH: MAX_BATCH, MAX_CHARS: MAX_CHARS };
});
