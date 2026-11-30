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
      onPeekToggle: config.onPeekToggle,
    });
    // 按钮的落位由本模块独立驱动：全文翻译关闭时按钮仍然常显。
    // 引擎负责译文，按钮负责入口，两者的生命周期因此分开。
    var peekTimer = null;

    var peekReason = "";

    // 落位失败时记录原因，便于在 MN 里核对按钮为何不在。
    function recordPeek(reason) {
      peekReason = String(reason || "");
      try {
        NSUserDefaults.standardUserDefaults().setObjectForKey(peekReason, "top.museday.imtrans.peekLast");
      } catch (error) {
        // 记录失败不影响按钮。
      }
    }

    function placePeek() {
      if (!peekControl) return false;
      try {
        var result = MNITPeekHost.place(peekControl, config.getWindow);
        recordPeek(result && result.reason ? result.reason : "");
        return Boolean(result && result.ok);
      } catch (error) {
        recordPeek("error:" + String((error && error.message) || error));
        return false;
      }
    }

    function startPeek() {
      placePeek();
      if (peekTimer) return;
      if (typeof NSTimer === "undefined" || typeof NSTimer.scheduledTimerWithTimeInterval !== "function") return;
      peekTimer = NSTimer.scheduledTimerWithTimeInterval(0.6, true, placePeek);
      // 场景刚连接时文档可能尚未就绪，短延迟内多试几次，按钮随启动即出现。
      if (typeof NSTimer.scheduledTimerWithTimeInterval === "function") {
        var tries = 0;
        var kick = function () {
          if (placePeek()) return;
          tries += 1;
          if (tries >= 10) return;
          NSTimer.scheduledTimerWithTimeInterval(0.3, false, kick);
        };
        NSTimer.scheduledTimerWithTimeInterval(0.3, false, kick);
      }
    }

    function stopPeek() {
      if (peekTimer) {
        try { peekTimer.invalidate(); } catch (error) { /* 计时器可能已失效。 */ }
        peekTimer = null;
      }
      if (peekControl) peekControl.hide();
    }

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
      // 点击常显按钮：全文翻译关闭时切换选区翻译。
      onToggle: function () {
        if (config.onPeekToggle) config.onPeekToggle();
      },
    });
    // 直接交出按钮本身：位置、显隐与忙碌呼吸都落在同一个对象上。
    engine.attachPeek(peekControl);

    return {
      start: function () {
        engine.start();
        startPeek();
      },
      // 按钮常显：只有整个场景结束时才停掉。
      stopPeek: stopPeek,
      placePeek: placePeek,
      startPeek: startPeek,
      // 联调：报告按钮未显示的原因。
      peekStatus: function () { return peekReason; },
      stop: function () {
        engine.stop();
      },
      suspend: function () {
        engine.suspend();
        stopPeek();
      },
      resume: function () {
        engine.resume();
        startPeek();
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
      peek: function () { return peekControl; },
      peekTap: function () { peekControl.handleTap(); },
      setPeekMode: function (options) { peekControl.setMode(options); },
      invalidate: function () {
        engine.invalidate();
      },
      retry: function () { engine.retry(); },
      snapshot: function () {
        return engine.snapshot();
      },
      cleanup: function () {
        stopPeek();
        engine.stop();
      },
      isEnabled: function () {
        return engine.isEnabled();
      },
    };
  }

  return { create: create };
});
