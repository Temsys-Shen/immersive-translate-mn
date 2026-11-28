import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Languages = {
  AUTO: string;
  DEFAULT_SOURCE: string;
  DEFAULT_TARGET: string;
  normalize(value: unknown): string;
  source(value: unknown, fallback?: string): string;
  target(value: unknown, fallback?: string): string;
  codeFor(service: string, value: unknown): string;
  label(value: unknown): string;
  typstLang(value: unknown): string;
  hanShare(text: string): number;
  hasLetters(text: string): boolean;
  proseShare(text: string): number;
  needsTranslation(text: string, source: unknown, target: unknown): boolean;
  list(): Array<{ code: string; label: string }>;
};

let languages: Languages;

beforeAll(() => {
  const context = vm.createContext({ String, Array, Object, Error });
  const path = fileURLToPath(new URL("../native/Languages.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  languages = (context as unknown as { MNITLanguages: Languages }).MNITLanguages;
});

describe("语言映射", () => {
  it("把旧写法归一到规范代码", () => {
    expect(languages.normalize("zh")).toBe("zh-Hans");
    expect(languages.normalize("zh-CN")).toBe("zh-Hans");
    expect(languages.normalize("zh-TW")).toBe("zh-Hant");
    expect(languages.normalize("zh-HK")).toBe("zh-Hant");
    expect(languages.normalize("EN-US")).toBe("en");
    expect(languages.normalize("nonsense")).toBe("");
  });

  it("源语言允许自动，目标语言不接受自动", () => {
    expect(languages.source("auto")).toBe("auto");
    expect(languages.target("auto")).toBe("zh-Hans");
    expect(languages.source("")).toBe("en");
    expect(languages.target("")).toBe("zh-Hans");
  });

  it("按服务给出各自的写法", () => {
    expect(languages.codeFor("bing", "zh-Hans")).toBe("zh-Hans");
    expect(languages.codeFor("google", "zh-Hans")).toBe("zh-CN");
    expect(languages.codeFor("google", "zh-Hant")).toBe("zh-TW");
    expect(languages.codeFor("device", "zh-Hant")).toBe("zh-Hant");
    expect(languages.codeFor("bing", "auto")).toBe("");
  });

  it("给出界面标签与 Typst 语言标记", () => {
    expect(languages.label("zh-Hans")).toBe("简体中文");
    expect(languages.label("auto")).toBe("自动");
    expect(languages.typstLang("zh-Hant")).toBe("zh");
    expect(languages.typstLang("ja")).toBe("ja");
  });

  it("原文已是目标语言时不翻译", () => {
    expect(languages.needsTranslation("这是中文原文。", "auto", "zh-Hans")).toBe(false);
    expect(languages.needsTranslation("这是中文原文。", "en", "zh-Hans")).toBe(false);
    expect(languages.needsTranslation("Good morning", "en", "zh-Hans")).toBe(true);
    // 源语言与目标语言相同，原文本身就是译文。
    expect(languages.needsTranslation("Good morning", "en", "en")).toBe(false);
    // 简繁转换要真的送出去。
    expect(languages.needsTranslation("这是中文原文。", "auto", "zh-Hant")).toBe(true);
  });

  it("公式密集的段落按汉字占比判断", () => {
    const mixed = "定理 3.1 说明 $\\alpha + \\beta = \\gamma$ 成立，因此 f(x) 连续。";
    expect(languages.hanShare(mixed)).toBeGreaterThan(0.5);
    expect(languages.needsTranslation(mixed, "auto", "zh-Hans")).toBe(false);
    expect(languages.hanShare("Plain English sentence with 1 symbol.")).toBe(0);
  });

  it("中文夹大量行内公式仍然判为中文", () => {
    const dense = "其右侧是 [b, u] 的幸存步骤自行产生的，γ^{u+1} ≈ (Ψt ∘ Φt) 及其余项，因此 f 连续。";
    expect(languages.hanShare(dense)).toBeGreaterThan(0.2);
    expect(languages.needsTranslation(dense, "auto", "zh-Hans")).toBe(false);
  });

  it("公式行与编号行不送交系统", () => {
    // 中文文档里的公式行没有汉字，交给系统只会被猜成别的语种。
    expect(languages.needsTranslation("γ^{u+1} ≈ (Ψt ∘ Φt)", "auto", "zh-Hans")).toBe(false);
    expect(languages.needsTranslation("dom(σt) ∩ im(δt) = 0", "auto", "zh-Hans")).toBe(false);
    expect(languages.needsTranslation("映射 σt : dom(σt) → im(σt)", "auto", "zh-Hans")).toBe(false);
    expect(languages.needsTranslation("(2) 条使纤程提供这样的 k 是唯一可以移动的", "auto", "zh-Hans")).toBe(false);
  });

  it("纯符号与公式片段不送去翻译", () => {
    expect(languages.hasLetters("3.1 + 2.7 = 5.8")).toBe(false);
    expect(languages.needsTranslation("3.1 + 2.7 = 5.8", "auto", "zh-Hans")).toBe(false);
    expect(languages.needsTranslation("γ^{u+1} ≈ (Ψt ∘ Φt)", "auto", "zh-Hans")).toBe(false);
    expect(languages.proseShare("γ^{u+1} ≈ (Ψt ∘ Φt)")).toBeLessThan(0.5);
    expect(languages.proseShare("dom(σt) ∩ im(δt) = 0")).toBeLessThan(0.5);
    expect(languages.proseShare("This is a normal English sentence.")).toBeGreaterThan(0.5);
  });

  it("清单不含自动项", () => {
    const list = languages.list();
    expect(list.every((item) => item.code !== "auto")).toBe(true);
    expect(list.some((item) => item.code === "zh-Hans")).toBe(true);
  });
});
