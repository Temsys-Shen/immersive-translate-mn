(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTranslationBatches = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function splitError(message) {
    var error = new Error(message);
    error.kind = "format";
    error.split = true;
    return error;
  }

  function chunk(items, limits) {
    var maxBatch = Math.max(1, Number(limits && limits.maxBatch) || 20);
    var maxChars = Math.max(1, Number(limits && limits.maxChars) || 4000);
    var chunks = [];
    var current = [];
    var characters = 0;
    items.forEach(function (item) {
      if (current.length >= maxBatch || (current.length && characters + item.text.length > maxChars)) {
        chunks.push(current);
        current = [];
        characters = 0;
      }
      current.push(item);
      characters += item.text.length;
    });
    if (current.length) chunks.push(current);
    return chunks;
  }

  function create(config) {
    var provider = config.provider;
    var inflight = {};

    function translateTexts(texts) {
      var key = provider + "|" + JSON.stringify(texts);
      if (inflight[key]) return inflight[key];
      var request;
      try {
        request = config.translate(texts);
      } catch (error) {
        request = Promise.reject(error);
      }
      var job = Promise.resolve(request)
        .then(function (values) {
          delete inflight[key];
          return values;
        }, function (error) {
          delete inflight[key];
          throw error;
        });
      inflight[key] = job;
      return job;
    }

    function runBatch(items) {
      return translateTexts(items.map(function (item) { return item.text; }))
        .then(function (values) {
          if (!Array.isArray(values) || values.length !== items.length) {
            throw splitError("翻译结果数量不一致");
          }
          for (var index = 0; index < values.length; index++) {
            if (!values[index]) throw splitError("翻译服务返回了空结果");
          }
          return values;
        })
        .catch(function (error) {
          if (items.length === 1 || !error || !error.split) throw error;
          var middle = Math.ceil(items.length / 2);
          return runBatch(items.slice(0, middle)).then(function (left) {
            return runBatch(items.slice(middle)).then(function (right) {
              return left.concat(right);
            });
          });
        });
    }

    function run(items) {
      var results = [];
      var failures = [];
      var chain = Promise.resolve();
      chunk(items, config.limits).forEach(function (batch) {
        chain = chain.then(function () {
          return runBatch(batch).then(function (values) {
            batch.forEach(function (item, index) {
              results.push({ item: item, value: values[index] });
            });
          }, function (error) {
            batch.forEach(function (item) {
              failures.push({ item: item, error: error });
            });
          });
        });
      });
      return chain.then(function () {
        return { results: results, failures: failures };
      });
    }

    return { run: run };
  }

  return { create: create, chunk: chunk, splitError: splitError };
});
