(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITGlossary = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function hash(text) {
    var value = 2166136261;
    var source = String(text || "");
    for (var index = 0; index < source.length; index++) {
      value ^= source.charCodeAt(index);
      value = Math.imul(value, 16777619);
    }
    return (value >>> 0).toString(16);
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function isWordChar(value) {
    return Boolean(value) && /[A-Za-z0-9_]/.test(value);
  }

  function hasWordBoundary(text, start, end) {
    var before = start > 0 ? text.charAt(start - 1) : "";
    var after = end < text.length ? text.charAt(end) : "";
    return !isWordChar(before) && !isWordChar(after);
  }

  function overlaps(spans, start, end) {
    for (var index = 0; index < spans.length; index++) {
      if (start < spans[index].end && end > spans[index].start) return true;
    }
    return false;
  }

  function normalizeEntry(entry) {
    if (!entry || entry.enabled === false) return null;
    var source = String(entry.source || "");
    var target = String(entry.target || "");
    if (!source || !target) return null;
    return {
      source: source,
      target: target,
      caseSensitive: Boolean(entry.caseSensitive),
      wholeWord: entry.wholeWord !== false,
    };
  }

  function normalize(entries) {
    var table = {};
    (Array.isArray(entries) ? entries : []).forEach(function (entry) {
      var item = normalizeEntry(entry);
      if (!item) return;
      var key = (item.caseSensitive ? "S:" : "I:") + item.source;
      table[key] = item;
    });
    return Object.keys(table).map(function (key) {
      return table[key];
    }).sort(function (left, right) {
      return right.source.length - left.source.length;
    });
  }

  function merge(baseEntries, userEntries) {
    var table = {};
    var removed = {};
    var order = [];
    function put(entry) {
      var source = String((entry && entry.source) || "");
      if (!source) return;
      var key = source.toLowerCase();
      if (entry.enabled === false) {
        removed[key] = true;
        delete table[key];
        return;
      }
      var target = String(entry.target || "");
      if (!target) return;
      if (!table[key]) order.push(key);
      table[key] = {
        source: source,
        target: target,
        caseSensitive: Boolean(entry.caseSensitive),
        wholeWord: entry.wholeWord !== false,
      };
    }
    (Array.isArray(userEntries) ? userEntries : []).forEach(put);
    (Array.isArray(baseEntries) ? baseEntries : []).forEach(function (entry) {
      var key = String((entry && entry.source) || "").toLowerCase();
      if (!key || removed[key] || table[key]) return;
      put(entry);
    });
    return order.map(function (key) {
      return table[key];
    }).filter(Boolean).sort(function (left, right) {
      return right.source.length - left.source.length;
    });
  }

  function read(path) {
    if (!path) return [];
    var raw;
    try {
      raw = NSString.stringWithContentsOfFileEncoding(path, 4);
    } catch (error) {
      raw = "";
    }
    if (!raw) {
      try {
        raw = NSString.stringWithContentsOfFile(path);
      } catch (error) {
        raw = "";
      }
    }
    if (!raw) return [];
    try {
      var parsed = JSON.parse(String(raw));
      return parsed && Array.isArray(parsed.entries) ? parsed.entries : [];
    } catch (error) {
      return [];
    }
  }

  function load(path) {
    return normalize(read(path));
  }

  function spans(text, entries) {
    var source = String(text || "");
    var list = normalize(entries);
    var found = [];
    list.forEach(function (entry) {
      var flags = entry.caseSensitive ? "g" : "gi";
      var pattern = new RegExp(escapeRegExp(entry.source), flags);
      var match;
      while ((match = pattern.exec(source))) {
        var start = match.index;
        var end = start + match[0].length;
        if (entry.wholeWord && !hasWordBoundary(source, start, end)) continue;
        if (overlaps(found, start, end)) continue;
        found.push({
          start: start,
          end: end,
          entry: entry,
          source: match[0],
          target: entry.target,
        });
      }
    });
    found.sort(function (left, right) { return left.start - right.start; });
    return found;
  }

  function protection() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return scope.MNITTextProtection || null;
  }

  function protect(text, entries) {
    var service = protection();
    if (service && typeof service.protectGlossary === "function") {
      return service.protectGlossary(text, entries);
    }
    return { text: String(text || ""), tokens: [], skipped: true };
  }

  function restore(translated, tokens) {
    var service = protection();
    if (service && typeof service.restore === "function") {
      return service.restore(translated, tokens);
    }
    return { ok: false, text: String(translated || "") };
  }

  function matches(text, entries) {
    return spans(text, entries).length > 0;
  }

  function fingerprint(entries) {
    var list = normalize(entries);
    if (!list.length) return "";
    var parts = list.map(function (entry) {
      return [
        entry.source,
        entry.target,
        entry.caseSensitive ? "1" : "0",
        entry.wholeWord ? "1" : "0",
      ].join("\u0001");
    });
    parts.sort();
    return hash(parts.join("\u0002"));
  }

  return {
    normalize: normalize,
    merge: merge,
    read: read,
    load: load,
    spans: spans,
    protect: protect,
    matches: matches,
    restore: restore,
    fingerprint: fingerprint,
    hasWordBoundary: hasWordBoundary,
  };
});
