(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITLayerTranslate = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 翻译分组与回填：按段落送译，再按原文长度比例分回各文字片段。
  //
  // 段落里的公式片段不参与翻译。译文按文字片段的顺序切分，
  // 每个片段取走自己那份，公式片段的位置因此保持不变。
  function groupUnits(units) {
    var groups = [];
    var byIndex = {};
    units.forEach(function (unit) {
      if (unit.math) return;
      var key = "p" + (unit.group === undefined ? 0 : unit.group);
      if (!byIndex[key]) {
        byIndex[key] = { id: key, units: [], text: "" };
        groups.push(byIndex[key]);
      }
      byIndex[key].units.push(unit);
      byIndex[key].text += unit.text + " ";
    });
    groups.forEach(function (group) {
      group.text = group.text.replace(/\s+/g, " ").trim();
      group.solo = group.units.length <= 1;
    });
    return groups;
  }

  // 译文里的豆腐块字符换成省略号：这些字符是模型对缺失符号的占位。
  function cleanTofu(text) {
    return String(text || "").replace(/[\u25a0\u25a1\u25ab\u25ad\ufffd]/g, "…");
  }

  // 译文按权重切分。切分点落在标点处，避免把词或句子切断。
  function splitText(text, weights) {
    var total = weights.reduce(function (sum, value) { return sum + value; }, 0);
    if (!total) return weights.map(function () { return ""; });
    var chars = Array.from(String(text || ""));
    var pieces = [];
    var index = 0;
    for (var order = 0; order < weights.length; order += 1) {
      if (order === weights.length - 1) {
        pieces.push(chars.slice(index).join(""));
        break;
      }
      var target = index + (weights[order] / total) * chars.length;
      var cut = Math.min(chars.length, Math.max(index + 1, Math.round(target)));
      var limit = Math.min(chars.length, cut + 8);
      for (var probe = cut; probe < limit; probe += 1) {
        if (/[。！？；，、,.;!?]/.test(chars[probe])) {
          cut = probe + 1;
          break;
        }
      }
      pieces.push(chars.slice(index, cut).join(""));
      index = cut;
    }
    return pieces;
  }

  // 段落译文 → 各文字片段译文。
  function distribute(groups, translations) {
    var result = {};
    groups.forEach(function (group) {
      var translated = translations && translations[group.id];
      if (!translated) {
        group.units.forEach(function (unit) { result[unit.id] = ""; });
        return;
      }
      var weights = group.units.map(function (unit) {
        return Math.max(1, unit.text.length);
      });
      var pieces = splitText(translated, weights);
      group.units.forEach(function (unit, order) {
        result[unit.id] = (pieces[order] || "").trim();
      });
    });
    return result;
  }

  return {
    groupUnits: groupUnits,
    splitText: splitText,
    distribute: distribute,
    cleanTofu: cleanTofu,
  };
});
