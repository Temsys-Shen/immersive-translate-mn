(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageRaster = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function imageOf(layer) {
    if (!layer) return null;
    var image;
    try { image = layer.image; } catch (error) { image = null; }
    if (!image) {
      try { image = MNITPageFinder.read(layer, "image"); } catch (error) { image = null; }
    }
    return image || null;
  }

  function dimsOf(image) {
    var size = image && image.size ? image.size : null;
    var scale = image && image.scale ? Number(image.scale) : 1;
    if (!size || !isFinite(size.width) || size.width <= 0) return null;
    return { width: Math.round(size.width * (scale || 1)), height: Math.round(size.height * (scale || 1)) };
  }

  // 从 PDFPageView 的 UIImageView 渲染层读取整页位图。
  function capture(view, bounds) {
    var layers;
    try { layers = MNITPageFinder.layers(view, bounds) || []; } catch (error) { layers = []; }
    for (var i = 0; i < layers.length; i += 1) {
      var image = imageOf(layers[i]);
      var dims = image ? dimsOf(image) : null;
      if (image && dims) return { image: image, width: dims.width, height: dims.height };
    }
    return null;
  }

  function jpegDataUrl(image) {
    return "data:image/jpeg;base64," + image.jpegData(0.9).base64Encoding();
  }

  // 生成给视觉模型的栅格：长边压到 maxEdge，降低 token 同时保持可读。
  function toRaster(image, maxEdge, env) {
    var dims = dimsOf(image);
    if (!dims) return Promise.resolve(null);
    var w = dims.width;
    var h = dims.height;
    var longest = Math.max(w, h);
    if (!maxEdge || longest <= maxEdge) {
      var url = jpegDataUrl(image);
      return Promise.resolve({
        dataUrl: url, base64: url.split(",")[1], mediaType: "image/jpeg",
        width: w, height: h, image: image,
      });
    }
    var ratio = maxEdge / longest;
    var tw = Math.max(1, Math.round(w * ratio));
    var th = Math.max(1, Math.round(h * ratio));
    var html = '<!doctype html><html><body style="margin:0;padding:0;width:' + tw + "px;height:" + th +
      'px;overflow:hidden"><img src="' + jpegDataUrl(image) + '" style="width:' + tw + "px;height:" + th + 'px"></body></html>';
    return MNITPageComposer.snapshotHtml(html, tw, th, env).then(function (snap) {
      if (!snap) throw new Error("无法生成页面栅格：缩图截图返回空（" + tw + "×" + th + "）");
      var dataUrl = jpegDataUrl(snap);
      return {
        dataUrl: dataUrl, base64: dataUrl.split(",")[1], mediaType: "image/jpeg",
        width: tw, height: th, image: snap,
      };
    });
  }

  // 把整页栅格切成横向条带：同宽，纵向按 band.top 与 band.height 裁切。
  function cropToBand(raster, band, env) {
    if (!raster || !band) return Promise.resolve(null);
    var width = raster.width;
    var height = band.height;
    var html = '<!doctype html><html><body style="margin:0;padding:0;width:' + width + "px;height:" + height +
      'px;overflow:hidden"><img src="' + raster.dataUrl + '" style="position:absolute;left:0;top:-' + band.top +
      "px;width:" + width + "px;height:" + raster.height + 'px"></body></html>';
    return MNITPageComposer.snapshotHtml(html, width, height, env).then(function (snap) {
      if (!snap) throw new Error("无法生成页面条带");
      var dataUrl = jpegDataUrl(snap);
      return {
        dataUrl: dataUrl, base64: dataUrl.split(",")[1], mediaType: "image/jpeg",
        width: width, height: height, image: snap,
      };
    });
  }

  function cropRect(raster, rect, media, env) {
    var scale = raster.width / media.width;
    var x = Math.max(0, Math.floor(rect.x * scale));
    var y = Math.max(0, Math.floor(rect.y * scale));
    var width = Math.max(1, Math.min(raster.width - x, Math.ceil(rect.width * scale)));
    var height = Math.max(1, Math.min(raster.height - y, Math.ceil(rect.height * scale)));
    if (x === 0 && y === 0 && width === raster.width && height === raster.height) return Promise.resolve(raster);
    var html = '<html><body style="margin:0;width:' + width + 'px;height:' + height + 'px;overflow:hidden"><img src="' + raster.dataUrl +
      '" style="position:absolute;left:-' + x + 'px;top:-' + y + 'px;width:' + raster.width + 'px;height:' + raster.height + 'px"></body></html>';
    return MNITPageComposer.snapshotHtml(html, width, height, env).then(function (image) {
      if (!image) throw new Error("局部文字识别截图失败");
      var url = jpegDataUrl(image);
      return { width: width, height: height, dataUrl: url, base64: url.split(",")[1], mediaType: "image/jpeg", image: image };
    });
  }

  return {
    capture: capture, cropRect: cropRect,
    toRaster: toRaster,
    cropToBand: cropToBand,
  };
});
