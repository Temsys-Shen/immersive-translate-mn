(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITRepairLoop = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 排版失败的修正循环：把上一次的译文与错误交回模型，最多尝试三次。
  //
  // 选区浮层与整页翻译共用这一处循环，两者的差别只在 ask 与 verify：
  // ask 负责发一次请求并取回新译文，verify 负责判断这次译文能否排版成功。
  // verify 返回 { failure, value }：failure 为空表示可用，value 是校验时算好的结果。
  // 循环本身不写缓存，缓存由调用方在拿到成功结果之后决定。

  var LIMIT = 3;

  function run(options) {
    var limit = Number(options.limit) > 0 ? Number(options.limit) : LIMIT;
    var attempt = 0;
    var usage = { inputTokens: 0, outputTokens: 0 };

    function step(markdown, error) {
      if (attempt >= limit) return Promise.resolve(null);
      attempt += 1;
      return Promise.resolve(options.ask(markdown, error)).then(function (result) {
        if (!result || !result.text) return null;
        if (result.usage) {
          usage.inputTokens += Number(result.usage.inputTokens) || 0;
          usage.outputTokens += Number(result.usage.outputTokens) || 0;
        }
        return Promise.resolve(options.verify(result.text)).then(function (checked) {
          if (checked && !checked.failure) {
            return { text: result.text, value: checked.value || null, usage: usage, attempts: attempt };
          }
          return step(result.text, String((checked && checked.failure) || "排版失败"));
        });
      }, function () {
        // 请求本身失败时停止重试：再发一次同样的请求不会得到不同结果。
        return null;
      });
    }

    return step(options.markdown, options.error);
  }

  return { run: run, LIMIT: LIMIT };
});
