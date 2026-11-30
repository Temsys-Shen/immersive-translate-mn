(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionAnchor = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 锚点的构造、存取与延时隐藏。
  //
  // 手指按下会取消文档选区并触发 SelectionChanged；若此时立刻隐藏按钮，
  // 手势会被取消，点击永远收不到。因此空选区先延迟隐藏，点击时取消该延迟。

  var GRACE = 1500;

  // 组装锚点：选区来源、矩形与宿主信息合成一份，浮层各环节共用同一份字段。
  function build(fields) {
    var source = fields.source || null;
    return {
      source: source,
      title: fields.title || "",
      docMd5: fields.docMd5 || "",
      media: fields.media || null,
      mediaRect: fields.mediaRect || null,
      text: source && source.kind === "text" ? source.text : "",
      rect: fields.rect,
      space: fields.space,
      viewport: fields.viewport,
      host: fields.host,
      blocks: fields.blocks || [],
      pageNo: fields.pageNo || 0,
      panelWidth: fields.panelWidth || 0,
      // 按钮矩形随锚点一起保存：面板翻到选区上方时按它让开。
      buttonFrame: fields.buttonFrame || null,
    };
  }

  function create() {
    var current = null;
    var recent = null;
    var recentAt = 0;
    // 手指按住按钮期间不隐藏，避免抬起事件丢失；松开后立刻隐藏。
    var pressing = false;

    function press(value) {
      pressing = Boolean(value);
    }

    function isPressing() {
      return pressing;
    }

    function set(next) {
      current = next;
      if (next) {
        recent = next;
        recentAt = Number(new Date());
      }
    }

    function get() {
      return current;
    }

    // 点击瞬间选区可能已被取消，宽限时间内用最近一次锚点兜底。
    function resolve() {
      if (current) return current;
      if (recent && Number(new Date()) - recentAt < GRACE) {
        current = recent;
        return current;
      }
      return null;
    }

    function clear() {
      if (current) {
        recent = current;
        recentAt = Number(new Date());
      }
      current = null;
    }

    // 松开后立刻隐藏；仅在按住期间暂缓。
    function defer(onExpire) {
      if (pressing) return;
      onExpire();
    }

    return {
      set: set,
      get: get,
      resolve: resolve,
      clear: clear,
      defer: defer,
      press: press,
      isPressing: isPressing,
      gap: function () { return Number(new Date()) - recentAt; },
      hasRecent: function () { return Boolean(recent); },
    };
  }

  return { create: create, build: build, GRACE: GRACE };
});