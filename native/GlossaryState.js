(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITGlossaryState = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function scope() {
    return typeof globalThis !== "undefined" ? globalThis : this;
  }

  function store() {
    return scope().MNITGlossaryStore || null;
  }

  function model() {
    return scope().MNITGlossaryModel || null;
  }

  function emptyPayload() {
    return { version: 2, activeSetId: "", entries: [] };
  }

  function revisionOf(payload) {
    var storage = store();
    return storage ? storage.revision(payload) : "";
  }

  function read(resolver, legacyPath) {
    var target = resolver();
    var payload = null;
    if (target && target.key) {
      var storage = store();
      if (storage) payload = storage.read(target.key, legacyPath);
    }
    if (!payload) payload = emptyPayload();
    return {
      available: Boolean(target && target.scope !== "none"),
      scope: target ? target.scope : "none",
      scopeKey: target ? target.key : "",
      revision: revisionOf(payload),
      activeSetId: String(payload.activeSetId || ""),
      entries: payload.entries || [],
    };
  }

  function save(resolver, payload, legacyPath) {
    var target = resolver();
    if (!target || target.scope === "none") {
      return { error: { code: "NO_SCOPE", message: "当前没有可用的术语表范围" } };
    }
    var storage = store();
    var M = model();
    if (!storage || !M) {
      return { error: { code: "NO_MODULE", message: "术语存储不可用" } };
    }
    var existing = storage.read(target.key, legacyPath) || emptyPayload();
    var currentRevision = storage.revision(existing);
    var payloadRevision = String(payload && payload.revision ? payload.revision : "");
    if (payloadRevision && payloadRevision !== currentRevision) {
      return {
        error: {
          code: "REVISION_CONFLICT",
          message: "术语表已在别处修改，请重新载入",
        },
      };
    }
    var next = {
      version: 2,
      activeSetId: String(payload && payload.activeSetId ? payload.activeSetId : ""),
      entries: M.normalizeEntries(payload && payload.entries),
    };
    var errors = M.validate(next);
    if (errors.length) {
      return { error: { code: errors[0].code, message: errors[0].message } };
    }
    if (!storage.write(target.key, next)) {
      return { error: { code: "WRITE_FAILED", message: "术语表保存失败" } };
    }
    return read(resolver, legacyPath);
  }

  // 当前术语集合并官方条目与用户覆盖后的生效条目。
  function activeEntries(resolver, legacyPath) {
    var state = read(resolver, legacyPath);
    var M = model();
    return M ? M.activeEntries(state.activeSetId, state.entries) : [];
  }

  return {
    read: read,
    save: save,
    activeEntries: activeEntries,
  };
});
