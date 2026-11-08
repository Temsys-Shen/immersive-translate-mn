(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITRenderer = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function create(config) {
    var page = null;
    var views = {};
    var viewOrder = [];
    var layoutCache = {};
    var media = null;
    var bounds = null;
    var signature = "";
    var renderKey = "";
    var lastTranslated = 0;
    var lastClipped = 0;
    var peekPage = null;
    var peekGesture = null;
    var peekTarget = null;
    var peekHidden = false;
    var suppressed = false;

    function paintOpaque(view) {
      if (!view) return;
      try {
        if (view.layer) view.layer.opacity = 1;
      } catch (error) {
        // Layer access is optional on older hosts.
      }
    }

    function eachView(action) {
      Object.keys(views).forEach(function (id) {
        var pair = views[id];
        if (!pair) return;
        try {
          action(pair);
        } catch (error) {
          // 单个段落视图的异常不影响其他段落。
        }
      });
    }

    function applyVisibility() {
      var off = peekHidden || suppressed;
      var count = 0;
      eachView(function (pair) {
        pair.patch.hidden = off || !pair.used;
        pair.label.hidden = off || !pair.used;
        if (pair.patch.hidden) count++;
      });
    }

    function detach() {
      eachView(function (pair) {
        pair.patch.removeFromSuperview();
        pair.label.removeFromSuperview();
      });
      if (peekGesture && peekPage && peekPage.removeGestureRecognizer) {
        try {
          peekPage.removeGestureRecognizer(peekGesture);
        } catch (error) {
          // The host may already have released the recognizer.
        }
      }
      peekPage = null;
      peekGesture = null;
      page = null;
      views = {};
      viewOrder = [];
      signature = "";
      renderKey = "";
    }

    function ensureOnTop() {
      if (!page) return;
      var children = page.subviews || [];
      var last = children[children.length - 1];
      if (!last) return;
      var owned = false;
      Object.keys(views).forEach(function (id) {
        var pair = views[id];
        if (pair && (pair.patch === last || pair.label === last)) owned = true;
      });
      if (owned) return;
      // 宿主页重新渲染后，文字层会盖在译文之上，需要把译文重新提到最前。
      Object.keys(views).forEach(function (id) {
        var pair = views[id];
        if (!pair) return;
        try {
          if (typeof page.bringSubviewToFront === "function") page.bringSubviewToFront(pair.patch);
          if (typeof page.bringSubviewToFront === "function") page.bringSubviewToFront(pair.label);
        } catch (error) {
          // Keep the current order when the host rejects the call.
        }
      });
    }

    function peek(state) {
      peekHidden = state === 1 || state === 2;
      applyVisibility();
    }

    function ensurePeek(nextPage) {
      if (peekPage === nextPage) return;
      if (peekGesture && peekPage && peekPage.removeGestureRecognizer) {
        try {
          peekPage.removeGestureRecognizer(peekGesture);
        } catch (error) {
          // The host may already have released the recognizer.
        }
      }
      peekPage = nextPage;
      peekGesture = null;
      if (typeof UILongPressGestureRecognizer === "undefined") return;
      if (!config.peekTarget) return;
      if (!peekTarget) peekTarget = config.peekTarget;
      try {
        var gesture = new UILongPressGestureRecognizer(peekTarget, "handlePeekGesture:");
        gesture.minimumPressDuration = 0;
        gesture.allowableMovement = 18;
        gesture.cancelsTouchesInView = false;
        nextPage.addGestureRecognizer(gesture);
        peekGesture = gesture;
      } catch (error) {
        peekGesture = null;
      }
    }

    function attach(nextPage, nextBounds, nextSignature) {
      if (page !== nextPage) {
        detach();
        page = nextPage;
      }
      bounds = nextBounds;
      signature = nextSignature;
      ensurePeek(nextPage);
      ensureOnTop();
    }

    function hide() {
      suppressed = true;
      applyVisibility();
    }

    function show() {
      suppressed = false;
      applyVisibility();
    }

    function viewFor(block) {
      if (views[block.id]) return views[block.id];
      var patch = new UIView({ x: 0, y: 0, width: 10, height: 10 });
      patch.userInteractionEnabled = false;
      patch.backgroundColor = UIColor.colorWithHexString("#F7F7F7");
      patch.opaque = true;
      var label = new UILabel({ x: 0, y: 0, width: 10, height: 10 });
      label.numberOfLines = 0;
      label.lineBreakMode = 0;
      label.clipsToBounds = true;
      label.textColor = UIColor.colorWithHexString("#1B1B1B");
      label.backgroundColor = UIColor.clearColor();
      label.userInteractionEnabled = true;
      page.addSubview(patch);
      page.addSubview(label);
      if (typeof page.bringSubviewToFront === "function") {
        page.bringSubviewToFront(patch);
        page.bringSubviewToFront(label);
      }
      paintOpaque(patch);
      paintOpaque(label);
      views[block.id] = { patch: patch, label: label, key: "", used: true };
      viewOrder.push(block.id);
      return views[block.id];
    }

    function pruneViews(used) {
      Object.keys(views).forEach(function (id) {
        if (used[id]) return;
        var pair = views[id];
        pair.used = false;
        pair.patch.hidden = true;
        pair.label.hidden = true;
        pair.key = "";
      });
      if (viewOrder.length <= 400) return;
      var drop = viewOrder.splice(0, viewOrder.length - 200);
      drop.forEach(function (id) {
        var pair = views[id];
        if (!pair) return;
        pair.patch.removeFromSuperview();
        pair.label.removeFromSuperview();
        delete views[id];
      });
    }

    function applyPair(pair, text, patchFrame, labelFrame, size, key) {
      pair.used = true;
      if (pair.key === key) return;
      pair.key = key;
      pair.patch.frame = patchFrame;
      pair.label.frame = labelFrame;
      pair.label.font = MNITLayout.fontAtSize(size);
      pair.label.text = text;
    }

    function cachedFit(text, width, height, startSize) {
      var settings = config.getSettings();
      var key = MNITTextBlocks.hash(text) + "|" + Math.round(width * 2) + "|" +
        Math.round(height * 2) + "|" + Math.round(startSize * 2) + "|" + settings.minScale;
      if (layoutCache[key]) return layoutCache[key];
      var result = MNITLayout.fit(
        text,
        width,
        height,
        startSize,
        settings.minScale,
        MNITLayout.measureNative,
      );
      if (Object.keys(layoutCache).length > 400) layoutCache = {};
      layoutCache[key] = result;
      return result;
    }

    function render(blocks, docMd5, pageNo, nextMedia, nextBounds) {
      media = nextMedia;
      bounds = nextBounds;
      if (!page) return { translated: 0, clipped: 0 };
      var settings = config.getSettings();
      var texts = {};
      var parts = [docMd5, pageNo, bounds.x, bounds.y, bounds.width, bounds.height, settings.minScale];
      blocks.forEach(function (block) {
        var value = config.service.get(docMd5, pageNo, block.text);
        texts[block.id] = value;
        parts.push(block.id, block.text, value, block.rect.x, block.rect.y,
          block.rect.width, block.rect.height);
      });
      var nextKey = parts.join("|");
      if (nextKey === renderKey) {
        show();
        return { translated: lastTranslated, clipped: lastClipped };
      }
      renderKey = nextKey;
      var scaleY = media && media.height ? bounds.height / media.height : 1;
      var translated = 0;
      var clipped = 0;
      var used = {};
      blocks.forEach(function (block) {
        used[block.id] = true;
        if (views[block.id]) views[block.id].used = true;
        var text = texts[block.id];
        if (!text) {
          if (views[block.id]) {
            views[block.id].patch.hidden = true;
            views[block.id].label.hidden = true;
            views[block.id].key = "";
          }
          return;
        }
        var rect = MNITGeometry.toView(block.rect, media, bounds);
        if (!rect || rect.width < 6 || rect.height < 4) return;
        var start = block.lines === 1
          ? Math.min(26, Math.max(7, rect.height / 1.35))
          : MNITLayout.estimateSize(block.height * scaleY);
        var measured = cachedFit(text, rect.width, rect.height, start);
        var pair = viewFor(block);
        var offsetX = rect.x - bounds.x;
        var offsetY = rect.y - bounds.y;
        var patchFrame = {
          x: offsetX - 2,
          y: offsetY - 2,
          width: rect.width + 4,
          height: rect.height + 4,
        };
        var labelFrame = {
          x: offsetX,
          y: offsetY,
          width: rect.width,
          height: Math.min(rect.height, Math.max(1, measured.height)),
        };
        var key = MNITTextBlocks.hash(text) + "|" + Math.round(offsetX * 2) + "|" +
          Math.round(offsetY * 2) + "|" + Math.round(measured.size * 100);
        applyPair(pair, text, patchFrame, labelFrame, measured.size, key);
        translated++;
        if (measured.clipped) clipped++;
      });
      pruneViews(used);
      lastTranslated = translated;
      lastClipped = clipped;
      show();
      return {
        translated: translated,
        clipped: clipped,
      };
    }

    return {
      attach: attach,
      detach: detach,
      hide: hide,
      show: show,
      peek: peek,
      render: render,
      isAttached: function () { return Boolean(page); },
    };
  }

  return { create: create };
});
