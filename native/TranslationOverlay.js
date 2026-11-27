(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITOverlay = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function create(config) {
    var engine = MNITOverlayEngine.create({
      service: config.service,
      preciseService: config.preciseService,
      getSettings: config.getSettings,
      getWindow: config.getWindow,
      setPeekAnchor: config.setPeekAnchor,
      mainPath: config.mainPath,
      hud: config.hud,
      typst: config.typst,
      getPageBlocks: config.getPageBlocks,
    });
    var peekControl = MNITPeekControl.create({
      peekTarget: config.peekTarget,
      mainPath: config.mainPath,
      getAnchor: function () {
        return config.getSettings().peekAnchor;
      },
      onPeek: function (hidden) {
        engine.applyPeek(hidden);
      },
      onAnchor: function (index) {
        config.setPeekAnchor(index);
      },
    });
    // 直接交出按钮本身：位置、显隐与忙碌呼吸都落在同一个对象上。
    engine.attachPeek(peekControl);

    return {
      start: function () {
        engine.start();
      },
      stop: function () {
        engine.stop();
      },
      suspend: function () {
        engine.suspend();
      },
      resume: function () {
        engine.resume();
      },
      refresh: function () {
        return engine.refresh();
      },
      handlePeekEvent: function (kind, state, recognizer) {
        var value = Number(state);
        if (kind === "pan") peekControl.handlePanGesture(value, recognizer);
        else peekControl.handleGesture(value, recognizer);
      },
      setSettings: function () {
        engine.setSettings();
      },
      invalidate: function () {
        engine.invalidate();
      },
      retry: function () { engine.retry(); },
      snapshot: function () {
        return engine.snapshot();
      },
      cleanup: function () {
        engine.stop();
      },
      isEnabled: function () {
        return engine.isEnabled();
      },
    };
  }

  return { create: create };
});
