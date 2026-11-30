(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPeekIcon = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var ICON_SIZE = 22;
  var INK = "#3A3A38";

  // 资源名可指定：原文对照按钮用眼睛图形，选区按钮用软件标识。
  function loadImage(config, name) {
    var base = config && config.mainPath ? String(config.mainPath) : "";
    if (!base) return null;
    var path = base + "/" + (name || "peek-eye.png");
    try {
      if (typeof UIImage === "undefined") return null;
      if (typeof NSData !== "undefined" && NSData.dataWithContentsOfFile) {
        var data = NSData.dataWithContentsOfFile(path);
        if (!data) return null;
        if (typeof UIImage.imageWithDataScale === "function") {
          var scaled = UIImage.imageWithDataScale(data, 3);
          if (scaled) return scaled;
        }
        if (typeof UIImage.imageWithContentsOfFile === "function") {
          return UIImage.imageWithContentsOfFile(path);
        }
        return null;
      }
      if (typeof UIImage.imageWithContentsOfFile === "function") {
        return UIImage.imageWithContentsOfFile(path);
      }
    } catch (error) {
      return null;
    }
    return null;
  }

  // 图片资源不可用时退化为字形，保证按钮始终可见。
  function build(config) {
    var image = loadImage(config, config && config.iconName);
    if (image && typeof UIImageView !== "undefined") {
      var picture = new UIImageView({ x: 0, y: 0, width: ICON_SIZE, height: ICON_SIZE });
      picture.image = image;
      picture.userInteractionEnabled = false;
      return picture;
    }
    var label = new UILabel({ x: 0, y: 0, width: ICON_SIZE, height: ICON_SIZE });
    label.text = config && config.fallbackText ? String(config.fallbackText) : "\uD83D\uDC41";
    label.numberOfLines = 1;
    try {
      label.font = UIFont.systemFontOfSize(16);
    } catch (error) {
      // 默认字体仍可显示该字形。
    }
    try {
      label.textColor = UIColor.colorWithHexString(INK);
    } catch (error) {
      // 颜色缺失时使用默认文字颜色。
    }
    try {
      label.backgroundColor = UIColor.clearColor();
    } catch (error) {
      // 背景透明是装饰项。
    }
    label.userInteractionEnabled = false;
    return label;
  }

  return { build: build, ICON_SIZE: ICON_SIZE };
});
