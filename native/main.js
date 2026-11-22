JSB.require("TextPolyfill");
JSB.require("Trace");
JSB.require("VisionPrompt");
JSB.require("Geometry");
JSB.require("TextFilters");
JSB.require("TextColumns");
JSB.require("TextBlocks");
JSB.require("TextLayerDump");
JSB.require("TextLayer");
JSB.require("TextParagraphs");
JSB.require("LayerCompose");
JSB.require("LayerTranslate");
JSB.require("LayerPage");
JSB.require("Layout");
JSB.require("ProviderRegistry");
JSB.require("Providers");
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
JSB.require("PageRequests");
JSB.require("Settings");
JSB.require("PageFinder");
JSB.require("OverlayBounds");
JSB.require("ChromeInsets");
JSB.require("OverlayRegion");
JSB.require("PeekAnchors");
JSB.require("PeekIcon");
JSB.require("PeekBreath");
JSB.require("PeekControl");
JSB.require("Renderer");
JSB.require("OverlayPages");
JSB.require("VisionSchema");
JSB.require("LayoutCorrect");
JSB.require("VisionProviders");
JSB.require("PageAlignModel");
JSB.require("PageAligner");
JSB.require("LatexText");
JSB.require("MarkdownText");
JSB.require("PageComposer");
JSB.require("PageBands");
JSB.require("PageRaster");
JSB.require("PageImageCache");
JSB.require("CacheControl");
JSB.require("PageImageView");
try { JSB.require("TypstCompiler"); } catch (error) { /* 编译模块缺失时退回内置合成 */ }
JSB.require("ComposeQueue");
JSB.require("ComposeHost");
JSB.require("ComposeCommands");
JSB.require("TypstRender");
JSB.require("TypstDebug");
JSB.require("PreciseOverlay");
JSB.require("OverlayRender");
JSB.require("OverlayEngine");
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

  // 术语表作用域：优先使用学习集，缺少学习集时回退到当前文档。
  function resolveScope(addon) {
    var studyId;
    var docMd5 = "";
    try {
      var study = Application.sharedInstance().studyController(addon.window);
      studyId = studySetId(study);
      var document = study && study.readerController
        ? study.readerController.currentDocumentController
        : null;
      if (document && document.docMd5) docMd5 = String(document.docMd5);
    } catch (error) {
      studyId = "";
      docMd5 = "";
    }
    if (studyId) {
      return {
        scope: "studySet",
        key: "studySet:" + studyId,
      };
    }
    if (docMd5) {
      return {
        scope: "document",
        key: "document:" + docMd5,
      };
    }
    return { scope: "none", key: "" };
  }

  // 学习集标识：宿主在不同版本上暴露的属性名不一致，逐个尝试。
  function studySetId(study) {
    if (!study) return "";
    var candidates = [study.topicid, study.topicId, study.notebookId];
    var controller = study.notebookController;
    if (controller) {
      candidates.push(controller.topicid);
      candidates.push(controller.notebookId);
      candidates.push(controller.identifier);
    }
    for (var index = 0; index < candidates.length; index++) {
      var value = candidates[index];
      if (value === undefined || value === null) continue;
      var text = String(value);
      if (text) return text;
    }
    return "";
  }

  function snapshot(addon) {
    return {
      settings: addon.settings || MNITSettings.load(),
      status: addon.overlay ? addon.overlay.snapshot() : null,
      immersive: immersiveMode(addon),
      glossaryScopeKey: addon.service ? addon.service.glossaryScopeKey() : "",
      visionTest: addon.visionTest || { status: "idle", ok: false, error: "" }, visionModels: addon.visionModels || { status: "idle", models: [], error: "" },
    };
  }
  function glossaryPath(addon) {
    try {
      var root = MNITTranslationFiles.cacheRoot({ mainPath: addon.mainPath });
      return root ? root + "/glossary.json" : "";
    } catch (error) {
      return "";
    }
  }
  // 当前作用域与当前术语集合并官方条目后的生效术语。
  function userGlossaryEntries(addon) {
    var target = resolveScope(addon);
    if (!target || !target.key) return [];
    return MNITGlossaryState.activeEntries(function () { return target; }, glossaryPath(addon));
  }
  function setEnabled(addon, value) {
    addon.settings.enabled = Boolean(value);
    MNITSettings.save(addon.settings);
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
      MNITCacheControl.clear(addon, payload && payload.scope);
      return snapshot(addon);
    }
    if (name === "testVision") {
      addon.visionTest = { status: "pending", error: "" };
      MNITVision.test(addon.settings).then(function (result) {
        addon.visionTest = {
          status: "done",
          ok: true,
          latencyMs: result.latencyMs,
          blockCount: result.blockCount,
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
          addon.visionTest = { status: "idle", ok: false, error: "" }; addon.visionModels = { status: "idle", models: [], error: "" };
          addon.service = MNITTranslationService.create({
            mainPath: mainPath,
            scopeResolver: function () { return resolveScope(addon); },
            glossaryProvider: function () {
              return userGlossaryEntries(addon);
            },
            getSettings: function () { return addon.settings; },
          });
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
            getSettings: function () { return addon.settings; },
            service: addon.service,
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
          if (self.overlay) self.overlay.cleanup();
          if (self.typst) self.typst.dispose();
          if (self.service) self.service.save();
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
          MNITTypstDebug.run(self, self.mainPath);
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