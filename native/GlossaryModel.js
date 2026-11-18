(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITGlossaryModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var MAX_ENTRIES = 500;
  var MAX_LENGTH = 200;
  var CUSTOM_SET_ID = "custom";
  var CUSTOM_SET_LABEL = "自定义";

  function scope() {
    return typeof globalThis !== "undefined" ? globalThis : this;
  }

  function catalog() {
    var data = scope().MNITOfficialGlossary;
    return data && Array.isArray(data.sets) ? data.sets : [];
  }

  function officialSets() {
    return catalog().filter(function (set) {
      return Boolean(set && set.id && set.label && Array.isArray(set.entries));
    }).map(function (set) {
      return { id: String(set.id), label: String(set.label), entries: set.entries };
    });
  }

  function allSets() {
    return officialSets().concat([{
      id: CUSTOM_SET_ID,
      label: CUSTOM_SET_LABEL,
      entries: [],
    }]);
  }

  function setById(setId) {
    var list = allSets();
    for (var index = 0; index < list.length; index++) {
      if (list[index].id === setId) return list[index];
    }
    return null;
  }

  function officialTarget(setId, source) {
    var set = setById(setId);
    if (!set || setId === CUSTOM_SET_ID) return "";
    var key = String(source || "").toLowerCase();
    for (var index = 0; index < set.entries.length; index++) {
      var pair = set.entries[index];
      if (String(pair[0] || "").toLowerCase() === key) return String(pair[1] || "");
    }
    return "";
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

  function normalizeEntries(entries) {
    return (Array.isArray(entries) ? entries : []).map(normalizeEntry);
  }

  // 官方条目叠加用户覆盖：同一术语集内按源词匹配，用户条目优先。
  function mergeSet(setId, userEntries) {
    var set = setById(setId);
    if (!set) return [];
    var merged = [];
    var indexBySource = {};
    set.entries.forEach(function (pair) {
      var source = String(pair && pair[0] ? pair[0] : "");
      var target = String(pair && pair[1] ? pair[1] : "");
      if (!source || !target) return;
      indexBySource[source.toLowerCase()] = merged.length;
      merged.push({
        setId: setId,
        source: source,
        target: target,
        caseSensitive: false,
        wholeWord: true,
        enabled: true,
      });
    });
    normalizeEntries(userEntries).forEach(function (entry) {
      if (entry.setId !== setId || !entry.source) return;
      var key = entry.source.toLowerCase();
      var position = indexBySource[key];
      if (position === undefined) {
        indexBySource[key] = merged.length;
        merged.push(entry);
        return;
      }
      var base = merged[position];
      merged[position] = {
        setId: setId,
        source: entry.source,
        target: entry.target || base.target,
        caseSensitive: entry.caseSensitive,
        wholeWord: entry.wholeWord,
        enabled: entry.enabled,
      };
    });
    return merged;
  }

  function activeEntries(activeSetId, userEntries) {
    if (!activeSetId) return [];
    return mergeSet(activeSetId, userEntries).filter(function (entry) {
      return entry.enabled && entry.source && entry.target;
    });
  }

  function validate(payload) {
    var errors = [];
    var activeSetId = String(payload && payload.activeSetId ? payload.activeSetId : "");
    if (activeSetId && !setById(activeSetId)) {
      errors.push({ code: "UNKNOWN_SET", message: "术语集不存在" });
    }
    var entries = normalizeEntries(payload && payload.entries);
    if (entries.length > MAX_ENTRIES) {
      errors.push({ code: "TOO_MANY", message: "术语条目超过 " + MAX_ENTRIES + " 条" });
    }
    var seen = {};
    entries.forEach(function (entry) {
      var source = entry.source.trim();
      if (!source) {
        errors.push({ code: "EMPTY_SOURCE", message: "术语原文不能为空" });
        return;
      }
      if (!setById(entry.setId)) {
        errors.push({ code: "UNKNOWN_SET", message: "术语集不存在" });
        return;
      }
      if (source.length > MAX_LENGTH) {
        errors.push({ code: "SOURCE_TOO_LONG", message: "术语原文超过 " + MAX_LENGTH + " 个字符" });
      }
      var target = entry.target.trim();
      if (entry.enabled && !target && !officialTarget(entry.setId, source)) {
        errors.push({ code: "EMPTY_TARGET", message: "术语「" + source + "」缺少译文" });
      }
      if (target.length > MAX_LENGTH) {
        errors.push({ code: "TARGET_TOO_LONG", message: "术语译文超过 " + MAX_LENGTH + " 个字符" });
      }
      var key = entry.setId + "\u0000" + source.toLowerCase();
      if (seen[key]) {
        errors.push({ code: "DUPLICATE", message: "术语「" + source + "」在同一术语集中重复出现" });
      }
      seen[key] = true;
    });
    return errors;
  }

  return {
    MAX_ENTRIES: MAX_ENTRIES,
    MAX_LENGTH: MAX_LENGTH,
    CUSTOM_SET_ID: CUSTOM_SET_ID,
    CUSTOM_SET_LABEL: CUSTOM_SET_LABEL,
    officialSets: officialSets,
    allSets: allSets,
    setById: setById,
    officialTarget: officialTarget,
    normalizeEntry: normalizeEntry,
    normalizeEntries: normalizeEntries,
    mergeSet: mergeSet,
    activeEntries: activeEntries,
    validate: validate,
  };
});
