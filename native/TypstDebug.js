(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTypstDebug = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 开发自检：开关打开时执行一次 Typst 编译与整页合成，结果写入 typst.log。
  var ran = false;

  function enabled() {
    try {
      return String(NSUserDefaults.standardUserDefaults().stringForKey("top.museday.imtrans.typstDebug") || "") === "1";
    } catch (error) {
      return false;
    }
  }

  // 宿主图形能力的探测结果，决定裁图回填能否在原生层完成。
  function graphicsProbe() {
    var names = [
      "UIGraphicsImageRenderer",
      "UIGraphicsBeginImageContextWithOptions",
      "UIGraphicsGetImageFromCurrentImageContext",
      "UIGraphicsImageRendererCreateWithSize",
      "UIGraphicsPushContext",
      "UIGraphicsPopContext",
      "CGImageCreateWithImageInRect",
      "CGImageGetWidth",
      "CGImageGetHeight",
      "CGImageGetDataProvider",
      "CGBitmapContextCreate",
      "CGContextDrawImage",
      "CIContext",
      "CIImage",
      "CIContextCreateWithOptions",
      "NSValue",
    ];
    var result = {};
    names.forEach(function (name) {
      var scope = typeof globalThis !== "undefined" ? globalThis : this;
      result[name] = typeof scope[name];
    });
    return result;
  }

  function run(addon, mainPath) {
    if (ran || !enabled() || !addon || !addon.typst) return;
    ran = true;
    try {
      var probe = graphicsProbe();
      NSUserDefaults.standardUserDefaults().setObjectForKey(
        JSON.stringify(probe),
        "top.museday.imtrans.gfxProbe",
      );
    } catch (error) { /* probe */ }
    addon.typst.selfTest().then(function (svg) {
      console.log("[Typst][selftest]", "ok", { length: String(svg || "").length });
      var image = UIImage.imageWithContentsOfFile(mainPath + "/typst/test-base.png");
      var blocks = [
        { type: "title", rect: { x: 70, y: 95, width: 300, height: 26 }, translation: "1. 引言", translatable: true },
        { type: "text", rect: { x: 70, y: 130, width: 450, height: 100 }, translation: "组合——从较简单的部件组装复杂系统——是软件工程的一项基础原则。", translatable: true },
      ];
      return addon.typst.compose(image, blocks, 595, 842, { getWindow: function () { return addon.window; } });
    }).then(function (image) {
      var size = image && image.size ? { width: Math.round(image.size.width), height: Math.round(image.size.height) } : null;
      console.log("[Typst][compose-test]", "ok", size);
      try {
        var out = String(Application.sharedInstance().documentPath) + "/.plugin/top.museday.imtrans/typst-sample.jpg";
        if (image && image.jpegData) image.jpegData(0.9).writeToFileAtomically(out, true);
      } catch (error) { /* debug */ }
    }, function (error) {
      console.log("[Typst][compose-test]", "failed", error);
    });
  }

  return { run: run, graphicsProbe: graphicsProbe };
});
