(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionOptions = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 选区翻译的两个选项：使用模型与精准渲染。
  //
  // 选项的编辑入口在面板，状态存放在设置里。浮层只读取，
  // 因此这里每次都从设置取值，不做本地缓存：
  // 面板改动设置之后，下一次取译文自然按新取值走，不会停在旧状态上。

  function create(config) {
    var read = config && typeof config.getSettings === "function" ? config.getSettings : null;

    function settings() {
      try {
        return read ? read() : null;
      } catch (error) {
        return null;
      }
    }

    function current() {
      var value = settings();
      if (!value) return { model: true, precise: false };
      return {
        model: value.selectionModel !== false,
        precise: Boolean(value.selectionPrecise),
      };
    }

    return { current: current };
  }

  return { create: create };
});
