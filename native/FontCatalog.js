(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITFontCatalog = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 语言与字体的对应关系集中在此处：下载器与渲染栈都从这里取值。
  //
  // 随包字体覆盖拉丁、希腊、西里尔与常用简体汉字。韩文、日文专用字形与阿拉伯文
  // 缺字形，译文因此出现方框。缺字形的语言各自配一款字体，首次使用时下载。
  // 下载源在境内与境外都可用：fonts.gstatic.cn 是 Google 官方中国镜像，
  // jsDelivr 主域、Fastly 边缘与 unpkg 在境内外都能解析，后者作为长期稳定后备。
  var BASE_STACK = ["Noto Serif CJK SC", "Libertinus Serif", "STIX Two Math"];
  // 文件名的选择沿用已有缓存：简体补字字体已经在用户机器上，改名会重新下载十五兆。
  var FONTS = [
    {
      id: "zh",
      label: "中文",
      family: "Noto Serif SC",
      file: "NotoSerifSC-Regular.ttf",
      languages: ["zh-Hans", "zh-Hant"],
      minBytes: 8 * 1024 * 1024,
      // 补字字体不进字体栈，只补缺：常用汉字继续使用随包字体排版，字形与版面不变。
      promote: false,
      sources: [
        "https://fonts.gstatic.cn/s/notoserifsc/v36/H4cyBXePl9DZ0Xe7gG9cyOj7uK2-n-D2rd4FY7SCqyWv847hdQ2B.ttf",
        "https://cdn.jsdelivr.net/npm/@expo-google-fonts/noto-serif-sc@0.4.4/400Regular/NotoSerifSC_400Regular.ttf",
        "https://fastly.jsdelivr.net/npm/@expo-google-fonts/noto-serif-sc@0.4.4/400Regular/NotoSerifSC_400Regular.ttf",
        "https://unpkg.com/@expo-google-fonts/noto-serif-sc@0.4.4/400Regular/NotoSerifSC_400Regular.ttf",
      ],
    },
    {
      id: "ja",
      label: "日语",
      family: "Noto Serif JP",
      file: "NotoSerifJP-Regular.ttf",
      languages: ["ja"],
      minBytes: 4 * 1024 * 1024,
      // 日文汉字要用日文字形，字体栈里排在随包字体之前。
      promote: true,
      sources: [
        "https://fonts.gstatic.cn/s/notoserifjp/v34/xn71YHs72GKoTvER4Gn3b5eMRtWGkp6o7MjQ2bwxOubA.ttf",
        "https://cdn.jsdelivr.net/npm/@expo-google-fonts/noto-serif-jp@0.4.4/400Regular/NotoSerifJP_400Regular.ttf",
        "https://fastly.jsdelivr.net/npm/@expo-google-fonts/noto-serif-jp@0.4.4/400Regular/NotoSerifJP_400Regular.ttf",
        "https://unpkg.com/@expo-google-fonts/noto-serif-jp@0.4.4/400Regular/NotoSerifJP_400Regular.ttf",
      ],
    },
    {
      id: "ko",
      label: "韩语",
      family: "Noto Serif KR",
      file: "NotoSerifKR-Regular.ttf",
      languages: ["ko"],
      minBytes: 8 * 1024 * 1024,
      promote: true,
      sources: [
        "https://fonts.gstatic.cn/s/notoserifkr/v32/3JnoSDn90Gmq2mr3blnHaTZXbOtLJDvui3JOncjmeM52.ttf",
        "https://cdn.jsdelivr.net/npm/@expo-google-fonts/noto-serif-kr@0.4.4/400Regular/NotoSerifKR_400Regular.ttf",
        "https://fastly.jsdelivr.net/npm/@expo-google-fonts/noto-serif-kr@0.4.4/400Regular/NotoSerifKR_400Regular.ttf",
        "https://unpkg.com/@expo-google-fonts/noto-serif-kr@0.4.4/400Regular/NotoSerifKR_400Regular.ttf",
      ],
    },
    {
      id: "ar",
      label: "阿拉伯语",
      family: "Noto Naskh Arabic",
      file: "NotoNaskhArabic-Regular.ttf",
      languages: ["ar"],
      minBytes: 100 * 1024,
      promote: true,
      // 阿拉伯文是从右往左的书写系统，渲染时需要方向。
      rtl: true,
      sources: [
        "https://fonts.gstatic.cn/s/notonaskharabic/v44/RrQ5bpV-9Dd1b1OAGA6M9PkyDuVBePeKNaxcsss0Y7bwvc5krA.ttf",
        "https://cdn.jsdelivr.net/npm/@expo-google-fonts/noto-naskh-arabic@0.4.4/400Regular/NotoNaskhArabic_400Regular.ttf",
        "https://fastly.jsdelivr.net/npm/@expo-google-fonts/noto-naskh-arabic@0.4.4/400Regular/NotoNaskhArabic_400Regular.ttf",
        "https://unpkg.com/@expo-google-fonts/noto-naskh-arabic@0.4.4/400Regular/NotoNaskhArabic_400Regular.ttf",
      ],
    },
  ];

  function byId(id) {
    var key = String(id || "");
    for (var index = 0; index < FONTS.length; index++) {
      if (FONTS[index].id === key) return FONTS[index];
    }
    return null;
  }

  function entryForLanguage(code) {
    var value = String(code || "").trim();
    if (!value) return null;
    for (var index = 0; index < FONTS.length; index++) {
      if (FONTS[index].languages.indexOf(value) >= 0) return FONTS[index];
    }
    return null;
  }

  // 一组语言需要的字体，去重并按表中的顺序排列。
  function forLanguages(codes) {
    var seen = {};
    var out = [];
    (codes || []).forEach(function (code) {
      var entry = entryForLanguage(code);
      if (!entry || seen[entry.id]) return;
      seen[entry.id] = true;
      out.push(entry);
    });
    return out;
  }

  // 字体栈：语言专用字体排在随包字体之前，未装载时回落基础栈。
  function stackFor(code, loadedIds) {
    var families = BASE_STACK.slice();
    var entry = entryForLanguage(code);
    if (entry && entry.promote && (loadedIds || []).indexOf(entry.id) >= 0) {
      families.unshift(entry.family);
    }
    return "(" + families.map(function (name) { return '"' + name + '"'; }).join(", ") + ")";
  }

  function directionFor(code) {
    var entry = entryForLanguage(code);
    return entry && entry.rtl ? "rtl" : "";
  }

  function labelOf(code) {
    var entry = entryForLanguage(code);
    return entry ? entry.label : "";
  }

  return {
    BASE_STACK: BASE_STACK,
    FONTS: FONTS,
    byId: byId,
    entryForLanguage: entryForLanguage,
    forLanguages: forLanguages,
    stackFor: stackFor,
    directionFor: directionFor,
    labelOf: labelOf,
  };
});
