(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITLatexText = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var GREEK = {
    alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε",
    zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ",
    lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", varpi: "ϖ", rho: "ρ",
    varrho: "ϱ", sigma: "σ", varsigma: "ς", tau: "τ", upsilon: "υ", phi: "φ",
    varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
    Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
    Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  };
  var SYMBOLS = {
    to: "→", rightarrow: "→", leftarrow: "←", leftrightarrow: "↔",
    Rightarrow: "⇒", Leftarrow: "⇐", Leftrightarrow: "⇔", mapsto: "↦",
    le: "≤", leq: "≤", ge: "≥", geq: "≥", neq: "≠", ne: "≠",
    times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓",
    infty: "∞", sum: "∑", prod: "∏", int: "∫", oint: "∮",
    partial: "∂", nabla: "∇", approx: "≈", equiv: "≡", sim: "∼",
    subset: "⊂", subseteq: "⊆", supset: "⊃", supseteq: "⊇",
    in: "∈", notin: "∉", forall: "∀", exists: "∃", emptyset: "∅",
    cup: "∪", cap: "∩", land: "∧", lor: "∨", neg: "¬",
    langle: "⟨", rangle: "⟩", ldots: "…", cdots: "⋯", circ: "∘",
    prime: "′", degree: "°",
    diamond: "◇", Diamond: "◇", lozenge: "◊", square: "□", Box: "□",
    blacksquare: "■", star: "⋆", ast: "∗", bullet: "•",
    oplus: "⊕", otimes: "⊗", odot: "⊙", uplus: "⊎", sqcup: "⊔", sqcap: "⊓",
    mid: "∣", parallel: "∥", perp: "⊥", setminus: "∖", backslash: "∖",
    cong: "≅", simeq: "≃", propto: "∝", ll: "≪", gg: "≫",
    subsetneq: "⊊", supsetneq: "⊋", nsubseteq: "⊈", sqsubset: "⊏", sqsupset: "⊐",
    varnothing: "∅", aleph: "ℵ", hbar: "ℏ", ell: "ℓ", Re: "ℜ", Im: "ℑ",
    wedge: "∧", vee: "∨", therefore: "∴", because: "∵",
    quad: "\u2002", qquad: "\u2003",
  };
  var FONTS = {
    mathrm: "m-up", operatorname: "m-up", text: "m-up", textrm: "m-up",
    mathsf: "m-sf", mathbf: "m-bf", boldsymbol: "m-bf", mathit: "m-it",
    mathcal: "m-cal", mathscr: "m-cal", mathfrak: "m-frak", mathbb: "m-bb",
  };

  function esc(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  // 上下标参数可能是 {...}、单个字符，也可能是 \cmd 形式的命令（如 x_\Gamma），
  // 后者若只取一个字符会把反斜杠吃掉、命令名当正文，故单独抽出 readAtom。
  function readAtom(source, index) {
    if (source[index] === "{") return readGroup(source, index);
    if (source[index] === "\\") {
      var cmdMatch = /^\\[a-zA-Z]+/.exec(source.slice(index));
      if (cmdMatch) return { text: cmdMatch[0], next: index + cmdMatch[0].length };
    }
    return { text: index < source.length ? source[index] : "", next: index + 1 };
  }

  function readGroup(source, index) {
    if (source[index] !== "{") {
      return { text: index < source.length ? source[index] : "", next: index + 1 };
    }
    var depth = 0;
    for (var i = index; i < source.length; i += 1) {
      if (source[i] === "{") depth += 1;
      else if (source[i] === "}") {
        depth -= 1;
        if (depth === 0) return { text: source.slice(index + 1, i), next: i + 1 };
      }
    }
    return { text: source.slice(index + 1), next: source.length };
  }

  function frac(numerator, denominator) {
    return '<span class="m-frac"><span class="m-num">' + numerator +
      '</span><span class="m-den">' + denominator + "</span></span>";
  }

  function parse(source) {
    var out = "";
    var i = 0;
    while (i < source.length) {
      var ch = source[i];
      if (/\s/.test(ch)) { out += " "; i += 1; continue; }
      if (ch === "\\") {
        var match = /^[a-zA-Z]+/.exec(source.slice(i + 1));
        var cmd = match ? match[0] : "";
        if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") {
          var top = readGroup(source, i + 1 + cmd.length);
          var bottom = readGroup(source, top.next);
          out += frac(parse(top.text), parse(bottom.text));
          i = bottom.next;
          continue;
        }
        if (cmd === "sqrt") {
          var rad = readGroup(source, i + 1 + cmd.length);
          out += '<span class="m-rad">' + parse(rad.text) + "</span>";
          i = rad.next;
          continue;
        }
        if (cmd === "tag") {
          var tagArg = readGroup(source, i + 1 + cmd.length);
          i = tagArg.next;
          continue;
        }
        if (cmd === "left" || cmd === "right" || cmd === "big" || cmd === "Big" ||
            cmd === "bigg" || cmd === "Bigg" || cmd === "displaystyle" || cmd === "textstyle" ||
            cmd === "limits" || cmd === "nolimits") {
          i += 1 + cmd.length;
          continue;
        }
        if (FONTS[cmd]) {
          var fontArg = readGroup(source, i + 1 + cmd.length);
          var fontInner = FONTS[cmd] === "m-up" ? esc(fontArg.text) : parse(fontArg.text);
          out += '<span class="' + FONTS[cmd] + '">' + fontInner + "</span>";
          i = fontArg.next;
          continue;
        }
        if (SYMBOLS[cmd]) { out += SYMBOLS[cmd]; i += 1 + cmd.length; continue; }
        if (GREEK[cmd]) { out += GREEK[cmd]; i += 1 + cmd.length; continue; }
        if (cmd) { i += 1 + cmd.length; continue; }
        var nextChar = source[i + 1] || "";
        if (nextChar === "\\") { out += "<br>"; i += 2; continue; }
        if (/[,;:! ]/.test(nextChar)) { out += nextChar === " " ? " " : "\u2009"; i += 2; continue; }
        if (nextChar) { out += esc(nextChar); i += 2; continue; }
        i += 1; continue;
      }
      if (ch === "^" || ch === "_") {
        var arg = readAtom(source, i + 1);
        var tag = ch === "^" ? "sup" : "sub";
        out += "<" + tag + ">" + parse(arg.text) + "</" + tag + ">";
        i = arg.next;
        continue;
      }
      if (ch === "{") {
        var group = readGroup(source, i);
        out += parse(group.text);
        i = group.next;
        continue;
      }
      if (ch === "~") { out += "\u00a0"; i += 1; continue; }
      if (/[A-Za-z]/.test(ch)) { out += "<i>" + esc(ch) + "</i>"; i += 1; continue; }
      out += esc(ch);
      i += 1;
    }
    return out;
  }

  function renderMath(expression, display) {
    var body;
    try { body = parse(String(expression || "")); }
    catch (error) { body = esc(expression); }
    var cls = display ? "math math-display" : "math";
    return '<span class="' + cls + '">' + body + "</span>";
  }

  // 无定界符的裸数学：视觉模型常把公式当正文返回（如 "ε_Γ := 𝒟_Γ × 𝒫_Γ"），
  // 这里按标记字符（_ ^ \ 或 Unicode 数学字母/希腊字母/运算符）识别并包成公式。
  var MATH_MARK = /[_^]/;
  var MATH_HINT = /[\\\u0370-\u03ff\u{1D400}-\u{1D7FF}\u2200-\u22FF\u27E8\u27E9\u2211\u220F\u222B]/u;
  var SYMBOL_ONLY = /^[^\w\u4e00-\u9fff]+$/u;
  function isMathToken(token) {
    if (!token) return false;
    if (MATH_MARK.test(token) && MATH_HINT.test(token)) return true;
    return /^\\[A-Za-z]+/.test(token);
  }
  function trimPunct(token) {
    var m = /[\s,.;:!?，。；：！？、]+$/u.exec(token);
    if (!m) return { body: token, tail: "" };
    return { body: token.slice(0, token.length - m[0].length), tail: m[0] };
  }
  function autoMath(plain) {
    var parts = String(plain || "").split(/(\s+)/);
    var out = "";
    var i = 0;
    while (i < parts.length) {
      var token = parts[i];
      var cut = trimPunct(token);
      if (!isMathToken(cut.body)) { out += esc(token); i += 1; continue; }
      var body = cut.body;
      var j = i + 1;
      var used = 0;
      while (j < parts.length) {
        if (/^\s+$/.test(parts[j])) { used = 1; j += 1; continue; }
        var nextCut = trimPunct(parts[j]);
        if (!isMathToken(nextCut.body) && !SYMBOL_ONLY.test(nextCut.body)) break;
        body += (used ? " " : "") + nextCut.body;
        used = 0;
        j += 1;
      }
      if (used) j -= 1;
      var lastCut = trimPunct(parts[j - 1]);
      out += '<span class="math">' + parse(body) + "</span>";
      if (lastCut.tail) out += esc(lastCut.tail);
      i = j;
    }
    return out;
  }

  function render(text) {
    var source = String(text || "");
    var pattern = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\))/g;
    var out = "";
    var last = 0;
    var match = pattern.exec(source);
    while (match) {
      out += autoMath(source.slice(last, match.index));
      var token = match[0];
      var display = token.slice(0, 2) === "$$" || token.slice(0, 2) === "\\[";
      var open = display && token.slice(0, 2) === "$$" ? 2 : (token.charAt(0) === "$" ? 1 : 2);
      var tail = token.slice(-2);
      var close = tail === "$$" ? 2 : (token.charAt(token.length - 1) === "$" ? 1 : 2);
      var body = token.slice(open, token.length - close);
      out += renderMath(body, display);
      last = match.index + token.length;
      match = pattern.exec(source);
    }
    out += autoMath(source.slice(last));
    return out;
  }

  return { render: render, renderMath: renderMath, parse: parse, autoMath: autoMath };
});
