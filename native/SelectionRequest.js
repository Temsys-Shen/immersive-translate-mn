(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionRequest = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 一次选区翻译请求。
  //
  // 开着模型时选区一律以图片形式交给视觉模型：提示词要求模型直接输出 Typst 语法，
  // 译文用围栏包裹，取出围栏内容后直接交给排版，不做二次转换。
  // 排版失败时带着原图、错误译文与编译错误重试，最多三次。
  // 选区不走机翻兜底：开关写着「使用模型」，失败就如实报告。

  var MAX_CHARS = 4000;
  var REPAIR_LIMIT = 3;

  function trim(text) {
    var source = String(text === undefined || text === null ? "" : text).trim();
    if (source.length <= MAX_CHARS) return { text: source, truncated: false };
    return { text: source.slice(0, MAX_CHARS), truncated: true };
  }

  // 一次视觉请求：返回围栏内的译文与用量。
  function ask(settings, raster, prompt) {
    // 不给输出上限：选区整段一次返回，按 token 截断会让译文断在半句上。
    return MNITPreciseProvider.send(settings, prompt, raster, { budget: 65536 })
      .then(function (result) {
        var text = MNITVisionPrompt.extractFenced(result && result.text);
        if (!text) throw new Error("视觉模型没有返回译文");
        return {
          text: text,
          usage: { inputTokens: result && result.inputTokens, outputTokens: result && result.outputTokens },
        };
      });
  }

  // 视觉路径：提示词取自 MNITVisionPrompt，
  // 请求与推理控制交给 MNITPreciseProvider，译文从围栏中取出。
  function sendVision(settings, source, title) {
    var raster = source && source.image;
    if (!raster) return Promise.reject(new Error("选区图片不可用"));
    return ask(settings, raster, MNITVisionPrompt.imagePrompt(settings, title));
  }

  // 不用模型时的路径：选区文字交给翻译服务，结果按纯文本显示。
  // 选区没有识别出文字时如实报错，不假装翻译过。
  function machine(options) {
    var service = options.service;
    var text = String((options.source && options.source.text) || "").trim();
    if (!service || typeof service.machine !== "function") return Promise.reject(new Error("翻译服务不可用"));
    if (!text) return Promise.reject(new Error("该选区没有可翻译的文字"));
    return service.machine({ id: "selection", text: text, rect: null, size: 13 }, {
      docMd5: options.docMd5 || "",
      pageNo: options.pageNo || 0,
    }, options.settings).then(function (value) {
      if (!value || !value.markdown) throw new Error("翻译服务没有返回译文");
      return { text: value.markdown, usage: null };
    });
  }

  // 唯一入口。开关决定走哪条路，两条路各自独立，失败不互相顶替。
  function forward(options) {
    if (options.useModel) return sendVision(options.settings, options.source, options.title);
    return machine(options);
  }

  // 修正：把原图、上一次译文与编译错误一起交给模型。
  // 循环本身由 MNITRepairLoop 提供，选区与整页翻译共用同一处逻辑。
  // 每次尝试的用量都累计在返回值里，失败的译文不写入缓存。
  function repair(options) {
    var settings = options.settings, raster = options.raster;
    if (!raster) return Promise.resolve(null);
    return MNITRepairLoop.run({
      limit: REPAIR_LIMIT,
      markdown: options.markdown,
      error: options.error,
      ask: function (markdown, error) {
        return ask(settings, raster, MNITVisionPrompt.repairPrompt(settings, markdown, error));
      },
      verify: function (next) {
        // 只有编译通过才算修正成功，失败的译文不进入后续流程。
        // 校验时排好的图片一并返回，调用方直接使用，不再重复排版。
        return options.verify(next).then(function (checked) {
          return {
            failure: checked && checked.failure ? checked.failure : "",
            value: (checked && checked.value) || null,
          };
        });
      },
    });
  }

  return { trim: trim, forward: forward, sendVision: sendVision, machine: machine, repair: repair,
    MAX_CHARS: MAX_CHARS, REPAIR_LIMIT: REPAIR_LIMIT };
});
