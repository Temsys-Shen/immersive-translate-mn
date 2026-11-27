(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTextProtection = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 候选占位符标记，按顺序尝试，每组由起止标记与编号构成。
  // 标记字符不得与排版语法重叠：$ 是公式定界符，含 $ 的占位符会被当成公式吞掉。
  var TOKEN_SETS = [
    { open: "@%", close: "%@" },
    { open: "@ @", close: "# #" },
    { open: "\uE000", close: "\uE001" },
  ];
  var MAX_TOKEN = 999;

  function scope() {
    return typeof globalThis !== "undefined" ? globalThis : this;
  }

  function mathModule() {
    return scope().MNITMathText || null;
  }

  function glossaryModule() {
    return scope().MNITGlossary || null;
  }

  function overlaps(start, end, spans) {
    for (var index = 0; index < spans.length; index++) {
      if (start < spans[index].end && end > spans[index].start) return true;
    }
    return false;
  }

  function contains(text, fragment) {
    return Boolean(fragment) && text.indexOf(fragment) >= 0;
  }

  // 候选标记必须同时避开原文、术语目标与数学目标，避免还原时出现歧义。
  function pickTokenSet(text, targets) {
    for (var index = 0; index < TOKEN_SETS.length; index++) {
      var set = TOKEN_SETS[index];
      if (contains(text, set.open) || contains(text, set.close)) continue;
      var usable = true;
      for (var target = 0; target < targets.length; target++) {
        if (contains(targets[target], set.open) || contains(targets[target], set.close)) {
          usable = false;
          break;
        }
      }
      if (usable) return set;
    }
    return null;
  }

  function mathSpans(text) {
    var math = mathModule();
    if (!math || typeof math.spans !== "function") return [];
    return math.spans(text);
  }

  function glossarySpans(text, entries) {
    var glossary = glossaryModule();
    if (!glossary || typeof glossary.spans !== "function") return [];
    if (!entries || !entries.length) return [];
    return glossary.spans(text, entries);
  }

  // 收集需要保护的片段：数学片段优先，术语片段与数学重叠时丢弃。
  function collect(text, entries) {
    var found = [];
    var math = mathSpans(text);
    math.forEach(function (span) {
      found.push({
        start: span.start,
        end: span.end,
        kind: "math",
        source: text.slice(span.start, span.end),
        target: null,
      });
    });
    glossarySpans(text, entries).forEach(function (span) {
      if (overlaps(span.start, span.end, math)) return;
      found.push({
        start: span.start,
        end: span.end,
        source: span.source,
        target: span.target,
        kind: "glossary",
      });
    });
    found.sort(function (left, right) { return left.start - right.start; });
    return found;
  }

  function protect(text, entries) {
    var source = String(text || "");
    var found = collect(source, entries);
    var targets = found.map(function (item) { return item.source; }).concat(
      found.map(function (item) { return item.target || ""; }),
    );
    var set = pickTokenSet(source, targets);
    if (!set) {
      // 原文已含全部候选标记，无法安全替换占位符，整段跳过。
      return { text: source, tokens: [], skipped: true, kinds: [] };
    }
    if (!found.length) {
      return { text: source, tokens: [], skipped: false, kinds: [] };
    }
    var tokens = [];
    var parts = [];
    var cursor = 0;
    found.forEach(function (item) {
      var token = set.open + tokens.length + set.close;
      if (tokens.length >= MAX_TOKEN) {
        parts.push(source.slice(item.start, item.end));
        return;
      }
      parts.push(source.slice(cursor, item.start));
      parts.push(token);
      tokens.push({
        token: token,
        kind: item.kind,
        source: item.source,
        target: item.kind === "math" ? item.source : item.target,
      });
      cursor = item.end;
    });
    parts.push(source.slice(cursor));
    return {
      text: parts.join(""),
      tokens: tokens,
      skipped: false,
      kinds: tokens.map(function (item) { return item.kind; }),
    };
  }

  // 只做术语保护，供术语模块单独调用。
  function protectGlossary(text, entries) {
    var source = String(text || "");
    var found = glossarySpans(source, entries);
    var targets = found.map(function (item) { return item.source; }).concat(
      found.map(function (item) { return item.target || ""; }),
    );
    var set = pickTokenSet(source, targets);
    if (!set) {
      return { text: source, tokens: [], skipped: true, kinds: [] };
    }
    if (!found.length) {
      return { text: source, tokens: [], skipped: false, kinds: [] };
    }
    var tokens = [];
    var parts = [];
    var cursor = 0;
    found.forEach(function (item) {
      var token = set.open + tokens.length + set.close;
      parts.push(source.slice(cursor, item.start));
      parts.push(token);
      tokens.push({
        token: token,
        kind: "glossary",
        source: item.source,
        target: item.target,
      });
      cursor = item.end;
    });
    parts.push(source.slice(cursor));
    return {
      text: parts.join(""),
      tokens: tokens,
      skipped: false,
      kinds: tokens.map(function () { return "glossary"; }),
    };
  }

  // 每个占位符必须恰好出现一次，缺失或重复都视为还原失败。
  function countOccurrences(text, token) {
    var count = 0;
    var index = text.indexOf(token);
    while (index >= 0) {
      count++;
      index = text.indexOf(token, index + token.length);
    }
    return count;
  }

  function restoreDetailed(translated, tokens) {
    var source = String(translated || "");
    var list = Array.isArray(tokens) ? tokens : [];
    if (!list.length) {
      return { ok: true, text: source, missing: [], duplicated: [] };
    }
    var missing = [];
    var duplicated = [];
    list.forEach(function (item) {
      var count = countOccurrences(source, item.token);
      if (count === 0) missing.push(item);
      else if (count > 1) duplicated.push(item);
    });
    if (missing.length || duplicated.length) {
      return { ok: false, text: source, missing: missing, duplicated: duplicated };
    }
    var result = source;
    list.forEach(function (item) {
      var target = item.kind === "math"
        ? (item.source !== undefined ? item.source : item.target)
        : item.target;
      result = result.split(item.token).join(String(target === undefined ? "" : target));
    });
    return { ok: true, text: result, missing: [], duplicated: [] };
  }

  function restore(translated, tokens) {
    var result = restoreDetailed(translated, tokens);
    return { ok: result.ok, text: result.text };
  }

  return {
    TOKEN_SETS: TOKEN_SETS,
    protect: protect,
    protectGlossary: protectGlossary,
    restore: restore,
    restoreDetailed: restoreDetailed,
  };
});
