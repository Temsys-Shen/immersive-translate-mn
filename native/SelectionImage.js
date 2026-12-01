(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionImage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 渲染图片的尺寸换算：任何情况下都保持图片的原始比例。

  var FALLBACK = 80;
  var MIN_WIDTH = 10;

  // 读取图片原始像素尺寸。
  function sizeOf(image) {
    if (!image) return null;
    try {
      var size = image.size;
      if (size && isFinite(size.width) && isFinite(size.height) && size.width > 0 && size.height > 0) {
        return { width: size.width, height: size.height };
      }
    } catch (error) {
      // 图片可能已释放。
    }
    return null;
  }

  // 给定可用宽度时的自然高度：只按比例换算，不截断。
  // 高度被截断而宽度不变，图片就会变形，因此这里不设上限。
  function naturalHeight(image, available) {
    var size = sizeOf(image);
    if (!size) return FALLBACK;
    var width = Math.max(MIN_WIDTH, Number(available) || MIN_WIDTH);
    return width * size.height / size.width;
  }

  // 等比适配：返回 { width, height }，宽高比恒等于原始比例。
  // 高度超出上限时按同一比例同时缩小宽度与高度，比例不变。
  function fit(image, available, maxHeight) {
    var width = Math.max(MIN_WIDTH, Number(available) || MIN_WIDTH);
    var height = naturalHeight(image, width);
    var limit = Number(maxHeight);
    if (isFinite(limit) && limit > 0 && height > limit) {
      var ratio = limit / height;
      return { width: Math.max(MIN_WIDTH, width * ratio), height: limit };
    }
    return { width: width, height: height };
  }

  return { sizeOf: sizeOf, naturalHeight: naturalHeight, fit: fit, FALLBACK: FALLBACK, MIN_WIDTH: MIN_WIDTH };
});
