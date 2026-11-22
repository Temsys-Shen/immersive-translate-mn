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
  var TYPST_VERSION = "typst-block-v2";

  function prompt(settings, meta) {
    var source = settings.sourceLang || "auto";
    var target = settings.targetLang || "zh";
    var lines = [
      "分析页面排版，把扫描版 PDF 页面翻译成 " + target + "。",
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
      "原文语言：" + source + "。按从上到下的阅读顺序排列。",
    ];
    if (meta && Number(meta.bands) > 1) {
      lines.push("本图是同一页面纵向切分的第 " + Number(meta.band) + " 条，共 " + Number(meta.bands) +
        " 条。bbox 只相对本条图像计算。");
    }
    return lines.join("\n");
  }

  function typstPrompt(settings, items) {
    var source = settings.sourceLang || "auto";
    var target = settings.targetLang || "zh";
    return [
      "把页面中列出的文本块翻译成 " + target + "，并根据附图恢复语义排版。原文语言：" + source + "。",
      '只返回严格 JSON：{"blocks":[{"id":"输入块标识","typst":"Typst 标记内容"}]}。不输出说明或代码围栏。',
      "每个输入 id 恰好返回一次；缺少把握的块不要输出。Typst 字段只允许块内标记内容，不得设置页面、坐标、字体大小或调用外部资源。",
      "支持 Typst 标记语法：标题、段落、列表、粗体、斜体、行内代码、代码块、数学公式与换行。根据附图保留标题层级、粗体、斜体、列表层级和公式形式。",
      "伪代码与程序块保留行号、缩进、变量名、关键字、运算符和公式；只翻译注释及自然语言说明。保留原有每行次序。",
      "代码块使用 Typst 原始文本语法。数学公式使用 $...$。不得翻译程序结构标识符，不得将代码行改写为自然段。",
      "输入块按阅读顺序排列，每块包含 id、识别标签、当前段源文本；算法块另含对应行的缩进数值：",
      JSON.stringify(items || []),
    ].join("\n");
  }

  return { prompt: prompt, typstPrompt: typstPrompt, TYPST_VERSION: TYPST_VERSION, SCHEMA: SCHEMA };
});
