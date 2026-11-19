(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITMarkdownText = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 与 LatexText 相同的公式定界符，先把公式抽成占位符再做 Markdown 解析，
  // 避免 **粗体** 跨公式时把星号当正文残留。
  var MATH = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\))/g;
  var MARK = /[*_~`]|\[[^\]\n]{0,200}\]\(/;

  function latex() {
    return typeof MNITLatexText !== "undefined" ? MNITLatexText : null;
  }

  function esc(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function isWord(ch) {
    return Boolean(ch) && /[A-Za-z0-9_]/.test(ch);
  }

  // 下划线强调在数学文本里会误伤（ε_Γ := 𝒟_Γ），公式标记或希腊字母一律不当强调。
  var MATHY = /[_^\\=<>×÷±∑∫√≈≤≥≠→∈⊂∪∩]/;
  var GREEK = /[\u0370-\u03ff]/;
  function underscoreEmphasis(text, index) {
    var match = /^_([^_\n]{1,120})_/.exec(text.slice(index));
    if (!match) return null;
    if (MATHY.test(match[1]) || GREEK.test(match[1])) return null;
    return match;
  }

  // 叶子文本：先转义再交给 LatexText 的裸数学识别，裸公式也能渲染。
  function leaf(text) {
    var lx = latex();
    if (lx && typeof lx.autoMath === "function") return lx.autoMath(text);
    return esc(text);
  }

  function mathToken(token) {
    var lx = latex();
    if (!lx) return esc(token);
    var head = token.slice(0, 2);
    var display = head === "$$" || head === "\\[";
    var open = head === "$$" || head === "\\[" || head === "\\(" ? 2 : 1;
    var tail = token.slice(-2);
    var close = tail === "$$" || tail === "\\]" || tail === "\\)" ? 2 : 1;
    return lx.renderMath(token.slice(open, token.length - close), display);
  }

  // 行首的标题井号与列表符号换成排版可用的形式；块级类型已由模型给出，不再生成标题标签。
  function preprocess(segment) {
    return String(segment || "")
      .split("\n")
      .map(function (line) {
        var text = line.replace(/^\s{0,3}#{1,6}\s*/, "");
        return text.replace(/^(\s{0,3})[-*+]\s+/, "$1\u2022 ");
      })
      .join("\n");
  }

  function inline(raw) {
    var text = String(raw || "");
    var out = "";
    var i = 0;
    while (i < text.length) {
      var rest = text.slice(i);
      var bold = /^(\*\*|__)([\s\S]+?)\1/.exec(rest);
      if (bold && !isWord(text.charAt(i - 1)) && !isWord(text.charAt(i + bold[0].length))) {
        out += "<b>" + inline(bold[2]) + "</b>";
        i += bold[0].length;
        continue;
      }
      var strike = /^~~([\s\S]+?)~~/.exec(rest);
      if (strike) {
        out += "<s>" + inline(strike[1]) + "</s>";
        i += strike[0].length;
        continue;
      }
      var code = /^`([^`\n]+)`/.exec(rest);
      if (code) {
        out += '<span class="md-code">' + esc(code[1]) + "</span>";
        i += code[0].length;
        continue;
      }
      var link = /^\[([^\]\n]*)\]\(([^)\s]*)\)/.exec(rest);
      if (link) {
        out += inline(link[1]);
        i += link[0].length;
        continue;
      }
      var ch = text.charAt(i);
      if (ch === "*" || ch === "_") {
        var em = ch === "*" ? /^\*([^*\n]+?)\*/.exec(rest) : underscoreEmphasis(text, i);
        if (em && !isWord(text.charAt(i - 1)) && !isWord(text.charAt(i + em[0].length))) {
          out += "<i>" + inline(em[1]) + "</i>";
          i += em[0].length;
          continue;
        }
      }
      var stop = MARK.exec(text.slice(i + 1));
      var end = stop ? i + 1 + stop.index : text.length;
      out += leaf(text.slice(i, end));
      i = end;
    }
    return out;
  }

  // 译文用 Markdown 表达：**粗体**、*斜体*、~~删除线~~、`行内代码`、[文字](链接)、
  // 行首 - 列表与 # 标题；$...$ 公式仍然交给 LatexText 渲染。
  function render(text) {
    var source = String(text || "");
    var tokens = [];
    var pattern = new RegExp(MATH.source, "g");
    var mark = String.fromCharCode(1);
    var replaced = source.replace(pattern, function (token) {
      tokens.push(mathToken(token));
      return mark + (tokens.length - 1) + mark;
    });
    var html = inline(preprocess(replaced));
    var back = new RegExp(mark + "(\\d+)" + mark, "g");
    return html.replace(back, function (whole, index) {
      var value = tokens[Number(index)];
      return value === undefined ? "" : value;
    });
  }

  return { render: render, inline: inline, preprocess: preprocess, leaf: leaf };
});
