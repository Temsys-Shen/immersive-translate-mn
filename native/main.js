JSB.require("TextPolyfill");
JSB.require("Trace");
JSB.require("VisionPrompt");
JSB.require("Geometry");
JSB.require("TextLayerDump");
JSB.require("PreciseScheduler");
JSB.require("PreciseProvider");
JSB.require("PreciseService");
JSB.require("PrecisePlan");
JSB.require("PrecisePage");
JSB.require("Languages");
JSB.require("TextCodec");
JSB.require("HttpTransport");
JSB.require("ProviderRegistry");
JSB.require("DeviceTranslate");
JSB.require("DeviceProvider");
JSB.require("Providers");
JSB.require("DeviceCommands");
JSB.require("OfficialGlossary");
JSB.require("AcademicGlossary");
JSB.require("MathText");
JSB.require("TextProtection");
JSB.require("Glossary");
JSB.require("GlossaryStore");
JSB.require("GlossaryModel");
JSB.require("GlossaryState");
JSB.require("TranslationKeys");
JSB.require("TranslationBatches");
JSB.require("TranslationBlocks");
JSB.require("TranslationFiles");
JSB.require("TranslationCache");
JSB.require("TranslationService");
JSB.require("Settings");
JSB.require("PageFinder");
JSB.require("OverlayBounds");
JSB.require("ChromeInsets");
JSB.require("OverlayRegion");
JSB.require("PeekAnchors");
JSB.require("PeekIcon");
JSB.require("PeekBreath");
JSB.require("PeekControl");
JSB.require("VisionSchema");
JSB.require("LayoutCorrect");
JSB.require("VisionProviders");
JSB.require("LatexText");
JSB.require("MarkdownText");
JSB.require("PageImageCache");
JSB.require("PageBlockStore");
JSB.require("CacheControl");
JSB.require("PageImageView");

JSB.require("FontCatalog");
JSB.require("FontFiles");
JSB.require("FontStore");
JSB.require("FontCommands");
JSB.require("ComposeQueue");
JSB.require("ComposeHost");
JSB.require("ComposeCommands");
JSB.require("TypstRender");
JSB.require("PreciseOverlay");
JSB.require("OverlayRender");
JSB.require("OverlayEngine");
JSB.require("TranslationOverlay");
JSB.require("PanelBridge");
JSB.require("AddonContext");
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
      settings: addon.settings || MNITSettings.load(),
      status: addon.overlay ? addon.overlay.snapshot() : null,
      immersive: immersiveMode(addon),
      document: addon.pageBlockStore.document(addon.window),
      glossaryScopeKey: addon.service ? addon.service.glossaryScopeKey() : "",
      visionTest: addon.visionTest || { status: "idle", ok: false, error: "" }, visionModels: addon.visionModels || { status: "idle", models: [], error: "" },
      deviceSupport: addon.deviceSupport || { status: "idle", supported: true, reportedAt: 0 },
      // 语言清单由原生侧给出，面板与请求层共用同一份映射。
      languages: MNITLanguages.list(),
    };
  }
  function setEnabled(addon, value) {
    addon.settings.enabled = Boolean(value);
    MNITSettings.save(addon.settings);
    // 打开翻译时把目标语言的字体准备好。
    if (addon.fontStore) addon.fontStore.ensure([addon.settings.targetLang]);
    if (!addon.overlay) return;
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
    if (addon.overlay) addon.overlay.setSettings(addon.settings);
    // 目标语言换了，字体随之更换：已下载的字体不重复下载，新语言按需下载。
    if (addon.fontStore) addon.fontStore.ensure([addon.settings.targetLang]);
  }

  function setPanelMode(addon, mode) {
    addon.settings.panelMode = mode === "mini" ? "mini" : "workspace";
    MNITSettings.save(addon.settings);
  }

  function setPeekAnchor(addon, value) {
    var anchor = Math.round(Number(value));
    if (!isFinite(anchor) || anchor < 0 || anchor > 7) return;
    addon.settings.peekAnchor = anchor;
    MNITSettings.save(addon.settings);
  }

  function handle(addon, name, payload) {
    addon.settings = MNITSettings.normalize(addon.settings || MNITSettings.load());
    if (name === "getState") return snapshot(addon);
    if (name === "setPageBlocks") {
      addon.pageBlockStore.set(payload || {});
      return null;
    }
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
    if (name === "retryPrecise") { if (addon.overlay) addon.overlay.retry(); return snapshot(addon); }
    if (name === "clearCache") {
      MNITCacheControl.clear(addon, payload && payload.scope);
      return snapshot(addon);
    }
    if (name === "testVision") {
      addon.visionTest = { status: "pending", error: "" };
      MNITPreciseProvider.send(addon.settings, "Translate hello to Chinese. Reply only with the translation.", null, { budget: 256 }).then(function (result) {
        addon.visionTest = {
          status: "done",
          ok: true,
          latencyMs: result.latencyMs,
          blockCount: result.blockCount,
          reasoningSupport: result.reasoningSupport, reasoningTokens: result.reasoningTokens,
          error: "",
        };
      }).catch(function (error) {
        addon.visionTest = {
          status: "done",
          ok: false,
          error: String((error && error.message) || error).slice(0, 120),
        };
      });
      return snapshot(addon);
    }
    if (name === "listVisionModels") { MNITVision.startModels(addon, payload); return snapshot(addon); }
    if (name === "getGlossary") {
      if (!addon.service) return { error: { code: "NO_SERVICE", message: "翻译服务不可用" } };
      return addon.service.glossaryState();
    }
    if (name === "saveGlossary") {
      if (!addon.service) return { error: { code: "NO_SERVICE", message: "翻译服务不可用" } };
      var saved = addon.service.saveGlossary(payload || {});
      if (saved && saved.error) return saved;
      // 术语变化后清理进行中的请求，当前页重新生成译文。
      if (addon.overlay) addon.overlay.invalidate();
      return saved;
    }
    var fontResult = MNITFontCommands.handle(addon, name, payload);
    if (fontResult) return fontResult;
    var deviceResult = MNITDeviceCommands.handle(addon, name, payload);
    if (deviceResult) return deviceResult;
    var composeResult = MNITComposeCommands.handle(addon, name, payload);
    if (composeResult) return composeResult;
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
          addon.pageBlockStore = MNITPageBlockStore.create(function () {
            if (addon.overlay) addon.overlay.refresh();
          });
          addon.visionTest = { status: "idle", ok: false, error: "" }; addon.visionModels = { status: "idle", models: [], error: "" };
          addon.service = MNITTranslationService.create({
            mainPath: mainPath,
            scopeResolver: function () { return MNITAddonContext.resolveScope(addon); },
            glossaryProvider: function () {
              return MNITAddonContext.userGlossaryEntries(addon);
            },
            getSettings: function () { return addon.settings; },
          });
          addon.preciseService = MNITPreciseService.create({
            mainPath: mainPath,
            // 仅公式档的纯文本区域走系统翻译，与快速模式共用翻译缓存。
            system: addon.service,
            glossaryProvider: function () { return MNITAddonContext.userGlossaryEntries(addon); },
          });
          // 设备翻译队列：HTTP 请求由面板网页发往 /translate/device，原生侧只排队与派发。
          addon.deviceQueue = MNITDeviceTranslate.create({
            ensureHost: function () {
              if (addon.panelBridge && addon.panelBridge.isOpen()) return;
              if (addon.composeHost) addon.composeHost.ensure();
            },
            // 页面按 250 毫秒轮询取任务，推送只是让空闲页面立即响应。
            notify: function () {
              if (addon.panelBridge && addon.panelBridge.isOpen()) {
                addon.panelBridge.post("deviceWake", {});
                return;
              }
              if (addon.composeHost) addon.composeHost.post("deviceWake", {});
            },
          });
          MNITDeviceTranslate.use(addon.deviceQueue);
          // 补字字体：随包字体缺韩文、日文专用字形、阿拉伯文与繁体生僻字，
          // 按目标语言在运行时下载到文档目录，插件包目录不可写入。
          addon.fontStore = MNITFontStore.create({ mainPath: mainPath });
          MNITFontStore.use(addon.fontStore);
          // 已启用翻译时先把当前目标语言的字体准备好，首次渲染不出现方框。
          if (addon.settings.enabled) addon.fontStore.ensure([addon.settings.targetLang]);
          addon.deviceSupport = { status: "idle", supported: true, reportedAt: 0 };
          // 渲染任务队列：耗时计算交给面板网页，原生侧只做提交与解码。
          addon.typst = MNITTypstRender.create({
            mainPath: mainPath,
            queue: MNITComposeCommands.setup(addon, function (name, payload) {
              return handle(addon, name, payload);
            }),
          });
          addon.overlay = MNITOverlay.create({
            getWindow: function () { return addon.window; },
            typst: addon.typst,
            preciseService: addon.preciseService,
            getSettings: function () { return addon.settings; },
            service: addon.service,
            getPageBlocks: function (docMd5, pageNo) {
              return addon.pageBlockStore.get(docMd5, pageNo);
            },
            peekTarget: addon,
            mainPath: mainPath,
            setPeekAnchor: function (index) { setPeekAnchor(addon, index); },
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
          if (self.deviceQueue) self.deviceQueue.dispose();
          MNITDeviceTranslate.use(null);
          MNITFontStore.use(null);
          if (self.overlay) self.overlay.cleanup();
          if (self.typst) self.typst.dispose();
          if (self.composeQueue) self.composeQueue.dispose();
          if (self.composeHost) self.composeHost.teardown();
          if (self.preciseService) self.preciseService.dispose();
          if (self.service) self.service.save();
          // 埋点缓冲随场景结束落盘，便于事后核对设备翻译的请求与回执。
          try { MNITTrace.flush(); } catch (error) { /* Ignore. */ }
          if (self.panelBridge) self.panelBridge.close();
        },

        sceneWillResignActive: function () {
          if (self.overlay) self.overlay.suspend();
        },

        sceneDidBecomeActive: function () {
          if (self.settings && self.settings.enabled && self.overlay) self.overlay.resume();
        },

        notebookWillOpen: function () {
          if (self.settings && self.settings.enabled && self.overlay) self.overlay.resume();
          if (self.service) self.service.reloadGlossary();
          if (self.panelBridge && self.panelBridge.isOpen()) self.panelBridge.refresh();
        },

        notebookWillClose: function () {
          if (self.overlay) self.overlay.suspend();
        },

        documentDidOpen: function () {
          if (self.service) self.service.reloadGlossary();
          if (self.settings && self.settings.enabled && self.overlay) self.overlay.resume();
        },

        documentWillClose: function () { if (self.overlay) self.overlay.suspend(); },

        queryAddonCommandStatus: function () {
          return {
            image: "icon.png",
            object: self,
            selector: "togglePanel:",
            checked: Boolean(self.panelBridge && self.panelBridge.isOpen()),
          };
        },

        togglePanel: function () {
          if (!self.panelBridge) return;
          var opened = self.panelBridge.toggle();
          if (!opened) hud(self, "请在 MarginNote 沉浸模式打开设置面板");
          try { Application.sharedInstance().studyController(self.window).refreshAddonCommands(); } catch (error) { /* Ignore. */ }
        },

        handlePeekGesture: function (recognizer) {
          var raw = recognizer.state;
          if (typeof raw === "function") raw = raw();
          if (self.overlay && self.overlay.handlePeekEvent) self.overlay.handlePeekEvent("peek", Number(raw), recognizer);
        },

        handlePeekPan: function (recognizer) {
          var raw = recognizer.state;
          if (typeof raw === "function") raw = raw();
          if (self.overlay && self.overlay.handlePeekEvent) self.overlay.handlePeekEvent("pan", Number(raw), recognizer);
        },
      },
    );
  }

  return { entry: entry };
})();

JSB.newAddon = function (mainPath) {

  return MNITAddon.entry(mainPath);
};
