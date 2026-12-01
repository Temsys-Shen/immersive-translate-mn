(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionMode = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 常显浮动按钮的双状态：全文翻译开关与选区翻译开关决定按钮行为。
  //
  // 全文翻译打开时，按钮走长按显示原文的分支；
  // 全文翻译关闭时，点击切换选区翻译，开启时按钮底色变绿，
  // 并且选区一出现就自动翻译，选区变了自动重译。
  //
  // 绿白两态只属于全文翻译关闭的情形。全文翻译打开时按钮不承载选区翻译开关，
  // 底色一律为白；此时选区翻译开关的取值仍保留在设置里，关闭全文翻译后重新生效。

  // 选区翻译开关是否开启。
  function active(settings) {
    return Boolean(settings && settings.selectionActive === true);
  }

  // 全文翻译是否开启。
  function globalOn(settings) {
    return Boolean(settings && settings.enabled);
  }

  // 按钮是否着绿：选区翻译开启，并且全文翻译关闭。
  function tinted(settings) {
    return active(settings) && !globalOn(settings);
  }

  // 点击按钮后的新状态：只在全文翻译关闭时有效，全文翻译打开时返回原值。
  function next(settings) {
    if (globalOn(settings)) return active(settings);
    return !active(settings);
  }

  // 按钮行为快照，交给按钮层渲染底色与分派点击。
  // active 表示底色是否为绿，取值已经过全文翻译开关过滤。
  function describe(settings) {
    return {
      peekMode: globalOn(settings),
      active: tinted(settings),
    };
  }

  return { active: active, globalOn: globalOn, tinted: tinted, next: next, describe: describe };
});
