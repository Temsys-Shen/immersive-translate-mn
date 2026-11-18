import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type MathApi = {
  analyze(text: string): {
    strong: number;
    weak: number;
    letters: number;
    digits: number;
    compact: number;
    density: number;
  };
  spans(text: string): Array<{ start: number; end: number }>;
  isFormulaText(text: string, options?: { centered?: boolean; lines?: number }): boolean;
  isPureMathRow(text: string): boolean;
};

let math: MathApi;

beforeAll(() => {
  const context = vm.createContext({
    JSON,
    String,
    Array,
    Object,
    RegExp,
    Math,
    Error,
    Number,
    Boolean,
    isFinite,
  });
  const path = fileURLToPath(new URL("../native/MathText.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  math = (context as unknown as { MNITMathText: MathApi }).MNITMathText;
});

describe("MathText 字符识别", () => {
  it("识别基本平面之外的数学字母", () => {
    expect(math.analyze("𝑇").strong).toBe(1);
    expect(math.analyze("𝑡").strong).toBe(1);
    expect(math.analyze("Γ").strong).toBe(1);
    expect(math.analyze("⊢").strong).toBe(1);
    expect(math.analyze("↦").strong).toBe(1);
    expect(math.analyze("𝜅").strong).toBe(1);
  });

  it("普通文本不含强数学字符", () => {
    expect(math.analyze("The term has type under context").strong).toBe(0);
  });
});

describe("MathText 独立公式判定", () => {
  it("样本中的独立公式判定为公式", () => {
    expect(math.isFormulaText("Γ ⊢ 𝑡 : 𝑇 (1)")).toBe(true);
    expect(math.isFormulaText("handle 𝑒 with { op(𝑣,𝜅) ↦ … } (2)")).toBe(true);
    expect(math.isFormulaText("Σ get : () → 𝑆 put : 𝑆 → ()")).toBe(true);
    expect(math.isFormulaText("𝜇 : 𝑇(𝑇(𝐴)) → 𝑇(𝐴)")).toBe(true);
    expect(math.isFormulaText("𝑇(𝐴) 𝜂 : 𝐴 → 𝑇(𝐴)")).toBe(true);
    expect(math.isFormulaText("(𝑇,𝜂,𝜇) 𝒞︀")).toBe(true);
  });

  it("纯数学行判定为公式", () => {
    expect(math.isPureMathRow("𝑡 𝑇 Γ")).toBe(true);
    expect(math.isPureMathRow("Gamma context")).toBe(false);
  });

  it("正文段落不判定为整段公式", () => {
    expect(
      math.isFormulaText(
        "In the simply typed lambda calculus (STLC) [20, 21], a typing judgment states that",
      ),
    ).toBe(false);
    expect(
      math.isFormulaText(
        "term has type under context . An effect system refines the type to describe what side effects",
      ),
    ).toBe(false);
    expect(math.isFormulaText("A computation may produce, yielding judgments of the form")).toBe(false);
  });

  it("网址与普通冒号不参与公式判定", () => {
    expect(math.isFormulaText("See https://example.com/path for details")).toBe(false);
    expect(math.isFormulaText("The ratio is 3:1 in this measurement")).toBe(false);
  });

  it("句末标点使公式判定失效", () => {
    expect(math.isFormulaText("Γ ⊢ 𝑡 : 𝑇.")).toBe(false);
  });

  it("行数超过三行不判定为公式", () => {
    expect(math.isFormulaText("Γ ⊢ 𝑡 : 𝑇 (1)", { lines: 4 })).toBe(false);
  });
});

describe("MathText 行内片段", () => {
  it("提取正文中的行内数学", () => {
    const text = "the term 𝑡 has type 𝑇 under context Γ";
    const found = math.spans(text).map((span) => text.slice(span.start, span.end));

    expect(found).toContain("𝑡");
    expect(found).toContain("𝑇");
    expect(found).toContain("Γ");
  });

  it("普通正文不产生数学片段", () => {
    expect(math.spans("The term has type under context")).toEqual([]);
  });

  it("网址不产生数学片段", () => {
    expect(math.spans("See https://example.com/path")).toEqual([]);
  });
});
