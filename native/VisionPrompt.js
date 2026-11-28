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
  var MARKDOWN_VERSION = "markdown-block-v2";

  // 提示词里写语言名，不写语言代码：模型对「简体中文」的理解比 zh-Hans 稳定。
  function nameOf(value) {
    var module = typeof MNITLanguages !== "undefined" ? MNITLanguages : null;
    return module ? module.label(value) : String(value || "");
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
      "译文使用轻量 Markdown 表达强调：**粗体**、*斜体*、~~删除线~~、`行内代码`。",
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

  function markdownPrompt(settings, items) {
    var source = settings.sourceLang || "auto";
    var target = settings.targetLang || "zh-Hans";
    return [
      "将输入段落准确翻译成 " + nameOf(target) + "。原文语言：" + nameOf(source) +
        "。术语、逻辑关系、否定、数字与引用必须忠实于原文。",
      '只返回严格 JSON：{"blocks":[{"id":"输入标识","markdown":"Markdown 译文"}]}。无法安全表达的区域返回 {"id":"输入标识","skipped":true,"reason":"简短原因"}。',
      "每个输入 id 恰好返回一次。只翻译 items，context 仅供理解上下文。逐句完整翻译输入内容，首句、末句、并列成分和引文都要保留；禁止补写、概括、删减、省略或添加说明。",
      "Markdown 只允许普通段落、换行、粗体、斜体、行内代码、有序列表和无序列表。保持原有段落与列表语义。禁止标题、表格、图片、链接、HTML、代码围栏和 Typst 源码。",
      "数学内容按原字符原样写回：公式与数学符号保持不变，只翻译公式周围的正文，不翻译符号本身，不使用 LaTeX 命令，也不用 $ 包裹。遇到独立图表、代码、算法或无法用允许的 Markdown 准确表达的内容，明确返回 skipped，不尝试重建或强行翻译。",
      "每个术语占位符（例如 @%0%@）必须原样保留且恰好出现一次。原文按段落提供；跨段上下文仅用于消除歧义。",
      JSON.stringify(items || []),
    ].join("\n");
  }

  return { prompt: prompt, markdownPrompt: markdownPrompt, MARKDOWN_VERSION: MARKDOWN_VERSION, SCHEMA: SCHEMA };
});
