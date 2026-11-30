(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITVisionPrompt = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 视觉识别提示词单独成模块：提示词是版面问题的上游，与版面算法分开维护，
  // 调整措辞时只改这一个文件。
  //
  // 现行版本的四条约定：
  // 1. 保护类块（表格、图表、公式）逐个返回，不与正文合并，也不省略。
  // 2. 列表保持原文形态：编号列表仍是编号列表，项目符号仍是项目符号。
  // 3. level 只表达层级，译文里不写 Markdown 标题。
  // 4. 提示词使用中文，字段名保持英文，避免模型把字段名当成自然语言。

  var SCHEMA = 'Schema: {"page":{"width":<px>,"height":<px>},"blocks":[{"bbox":{"x":0-1,"y":0-1,"width":0-1,"height":0-1},"type":"text|heading|title|caption|list|formula|figure|table","level":0-7,"latex":"...","translation":"..."}]}';
  var MARKDOWN_VERSION = "markdown-block-v3";

  // 提示词里写语言名，不写语言代码：模型对「简体中文」的理解比 zh-Hans 稳定。
  function nameOf(value) {
    var module = typeof MNITLanguages !== "undefined" ? MNITLanguages : null;
    return module ? module.label(value) : String(value || "");
  }
  // 公式语法要求：模型直接给出 Typst 数学语法，排版时不做转换。
  // 错误写法与正确写法成对出现，模型据此校正自己的输出。
  var MATH_RULES = [
    "Typst 公式的语法要求：",
    "- 行内公式和独立公式均使用 $...$ 作为定界符，而不是反斜杠定界符",
    "- 严禁使用 LaTeX 的反斜杠命令（不要写 tau 前面的反斜杠、prec 前面的反斜杠、square 前面的反斜杠），直接写 Typst 原生符号（如 tau, prec, square）。",
    "- 注意多字符下标要加括号，如 sum_(m prec n)。",
    "- 连续多字符需要使用引号包裹，不然会被识别为变量：正确的写法是 \"dom\"(sigma_(m_j)^t)，错误的写法是 P_汽车，正确的写法是 P_\"汽车\"",
    "- Typst 中没有 LaTeX 的反斜杠、圆括号定界符或方括号定界符，不得使用",
    "",
    "【Typst 公式示例】",
    "错误的输出（包含 LaTeX 残留）：",
    "根据 (A) 区间计数界定 \\(S(n)\\) 满足 \\(S(n) \\le (K+4)(V(n)+1)\\)，并且根据 (B)，\"target\"\\(_n\\) 每一轮消耗严格 \\(\\prec\\)-低于 \\(n\\) 的步，或是 \\(\\tau_n\\) 提供的一轮，因此 \\(V(n) \\le 1 + \\sum_{m \\prec n} S(m)\\)。",
    "\\[ B(n) := (K+4)(2 + \\sum_{m \\prec n} B(m)) \\]",
    "",
    "正确的输出（纯正 Typst 语法）：",
    "根据 (A)，区间计数界定 $S(n)$ 满足 $S(n) <= (K+4)(V(n)+1)$，并且根据 (B)，$\"target\"_n$ 的每一轮要么消耗一个严格 $prec$-低于 $n$ 的纤维步，要么是 $tau_n$ 提供的唯一一轮，因此 $V(n) <= 1 + sum_(m prec n) S(m)$。",
    "$ B(n) := (K + 4) (2 + sum_(m prec n) B(m)) $",
  ];
  // 选区提示词：整张选区图片交给模型。首段要求模型先推断学科领域，
  // 再按该领域的术语习惯翻译，译文更贴近原文风格。
  // 译文用三个反引号包裹，前后相邻行用三个连字符分隔，便于取出正文。
  function imagePrompt(settings, title) {
    var source = settings.sourceLang || "auto";
    var target = settings.targetLang || "zh-Hans";
    var name = String(title || "").trim();
    var head = name ? "图片内容取自文档《" + name + "》。" : "";
    return [
      head + "请你作为各学科领域的资深学术翻译专家，先根据内容推断其所属的学科领域，然后基于该学科的专业术语习惯，" +
        "使用 Typst 语法将其从" + nameOf(source) + "翻译到" + nameOf(target) + "，" +
        "翻译文本使用三个反引号包裹，并在该代码块前后相邻行用三个连字符分隔。" +
        "注意如果有公式，公式不要使用 LaTeX 语法，要使用 Typst 语法。",
      "",
    ].concat(MATH_RULES).filter(Boolean).join("\n");
  }
  function prompt(settings, meta) {
    var source = settings.sourceLang || "auto";
    var target = settings.targetLang || "zh-Hans";
    var lines = [
      "分析页面排版，把扫描版 PDF 页面翻译成 " + nameOf(target) + "。",
      "识别页面上的全部文字区域，只返回严格 JSON，不输出说明文字，不添加代码围栏。",
      SCHEMA,
      "不要回显原文：省略 original 字段，只返回译文。",
      "bbox 使用页面归一化坐标，原点位于左上角，每个块贴合该块文字所占的范围。",
      "level 的取值：0 表示正文，1 至 6 表示标题层级，7 表示小字、图注与脚注。",
      "每一个区域都要返回，包括表格、图表与公式：各自单独成块，type 填对应的类型，translation 留空。表格与图表不得并入正文块，也不得省略。",
      "公式的 LaTeX 源码写入 latex 字段。",
      "译文中的行内数学用 $...$ 包裹，公式保持原样，不改写成纯文本，也不替换成形近的 Unicode 字符。",
      "译文使用轻量 Markdown 表达强调：粗体、斜体、删除线与行内代码。",
      "列表保持原文形态：原文是编号列表就用「1. 」「2. 」，原文是项目符号就用「- 」，嵌套项按每级两个空格缩进。",
      "不添加标题、代码围栏、链接与表格，也不给整块译文套上 Markdown 标记。",
      "段落块覆盖该段的全部文字行，包含公式行，不漏掉任何可见文字行。",
      "原文语言：" + nameOf(source) + "。按从上到下的阅读顺序排列。",
    ];
    if (meta && Number(meta.bands) > 1) {
      lines.push("本图是同一页面纵向切分的第 " + Number(meta.band) + " 条，共 " + Number(meta.bands) +
        " 条。bbox 只相对本条图像计算。");
    }
    return lines.join("\n");
  }
  // 文档标题提示文本所属领域，帮助模型选择术语。标题缺失时省略该行。
  function titleLine(title) {
    var value = String(title || "").trim();
    if (!value) return "";
    return "这段文字选自《" + value + "》，翻译时按该文献所属领域选择术语。";
  }

  function markdownPrompt(settings, items) {
    var source = settings.sourceLang || "auto";
    var target = settings.targetLang || "zh-Hans";
    var title = (items && items.title) || "";
    return [
      "将输入段落准确翻译成 " + nameOf(target) + "。原文语言：" + nameOf(source) +
        "。术语、逻辑关系、否定、数字与引用必须忠实于原文。",
      titleLine(title),
      '只返回严格 JSON：{"blocks":[{"id":"输入标识","markdown":"Markdown 译文"}]}。无法安全表达的区域返回 {"id":"输入标识","skipped":true,"reason":"简短原因"}。',
      "每个输入 id 恰好返回一次。只翻译 items，context 仅供理解上下文。逐句完整翻译输入内容，首句、末句、并列成分和引文都要保留；禁止补写、概括、删减、省略或添加说明。",
      "Markdown 只允许普通段落、换行、粗体、斜体、行内代码、有序列表和无序列表。保持原有段落与列表语义。禁止标题、表格、图片、链接、HTML、代码围栏。",
    ].concat(MATH_RULES).concat([
      "遇到独立图表、代码、算法或无法用允许的 Markdown 准确表达的内容，明确返回 skipped，不尝试重建或强行翻译。",
      "每个术语占位符（例如 @%0%@）必须原样保留且恰好出现一次。原文按段落提供；跨段上下文仅用于消除歧义。",
      JSON.stringify(items || {}),
    ]).filter(Boolean).join("\n");
  }


  // 修正提示词：把原图、上一次的译文与编译错误一并交给模型，
  // 要求只输出修正后的完整译文。用于排版失败后的自动修复。
  function repairPrompt(settings, markdown, error) {
    var target = settings.targetLang || "zh-Hans";
    return [
      "上一次输出的 Typst 译文无法编译。请对照图片与错误信息修正，只输出修正后的完整译文。",
      "翻译目标语言：" + nameOf(target) + "。",
      "译文使用三个反引号包裹，并在该代码块前后相邻行用三个连字符分隔。",
      "公式不要使用 LaTeX 语法，要使用 Typst 语法。",
      "",
      "Typst 编译错误：",
      String(error || "").slice(0, 600),
      "",
      "上一次的输出：",
      String(markdown || "").slice(0, 4000),
      "",
    ].concat(MATH_RULES).join("\n");
  }


  // 整页翻译的修正提示词：版面块只有文字，没有原图，
  // 因此把上一次的译文与编译错误一并交给模型，要求返回同样结构的 JSON。
  function markdownRepairPrompt(settings, items) {
    var target = settings.targetLang || "zh-Hans";
    var list = (items && items.items) || [];
    return [
      "上一次的译文无法用 Typst 编译。请对照错误信息逐条修正，保持原意与术语。",
      "翻译目标语言：" + nameOf(target) + "。",
      '只返回严格 JSON：{"blocks":[{"id":"输入标识","markdown":"修正后的译文"}]}。',
      "Markdown 只允许普通段落、换行、粗体、斜体、行内代码、有序列表和无序列表。",
      "",
      "Typst 编译错误：",
      String((items && items.error) || "").slice(0, 600),
      "",
    ].concat(MATH_RULES).concat([JSON.stringify({ items: list })]).join("\n");
  }

  // 取出围栏内的译文：模型按提示词用三个反引号包裹正文，前后可能带分隔行。
  function extractFenced(text) {
    var source = String(text === undefined || text === null ? "" : text).trim();
    var fence = source.match(/```[a-zA-Z]*\s*\n?([\s\S]*?)```/);
    var body = fence ? fence[1] : source;
    return body.split("\n")
      .filter(function (line) { return line.trim() !== "---"; })
      .join("\n").trim();
  }

  return { prompt: prompt, imagePrompt: imagePrompt, markdownPrompt: markdownPrompt,
    extractFenced: extractFenced, repairPrompt: repairPrompt, markdownRepairPrompt: markdownRepairPrompt,
    titleLine: titleLine, MARKDOWN_VERSION: MARKDOWN_VERSION,
    SCHEMA: SCHEMA, MATH_RULES: MATH_RULES };
});
