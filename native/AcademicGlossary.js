(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITAcademicGlossary = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var entries = [
    { source: "large language model", target: "大语言模型" },
    { source: "dataset", target: "数据集" },
    { source: "Transformer", target: "变换器" },
    { source: "attention mechanism", target: "注意力机制" },
    { source: "fine-tuning", target: "微调" },
    { source: "machine learning", target: "机器学习" },
    { source: "deep learning", target: "深度学习" },
    { source: "neural network", target: "神经网络" },
    { source: "natural language processing", target: "自然语言处理" },
    { source: "reinforcement learning", target: "强化学习" },
    { source: "gradient descent", target: "梯度下降" },
    { source: "embedding", target: "嵌入" },
    { source: "inference", target: "推理" },
  ];
  return { entries: entries };
});
