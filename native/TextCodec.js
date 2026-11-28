(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTextCodec = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 网络层的编码辅助：Base64 解码、UTF-8 还原与 JWT 过期时间。
  function base64ToBytes(source) {
    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var table = {};
    for (var index = 0; index < alphabet.length; index++) table[alphabet[index]] = index;
    var plain = String(source).replace(/-/g, "+").replace(/_/g, "/");
    var bytes = [];
    var buffer = 0;
    var bits = 0;
    for (var cursor = 0; cursor < plain.length; cursor++) {
      var character = plain[cursor];
      if (character === "=") break;
      var value = table[character];
      if (value === undefined) continue;
      buffer = (buffer << 6) | value;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bytes.push((buffer >> bits) & 0xff);
      }
    }
    return bytes;
  }

  function utf8ToString(bytes) {
    var text = "";
    var index = 0;
    while (index < bytes.length) {
      var first = bytes[index++];
      if (first < 0x80) {
        text += String.fromCharCode(first);
      } else if (first < 0xe0) {
        text += String.fromCharCode(((first & 0x1f) << 6) | (bytes[index++] & 0x3f));
      } else if (first < 0xf0) {
        text += String.fromCharCode(
          ((first & 0x0f) << 12) | ((bytes[index++] & 0x3f) << 6) | (bytes[index++] & 0x3f),
        );
      } else {
        var point = ((first & 0x07) << 18) |
          ((bytes[index++] & 0x3f) << 12) |
          ((bytes[index++] & 0x3f) << 6) |
          (bytes[index++] & 0x3f);
        point -= 0x10000;
        text += String.fromCharCode(0xd800 + (point >> 10), 0xdc00 + (point & 0x3ff));
      }
    }
    return text;
  }

  function jwtExpiry(value) {
    var parts = String(value || "").split(".");
    if (parts.length < 2) return 0;
    try {
      var payload = JSON.parse(utf8ToString(base64ToBytes(parts[1])));
      return Number(payload.exp || 0) * 1000;
    } catch (error) {
      return 0;
    }
  }

  return {
    base64ToBytes: base64ToBytes,
    utf8ToString: utf8ToString,
    jwtExpiry: jwtExpiry,
  };
});
