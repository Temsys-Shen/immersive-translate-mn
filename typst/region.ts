import { parseMarkdown, parsePlain, UnsupportedMarkdown, type MarkdownLiteral } from "./markdown";
export type Region = {
  markdown: string;
  literals?: MarkdownLiteral[];
  // 纯文本译文（系统翻译结果）按字面排版，不经过 Markdown 解析。
  plain?: boolean;
  size: number;
  topInset?: number;
  lang?: string;
};
// The same bounded layout is measured and rendered, including the first-line inset.
// A deterministic overflow is returned as a skipped region by the compiler.
export const OVERFLOW_MARKER = "MNIT_REGION_OVERFLOW";
// 字体栈只列随包分发的三款字体。运行时下载的补字字体不进字体栈：
// Typst 在字体栈缺字形时自动到已加载的其他字体里找，补字字体只补缺，
// 常用汉字仍按随包字体排版，字形与版面都不变。
export const FONT_STACK = '("Noto Serif CJK SC", "Libertinus Serif", "STIX Two Math")';
export function regionDocument(width: number, height: number, region: Region): string {
  if (![width, height, region.size].every((n) => Number.isFinite(n) && n > 0) || width > 20000 || height > 20000) {
    throw new Error("区域尺寸无效");
  }
  const { content, guards } = region.plain
    ? parsePlain(region.markdown)
    : parseMarkdown(region.markdown, region.literals);
  const checks = Array.from(new Set(guards.map((guard) =>
    `measure(text(size: s, [${guard.content}])).width <= ${width}pt - ${guard.indent} * s`)));
  const inset = Math.max(0, region.topInset || 0);
  if (!Number.isFinite(inset) || inset >= height) throw new UnsupportedMarkdown("首行位置超出区域边界");
  const size = region.size;
  // 收缩下限取初始字号的 35%：块由宿主的版面检测给出，译文字数未知，
  // 保留足够的收缩空间比固定比例更可靠；仍放不下时由编译器返回跳过。
  const minimum = Math.max(4, size * 0.35);
  return `#set page(width: ${width}pt, height: ${height}pt, margin: 0pt, fill: none)
#set text(font: ${FONT_STACK}, lang: ${JSON.stringify(region.lang || "zh")}, fallback: true, top-edge: "bounds", bottom-edge: "bounds")
#set par(leading: 0.2em, spacing: 0.3em)
#set list(indent: 0pt, body-indent: 1em, spacing: 0.2em)
#set enum(indent: 0pt, body-indent: 1.5em, spacing: 0.2em)
#let content(s) = [#set text(size: s)
${content}]
#let fits-width(s) = {
  ${checks.length ? checks.join(" and ") : "true"}
}
#context {
  let s = ${size.toFixed(3)}pt
  let fits = false
  let minimum = ${minimum.toFixed(3)}pt
  for attempt in range(16) {
    if not fits {
      let dimensions = measure(block(width: ${width}pt, content(s)))
      if dimensions.height <= ${Math.max(0, height - inset).toFixed(3)}pt and fits-width(s) {
        fits = true
      } else { s = calc.max(minimum, s * 0.94) }
    }
  }
  if not fits { panic("${OVERFLOW_MARKER}") }
  pad(top: ${inset.toFixed(3)}pt, block(width: ${width}pt, content(s)))
}`;
}
