# 沉浸式翻译开源资产与技术清单

**调研日期**：2026-11-11

**适用工程**：MarginNote 5 沉浸式翻译插件

**清单说明**：本轮先列开源资产、产品功能对应关系与可借鉴技术，协议问题统一放在最后处理。清单不按许可证筛选，也不在本轮判断某项技术能否直接复用。

**结论摘要**：沉浸式翻译的商业产品没有开源。可借鉴的公开材料集中在 2023 年归档的旧版浏览器扩展、官方提示词与术语库仓库、以及 BabelDOC 文档翻译库。旧版扩展包含完整浏览器扩展源码，提示词与术语库仓库包含结构化的 AI 专家与术语数据，BabelDOC 包含保留排版的文档翻译实现。本轮已经落地术语保护、批处理拆批、缓存键升级与版面区域分类，正在等待真实文档样本验证阈值。

## 产品与仓库边界

沉浸式翻译官网介绍的产品覆盖网页、PDF 文档、电子书、视频字幕、图片与漫画，内置多种翻译引擎，采用免费额度与 Pro 订阅并行的商业模式。官网文档区分普通 PDF 翻译与 BabelDOC 保留排版翻译。普通 PDF 翻译适合快速阅读，BabelDOC 保留排版翻译强调公式、图表与版式保留。

官方主仓库 `immersive-translate/immersive-translate` 只存放 Release 安装包、说明文件与问题反馈。该仓库的说明文件明确写出，沉浸式翻译并非开源软件，仓库不包含源代码。GitHub 接口返回的许可证字段为空，仓库内容以安装包与说明文件为主。源码参考转向旧版仓库。

旧版仓库 `immersive-translate/old-immersive-translate` 于 2023 年 1 月 17 日归档，采用 MPL-2.0，包含完整浏览器扩展源码。源码目录覆盖后台服务、内容脚本与公共库，其中 `src/contentScript/pageTranslator.js`、`src/background/translationService.js`、`src/background/translationCache.js` 与当前工程的问题域最接近。

官方提示词仓库 `immersive-translate/prompts` 收录按学科与场景组织的 AI 专家配置，文件采用 YAML 格式。官方术语库仓库 `immersive-translate/terms` 收录术语元数据与逗号分隔值文件。上述仓库都没有附许可证，协议状态待确认，先列入清单。

`immersive-translate/zotero-immersivetranslate` 是 Zotero 的 BabelDOC 集成插件，采用 AGPL-3.0。`funstory-ai/BabelDOC` 是保留排版的文档翻译库，采用 AGPL-3.0，依赖 Python、PyMuPDF 与 ONNX 版面模型。`PDFMathTranslate/PDFMathTranslate` 是同一方向的论文翻译工具，采用 AGPL-3.0。上述项目可以作为版面分析参考，运行环境与集成方式另行评估。

## 开源资产清单

### 官方组织仓库

| 仓库 | 内容 | 协议状态 | 清单用途 |
| --- | --- | --- | --- |
| `immersive-translate/immersive-translate` | Release 安装包、说明文件与问题反馈 | 未附许可证 | 产品功能、发布方式与安装流程参考 |
| `immersive-translate/old-immersive-translate` | 2023 年归档的旧版浏览器扩展源码 | MPL-2.0 | 分段、占位符、批处理、缓存与页面注入参考 |
| `immersive-translate/prompts` | AI 专家提示词集合 | 未附许可证 | 提示词结构、变量与学科分类参考 |
| `immersive-translate/terms` | 术语元数据与术语表 | 未附许可证 | 术语表字段、语言变体与索引结构参考 |
| `immersive-translate/zotero-immersivetranslate` | Zotero 的 BabelDOC 集成插件 | AGPL-3.0 | 桌面端集成、任务状态与文件处理参考 |
| `immersive-translate/ImmersiveL` | 语言模型与模型托管框架 | Apache-2.0 | 后续模型接入与语言资源管理参考 |
| `immersive-translate/config` | 分发规则配置 | 未附许可证 | 分发规则与版本策略参考 |
| `immersive-translate/i18ns` | 国际化资源 | 未附许可证 | 多语言文案组织参考 |
| `immersive-translate/app` | 应用资源 | 未附许可证 | 应用端结构参考，内容待确认 |
| `immersive-translate/js` | 脚本资源 | 未附许可证 | 前端脚本组织参考，内容待确认 |

官方组织还有 Firefox 与 PDFMathTranslate 的镜像仓库，此类仓库不列入原始资产清单。

### 生态开源项目

| 项目 | 内容 | 协议状态 | 清单用途 |
| --- | --- | --- | --- |
| `funstory-ai/BabelDOC` | 保留排版的文档翻译库 | AGPL-3.0 | PDF 版面中间表示、区域分类、公式与表格保护参考 |
| `PDFMathTranslate/PDFMathTranslate` | 论文翻译工具 | AGPL-3.0 | PDF 翻译流程、双语输出与服务接入参考 |
| `opendatalab/DocLayout-YOLO` | 文档版面分析模型 | AGPL-3.0 | 版面区域分类模型与训练数据参考 |
| `mengxi-ream/read-frog` | 开源 AI 语言学习与闪词卡工具 | GPL-3.0 | 沉浸式翻译替代实现、交互与学习功能参考 |
| `Cookee24/PairTranslate` | 开源沉浸式翻译扩展 | GPL-3.0 | 选段、查词与选词翻译交互参考 |
| `lete114/chrome-translate` | 基于 Chrome 翻译接口的双语扩展 | MIT | 浏览器原生翻译接口与双语渲染参考 |
| `LOVAHE/Immersive-Translation` | 模块化浏览器翻译扩展 | AGPL-3.0 | 模块拆分与隐私设计参考 |
| `OpenImmersive/OpenImmersive-Translator` | 双语网页翻译扩展 | AGPL-3.0 | 双语对照布局与服务商接入参考 |

### 产品功能与开源对应

| 产品功能 | 可参考资产 | 清单说明 |
| --- | --- | --- |
| 网页双语翻译 | 旧版扩展、`read-frog`、`PairTranslate`、`chrome-translate` | 页面注入、段落切分、双语排版与浏览器原生翻译接口 |
| 输入框、划词与悬停翻译 | 旧版扩展、`PairTranslate` | 事件处理、就地交互与轻量翻译入口 |
| 普通 PDF 翻译 | 旧版扩展的文档入口、`BabelDOC`、`PDFMathTranslate` | 文档读取、页面遍历、翻译队列与结果回写 |
| PDF 保留排版翻译 | `BabelDOC`、`PDFMathTranslate`、Zotero 集成插件 | 版面中间表示、公式与表格保护、双语文档输出 |
| 电子书、字幕、图片与漫画翻译 | 官方主仓库 | 官方产品功能范围参考，公开源码覆盖有限 |
| AI 专家 | 官方提示词仓库 | 提示词结构、变量、学科分类与多段翻译约定 |
| 术语库 | 官方术语库仓库 | 术语元数据、语言变体与逗号分隔值字段 |
| Zotero 翻译 | Zotero 集成插件 | 桌面端任务编排、文档处理与翻译服务接入 |
| 多翻译引擎 | 旧版扩展、`PDFMathTranslate` | 服务适配、回退顺序、批量请求与缓存 |
| 多语言界面 | 官方国际化仓库 | 文案组织、语言代码与本地化资源结构 |

## 当前实现基线

| 模块 | 当前行为 | 主要局限 |
| --- | --- | --- |
| `native/ProviderRegistry.js` | 保存服务定义、服务能力、批量上限与自动回退路由 | 面板的服务选项仍由前端静态维护，新增服务需要同步前端类型 |
| `native/Providers.js` | Bing 支持批量请求，Google 逐段请求，`auto` 先尝试 Bing，失败后切换 Google | 服务端错误分类依赖响应内容，限流策略仍需真机验证 |
| `native/TranslationService.js` | 每批最多 20 段或 4000 字符，串行队列，缓存最多 3000 条，写入延迟 2 秒；缓存版本 2 使用文档标识、术语指纹与内容键 | 缓存容量与跨页命中率需要真实文档统计；哈希碰撞概率仍未量化 |
| `native/Glossary.js` 与 `native/AcademicGlossary.js` | 内置少量学术术语，文档术语覆盖同源内置条目，支持占位符保护、还原与指纹计算 | 术语命中率与占位符存活率需要 Bing、Google 真机验证 |
| `native/PageRequests.js` | 当前页失败后每 15 秒重试，翻页时预取下一页 | 页面层仍按整页重试，批级拆批与进行中请求复用由 `TranslationBatches.js` 负责 |
| `native/TextBlocks.js` | 字符聚成行，按栏切分，再按行距与缩进聚成段，使用 FNV-1a 32 位哈希 | 哈希碰撞概率没有额外校验，段落边界依赖启发式规则 |
| `native/TextFilters.js` | 过滤页码、页眉页脚、短列表、表格区域与窄栏，并为段落标记 `body`、`heading`、`caption`、`table`、`formula`、`reference` 或 `noise` 区域 | 区域判定属于启发式规则，需要真实论文样本回归 |
| `native/Layout.js` | 在最小字号与初始字号之间二分查找可用字号 | 只处理字号，不处理译文长度与段落拆分 |
| `native/Renderer.js` | 为每个段落复用底色视图与标签视图，译文覆盖原文 | 译文放不下时按最小字号裁剪，原文不可见 |

本轮没有改动面板布局与设置项。术语表沿用文件配置，内置术语随插件发布，文档术语表可以覆盖内置条目，也可以关闭单条内置条目。

## 技术借鉴清单

### 页面注入与动态内容

旧版扩展在 `src/contentScript/pageTranslator.js` 中维护待翻译片段列表。页面加载完成后，该模块遍历正文节点，把行内标签之间的文本合成片段，再交给后台翻译。`MutationObserver` 监听新增与删除节点，定时器每 2 秒处理一次新增内容；页面隐藏时停止监听，页面恢复可见后重新启用。该模块还维护跳过标签、可编辑区域与 `notranslate` 标记，避免翻译输入框与交互控件。

当前插件运行在 PDF 页面视图上，页面内容由 PDF 文本层提供，翻页与缩放由宿主控制，不需要监听网页节点变化。页面注入与动态内容处理适合后续的电子书、网页摘录或嵌入浏览场景，暂不进入 PDF 覆盖翻译的首版范围。

### 术语保护

旧版扩展在 `src/contentScript/pageTranslator.js` 中实现自定义词典保护。发送请求前，该模块按术语长度降序匹配词典条目，生成 `@%` 与 `#$` 包裹的序号标记，覆盖命中内容。收到译文后，`handleCustomWords` 按标记还原术语。旧版还处理了翻译引擎重排标记、标记被拆开、标记丢失等情况，并在还原失败时退回单段翻译。

当前工程已经提供 `native/Glossary.js`，由该模块负责术语加载、保护、还原与指纹计算。`native/AcademicGlossary.js` 内置少量通用学术术语，覆盖机器学习、自然语言处理、文档分析等常见概念。内置术语由本项目独立整理，没有复制官方术语库内容。内置术语随插件发布，用户不需要手工录入这些条目。

文档术语表可以扩展内置条目，也可以覆盖同源条目。文档条目与内置条目按 `source` 不区分大小写比较，文档条目优先；文档条目设置 `enabled: false` 时，同源内置条目会被移除。占位符沿用旧版的思路，准备多组候选标记，选择原文与术语表都没有出现的一组。候选标记按优先级排列：`@%` 与 `#$`、`@ @` 与 `# #`、Unicode 私用区字符。原文已经包含全部候选标记时，该段放弃术语保护并记录一次跳过原因，避免生成无法还原的文本。`wholeWord` 只对以空格分隔单词的语言生效，中文术语建议关闭该字段。

```js
var TOKEN_SETS = [
  { open: "@%", close: "#$" },
  { open: "@ @", close: "# #" },
  { open: "\uE000", close: "\uE001" },
];

function chooseTokenSet(text, glossary) {
  var source = text + glossary.map(function (entry) {
    return entry.source;
  }).join("");
  for (var index = 0; index < TOKEN_SETS.length; index++) {
    var set = TOKEN_SETS[index];
    if (source.indexOf(set.open) < 0 && source.indexOf(set.close) < 0) {
      return set;
    }
  }
  return null;
}

function protectTerms(text, glossary) {
  var entries = glossary.slice().sort(function (left, right) {
    return right.source.length - left.source.length;
  });
  var set = chooseTokenSet(text, entries);
  if (!set) return { text: text, tokens: [], skipped: true };
  var spans = [];
  entries.forEach(function (entry) {
    var flags = entry.caseSensitive ? "g" : "gi";
    var pattern = new RegExp(escapeRegExp(entry.source), flags);
    var match;
    while ((match = pattern.exec(text))) {
      var start = match.index;
      var end = start + match[0].length;
      if (entry.wholeWord && !hasWordBoundary(text, start, end)) continue;
      if (overlaps(spans, start, end)) continue;
      spans.push({
        start: start,
        end: end,
        entry: entry,
        matched: match[0],
      });
    }
  });
  spans.sort(function (left, right) {
    return left.start - right.start;
  });
  var tokens = [];
  var output = "";
  var cursor = 0;
  spans.forEach(function (span) {
    output += text.slice(cursor, span.start);
    var token = set.open + tokens.length + set.close;
    tokens.push({
      token: token,
      target: span.entry.target,
      source: span.matched,
    });
    output += token;
    cursor = span.end;
  });
  output += text.slice(cursor);
  return { text: output, tokens: tokens, skipped: false };
}
```

还原阶段逐项检查标记是否完整出现。任意标记缺失时，该段标记为还原失败，改用空术语表重新发送该段，不保留半成品译文。还原失败次数可以写入状态对象，供后续诊断使用，不进入面板。

```js
function restoreTerms(translated, tokens) {
  var output = translated;
  for (var index = 0; index < tokens.length; index++) {
    var token = tokens[index];
    if (output.indexOf(token.token) < 0) {
      return { ok: false, text: translated };
    }
    output = output.split(token.token).join(token.target);
  }
  return { ok: true, text: output };
}
```

### AI 专家与提示词

官方提示词仓库把翻译策略组织成 AI 专家配置。每个配置文件包含 `id`、`version`、`name`、`description`、`details`、`i18n`、`env` 与提示词字段。提示词变量覆盖原文、源语言、目标语言、原文类型、页面标题、页面摘要与相关术语。配置还区分单段提示词、多段提示词与字幕提示词，并用 YAML 示例约束模型输出结构。

官方文档列出的变量包括 `text`、`from`、`to`、`content_type`、`title_prompt`、`summary_prompt` 与 `terms_prompt`。多段请求可以携带段落编号，返回结果按编号对齐。论文方向的 AI 专家把忠实译文与通俗解读分开输出，并在提示词中约束解释范围。

当前工程的免费接口只接受纯文本，不支持系统提示词与多段结构化输出。后续接入大语言模型时，provider 的 `capabilities.context` 设为 `true`，请求选项增加标题、摘要与术语字段；提示词放在 provider 适配层，不进入页面渲染层。官方提示词原文不进入清单，只借鉴字段与变量设计。

### 请求合并与失败拆批

旧版扩展在 `src/background/translationService.js` 中使用 `translationsInProgress` 记录相同请求。请求键由源语言、目标语言与请求文本组成。相同请求已经存在时，调用方复用同一个进度对象。单次请求超过 800 字符时，旧版拆成新请求。该实现解决重复翻译与重复网络请求，代价是请求粒度过小。

当前工程在单次 `translateBlocks` 调用内按内容键去重，`native/TranslationBatches.js` 负责进行中请求复用、按服务能力切批与格式错误后的递归二分拆批。传输错误、HTTP 429 与网络错误不拆批，避免限流期间放大请求量。页面层仍然按整页重试，批级成功项会写入缓存。

```js
var inflight = {};

function requestKey(providerId, texts, options) {
  return [
    providerId,
    options.sourceLang,
    options.targetLang,
    options.glossaryHash,
    JSON.stringify(texts),
  ].join("\u0002");
}

function translateWithReuse(items, provider, options) {
  var texts = items.map(function (item) { return item.text; });
  var key = requestKey(provider.id, texts, options);
  if (inflight[key]) return inflight[key];
  var job = translateBatch(items, provider, options).then(function (result) {
    delete inflight[key];
    return result;
  }, function (error) {
    delete inflight[key];
    throw error;
  });
  inflight[key] = job;
  return job;
}

function translateBatch(items, provider, options) {
  return provider.translate(items.map(function (item) {
    return item.text;
  }), options).catch(function (error) {
    if (items.length === 1) {
      return { values: [], failures: [{ id: items[0].id, error: error }] };
    }
    var middle = Math.ceil(items.length / 2);
    return translateBatch(items.slice(0, middle), provider, options)
      .then(function (left) {
        return translateBatch(items.slice(middle), provider, options)
          .then(function (right) {
            return {
              values: left.values.concat(right.values),
              failures: left.failures.concat(right.failures),
            };
          });
      });
  });
}
```

`translateBatch` 返回逐项结果。`TranslationService.translateBlocks` 只写入成功结果，失败项交给页面层 15 秒重试。二分拆批的请求数量在最坏情况下接近单批请求数量的两倍，免费接口的串行队列可以限制总并发。服务能力中的 `maxBatch` 与 `maxChars` 由 provider 定义，Google 的 `maxBatch` 设为 1，Bing 保持 20。

错误处理需要区分类型。HTTP 429、网络超时与服务端 5xx 不做二分拆批，保留整批退避与页面级重试；响应格式异常、结果数量不一致与单段空结果才进入二分拆批。此区分避免限流期间拆批放大请求量。

### 缓存键设计

旧版扩展在 `src/background/translationCache.js` 中使用 SHA-1 内容哈希作为缓存键。旧版插件使用文档标识、页码与文本哈希组成缓存键，同一段落在不同页面出现时必须重新请求。PDF 文档的页眉、图注、参考文献与重复段落经常跨页出现，旧键设计浪费请求与缓存容量。

当前工程已经把缓存版本升到 2，缓存键改为文档标识、术语指纹与内容键。页码只写入 `pages` 映射，用于统计与清理，不参与命中判断。内容键沿用 FNV-1a 32 位哈希，并附加文本长度与首尾摘要，降低碰撞概率。后续确认 JavaScriptCore 提供 `crypto.subtle` 后，可以替换为 SHA-1。

```js
function normalizeText(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function contentKey(text) {
  var value = normalizeText(text);
  return [
    MNITTextBlocks.hash(value),
    value.length,
    MNITTextBlocks.hash(value.slice(0, 32)),
    MNITTextBlocks.hash(value.slice(-32)),
  ].join("-");
}

function cacheKey(docMd5, glossaryHash, text) {
  return [docMd5, glossaryHash, contentKey(text)].join("|");
}

function legacyCacheKey(docMd5, pageNo, text) {
  return [docMd5, pageNo, MNITTextBlocks.hash(text)].join("|");
}
```

读取顺序为：先查版本 2 的键，再查版本 1 的键。术语表包含用户条目时跳过版本 1 的键；没有用户条目时，原文命中内置术语的段落也跳过版本 1 的键，避免旧译文绕过内置术语保护。写入只写版本 2 的键。清除缓存写回空记录，版本字段写为 2，防止下一次启动重新读取插件包内的旧缓存。

```json
{
  "version": 2,
  "entries": {
    "<docMd5>|<glossaryHash>|<contentKey>": "译文"
  },
  "pages": {
    "<docMd5>|<pageNo>": true
  }
}
```

术语指纹由内置术语与文档术语合并后的条目计算，条目按 `source`、`target`、`caseSensitive` 与 `wholeWord` 排序。内置术语与文档术语都为空时，指纹固定为空字符串。术语表变化后，旧缓存自动失效，不会返回与当前术语表冲突的译文。

### 文档翻译流水线

BabelDOC 的处理流程可以概括为解析、版面分析、文档中间表示、翻译、排版与合并。解析阶段读取 PDF 页面、字体、字符与图形对象；版面分析阶段使用 ONNX 模型标记正文、标题、表格、图片与公式区域；文档中间表示阶段把页面内容整理成可操作的对象树；翻译阶段按区域写入译文；排版阶段处理字体、字号、行距与溢出；合并阶段生成双语或单语文档。

`PDFMathTranslate` 采用相近的流程，重点处理学术论文的公式、图表与双栏版面。`zotero-immersivetranslate` 把该流程包装成桌面端任务，提供文件选择、进度、错误提示与结果保存。

当前工程采用页面覆盖层，不修改 PDF 文件本身。覆盖层的优势是无需重写 PDF、翻页后立即生效；局限是无法重新排版，译文放不下时只能缩小字号或裁剪。后续如果要实现 PDF Pro 方向，可以复用文档翻译流水线的阶段划分，把覆盖层作为轻量模式，把 PDF 重写作为完整模式。该方向需要独立的排版引擎与字体处理，暂不进入首版范围。

### 版面区域过滤

BabelDOC 使用文档中间表示与版面检测模型划分正文、标题、表格、图片、公式与图注等区域。当前工程只能读取 PDF 文本层的字符与矩形，无法直接获得图像区域与公式图像，因此只能使用文本密度、行高、列重叠、符号比例与对齐关系做启发式分类。

当前工程已经在 `classifyBlock` 中收拢现有过滤规则，为每个段落返回区域类型。区域类型包括 `body`、`heading`、`caption`、`table`、`formula`、`reference` 与 `noise`。首版策略保持保守：正文与标题进入翻译，图注、表格、公式、参考文献与噪声跳过，原文保持可见。`stats` 由页面内的段落聚类计算，提供列中心数量与簇大小。

```js
function classifyBlock(block, media, stats) {
  if (startsMetadata(block.text)) return "noise";
  if (startsCaption(block.text)) return "caption";
  if (isFormulaLike(block)) return "formula";
  if (isReferenceLike(block, stats)) return "reference";
  if (startsSectionHeading(block.text)) return "heading";
  if (isTableMember(block, media, stats)) return "table";
  return "body";
}

function isFormulaLike(block) {
  var text = block.text;
  var math = (text.match(/[=+\-×÷∑∫√≤≥≈∞±]/g) || []).length;
  var digits = (text.match(/[0-9]/g) || []).length;
  var letters = (text.match(/[A-Za-z]/g) || []).length;
  return text.length <= 120 &&
    math >= 2 &&
    math / text.length >= 0.04 &&
    digits >= 1 &&
    letters / text.length < 0.5;
}

function isTableMember(block, media, stats) {
  return block.lines <= 3 &&
    block.text.length <= 80 &&
    block.rect.width < media.width * 0.45 &&
    stats.columnCenters >= 2 &&
    stats.clusterSize >= 6;
}
```

公式、表格与图注的阈值属于初始值。当前测试已经覆盖双列短行表格、公式行、图注、参考文献标题与普通正文，仍需要准备双栏正文、跨栏标题、复杂表格与扫描页面样本，记录误判与漏判，再调整阈值。分类结果只影响翻译范围，不改变覆盖层的绘制方式。分类原因可以写入开发期状态对象，面板不展示。

## 扩展接口约定

### 服务注册表

当前工程已经使用 `native/ProviderRegistry.js` 管理服务。每个服务定义包含 `id`、`label`、`capabilities`、`limits` 与 `translate`。`capabilities` 描述批量、原生术语提示与上下文支持；`limits` 描述单批段数与字符上限。`auto` 作为路由，按顺序尝试注册的服务。`native/Providers.js` 注册 Bing、Google 与自动路由，设置项通过注册表校验服务标识。

```js
var PROVIDERS = {};
var ROUTES = {};

function registerProvider(definition) {
  if (!definition || !definition.id || typeof definition.translate !== "function") {
    throw new Error("provider 定义不完整");
  }
  PROVIDERS[definition.id] = {
    id: definition.id,
    label: definition.label || definition.id,
    capabilities: {
      batch: Boolean(definition.capabilities && definition.capabilities.batch),
      nativeGlossary: Boolean(definition.capabilities && definition.capabilities.nativeGlossary),
      context: Boolean(definition.capabilities && definition.capabilities.context),
    },
    limits: {
      maxBatch: Math.max(1, Number(definition.limits && definition.limits.maxBatch) || 1),
      maxChars: Math.max(1, Number(definition.limits && definition.limits.maxChars) || 4000),
    },
    translate: definition.translate,
  };
  return PROVIDERS[definition.id];
}

function registerRoute(id, providerIds) {
  ROUTES[id] = providerIds.slice();
}

function resolveProviders(id) {
  if (ROUTES[id]) {
    return ROUTES[id].map(function (item) {
      return PROVIDERS[item];
    }).filter(Boolean);
  }
  return PROVIDERS[id] ? [PROVIDERS[id]] : [];
}
```

现有服务按以下方式注册。Google 的批量上限设为 1，保持逐段请求与 120 毫秒间隔。Bing 的批量上限设为 20，字符上限设为 4000。`auto` 路由为 `["bing", "google"]`，与当前回退顺序一致。自动路由的切换条件是当前服务返回的失败项覆盖整批输入，或请求直接抛错；部分成功时保留成功项，不切换服务。`capabilities.nativeGlossary` 只描述服务端是否接受术语提示，客户端术语保护对所有服务生效。

```js
registerProvider({
  id: "bing",
  label: "Bing",
  capabilities: { batch: true, nativeGlossary: false, context: false },
  limits: { maxBatch: 20, maxChars: 4000 },
  translate: bingTranslate,
});

registerProvider({
  id: "google",
  label: "Google",
  capabilities: { batch: false, nativeGlossary: false, context: false },
  limits: { maxBatch: 1, maxChars: 4000 },
  translate: googleTranslate,
});

registerRoute("auto", ["bing", "google"]);
```

设置项的 `provider` 字段继续使用字符串。`Settings.normalize` 通过注册表与路由表校验，未知标识回退到 `auto`，不再写死服务列表。本轮没有增加设置项。未来大语言模型服务注册新的 `id`，`capabilities.context` 设为 `true`，原生调用方无需修改。当前面板的 `Provider` 联合类型与选项数组仍在前端维护，新增服务时前端类型与选项列表需要同步；后续可以把服务清单放进共享文件，再由两侧读取。

### 术语表文件

内置术语位于 `native/AcademicGlossary.js`，随插件发布，不需要用户维护。文档术语表文件放在 `documentPath/.plugin/top.museday.imtrans/glossary.json`，与翻译缓存同级。文件缺失时只使用内置术语，不影响翻译。文件格式采用 JSON，字段包含 `source`、`target`、`caseSensitive`、`wholeWord` 与 `enabled`。加载时过滤空条目，按 `source` 长度降序排序，文档条目覆盖同源内置条目。

```json
{
  "version": 1,
  "entries": [
    {
      "source": "Transformer",
      "target": "Transformer",
      "caseSensitive": false,
      "wholeWord": true,
      "enabled": true
    }
  ]
}
```

文档术语表设置 `enabled: false` 时，同源内置条目会被移除。例如，用户希望恢复模型原有译名，可以在文档术语表中写入同源条目并关闭该条目。本轮只定义文件格式与加载约定，不实现面板编辑。术语表可以手工写入文件，后续再补充导入与编辑界面。

## 实施路线

已经落地的内容：

- `native/ProviderRegistry.js` 提供服务注册、路由解析与顺序回退，`native/Providers.js` 注册 Bing、Google 与自动路由。
- `native/Glossary.js` 与 `native/AcademicGlossary.js` 提供内置术语、文档术语合并、占位符保护、还原与指纹计算。
- `native/TranslationKeys.js` 与 `native/TranslationService.js` 使用版本 2 缓存键，页码只写入统计映射。
- `native/TranslationBatches.js` 提供按段落数量与字符上限切批、格式错误后的二分拆批、进行中请求复用。
- `native/TextFilters.js` 提供区域分类与公式过滤，`native/TextBlocks.js` 在原有过滤之后调用公式过滤。
- `native/Settings.js` 通过注册表校验服务标识，未知标识回退到 `auto`。

需要样本验证的内容：

- 公式、表格、图注与参考文献的判定阈值。
- 跨页缓存的实际命中率与缓存容量占用。
- 术语占位符在 Bing 与 Google 下的存活率。
- 双栏正文、跨栏标题与表格边界的误判率。

暂缓实施的内容：

- 大语言模型翻译服务与密钥管理。
- 术语表面板编辑与导入。
- BabelDOC 外部服务集成。
- 原文与译文并列显示模式。

## 协议处理（后续）

本轮不处理协议，先把资产与借鉴点列全。进入实现前，按下列项目逐项确认：

### 许可对照

下表是工程层面的初步结论，具体义务以许可证原文与专业意见为准。

| 资产 | 用途 | 许可证 | 可复用方式 | 主要义务 |
| --- | --- | --- | --- | --- |
| `immersive-translate/immersive-translate` | 产品功能与发布方式参考 | 未附许可证 | 只阅读说明与安装包信息，不复制源代码 | 未获得授权时不作为代码来源 |
| `immersive-translate/old-immersive-translate` | 分段、占位符、批处理与缓存参考 | MPL-2.0 | 允许改造旧版文件；修改后的同一文件继续采用 MPL-2.0 | 保留版权与来源说明，按 MPL-2.0 提供修改文件对应的源代码 |
| `immersive-translate/prompts` | 提示词结构与学科分类参考 | 未附许可证 | 只阅读结构与字段，不复制提示词原文 | 未获得授权时不复制、不再分发原文 |
| `immersive-translate/terms` | 术语字段与索引结构参考 | 未附许可证 | 只阅读字段设计，不复制术语数据 | 未获得授权时不复制、不再分发术语数据 |
| `funstory-ai/BabelDOC`、`PDFMathTranslate/PDFMathTranslate`、`opendatalab/DocLayout-YOLO` | 文档解析、版面分析与区域分类参考 | AGPL-3.0 | 作为独立服务或研究参考；是否嵌入当前插件需要单独评估 | 分发衍生作品时提供对应源代码；网络服务使用方式需要单独确认 |
| `mengxi-ream/read-frog`、`Cookee24/PairTranslate` | 交互与替代实现参考 | GPL-3.0 | 只参考交互与产品思路，不直接复制代码 | 分发衍生作品时遵守 GPL-3.0 的源代码与许可声明要求 |
| `lete114/chrome-translate` | 浏览器翻译接口参考 | MIT | 可以复用代码 | 保留版权声明与 MIT 许可文本 |
| `immersive-translate/zotero-immersivetranslate` | Zotero 集成与任务编排参考 | AGPL-3.0 | 作为独立集成方案参考 | 分发或提供网络服务时确认 AGPL-3.0 的源代码义务 |

当前工程的内置学术术语由本项目独立整理，没有复制官方术语库内容。旧版扩展的代码借鉴仍需要在实现记录中标注来源文件与许可证，不能只保留改写后的代码。

| 项目 | 待确认事项 |
| --- | --- |
| 旧版扩展 | MPL-2.0 的文件级义务、版权声明保留方式、修改文件的源代码提供方式 |
| 官方提示词与术语库 | 未附许可证时的授权方式；未获授权时只保留结构参考，不复制原文 |
| BabelDOC、PDFMathTranslate、DocLayout-YOLO | AGPL-3.0 对嵌入、外部服务与网络服务的要求 |
| `read-frog`、`PairTranslate` | GPL-3.0 对衍生作品与分发范围的要求 |
| `chrome-translate` | MIT 许可的版权与许可文本保留方式 |
| Zotero 集成插件 | AGPL-3.0 对插件分发与源码提供的要求 |
| 当前工程 | 是否新增工程级许可证、第三方声明文件与源代码获取说明 |

## 测试计划

实施阶段已经补充以下测试，覆盖术语、批处理、缓存、服务注册与区域分类。真实文档样本与真机行为仍需要在安装后验证。

| 模块 | 用例 | 预期结果 |
| --- | --- | --- |
| 术语保护 | 单个术语命中 | 译文包含目标术语，原文其余内容完整 |
| 术语保护 | 大小写不同 | 不区分大小写的条目命中，区分大小写的条目不命中 |
| 术语保护 | 多词术语与单词术语重叠 | 长术语优先，短术语不重复替换 |
| 术语保护 | 原文包含占位符候选 | 选择下一组候选标记，或跳过术语保护 |
| 术语保护 | 译文丢失占位符 | 该段改用空术语表重试，不输出半成品 |
| 术语保护 | 没有文档术语表 | 内置学术术语仍然生效 |
| 术语保护 | 文档条目与内置条目同源 | 文档条目覆盖内置条目，禁用条目移除内置条目 |
| 请求批处理 | 段落数量超过批量上限 | 按上限切批，结果顺序与输入一致 |
| 请求批处理 | 单批失败 | 递归二分拆批，成功项写入缓存 |
| 请求批处理 | 相同文本重复出现 | 一次任务内只发送一次 |
| 请求批处理 | 相同请求并发进入 | 复用同一个进行中 Promise |
| 缓存 | 相同文本出现在不同页面 | 第二次读取命中版本 2 缓存 |
| 缓存 | 术语表变化 | 旧缓存不命中，重新请求 |
| 缓存 | 旧版本缓存读取 | 没有用户术语且原文不命中内置术语时兼容读取，否则跳过 |
| 缓存 | 清除缓存 | 写入空版本 2 记录，旧插件包缓存不复活 |
| 版面过滤 | 双栏正文 | 两栏正文都进入翻译，栏目边界不合并 |
| 版面过滤 | 表格区域 | 表格单元格与表题跳过，正文继续翻译 |
| 版面过滤 | 公式行 | 公式跳过，相邻正文保留 |
| 版面过滤 | 图注 | 图注跳过，图注上方正文不受影响 |
| 版面过滤 | 跨栏标题 | 标题单独成段，不与后续正文合并 |
| 服务注册 | 未知服务标识 | 设置回退到 `auto`，不抛异常 |
| 服务注册 | Google 批量上限 | 每次请求只发送单个段落 |
| 集成 | 现有测试与构建 | `pnpm check`、`pnpm test`、`pnpm build`、`pnpm package` 通过 |
| 文档 | 中文写作检查 | 检查脚本无错误级命中 |

验收标准：

- 现有测试全部通过，新增测试覆盖上述分支。
- Bing 与 Google 的现有行为不变，自动回退顺序不变。
- 关闭内置术语且文档术语表为空时，译文与当前版本一致。
- 缓存版本 1 可以读取，版本 2 可以写入，清除缓存后不复活旧记录。
- 插件包目录不产生写入，缓存与术语表只写入文档目录。
- 面板不增加统计数字与诊断信息。

## 参考资料

- 沉浸式翻译官网：https://immersivetranslate.com/zh-Hans/
- 官方主仓库：https://github.com/immersive-translate/immersive-translate
- 旧版扩展仓库：https://github.com/immersive-translate/old-immersive-translate
- 官方提示词仓库：https://github.com/immersive-translate/prompts
- 官方术语库仓库：https://github.com/immersive-translate/terms
- Zotero 集成插件：https://github.com/immersive-translate/zotero-immersivetranslate
- 官方语言框架：https://github.com/immersive-translate/ImmersiveL
- 官方国际化资源：https://github.com/immersive-translate/i18ns
- 官方分发规则：https://github.com/immersive-translate/config
- BabelDOC：https://github.com/funstory-ai/BabelDOC
- PDFMathTranslate：https://github.com/PDFMathTranslate/PDFMathTranslate
- DocLayout-YOLO：https://github.com/opendatalab/DocLayout-YOLO
- Read Frog：https://github.com/mengxi-ream/read-frog
- PairTranslate：https://github.com/Cookee24/PairTranslate
- Chrome Translate：https://github.com/lete114/chrome-translate
- LOVAHE Immersive Translation：https://github.com/LOVAHE/Immersive-Translation
- OpenImmersive Translator：https://github.com/OpenImmersive/OpenImmersive-Translator
- 官方提示词文档：https://immersivetranslate.com/zh-Hans/docs/prompts/

