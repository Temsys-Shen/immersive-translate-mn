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
JSB.require("PeekGlyph");
JSB.require("PeekDrag");
JSB.require("PeekAnchor");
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
JSB.require("RepairLoop");
JSB.require("OverlayRender");
JSB.require("OverlayEngine");
JSB.require("TranslationOverlay");
JSB.require("PanelBridge");
JSB.require("AddonContext");
JSB.require("DocTitle");
JSB.require("SelectionRect");
JSB.require("PeekHost");
JSB.require("SelectionMode");
JSB.require("SelectionLayout");
JSB.require("SelectionLoading");
JSB.require("SelectionFooter");
JSB.require("SelectionUsage");
JSB.require("SelectionPanel");
JSB.require("SelectionScene");
JSB.require("SelectionSource");
JSB.require("SelectionProbe");
JSB.require("SelectionRequest");
JSB.require("SelectionAnchor");
JSB.require("SelectionTarget");
JSB.require("SelectionRender");
JSB.require("SelectionImage");
JSB.require("SelectionOptions");
JSB.require("SelectionView");
JSB.require("SelectionPresenter");
JSB.require("SelectionService");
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
  // 同步常显按钮的行为：全文翻译打开时按钮走长按显示原文，
  // 关闭时点击切换选区翻译，选区翻译开启时底色变绿。
  // 两种状态的换算集中在 SelectionMode，这里只负责转交。
  function syncPeekMode(addon) {
    if (!addon.overlay || !addon.overlay.setPeekMode) return;
    addon.overlay.setPeekMode(MNITSelectionMode.describe(addon.settings));
  }

  function setEnabled(addon, value) {
    addon.settings.enabled = Boolean(value);
    MNITSettings.save(addon.settings);
    // 打开翻译时把目标语言的字体准备好。
    if (addon.fontStore) addon.fontStore.ensure([addon.settings.targetLang]);
    // 全文翻译开启时选区浮层让位，关闭时选区仍在则按钮重新出现。
    syncPeekMode(addon);
    if (addon.selection) addon.selection.refresh();
    if (!addon.overlay) return;
    addon.overlay.setSettings(addon.settings);
    // 按钮常显：全文翻译关闭时只停掉译文，按钮本身继续摆放。
    if (addon.settings.enabled) addon.overlay.start();
    else {
      addon.overlay.stop();
      addon.overlay.startPeek();
    }
  }

  function updateSettings(addon, patch) {
    var merged = {};
    Object.keys(addon.settings).forEach(function (key) { merged[key] = addon.settings[key]; });
    Object.keys(patch || {}).forEach(function (key) {
      if (key in merged) merged[key] = patch[key];
    });
    var before = addon.settings.enabled;
    var beforeActive = addon.settings.selectionActive;
    var beforeModel = addon.settings.selectionModel;
    var beforePrecise = addon.settings.selectionPrecise;
    var beforeTokens = addon.settings.selectionShowTokens;
    addon.settings = MNITSettings.normalize(merged);
    MNITSettings.save(addon.settings);
    if (addon.overlay) addon.overlay.setSettings(addon.settings);
    // 目标语言换了，字体随之更换：已下载的字体不重复下载，新语言按需下载。
    if (addon.fontStore) addon.fontStore.ensure([addon.settings.targetLang]);
    // 两个开关任一变化时，常显按钮都要重新判定图标与底色。
    if (before !== addon.settings.enabled || beforeActive !== addon.settings.selectionActive) {
      syncPeekMode(addon);
    }
    // 全文翻译开关变化时选区浮层一并重新判定。
    if (before !== addon.settings.enabled && addon.selection) addon.selection.refresh();
    // 选区选项在面板里改动：浮层按新取值重绘或重新取译文。
    if ((beforeModel !== addon.settings.selectionModel
      || beforePrecise !== addon.settings.selectionPrecise
      || beforeTokens !== addon.settings.selectionShowTokens)
      && addon.selection) {
      addon.selection.reload();
    }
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
    // 联调选区浮层：核对选区矩形的坐标空间与按钮落位。
    if (name === "inspectSelectionRect") {
      return addon.selection ? addon.selection.inspect() : { error: { code: "NO_SELECTION", message: "选区浮层未初始化" } };
    }
    if (name === "getSelectionState") {
      return addon.selection ? addon.selection.snapshot() : { error: { code: "NO_SELECTION", message: "选区浮层未初始化" } };
    }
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
          // 队列单独保存一份，选区浮层需要读取排队状态做诊断。
          addon.composeQueue = MNITComposeCommands.setup(addon, function (name, payload) {
            return handle(addon, name, payload);
          });
          addon.typst = MNITTypstRender.create({
            mainPath: mainPath,
            queue: addon.composeQueue,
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
            // 常显按钮的点击：全文翻译关闭时切换选区翻译。
            onPeekToggle: function () {
              if (self.selection) self.selection.toggleActive();
            },
          });

          addon.panelBridge = MNITPanelBridge.create({
            getWindow: function () { return addon.window; },
            getMode: function () { return addon.settings.panelMode; },
            onMessage: function (name, payload) { return handle(addon, name, payload); },
          });

          // 选区翻译浮层：配置了大模型时，选中文本后在选区旁给出按钮。
          // 视图挂在学习控制器的主视图上，与原文对照按钮同属原生浮层。
          addon.selection = MNITSelectionService.create({
            getWindow: function () { return addon.window; },
            getSettings: function () { return addon.settings; },
            mainPath: mainPath,
            target: addon,
            // 精准渲染复用全局翻译的服务与版面块，渲染效果与全文翻译一致。
            typst: addon.typst,
            queue: addon.composeQueue,
            // 开关状态写回设置，重启后沿用。
            saveSelection: function (patch) {
              Object.keys(patch).forEach(function (key) { addon.settings[key] = patch[key]; });
              MNITSettings.save(addon.settings);
            },
            preciseService: addon.preciseService,
            getPageBlocks: function (docMd5, pageNo) {
              return addon.pageBlockStore.get(docMd5, pageNo);
            },
            // 常显按钮的两种行为由全文翻译开关切换，开关变化时立即生效。
            onActiveChange: function () { syncPeekMode(addon); },
            // 用户偏好 top.museday.imtrans.selectionDebug 置 1 时记录每轮判定。
            debug: (function () {
              try {
                return String(NSUserDefaults.standardUserDefaults().stringForKey("top.museday.imtrans.selectionDebug") || "") === "1";
              } catch (error) {
                return false;
              }
            })(),
          });
          NSNotificationCenter.defaultCenter().addObserverSelectorName(
            addon, "onSelectionChanged:", "SelectionChanged",
          );
          // 按钮行为与底色按当前设置初始化。
          syncPeekMode(addon);
          // 按钮常显：无论全文翻译是否开启都要摆放。
          if (addon.settings.enabled) addon.overlay.start();
          else addon.overlay.startPeek();
        },

        sceneDidDisconnect: function () {
          if (self.selection) self.selection.stop();
          try {
            NSNotificationCenter.defaultCenter().removeObserverName(self, "SelectionChanged");
          } catch (error) { /* 观察者可能已随场景释放。 */ }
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
          if (self.selection) self.selection.hide();
          if (self.overlay) self.overlay.suspend();
        },

        sceneDidBecomeActive: function () {
          // 按钮常显：回到前台时无论全文翻译是否开启都重新摆放。
          if (!self.overlay) return;
          if (self.settings && self.settings.enabled) self.overlay.resume();
          else self.overlay.startPeek();
        },

        notebookWillOpen: function () {
          if (self.settings && self.settings.enabled && self.overlay) self.overlay.resume();
          if (self.service) self.service.reloadGlossary();
          if (self.panelBridge && self.panelBridge.isOpen()) self.panelBridge.refresh();
        },

        notebookWillClose: function () {
          if (self.selection) self.selection.hide();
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

        // 点击常显浮动按钮：全文翻译关闭时切换选区翻译。
        handlePeekTap: function () {
          if (self.overlay && self.overlay.peekTap) self.overlay.peekTap();
        },

        // 选区变化：重新判定是否显示翻译按钮。事件由原生通知驱动，
        // 无需在 mnaddon.json 的 events 中声明。
        onSelectionChanged: function () {
          if (self.selection) self.selection.schedule();
        },

        // 点击选区旁的翻译按钮：展开或收起译文面板。
        handleSelectionTap: function () {
          if (self.selection) self.selection.toggle();
        },

        // 触摸诊断：只记录事件是否到达，便于区分「手势未挂上」与「手势挂上但未回调」。
        handleSelectionTouch: function () {
          if (self.selection) self.selection.touch();
        },

        // 按下按钮：暂缓隐藏，保证抬起事件仍能送达。
        handleSelectionTouchDown: function () {
          if (self.selection) self.selection.touchDown();
        },

        // 抬起或取消触摸：恢复隐藏，未展开时立即收起按钮。
        handleSelectionTouchEnd: function () {
          if (self.selection) self.selection.touchEnd();
        },

        // 面板内「重试」：按当前选区重新发起一次请求。
        handleSelectionRetry: function () {
          if (self.selection) self.selection.retry();
        },
      },
    );
  }

  return { entry: entry };
})();

JSB.newAddon = function (mainPath) {

  return MNITAddon.entry(mainPath);
};