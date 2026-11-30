(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionOptions = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 选区浮层的两个开关：使用模型与精准渲染。
  // 状态取自设置，切换后写回，重启后沿用。

  var KEYS = ["model", "precise"];

  function create(config) {
    var read = config && typeof config.getSettings === "function" ? config.getSettings : null;
    var save = config && typeof config.saveSelection === "function" ? config.saveSelection : null;
    var state = { model: true, precise: false };
    load();

    function load() {
      var settings = read ? read() : null;
      if (!settings) return;
      state.model = settings.selectionModel !== false;
      state.precise = Boolean(settings.selectionPrecise);
    }

    function current() {
      return { model: Boolean(state.model), precise: Boolean(state.precise) };
    }

    // 按序号切换：0 是使用模型，1 是精准渲染。
    function toggle(index) {
      var key = KEYS[index];
      if (!key) return current();
      state[key] = !state[key];
      if (save) {
        save(key === "model" ? { selectionModel: state.model } : { selectionPrecise: state.precise });
      }
      return current();
    }

    return { current: current, toggle: toggle, load: load, KEYS: KEYS };
  }

  return { create: create, KEYS: KEYS };
});
