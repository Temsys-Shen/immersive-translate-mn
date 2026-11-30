(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPeekGlyph = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 按钮图标随状态切换：全文翻译开启时是眼睛，关闭时是软件标识。

  function name(peekMode) {
    return peekMode ? "peek-eye.png" : "icon.png";
  }

  // 返回 { view, breath }；资源不可用时 view 为空。
  function build(config, peekMode) {
    var options = {};
    Object.keys(config || {}).forEach(function (key) { options[key] = config[key]; });
    options.iconName = name(peekMode);
    var view = MNITPeekIcon.build(options);
    if (!view) return { view: null, breath: null };
    return { view: view, breath: MNITPeekBreath.create(view) };
  }

  // 把图形放到按钮中央。
  function center(view, size) {
    if (!view) return;
    var inset = (size - MNITPeekIcon.ICON_SIZE) / 2;
    view.frame = { x: inset, y: inset, width: MNITPeekIcon.ICON_SIZE, height: MNITPeekIcon.ICON_SIZE };
  }

  return { build: build, center: center, name: name };
});
