# pdf-typst 管线

把 PDF 逐段翻译，并用 Typst WASM 在原始版面位置上重排译文。除 AI 调用外，解析、擦除、排版与编译都在 WASM 中完成。

## 命令

```bash
npm install
node run.mjs <pdf> <页码列表> <输出前缀>
```

示例：

```bash
node run.mjs '/path/to/paper.pdf' 4,5,29 work/paper
```

## 输出

| 文件 | 说明 |
|---|---|
| `<前缀>-blocks.json` | 块级抽取结果，含 bbox、角色、片段序列、公式槽位 |
| `<前缀>-zh.json` | 块级译文 |
| `<前缀>-redacted.pdf` | 擦除原文文字后的背景 PDF |
| `<前缀>.typ` | 生成的 Typst 源码 |
| `<前缀>-typst.pdf` | 最终译文 PDF |
| `<前缀>-p<页码>.png` | 逐页预览图 |

## 模块

| 文件 | 职责 |
|---|---|
| `src/extract.mjs` | 整页字符聚行、聚段、散文与公式切分、块角色判定 |
| `src/paragraph.mjs` | 公式占位符协议与槽位顺序 |
| `src/translate.mjs` | 批量翻译、占位符修复、结果缓存 |
| `src/slots.mjs` | 公式槽位裁图 |
| `src/fit.mjs` | 用 Typst measure 逐块测量字号 |
| `src/compose.mjs` | 生成 Typst 源码、擦除原文、编译 PDF |
| `src/render.mjs` | PDF 转 PNG |
| `src/compare.mjs` | 原文页与译文页拼对照图 |
| `src/metrics.mjs` | 定位率、残留率、溢出率、重叠率、像素改动率 |
| `src/scan.mjs` | 整份文档的块分布与可译比例统计 |
