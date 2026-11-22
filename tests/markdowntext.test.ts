import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Markdown = {
  render(text: string): string;
  inline(text: string): string;
};

function load(): Markdown {
  const context = vm.createContext({ Math, Number, String, Boolean, Array, JSON, RegExp, Error, Object });
  for (const name of ["LatexText", "MarkdownText"]) {
    const path = fileURLToPath(new URL("../native/" + name + ".js", import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  }
  return (context as { MNITMarkdownText: Markdown }).MNITMarkdownText;
}

describe("MarkdownText 译文轻量 Markdown", () => {
  it("渲染粗体、斜体与删除线", () => {
    const md = load();
    const html = md.render("**加粗** 与 *斜体* 以及 ~~删除~~");
    expect(html).toContain("<b>加粗</b>");
    expect(html).toContain("<i>斜体</i>");
    expect(html).toContain("<s>删除</s>");
  });

  it("粗体内的公式仍然渲染", () => {
    const md = load();
    const html = md.render("设 **$E=mc^2$** 成立");
    expect(html).toContain("<b>");
    expect(html).toContain('class="math"');
    expect(html).toContain("<sup>2</sup>");
    expect(html).not.toContain("**");
  });

  it("标识符里的下划线不当斜体", () => {
    const md = load();
    expect(md.render("snake_case 只是普通标识符")).toBe("snake_case 只是普通标识符");
    expect(md.render("最小集合 ε_Γ := 𝒟_Γ × 𝒫_Γ")).not.toContain("<i>Γ :=");
  });

  it("列表与标题标记转成正文样式", () => {
    const md = load();
    expect(md.render("- 第一项\n- 第二项")).toContain("• 第一项");
    expect(md.render("## 小节标题")).not.toContain("#");
  });

  it("编号列表保留序号并成组输出", () => {
    const md = load();
    const html = md.render("1. 第一项\n2. 第二项\n3. 第三项");
    expect(html).toContain("md-list-ol");
    expect(html).toContain("1. 第一项");
    expect(html).toContain("2. 第二项");
    expect(html).toContain("3. 第三项");
    expect(html).not.toContain("• 第一项");
  });

  it("嵌套列表按缩进分层", () => {
    const md = load();
    const html = md.render("- 第一层\n  - 第二层");
    expect(html).toContain("md-lv1");
    expect(html).toContain("• 第二层");
  });

  it("列表项内的公式与粗体仍然渲染", () => {
    const md = load();
    const html = md.render("1. 设 **$E=mc^2$** 成立");
    expect(html).toContain("md-ol");
    expect(html).toContain("<b>");
    expect(html).toContain('class="math"');
  });

  it("行内代码与链接文本", () => {
    const md = load();
    expect(md.render("用 `code` 与 [链接](https://example.com)")).toContain('class="md-code"');
    expect(md.render("[链接](https://example.com)")).toBe("链接");
  });

  it("转义 HTML 尖括号", () => {
    const md = load();
    expect(md.render("<script>alert(1)</script>")).toContain("&lt;script&gt;");
  });
});
