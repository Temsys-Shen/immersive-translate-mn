// JavaScriptCore 缺少文本编码与 base64 解码，加载 Typst 之前先补齐。
// 文件按全局脚本执行，顶层 var 才会成为全局绑定。
if (typeof TextEncoder === "undefined") {
  var TextEncoder = function TextEncoder() {};
  TextEncoder.prototype.encode = function (text) {
    var input = String(text || "");
    var bytes = [];
    for (var i = 0; i < input.length; i += 1) {
      var code = input.codePointAt(i);
      if (code > 0xffff) i += 1;
      if (code < 0x80) bytes.push(code);
      else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
    return new Uint8Array(bytes);
  };
}
if (typeof TextDecoder === "undefined") {
  var TextDecoder = function TextDecoder() {};
  TextDecoder.prototype.decode = function (input) {
    if (!input) return "";
    var bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    var out = "";
    for (var i = 0; i < bytes.length;) {
      var first = bytes[i++];
      if (first < 0x80) { out += String.fromCharCode(first); continue; }
      if (first < 0xe0) { out += String.fromCharCode(((first & 0x1f) << 6) | (bytes[i++] & 0x3f)); continue; }
      if (first < 0xf0) { out += String.fromCharCode(((first & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)); continue; }
      var code = ((first & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
      var value = code - 0x10000;
      out += String.fromCharCode(0xd800 + (value >> 10), 0xdc00 + (value & 0x3ff));
    }
    return out;
  };
}
