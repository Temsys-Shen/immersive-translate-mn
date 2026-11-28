(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITLanguages = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 语言代码统一使用 BCP47。各翻译服务对同一语言的写法不同，映射集中在此处。
  var AUTO = "auto";
  var DEFAULT_SOURCE = "en";
  var DEFAULT_TARGET = "zh-Hans";
  var LANGUAGES = [
    { code: "en", label: "英语", bing: "en", google: "en", device: "en" },
    { code: "zh-Hans", label: "简体中文", bing: "zh-Hans", google: "zh-CN", device: "zh-Hans" },
    { code: "zh-Hant", label: "繁体中文", bing: "zh-Hant", google: "zh-TW", device: "zh-Hant" },
    { code: "ja", label: "日语", bing: "ja", google: "ja", device: "ja" },
    { code: "ko", label: "韩语", bing: "ko", google: "ko", device: "ko" },
    { code: "fr", label: "法语", bing: "fr", google: "fr", device: "fr" },
    { code: "de", label: "德语", bing: "de", google: "de", device: "de" },
    { code: "es", label: "西班牙语", bing: "es", google: "es", device: "es" },
    { code: "ru", label: "俄语", bing: "ru", google: "ru", device: "ru" },
    { code: "pt", label: "葡萄牙语", bing: "pt", google: "pt", device: "pt" },
    { code: "it", label: "意大利语", bing: "it", google: "it", device: "it" },
    { code: "ar", label: "阿拉伯语", bing: "ar", google: "ar", device: "ar" },
  ];
  // 旧版本保存的写法：zh、zh-CN、zh-TW 等，读取时归一到规范代码。
  var ALIASES = {
    zh: "zh-Hans", "zh-cn": "zh-Hans", "zh-hans": "zh-Hans", "zh-sg": "zh-Hans", "zh-my": "zh-Hans",
    "zh-tw": "zh-Hant", "zh-hk": "zh-Hant", "zh-hant": "zh-Hant", "zh-mo": "zh-Hant",
    "en-us": "en", "en-gb": "en", "ja-jp": "ja", "ko-kr": "ko",
  };

  function byCode(code) {
    for (var index = 0; index < LANGUAGES.length; index++) {
      if (LANGUAGES[index].code === code) return LANGUAGES[index];
    }
    return null;
  }

  function normalize(value) {
    var text = String(value === undefined || value === null ? "" : value).trim();
    if (!text) return "";
    var lowered = text.toLowerCase();
    if (lowered === AUTO) return AUTO;
    var alias = ALIASES[lowered];
    if (alias) return alias;
    var direct = byCode(text);
    return direct ? direct.code : "";
  }

  // 源语言允许自动识别，目标语言必须是具体语言。
  function source(value, fallback) {
    var code = normalize(value);
    return code || fallback || DEFAULT_SOURCE;
  }

  function target(value, fallback) {
    var code = normalize(value);
    return code && code !== AUTO ? code : (fallback || DEFAULT_TARGET);
  }

  // 取某服务使用的写法：输入可以是旧写法，先归一再查表。
  function codeFor(service, value) {
    var code = normalize(value);
    if (!code || code === AUTO) return "";
    var entry = byCode(code);
    if (!entry) return "";
    return entry[service] || entry.code;
  }

  var HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;
  var LATIN = /[A-Za-z\u00c0-\u024f]/g;
  // 公式里的字母不是自然语言：$...$、\(...\)、\[...\] 与 \命令 先剔除再判断。
  var MATH = /\$\$[\s\S]*?\$\$|\$[^$]*\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\\[A-Za-z]+/g;

  // 汉字在「汉字 + 拉丁字母」中的占比。数字、公式符号与标点不参与分母，
  // 公式密集的段落因此不会被误判成某种字母语言。
  function hanShare(text) {
    var value = String(text || "").replace(MATH, " ");
    var han = value.match(HAN);
    var latin = value.match(LATIN);
    var total = (han ? han.length : 0) + (latin ? latin.length : 0);
    return total ? (han ? han.length : 0) / total : 0;
  }

  // 文本里有没有可供翻译的字母。公式、编号与符号组成的段落没有任何自然语言，
  // 送出去只会让系统的语种识别瞎猜。
  function hasLetters(text) {
    var value = String(text || "").replace(MATH, " ");
    return Boolean(value.match(HAN) || value.match(LATIN));
  }

  // 字母占全部非空白字符的比例。
  // 行内公式没有 $ 包裹时，符号会混在正文里：例如「γ^{u+1} ≈ (Ψt ∘ Φt)」里只有三个字母，
  // 其余是希腊字母与运算符。这类片段送交系统后会被猜成别的语种。
  function proseShare(text) {
    var value = String(text || "").replace(MATH, " ").replace(/\s+/g, "");
    if (!value.length) return 0;
    var han = value.match(HAN);
    var latin = value.match(LATIN);
    return ((han ? han.length : 0) + (latin ? latin.length : 0)) / value.length;
  }

  // 是否需要送去翻译。
  // 1. 源语言与目标语言相同，原文本身就是译文。
  // 2. 没有任何字母的段落没有可译内容。
  // 3. 目标为简体中文而原文含有汉字：系统的语种识别在公式密集的段落上会失准，
  //    曾把中文判成土耳其语并弹出土耳其语语言包下载提示，这类文本直接沿用原文。
  //    阈值取 0.2 而不是 0.5：中文段落夹大量行内公式时汉字占比会很低，
  //    只要出现成规模的汉字，这段文字就是中文。
  function needsTranslation(text, sourceLang, targetLang) {
    var source = normalize(sourceLang);
    var target = normalize(targetLang);
    if (source && target && source === target) return false;
    if (!hasLetters(text)) return false;
    // 符号多于文字：这一段基本是公式，交给系统的只会是一次瞎猜。
    // 阈值取 0.5，实测系统的语种识别在这些片段上会给出希腊语、德语、土耳其语等答案。
    if (proseShare(text) < 0.5) return false;
    if (target === "zh-Hans" && hanShare(text) >= 0.2) return false;
    return true;
  }

  function list() {
    return LANGUAGES.map(function (entry) { return { code: entry.code, label: entry.label }; });
  }

  function label(value) {
    var entry = byCode(normalize(value));
    if (entry) return entry.label;
    return normalize(value) === AUTO ? "自动" : String(value || "");
  }

  // Typst 的 lang 只认主语言标签，区域变体交给字体回退处理。
  function typstLang(value) {
    return String(target(value)).split("-")[0].toLowerCase();
  }

  return {
    LANGUAGES: LANGUAGES,
    AUTO: AUTO,
    DEFAULT_SOURCE: DEFAULT_SOURCE,
    DEFAULT_TARGET: DEFAULT_TARGET,
    normalize: normalize,
    source: source,
    target: target,
    codeFor: codeFor,
    label: label,
    typstLang: typstLang,
    hanShare: hanShare,
    hasLetters: hasLetters,
    proseShare: proseShare,
    needsTranslation: needsTranslation,
    list: list,
  };
});
