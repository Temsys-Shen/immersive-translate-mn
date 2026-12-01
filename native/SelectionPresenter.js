(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionPresenter = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 两个浮层的摆位与挂载：按钮与译文面板。
  //
  // 底栏是译文面板的一部分，贴在面板底部，不另占位置。

  function create(config) {
    var panel = config.panel;
    var note = MNITSelectionProbe.note;

    function attach(view, host) {
      if (!view || !host) return false;
      if (view.superview !== host && typeof host.addSubview === "function") {
        try { host.addSubview(view); } catch (error) {
          note("attach-fail", { message: String(error && error.message) });
          return false;
        }
      }
      if (typeof host.bringSubviewToFront === "function") {
        try { host.bringSubviewToFront(view); } catch (error) { /* 层级属于显示细节。 */ }
      }
      return true;
    }

    // 面板高度按内容计算。文本形态受阅读高度上限约束，
    // 图片形态按图片比例定高，上限交给视口，不再压到 320。
    function frameFor(anchor, mode, content, meta) {
      // 用量先交给面板再量高：底栏是否占位由该文字决定，
      // 按上一轮的量高，开启显示 Token 的那一次会少算一行。
      var height = panel.heightFor(mode, content, anchor.panelWidth, meta);
      var limit = mode === "image" ? 0 : MNITSelectionLayout.PANEL_MAX;
      return MNITSelectionLayout.panelFrame(anchor.rect, anchor.viewport, height, anchor.blocks, limit);
    }

    // 译文区域的高度：按选区高度换算，并给出上下限。
    // 选区高度不足时用文字长度兜底，图片选区没有文字，取下限。
    function bodyHeightOf(anchor) {
      var box = anchor.rect || {};
      var height = Number(box.height) || 0;
      var text = String(anchor.text || "").length;
      var guess = text ? 40 + text * 0.5 : 0;
      var value = Math.max(height, guess);
      return Math.max(120, Math.min(600, value));
    }

    // 渲染用的选区信息：正文区尺寸按面板宽度给出，
    // 选区在媒体坐标中的矩形用于筛选版面块。
    function renderAnchor(anchor) {
      return {
        docMd5: anchor.docMd5,
        pageNo: anchor.pageNo,
        media: anchor.media,
        rect: anchor.mediaRect || anchor.rect,
        bodyWidth: Math.max(40, anchor.panelWidth - 14),
        // 排版区域的高度按选区在页面上的实际高度换算。
        // 选区本身的高度就是译文的合理高度：原文占几行，译文占几行。
        bodyHeight: bodyHeightOf(anchor),
      };
    }

    // 图片模式：先写入图片，再按图片比例量高落位。
    function showPicture(anchor, image, meta) {
      if (!anchor || !image) return null;
      if (!panel.showPicture(image)) return null;
      var height = panel.heightFor("image", "", anchor.panelWidth, meta);
      var frame = MNITSelectionLayout.panelFrame(anchor.rect, anchor.viewport, height, anchor.blocks, 0);
      if (!frame) return null;
      var view = panel.present(frame, "image", "", meta);
      if (!view) return null;
      if (!attach(view, anchor.host)) return null;
      note("panel-mounted", { frame: frame, hidden: view.hidden, mode: "image" });
      return view;
    }

    function show(anchor, mode, content, meta) {
      if (!anchor) {
        note("show-no-anchor", { mode: mode });
        return null;
      }
      var frame = frameFor(anchor, mode, content, meta);
      if (!frame) {
        note("show-no-frame", { mode: mode, rect: anchor.rect, viewport: anchor.viewport });
        return null;
      }
      var view = panel.present(frame, mode, content, meta);
      if (!view) {
        note("panel-fail", { anchor: Boolean(anchor) });
        return null;
      }
      if (!attach(view, anchor.host)) return null;
      note("panel-mounted", { frame: frame, hidden: view.hidden });
      return view;
    }

    return { show: show, showPicture: showPicture, renderAnchor: renderAnchor };
  }

  return { create: create };
});