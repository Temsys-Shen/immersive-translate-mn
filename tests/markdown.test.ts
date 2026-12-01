import { describe, expect, it } from "vitest";
import { markdownToTypst, parseMarkdown, UnsupportedMarkdown } from "../typst/markdown";
import { FONT_STACK, regionDocument } from "../typst/region";

describe("restricted Markdown rendering", () => {
  it("parses nested emphasis, underscores, explicit line breaks and nested lists", () => {
    const source = markdownToTypst("**bold *inner*** with snake_case and `x_y`  \nnext\n\n3. third\n   - nested");
    expect(source).toContain('#strong[#text("bold ")#emph[#text("inner")]]');
    expect(source).toContain('snake_case');
    expect(source).toContain('#raw("x_y")');
    expect(source).toContain("#linebreak()");
    expect(source).toContain("#enum(start: 3,");
    expect(source).toContain("#list(");
  });
  it("treats model strings and glossary targets as literal data", () => {
    const source = markdownToTypst('literal #panic("bad") and @%0#$', [{ token: "@%0#$", target: '*name* $x$ #include "secret"' }]);
    expect(source).toContain("#text(" + JSON.stringify('literal #panic("bad") and ') + ")");
    expect(source).toContain("#text(" + JSON.stringify('*name* $x$ #include "secret"') + ")");
    expect(source).not.toContain('#strong[');
    expect(() => markdownToTypst("duplicate TOKEN TOKEN", [{ token: "TOKEN", target: "term" }])).toThrow(UnsupportedMarkdown);
  });
  it("keeps every glossary placeholder when the translation also contains formula delimiters", () => {
    // 占位符与公式共用同一段文本，先剥离 $ 定界符会把两个占位符之间的正文整体吞掉。
    const source = markdownToTypst("被移除的 @%0%@ 未安装，$x$ 与 @%1%@ 也不再命名", [
      { token: "@%0%@", target: "纤程" },
      { token: "@%1%@", target: "挂起" },
    ]);
    expect(source).toContain("#text(\"纤程\")");
    expect(source).toContain("#text(\"挂起\")");
    expect(source).not.toContain("@%");
  });
  it("keeps placeholders carried by an older cache whose marker ends with a dollar sign", () => {
    const source = markdownToTypst("被移除的 @%0#$ 未安装，被移除的 @%1#$ 也不再命名", [
      { token: "@%0#$", target: "纤程" },
      { token: "@%1#$", target: "挂起" },
    ]);
    expect(source).toContain("#text(\"纤程\")");
    expect(source).toContain("#text(\"挂起\")");
  });
  it.each(["# Heading", "> quote", "```js\nx()\n```", "![image](x)", "[link](https://example.com)",
    "a | b\n--- | ---\nx | y", "~~strike~~"])("refuses unsupported content: %s", (source) => {
    expect(() => markdownToTypst(source)).toThrow(UnsupportedMarkdown);
  });
  it("drops HTML tags and keeps their content", () => {
    // 模型偶尔返回 HTML 标签。整段退回纯文本损失更大，因此丢弃标签、保留内容。
    const source = markdownToTypst("target<sub>n</sub> 与 <i>V</i>(n)");
    expect(source).toContain('#text("target")');
    expect(source).toContain('#text("n")');
    expect(source).not.toContain("<sub>");
    expect(source).not.toContain("<i>");
  });
  it("strips LaTeX bracket delimiters", () => {
    // 模型被要求不用 $ 之后会改用 \\( \\) 与 \\[ \\]，定界符不得进入排版。
    const source = markdownToTypst("\\(\\gamma\\) 与 \\[x + y\\]");
    expect(source).not.toContain("\\(");
    expect(source).not.toContain("\\[");
    expect(source).toContain("\\gamma");
    expect(source).toContain("x + y");
  });
  it("keeps Typst math as math instead of literal characters", () => {
    // 提示词要求模型直接给出 Typst 数学语法，定界符与内容原样交给数学模式。
    expect(markdownToTypst("满足 $S(n) <= (K+4)$ 成立")).toContain("$S(n) <= (K+4)$");
    expect(markdownToTypst("$S(n) <= (K+4)$")).not.toContain('#text("S(n)');
    // 独立公式靠定界符内侧的空白区分，排版时不能被吃掉。
    expect(markdownToTypst("$ B(n) := sum_(m prec n) B(m) $")).toContain("$ B(n) := sum_(m prec n) B(m) $");
    expect(markdownToTypst("𝜕Γ ≔ Γ × (Γ → Γ)")).toContain("𝜕Γ");
  });
  it("falls back to literal text when math keeps LaTeX commands", () => {
    // 反斜杠命令在 Typst 数学模式里无法解析，整段退回普通文字，避免编译失败。
    expect(markdownToTypst("$\\tau_n$")).toContain("#text(");
    expect(markdownToTypst("$\\tau_n$")).not.toContain("$\\tau_n$");
  });
  it("refuses to run code from inside math", () => {
    // Typst 的 # 能在数学模式里执行代码，公式内容必须拒绝。
    // 整段退成字面量之后，代码位于字符串里，不再执行。
    expect(markdownToTypst("$a #panic(1)$")).toBe('#text("a #panic(1)")#parbreak()\n');
  });
  it("uses explicit glyph edges, first-line inset and bounded shrinking", () => {
    const source = regionDocument(300, 80, { markdown: "完整译文", size: 20, topInset: 4 });
    expect(source).toContain("fill: none");
    expect(source).not.toContain("fill: white");
    // 页面高度随内容自适应：固定高度会让画布在译文下方留出白边。
    expect(source).toContain("height: auto");
    expect(source).not.toContain("height: 80.000pt");
    expect(source).toContain('top-edge: "bounds", bottom-edge: "bounds"');
    expect(source).toContain("pad(top: 4.000pt");
    expect(source).toContain("let minimum = 7.000pt");
    expect(source).not.toContain("/math");
    const short = regionDocument(100, 18, { markdown: "译文", size: 10, topInset: 8 });
    expect(short).toContain("pad(top: 8.000pt");
    const tiny = regionDocument(10, 5, { markdown: "译文", size: 20 });
    expect(tiny).toContain("let s = 20.000pt");
  });
  it("checks uninterrupted text and inline code at the available list width", () => {
    const parsed = parseMarkdown("1. - **`identifier`** and word\n\n中文内容");
    expect(parsed.guards).toContainEqual({ content: '#strong[#raw("identifier")]', indent: 2.5 });
    expect(parsed.guards).toContainEqual({ content: '#text("word")', indent: 2.5 });
    expect(parsed.guards.some((guard) => guard.content.includes("中文"))).toBe(false);
    expect(regionDocument(100, 80, { markdown: "`identifier`", size: 20 })).toContain('measure(text(size: s, [#raw("identifier")])).width <= 100pt - 0 * s');
  });
  it("renders plain system translations by literal characters", () => {
    const source = regionDocument(200, 60, { markdown: "纯文本 # * 与 $ 符号", size: 12, plain: true });
    expect(source).toContain("#text(" + JSON.stringify("纯文本 # * 与 $ 符号") + ")");
    expect(source).not.toContain("#strong[");
  });
  it("uses the host font stack and writing direction when given", () => {
    const source = regionDocument(200, 60, {
      markdown: "译文", size: 12, fontStack: '("Noto Serif JP", "Libertinus Serif")', dir: "rtl",
    });
    expect(source).toContain('#set text(font: ("Noto Serif JP", "Libertinus Serif")');
    expect(source).toContain(", dir: rtl)");
    const plain = regionDocument(200, 60, { markdown: "译文", size: 12 });
    expect(plain).toContain(`#set text(font: ${FONT_STACK}`);
    expect(plain).not.toContain("dir:");
  });
});