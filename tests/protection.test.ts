import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Token = {
  token: string;
  kind: "math" | "glossary";
  source: string;
  target: string;
};

type Protection = {
  protect(text: string, entries: Array<{ source: string; target: string }>): {
    text: string;
    tokens: Token[];
    skipped: boolean;
  };
  restore(translated: string, tokens: Token[]): { ok: boolean; text: string };
  restoreDetailed(translated: string, tokens: Token[]): {
    ok: boolean;
    text: string;
    missing: Token[];
    duplicated: Token[];
  };
};

let protection: Protection;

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
  for (const name of ["MathText", "Glossary", "TextProtection"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  protection = (context as unknown as { MNITTextProtection: Protection }).MNITTextProtection;
});

describe("TextProtection 数学与术语保护", () => {
  it("数学片段命中并还原原文", () => {
    const result = protection.protect("the term 𝑡 has type", []);

    expect(result.skipped).toBe(false);
    expect(result.tokens).toHaveLength(1);
    expect(result.tokens[0].kind).toBe("math");

    const restored = protection.restore("译:term @%0%@ has type", result.tokens);
    expect(restored).toEqual({ ok: true, text: "译:term 𝑡 has type" });
  });

  it("术语与数学分别保护并还原", () => {
    const result = protection.protect("model 𝑇 dataset", [
      { source: "model", target: "模型" },
      { source: "dataset", target: "数据集" },
    ]);

    expect(result.tokens.map((token) => token.kind)).toEqual(["glossary", "math", "glossary"]);
    expect(result.text).toBe("@%0%@ @%1%@ @%2%@");

    const restored = protection.restore("@%0%@ @%1%@ @%2%@", result.tokens);
    expect(restored.ok).toBe(true);
    expect(restored.text).toBe("模型 𝑇 数据集");
  });

  it("术语与数学重叠时数学优先", () => {
    const result = protection.protect("Transformer 𝑇", [
      { source: "Transformer 𝑇", target: "变压器𝑇" },
    ]);

    expect(result.tokens).toHaveLength(1);
    expect(result.tokens[0].kind).toBe("math");
    expect(result.tokens[0].source).toBe("𝑇");
  });

  it("原文含候选标记时切换标记组", () => {
    const result = protection.protect("@% model", [
      { source: "model", target: "模型" },
    ]);

    expect(result.skipped).toBe(false);
    expect(result.text).toContain("@ @0# #");
  });

  it("全部候选标记冲突时跳过保护", () => {
    const result = protection.protect("@% %@ @ @ # # \uE000 \uE001 model", [
      { source: "model", target: "模型" },
    ]);

    expect(result.skipped).toBe(true);
    expect(result.tokens).toHaveLength(0);
  });

  it("数学占位符丢失时还原失败", () => {
    const result = protection.protect("the term 𝑡", []);
    const restored = protection.restoreDetailed("译:term 缺少标记", result.tokens);

    expect(restored.ok).toBe(false);
    expect(restored.missing).toHaveLength(1);
    expect(restored.missing[0].kind).toBe("math");
  });

  it("术语占位符丢失时还原失败", () => {
    const result = protection.protect("model", [
      { source: "model", target: "模型" },
    ]);
    const restored = protection.restoreDetailed("译:缺少标记", result.tokens);

    expect(restored.ok).toBe(false);
    expect(restored.missing).toHaveLength(1);
    expect(restored.missing[0].kind).toBe("glossary");
  });

  it("占位符重复出现时还原失败", () => {
    const result = protection.protect("model", [
      { source: "model", target: "模型" },
    ]);
    const restored = protection.restoreDetailed("@%0%@ 和 @%0%@", result.tokens);

    expect(restored.ok).toBe(false);
    expect(restored.duplicated).toHaveLength(1);
  });

  it("没有命中时保持原文", () => {
    const result = protection.protect("plain text", []);

    expect(result.text).toBe("plain text");
    expect(result.tokens).toHaveLength(0);
    expect(result.skipped).toBe(false);
  });
});
