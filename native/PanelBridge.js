var MNITPanelBridge = (function () {
  function create(config) {
    var panel = null;

    function studyController() {
      return Application.sharedInstance().studyController(config.getWindow());
    }

    function refreshCommands() {
      try {
        var study = studyController();
        if (study) study.refreshAddonCommands();
      } catch (error) {
        // Toolbar refresh is cosmetic.
      }
    }

    function isOpen() {
      return Boolean(panel);
    }

    function refresh() {
      if (!panel) return false;
      var study = studyController();
      if (!study) return false;
      try {
        panel.showFloatingInMode(study, mode());
        return true;
      } catch (error) {
        return false;
      }
    }

    function mode() {
      try {
        return config.getMode() === "mini" ? "mini" : "workspace";
      } catch (error) {
        return "workspace";
      }
    }

    function open() {
      var study = studyController();
      if (!study) return false;
      var current = mode();
      if (panel) {
        panel.showFloatingInMode(study, current);
        return true;
      }
      var created;
      try {
        created = AddonWebPanel.panel();
      } catch (error) {
        created = null;
      }
      if (!created) return false;
      created.panelWidth = current === "mini" ? 92 : 340;
      created.maxContentHeight = 680;
      created.onMessage = function (name, payload) {
        if (name === "__closed__") {
          panel = null;
          refreshCommands();
          return {};
        }
        return config.onMessage(name, payload);
      };
      if (!created.loadPanel()) {
        try {
          created.teardown();
        } catch (error) {
          // The panel may already be torn down by the host.
        }
        return false;
      }
      panel = created;
      panel.showFloatingInMode(study, current);
      refreshCommands();
      return true;
    }

    // 大块二进制交给 /media/<键>：字体等资源不走 JSON 与 post()。
    // 同一个面板实例对同一个键只放一次，面板轮询时不再重复搬运十几 MB。
    // 键可以有多条：不同目标语言的字体各占一条。
    function putMedia(key, data, type) {
      if (!panel) return false;
      var name = String(key);
      if (panel.mediaKeys && panel.mediaKeys[name]) return true;
      try {
        panel.putMedia(name, data, String(type || "application/octet-stream"));
        if (!panel.mediaKeys) panel.mediaKeys = {};
        panel.mediaKeys[name] = true;
        return true;
      } catch (error) {
        return false;
      }
    }

    // 面板判定内容无效时忘掉这个键：重新下载到的字节才能再放一次。
    function dropMedia(key) {
      if (!panel || !panel.mediaKeys) return;
      delete panel.mediaKeys[String(key)];
    }

    // 宿主 → 网页推送：页面加载完成前的事件由宿主缓存，加载完成后补发。
    function post(event, payload) {
      if (!panel) return false;
      try {
        panel.post(String(event), payload || {});
        return true;
      } catch (error) {
        return false;
      }
    }

    function close() {
      if (!panel) return;
      try {
        panel.hideFloating();
      } catch (error) {
        // The host may already have dismissed the panel.
      }
      panel = null;
      refreshCommands();
    }

    function toggle() {
      if (isOpen()) {
        close();
        return true;
      }
      return open();
    }

    return {
      open: open,
      post: post,
      putMedia: putMedia,
      dropMedia: dropMedia,
      close: close,
      toggle: toggle,
      refresh: refresh,
      isOpen: isOpen,
      refreshCommands: refreshCommands,
    };
  }

  return { create: create };
})();
