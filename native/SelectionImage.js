(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionImage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 渲染图片的尺寸换算：按图片原始比例与可用宽度求正文区高度。

  var MAX_HEIGHT = 420;
  var FALLBACK = 80;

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

  // 给定可用宽度时图片的高度：保持比例，超出上限则等比缩小。
  function heightAt(image, available) {
    var size = sizeOf(image);
    if (!size) return FALLBACK;
    var width = Math.max(10, Number(available) || 10);
    return Math.min(width * size.height / size.width, MAX_HEIGHT);
  }

  return { sizeOf: sizeOf, heightAt: heightAt, MAX_HEIGHT: MAX_HEIGHT, FALLBACK: FALLBACK };
});
