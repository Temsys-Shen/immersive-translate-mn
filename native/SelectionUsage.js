(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionUsage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 本地累计的翻译用量：输入与输出 token 数，跨请求累加。
  // 只做统计与格式化，不参与请求。

  var input = 0;
  var output = 0;

  function add(values) {
    if (!values) return;
    var next = Number(values.inputTokens);
    if (isFinite(next) && next > 0) input += next;
    var out = Number(values.outputTokens);
    if (isFinite(out) && out > 0) output += out;
  }

  // 千位分隔：1234567 变成 1,234,567。
  function group(value) {
    var text = String(Math.max(0, Math.round(Number(value) || 0)));
    var out = "";
    for (var index = 0; index < text.length; index += 1) {
      if (index > 0 && (text.length - index) % 3 === 0) out += ",";
      out += text.charAt(index);
    }
    return out;
  }

  function text() {
    if (!input && !output) return "";
    return "输入 " + group(input) + " Tokens · 输出 " + group(output) + " Tokens";
  }

  function reset() {
    input = 0;
    output = 0;
  }

  return {
    add: add,
    text: text,
    reset: reset,
    group: group,
    values: function () { return { inputTokens: input, outputTokens: output }; },
  };
});
