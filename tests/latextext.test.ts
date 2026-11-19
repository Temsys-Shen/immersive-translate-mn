import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Latex = {
  render(text: string): string;
  renderMath(expression: string, display: boolean): string;
  parse(source: string): string;
};

function load(): Latex {
  const context = vm.createContext({ Math, Number, String, Boolean, Array, JSON, RegExp, Error });
  const path = fileURLToPath(new URL("../native/LatexText.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  return (context as { MNITLatexText: Latex }).MNITLatexText;
}

describe("LatexText 轻量公式渲染", () => {
  it("渲染行内公式并保留正文", () => {
    const latex = load();
    const html = latex.render("当 $x^2 \\to 0$ 时成立");
    expect(html).toContain("当 ");
    expect(html).toContain('class="math"');
    expect(html).toContain("<sup>");
    expect(html).toContain("→");
    expect(html).toContain("时成立");
  });

  it("渲染分式与根号", () => {
    const latex = load();
    const html = latex.render("$$\\frac{a}{b}+\\sqrt{c}$$");
    expect(html).toContain('class="math math-display"');
    expect(html).toContain("m-frac");
    expect(html).toContain("m-num");
    expect(html).toContain("m-den");
    expect(html).toContain("m-rad");
  });

  it("转义非公式文本里的 HTML", () => {
    const latex = load();
    const html = latex.render("<script>alert(1)</script>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("字体命令保留字母内容，tag 与间距命令不残留", () => {
    const latex = load();
    const html = latex.render("$\\mathcal{E}^{A}_{\\Sigma}\\diamond\\square$");
    expect(html).not.toContain("mathcal");
    expect(html).toContain('class="m-cal"');
    expect(html).toContain("E");
    expect(html).toContain("◇");
    expect(html).toContain("□");
    const tagged = latex.render("$a=b\\tag{36}$");
    expect(tagged).not.toContain("tag");
    expect(tagged).not.toContain("36");
    const spaced = latex.render("$a\\,b\\;c$");
    expect(spaced).not.toContain("\\,");
    expect(spaced).toContain("a");
  });

  it("无定界符的裸数学自动包成公式", () => {
    const latex = load();
    const html = latex.render("最小集合 ε_Γ := 𝒟_Γ × 𝒫_Γ × ℰ_Γ，包含单位");
    expect(html).toContain('class="math"');
    expect(html).toContain("<sub>");
    expect(html).toContain("Γ");
    expect(html).toContain("包含单位");
  });

  it("普通标识符与中文不受裸数学识别影响", () => {
    const latex = load();
    expect(latex.render("snake_case 只是普通标识符")).toBe("snake_case 只是普通标识符");
    expect(latex.render("普通中文句子，没有公式。")).toBe("普通中文句子，没有公式。");
  });

  it("裸命令形式的公式也能渲染", () => {
    const latex = load();
    const html = latex.render("设 \\mathcal{E}^{A}_{\\Sigma} 为范畴");
    expect(html).toContain("m-cal");
    expect(html).toContain("<sup>");
  });

  it("上下标参数是反斜杠命令时不被拆开", () => {
    const latex = load();
    const html = latex.renderMath("x_\\Gamma + A_{\\mathcal{E}}", false);
    expect(html).toContain("<sub>Γ</sub>");
    expect(html).not.toContain("Gamma");
    expect(html).toContain("m-cal");
  });

  it("公式里的尖括号也不会变成标签", () => {
    const latex = load();
    const html = latex.render("$a < b$");
    expect(html).toContain("&lt;");
    expect(html).not.toContain("<b>");
  });
});
