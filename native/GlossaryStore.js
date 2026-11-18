(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITGlossaryStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var PREFIX = "top.museday.imtrans.glossary.v2.";
  var LEGACY_PREFIX = "top.museday.imtrans.glossary.v1.";
  var CUSTOM_SET_ID = "custom";

  function defaults() {
    try {
      return NSUserDefaults.standardUserDefaults();
    } catch (error) {
      return null;
    }
  }

  function keyOf(scopeKey) {
    return PREFIX + String(scopeKey || "");
  }

  function legacyKeyOf(scopeKey) {
    return LEGACY_PREFIX + String(scopeKey || "");
  }

  function hash(text) {
    var value = 2166136261;
    var source = String(text || "");
    for (var index = 0; index < source.length; index++) {
      value ^= source.charCodeAt(index);
      value = Math.imul(value, 16777619);
    }
    return (value >>> 0).toString(16);
  }

  function normalizeEntry(entry) {
    return {
      setId: String(entry && entry.setId ? entry.setId : CUSTOM_SET_ID),
      source: String(entry && entry.source ? entry.source : ""),
      target: String(entry && entry.target !== undefined ? entry.target : ""),
      caseSensitive: Boolean(entry && entry.caseSensitive),
      wholeWord: entry ? entry.wholeWord !== false : true,
      enabled: entry ? entry.enabled !== false : true,
    };
  }

  function emptyPayload() {
    return { version: 2, activeSetId: "", entries: [] };
  }

  function fromLegacy(entries) {
    var payload = emptyPayload();
    var list = Array.isArray(entries) ? entries : [];
    payload.activeSetId = list.length ? CUSTOM_SET_ID : "";
    payload.entries = list.map(function (entry) {
      var item = normalizeEntry(entry);
      item.setId = CUSTOM_SET_ID;
      return item;
    }).filter(function (entry) {
      return Boolean(entry.source);
    });
    return payload;
  }

  function normalizePayload(parsed) {
    if (!parsed || typeof parsed !== "object") return null;
    if (Array.isArray(parsed.entries)) {
      if (parsed.version === 2 || parsed.version === undefined) {
        var payload = emptyPayload();
        payload.activeSetId = String(parsed.activeSetId || "");
        payload.entries = parsed.entries
          .map(normalizeEntry)
          .filter(function (entry) { return Boolean(entry.source); });
        return payload;
      }
      return fromLegacy(parsed.entries);
    }
    return null;
  }

  function readString(key) {
    var store = defaults();
    if (!store || !key) return "";
    try {
      var raw = store.stringForKey(key);
      return raw ? String(raw) : "";
    } catch (error) {
      return "";
    }
  }

  function parse(raw) {
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (error) {
      return null;
    }
  }

  function writePayload(scopeKey, payload) {
    var store = defaults();
    if (!store || !scopeKey) return false;
    try {
      store.setObjectForKey(JSON.stringify(payload), keyOf(scopeKey));
      return true;
    } catch (error) {
      return false;
    }
  }

  function legacyFileEntries(legacyPath) {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    var glossary = scope.MNITGlossary || null;
    if (!glossary || typeof glossary.read !== "function" || !legacyPath) return [];
    return glossary.read(legacyPath);
  }

  // 读取当前作用域的术语配置。旧版数据首次读取时迁入 v2 结构。
  function read(scopeKey, legacyPath) {
    if (!scopeKey) return null;
    var current = normalizePayload(parse(readString(keyOf(scopeKey))));
    if (current) return current;
    var legacy = normalizePayload(parse(readString(legacyKeyOf(scopeKey))));
    if (!legacy) {
      var entries = legacyFileEntries(legacyPath);
      if (!entries.length) return null;
      legacy = fromLegacy(entries);
    }
    writePayload(scopeKey, legacy);
    return legacy;
  }

  function write(scopeKey, payload) {
    return writePayload(scopeKey, normalizePayload(payload) || emptyPayload());
  }

  // 修订号覆盖当前术语集与用户条目，用于检测多窗口同时修改的冲突。
  function revision(payload) {
    var value = normalizePayload(payload) || emptyPayload();
    var entries = value.entries.map(function (entry) {
      return [
        entry.setId,
        entry.source,
        entry.target,
        entry.caseSensitive ? "1" : "0",
        entry.wholeWord ? "1" : "0",
        entry.enabled ? "1" : "0",
      ].join("\u0001");
    }).sort();
    return hash(JSON.stringify([value.activeSetId, entries]));
  }

  return {
    PREFIX: PREFIX,
    LEGACY_PREFIX: LEGACY_PREFIX,
    CUSTOM_SET_ID: CUSTOM_SET_ID,
    keyOf: keyOf,
    read: read,
    write: write,
    revision: revision,
    normalizePayload: normalizePayload,
  };
});
