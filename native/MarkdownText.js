(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITMarkdownText = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 与 LatexText 相同的公式定界符，先把公式抽成占位符再做 Markdown 解析，
  // 避免 **粗体** 跨公式时把星号当正文残留。
  var MATH = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\))/g;
  // 标记字符：删除线先于星号判断，否则 ~~ 会被星号规则提前截断。
  var MARK = /~~|[*_`]|\[[^\]\n]{0,200}\]\(/;
  // 列表项：有序用「1.」或「1)」，无序用「-」「*」「+」。
  var ORDERED = /^(\s*)(\d{1,3})[.)]\s+(.*)$/;
  var UNORDERED = /^(\s*)([-*+])\s+(.*)$/;
  var HEADING = /^\s{0,3}#{1,6}\s+(.*)$/;
  // 缩进层级：每两级空格算一层，最多三层。
  var MAX_LEVEL = 3;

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

  // 行首的标题井号去掉：块级类型由视觉模型给出，译文里不再生成标题标签。
  function preprocess(segment) {
    return String(segment || "").split("\n").map(function (line) {
      var head = HEADING.exec(line);
      if (head) return head[1];
      return line;
    }).join("\n");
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

  // 列表项的级别：缩进空格每两级算一层。
  function levelOf(spaces) {
    var level = Math.floor(String(spaces || "").length / 2);
    return Math.max(0, Math.min(MAX_LEVEL, level));
  }

  // 一行是列表项时返回条目信息，否则返回 null。
  function listItem(line) {
    var ordered = ORDERED.exec(line);
    if (ordered) {
      return { ordered: true, level: levelOf(ordered[1]), marker: ordered[2] + ".", text: ordered[3] };
    }
    var unordered = UNORDERED.exec(line);
    if (unordered) {
      return { ordered: false, level: levelOf(unordered[1]), marker: "•", text: unordered[2] === "*" ? unordered[3] : unordered[3] };
    }
    return null;
  }

  // 列表项渲染成独立块：首行用负缩进做出悬挂效果，续行与正文对齐。
  function listHtml(item) {
    var classes = "md-li " + (item.ordered ? "md-ol" : "md-ul");
    if (item.level > 0) classes += " md-lv" + item.level;
    return '<span class="' + classes + '">' + esc(item.marker) + " " + inline(item.text) + "</span>";
  }

  // 译文用 Markdown 表达：**粗体**、*斜体*、~~删除线~~、`行内代码`、[文字](链接)、
  // 数字列表与项目符号列表；$...$ 公式仍然交给 LatexText 渲染。
  function render(text) {
    var source = String(text || "");
    var tokens = [];
    var pattern = new RegExp(MATH.source, "g");
    var mark = String.fromCharCode(1);
    var replaced = source.replace(pattern, function (token) {
      tokens.push(mathToken(token));
      return mark + (tokens.length - 1) + mark;
    });

    // 按行切分：连续的列表行归成一个列表块，其余行按段落输出。
    var lines = replaced.split("\n");
    var html = "";
    var index = 0;
    while (index < lines.length) {
      var item = listItem(lines[index]);
      if (!item) {
        var plain = lines[index];
        var head = HEADING.exec(plain);
        html += inline(head ? head[1] : plain);
        index += 1;
        continue;
      }
      var run = [item];
      index += 1;
      while (index < lines.length) {
        var next = listItem(lines[index]);
        if (!next) break;
        run.push(next);
        index += 1;
      }
      var ordered = run[0].ordered;
      var body = run.map(function (entry) {
        var marker = entry.ordered ? entry.marker : entry.marker;
        var copy = { ordered: entry.ordered, level: entry.level, marker: marker, text: entry.text };
        return listHtml(copy);
      }).join("");
      html += '<span class="md-list ' + (ordered ? "md-list-ol" : "md-list-ul") + '">' + body + "</span>";
    }

    var back = new RegExp(mark + "(\\d+)" + mark, "g");
    return html.replace(back, function (whole, index) {
      var value = tokens[Number(index)];
      return value === undefined ? "" : value;
    });
  }

  return {
    render: render,
    inline: inline,
    preprocess: preprocess,
    leaf: leaf,
    listItem: listItem,
  };
});
