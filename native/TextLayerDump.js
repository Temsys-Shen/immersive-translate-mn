(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTextLayerDump = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 把宿主文本层的逐字符数据导出成 JSON，供离线调试分组算法。
  function dump(dc, pageNo, outPath) {
    var rows = dc.document.textContentsForPageNo(pageNo);
    var G = typeof MNITGeometry !== "undefined" ? MNITGeometry : null;
    var payload = [];
    (rows || []).forEach(function (row) {
      var items = [];
      (row || []).forEach(function (item) {
        var rect = G ? G.nativeRect(item.rect) : null;
        items.push({ c: item.char, r: rect });
      });
      payload.push(items);
    });
    var text = JSON.stringify({ pageNo: pageNo, rows: payload });
    var data = NSData.dataWithStringEncoding(text, 4);
    if (!data) return 0;
    data.writeToFileAtomically(outPath, true);
    return payload.length;
  }

  return { dump: dump };
});
