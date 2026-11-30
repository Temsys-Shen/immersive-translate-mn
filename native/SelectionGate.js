(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionGate = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 选区浮层的门槛判定。
  //
  // 全文翻译开启时，页面上的译文已经覆盖全部段落，
  // 再给单段一个翻译入口属于重复操作，选区浮层整体让位。
  // 判定只看翻译开关，不区分是否处于沉浸模式。

  function blocked(settings) {
    return Boolean(settings && settings.enabled);
  }

  return { blocked: blocked };
});
