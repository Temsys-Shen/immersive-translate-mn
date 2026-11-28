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
  it.each(["# Heading", "> quote", "```js\nx()\n```", "<b>html</b>", "![image](x)", "[link](https://example.com)",
    "a | b\n--- | ---\nx | y", "~~strike~~"])("refuses unsupported content: %s", (source) => {
    expect(() => markdownToTypst(source)).toThrow(UnsupportedMarkdown);
  });
  it("keeps formula text as literal characters", () => {
    // 含公式的块整块交给模型，公式按原字符写回；定界符与反斜杠不得被当成结构。
    expect(markdownToTypst("$x + y$")).toContain('#text("x + y")');
    expect(markdownToTypst("\\frac{1}{2}")).toContain("#text(" + JSON.stringify("\\frac{1}{2}") + ")");
    expect(markdownToTypst("𝜕Γ ≔ Γ × (Γ → Γ)")).toContain("𝜕Γ");
  });
  it("uses explicit glyph edges, first-line inset and bounded shrinking", () => {
    const source = regionDocument(300, 80, { markdown: "完整译文", size: 20, topInset: 4 });
    expect(source).toContain("fill: none");
    expect(source).not.toContain("fill: white");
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
