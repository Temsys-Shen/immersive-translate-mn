(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITMathText = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 强数学字符：希腊字母、字母式符号、箭头、数学运算符、上下标、数学字母数字。
  var STRONG_RANGES = [
    [0x00b1, 0x00b1],
    [0x0370, 0x03ff],
    [0x2061, 0x2064],
    [0x2070, 0x209f],
    [0x2100, 0x214f],
    [0x2190, 0x21ff],
    [0x2200, 0x22ff],
    [0x27c0, 0x27ff],
    [0x2980, 0x29ff],
    [0x2a00, 0x2aff],
    [0x2b00, 0x2bff],
    [0x1d400, 0x1d7ff],
  ];
  // 弱数学符号：普通文字中也会出现，只在上下文成立时参与判定。
  var WEAK_CHARS = "=+-×÷<>";
  var ABSORB_CHARS = "()[]{}<>:=-+*/|";
  var BRACKETS = { "(": ")", "[": "]", "{": "}" };
  var CLOSE_BRACKETS = ") ] }".split(" ");
  var FUNCTION_WORDS = [
    "sin", "cos", "tan", "cot", "sec", "csc", "log", "ln", "exp",
    "max", "min", "lim", "sup", "inf", "det", "dim", "ker", "gcd",
    "lcm", "mod", "arg",
  ];
  var WORD_LENGTH = 3;
  var EQUATION_NUMBER = /\(\s*\d+\s*\)\s*$/;
  var SENTENCE_END = /[.!?。！？]\s*$/;
  var DELIMITER = /[{}[\]()]/;
  var ENGLISH_WORD = /[A-Za-z]{3,}/;

  function codePointAt(text, index) {
    var first = text.charCodeAt(index);
    if (first >= 0xd800 && first <= 0xdbff && index + 1 < text.length) {
      var second = text.charCodeAt(index + 1);
      if (second >= 0xdc00 && second <= 0xdfff) {
        return {
          code: (first - 0xd800) * 0x400 + second - 0xdc00 + 0x10000,
          size: 2,
        };
      }
    }
    return { code: first, size: 1 };
  }

  function isStrongCode(code) {
    for (var index = 0; index < STRONG_RANGES.length; index++) {
      var range = STRONG_RANGES[index];
      if (code >= range[0] && code <= range[1]) return true;
    }
    return false;
  }

  function isWeakChar(char) {
    return WEAK_CHARS.indexOf(char) >= 0;
  }

  function analyze(text) {
    var source = String(text || "");
    var strong = 0;
    var weak = 0;
    var letters = 0;
    var digits = 0;
    var compact = 0;
    for (var index = 0; index < source.length;) {
      var point = codePointAt(source, index);
      var char = source.substr(index, point.size);
      index += point.size;
      if (/\s/.test(char)) continue;
      compact++;
      if (isStrongCode(point.code)) strong++;
      else if (isWeakChar(char)) weak++;
      else if (/[A-Za-z]/.test(char)) letters++;
      else if (/[0-9]/.test(char)) digits++;
    }
    return {
      strong: strong,
      weak: weak,
      letters: letters,
      digits: digits,
      compact: compact,
      density: compact ? (strong + 0.35 * weak) / compact : 0,
    };
  }

  function hasMath(text) {
    return analyze(text).strong > 0;
  }

  function tokenize(text) {
    var source = String(text || "");
    var list = [];
    var index = 0;
    while (index < source.length) {
      var point = codePointAt(source, index);
      var char = source.substr(index, point.size);
      var type = "symbol";
      if (/\s/.test(char)) type = "space";
      else if (/[A-Za-z]/.test(char)) type = "letter";
      else if (/[0-9]/.test(char)) type = "digit";
      var math = isStrongCode(point.code);
      var previous = list[list.length - 1];
      if (previous && type !== "symbol" && previous.type === type) {
        previous.text += char;
        previous.end = index + point.size;
        previous.math = previous.math || math;
      } else {
        list.push({
          type: type,
          text: char,
          start: index,
          end: index + point.size,
          math: math,
        });
      }
      index += point.size;
    }
    return list;
  }

  function isMathyToken(list, index, depth) {
    var token = list[index];
    if (!token) return false;
    if (token.math) return true;
    if (token.type === "digit") return true;
    // 空格不阻断吸收，公式内部的空格需要与公式一起保护。
    if (token.type === "space") return true;
    if (token.type === "letter") {
      if (token.text.length === 1) return true;
      if (FUNCTION_WORDS.indexOf(token.text.toLowerCase()) >= 0) return true;
      return false;
    }
    if (token.type === "symbol") {
      // 逗号与分号只在括号内部被吸收，避免正文标点被并入公式。
      if ((token.text === "," || token.text === ";") && depth > 0) return true;
      return isWeakChar(token.text) || ABSORB_CHARS.indexOf(token.text) >= 0;
    }
    return false;
  }

  // 逐个记号计算括号深度，深度大于零的位置处于括号内部。
  function depthsOf(list) {
    var depths = [];
    var depth = 0;
    list.forEach(function (token) {
      depths.push(depth);
      if (token.type !== "symbol") return;
      if (BRACKETS[token.text]) depth++;
      else if (CLOSE_BRACKETS.indexOf(token.text) >= 0 && depth > 0) depth--;
    });
    return depths;
  }

  // 网址里的冒号不属于数学片段，吸收过程在此停止。
  function isUrlColon(list, index) {
    var token = list[index];
    if (!token || token.text !== ":") return false;
    var first = list[index + 1];
    var second = list[index + 2];
    return Boolean(first && second && first.text === "/" && second.text === "/");
  }

  function mergeSpans(spans) {
    var sorted = spans.slice().sort(function (left, right) {
      return left.start - right.start;
    });
    var result = [];
    sorted.forEach(function (span) {
      var last = result[result.length - 1];
      if (last && span.start <= last.end) {
        last.end = Math.max(last.end, span.end);
        return;
      }
      result.push({ start: span.start, end: span.end });
    });
    return result;
  }

  // 行内数学片段：以强数学字符为种子，向两侧吸收数学内容，遇到普通英文单词、句末标点与网址停止。
  function spans(text) {
    var source = String(text || "");
    var list = tokenize(source);
    var depths = depthsOf(list);
    var found = [];
    list.forEach(function (token, index) {
      if (!token.math) return;
      var start = index;
      var end = index;
      while (start - 1 >= 0) {
        var previous = list[start - 1];
        if (isUrlColon(list, start - 1)) break;
        if (!isMathyToken(list, start - 1, depths[start - 1])) break;
        start--;
      }
      while (end + 1 < list.length) {
        if (isUrlColon(list, end + 1)) break;
        if (!isMathyToken(list, end + 1, depths[end + 1])) break;
        end++;
      }
      var from = list[start].start;
      var to = list[end].end;
      var slice = source.slice(from, to);
      from += slice.length - slice.replace(/^\s+/, "").length;
      to -= slice.length - slice.replace(/\s+$/, "").length;
      if (to <= from) return;
      found.push({ start: from, end: to });
    });
    return mergeSpans(found);
  }

  function isFormulaText(text, options) {
    var source = String(text || "");
    if (!source.trim()) return false;
    if (source.length > 160) return false;
    var info = analyze(source);
    var equation = EQUATION_NUMBER.test(source);
    if (SENTENCE_END.test(source) && !equation) return false;
    var centered = Boolean(options && options.centered);
    var lines = Number(options && options.lines) || 1;
    if (lines > 3) return false;
    var delimiter = DELIMITER.test(source);
    // 纯数学行需要公式编号或居中位置作为独立成行的依据。
    if (info.strong && !/[A-Za-z]/.test(source)) {
      // 括号是独立公式的充分依据，其余情况需要编号或居中位置。
      return Boolean(equation || centered || delimiter);
    }
    if (ENGLISH_WORD.test(source) && !delimiter && !equation && !centered) {
      return false;
    }
    if (info.strong >= 2 && (delimiter || equation)) return true;
    if (info.density >= 0.12) return true;
    if (info.weak >= 2 && info.digits >= 1 && info.letters / source.length < 0.5) return true;
    return false;
  }

  // 纯数学行：整行只有数学字符，没有普通英文字母。
  function isPureMathRow(text) {
    var source = String(text || "");
    if (!source.trim()) return false;
    var info = analyze(source);
    if (!info.strong) return false;
    return !/[A-Za-z]/.test(source);
  }


  return {
    STRONG_RANGES: STRONG_RANGES,
    codePointAt: codePointAt,
    isStrongCode: isStrongCode,
    isWeakChar: isWeakChar,
    analyze: analyze,
    hasMath: hasMath,
    tokenize: tokenize,
    spans: spans,
    isFormulaText: isFormulaText,
    isPureMathRow: isPureMathRow,
  };
});
