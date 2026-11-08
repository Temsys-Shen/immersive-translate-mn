JSB.require("Geometry");
JSB.require("TextFilters");
JSB.require("TextBlocks");
JSB.require("Layout");
JSB.require("Providers");
JSB.require("TranslationService");
JSB.require("PageRequests");
JSB.require("Settings");
JSB.require("PageFinder");
JSB.require("OverlayBounds");
JSB.require("Renderer");
JSB.require("TranslationOverlay");
JSB.require("PanelBridge");

var MNITAddon = (function () {
  function hud(addon, message) {
    try {
      Application.sharedInstance().showHUD(message, addon.window, 2);
    } catch (error) {
      // HUD failures stay silent.
    }
  }

  function immersiveMode(addon) {
    try {
      var study = Application.sharedInstance().studyController(addon.window);
      return Boolean(study && study.immersiveMode);
    } catch (error) {
      return false;
    }
  }

  function snapshot(addon) {
    return {
      settings: addon.settings,
      status: addon.overlay ? addon.overlay.snapshot() : null,
      immersive: immersiveMode(addon),
    };
  }

  function setEnabled(addon, value) {
    addon.settings.enabled = Boolean(value);
    MNITSettings.save(addon.settings);
    addon.overlay.setSettings(addon.settings);
    if (addon.settings.enabled) addon.overlay.start();
    else addon.overlay.stop();
  }

  function updateSettings(addon, patch) {
    var merged = {};
    Object.keys(addon.settings).forEach(function (key) { merged[key] = addon.settings[key]; });
    Object.keys(patch || {}).forEach(function (key) {
      if (key in merged) merged[key] = patch[key];
    });
    addon.settings = MNITSettings.normalize(merged);
    MNITSettings.save(addon.settings);
    addon.overlay.setSettings(addon.settings);
  }

  function setPanelMode(addon, mode) {
    addon.settings.panelMode = mode === "mini" ? "mini" : "workspace";
    MNITSettings.save(addon.settings);
  }

  function handle(addon, name, payload) {
    if (name === "getState") return snapshot(addon);
    if (name === "setEnabled") {
      setEnabled(addon, payload && payload.enabled);
      return snapshot(addon);
    }
    if (name === "updateSettings") {
      updateSettings(addon, payload || {});
      return snapshot(addon);
    }
    if (name === "setPanelMode") {
      setPanelMode(addon, payload && payload.mode);
      return snapshot(addon);
    }
    if (name === "clearCache") {
      addon.service.clear();
      return snapshot(addon);
    }
    return { error: "未知命令：" + name };
  }

  function entry(mainPath) {
    return JSB.defineClass(
      "MNImmersiveTranslateAddon : JSExtension",
      {
        sceneWillConnect: function () {
          var addon = self;
          addon.mainPath = mainPath;
          addon.settings = MNITSettings.load();
          addon.service = MNITTranslationService.create({ mainPath: mainPath });
          addon.overlay = MNITOverlay.create({
            getWindow: function () { return addon.window; },
            getSettings: function () { return addon.settings; },
            service: addon.service,
            peekTarget: addon,
            hud: function (message) { hud(addon, message); },
          });
          addon.panelBridge = MNITPanelBridge.create({
            getWindow: function () { return addon.window; },
            getMode: function () { return addon.settings.panelMode; },
            onMessage: function (name, payload) { return handle(addon, name, payload); },
          });
          if (addon.settings.enabled) addon.overlay.start();
        },

        sceneDidDisconnect: function () {
          if (self.overlay) self.overlay.cleanup();
          if (self.service) self.service.save();
          if (self.panelBridge) self.panelBridge.close();
        },

        sceneWillResignActive: function () {
          if (self.overlay) self.overlay.suspend();
        },

        sceneDidBecomeActive: function () {
          if (self.settings && self.settings.enabled) self.overlay.resume();
        },

        notebookWillOpen: function () {
          if (self.settings && self.settings.enabled) self.overlay.resume();
        },

        notebookWillClose: function () {
          if (self.overlay) self.overlay.suspend();
        },

        documentDidOpen: function () {
          if (self.settings && self.settings.enabled) self.overlay.resume();
        },

        documentWillClose: function () {
          if (self.overlay) self.overlay.suspend();
        },

        queryAddonCommandStatus: function () {
          return {
            image: "icon.png",
            object: self,
            selector: "togglePanel:",
            checked: Boolean(self.panelBridge && self.panelBridge.isOpen()),
          };
        },

        togglePanel: function () {
          var opened = self.panelBridge.toggle();
          if (!opened) hud(self, "请在 MarginNote 沉浸模式打开设置面板");
          try {
            var study = Application.sharedInstance().studyController(self.window);
            if (study) study.refreshAddonCommands();
          } catch (error) {
            // Ignore.
          }
        },

        handlePeekGesture: function (recognizer) {
          var raw = recognizer.state;
          if (typeof raw === "function") raw = raw();
          if (self.overlay) self.overlay.peek(Number(raw));
        },
      },
    );
  }

  return { entry: entry };
})();

JSB.newAddon = function (mainPath) {
  return MNITAddon.entry(mainPath);
};
