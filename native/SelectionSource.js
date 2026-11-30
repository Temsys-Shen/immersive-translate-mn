(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionSource = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 选区来源的读取：文本选区取文字，矩形选区取图片。
  //
  // SelectionChanged 通知可能早于选区状态写入，因此读取失败不代表没有选区，
  // 调用方按固定节奏重试若干次，读到任一来源即视为就绪。

  // 直接读 selectionText，不先看 isSelectionText：
  // 实测某些文本选区下该标记仍为 false，而选区文本已经写入。
  function text(docController) {
    if (!docController) return "";
    try {
      var value = String(docController.selectionText || "").trim();
      if (value) return value;
    } catch (error) {
      // 继续尝试图片选区。
    }
    return "";
  }

  // 矩形选区的图片：NSData 转 base64 交给视觉模型。
  // 图片过大时放弃，避免一次请求搬运十几兆。
  function image(docController, maxBytes) {
    if (!docController) return null;
    var data;
    try {
      if (typeof docController.imageFromSelection !== "function") return null;
      data = docController.imageFromSelection();
    } catch (error) {
      return null;
    }
    if (!data) return null;
    var base64;
    try {
      base64 = data.base64Encoding();
    } catch (error) {
      return null;
    }
    if (!base64 || typeof base64 !== "string") return null;
    var limit = Number(maxBytes) > 0 ? Number(maxBytes) : 8 * 1024 * 1024;
    // base64 每 4 个字符对应 3 字节。
    if (base64.length * 0.75 > limit) return null;
    var mime = sniff(base64);
    var size = dimensions(base64, mime);
    return {
      // mediaType 是视觉链路使用的字段名，与 mime 同值。
      mime: mime,
      mediaType: mime,
      base64: base64,
      dataUrl: "data:" + mime + ";base64," + base64,
      width: size ? size.width : 0,
      height: size ? size.height : 0,
    };
  }

  // 读取图片像素尺寸：PNG 看文件头，JPEG 扫描段标记。
  // 选区图片的长宽比能反映选区的真实范围，用来校正矩形。
  function dimensions(base64, mime) {
    try {
      if (mime === "image/png") return pngSize(base64);
      if (mime === "image/jpeg") return jpegSize(base64);
    } catch (error) {
      return null;
    }
    return null;
  }

  // JPEG 的宽高在 SOF 段里，需要逐段跳过。
  // 段头是 0xFF 加标记，标记 0xC0 至 0xCF 中的若干种带尺寸。
  function jpegSize(base64) {
    var raw = head(base64, 65536);
    if (raw.length < 4 || raw[0] !== 0xff || raw[1] !== 0xd8) return null;
    var offset = 2;
    while (offset + 9 < raw.length) {
      if (raw[offset] !== 0xff) { offset += 1; continue; }
      var marker = raw[offset + 1];
      // 无载荷的标记：填充与重启标记。
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
      var length = (raw[offset + 2] << 8) | raw[offset + 3];
      if (length < 2) return null;
      var isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) {
        var height = (raw[offset + 5] << 8) | raw[offset + 6];
        var width = (raw[offset + 7] << 8) | raw[offset + 8];
        if (!(width > 0) || !(height > 0)) return null;
        return { width: width, height: height };
      }
      offset += 2 + length;
    }
    return null;
  }

  // base64 前缀解码：只取开头若干字节，不需要完整的解码器。
  // JavaScriptCore 没有 atob，这里按 base64 规则还原字节。
  function head(base64, count) {
    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var out = [];
    var buffer = 0, bits = 0;
    for (var index = 0; index < base64.length && out.length < count; index += 1) {
      var code = alphabet.indexOf(base64.charAt(index));
      if (code < 0) break;
      buffer = (buffer << 6) | code;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((buffer >> bits) & 0xff);
      }
    }
    return out;
  }

  // PNG 的宽高在文件头第 16 至 24 字节，只需解码开头 24 字节。
  function pngSize(base64) {
    var raw = head(base64, 24);
    if (raw.length < 24) return null;
    var width = (raw[16] << 24) | (raw[17] << 16) | (raw[18] << 8) | raw[19];
    var height = (raw[20] << 24) | (raw[21] << 16) | (raw[22] << 8) | raw[23];
    if (!(width > 0) || !(height > 0)) return null;
    return { width: width, height: height };
  }

  // 图片格式按文件头判断，避免把 JPEG 当成 PNG 上报。
  function sniff(base64) {
    if (base64.indexOf("/9j/") === 0) return "image/jpeg";
    if (base64.indexOf("iVBOR") === 0) return "image/png";
    if (base64.indexOf("R0lGOD") === 0) return "image/gif";
    if (base64.indexOf("UklGR") === 0) return "image/webp";
    return "image/png";
  }

  // 优先发送图片。文档里的文字经过一次识别才成为 selectionText，
  // 公式符号与排版在这一步已经损失，例如希腊字母会变成问号。
  // 图片保留原始排版，模型直接读图，术语与公式都不必经过有损转换。
  // 图片内容的散列：取全长与首尾片段，兼顾区分度与开销。
  function digest(base64) {
    var value = String(base64 || "");
    var head = value.slice(0, 512);
    var tail = value.slice(-512);
    var raw = value.length + ":" + head + ":" + tail;
    try {
      return MNITTranslationKeys.hash(raw);
    } catch (error) {
      return raw.slice(0, 120);
    }
  }

  function read(docController, maxBytes) {
    // 文字一并读出：图片用于视觉翻译，文字是走全局翻译链路的输入。
    // 两者都取，由调用方决定用哪一份。
    var value = text(docController);
    var picture = image(docController, maxBytes);
    if (picture) return { kind: "image", image: picture, text: value, key: "i:" + digest(picture.base64) };
    // 图片取不到时退回文本，保证选区仍有可用内容。
    if (value) return { kind: "text", text: value, key: "t:" + value };
    return null;
  }

  return { text: text, image: image, read: read };
});