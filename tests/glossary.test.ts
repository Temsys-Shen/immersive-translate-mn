import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Entry = {
  source: string;
  target: string;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  enabled?: boolean;
};

type Glossary = {
  read(path: string): Entry[];
  load(path: string): Entry[];
  normalize(entries: Entry[]): Entry[];
  merge(baseEntries: Entry[], userEntries: Entry[]): Entry[];
  matches(text: string, entries: Entry[]): boolean;
  protect(text: string, entries: Entry[]): {
    text: string;
    tokens: Array<{ token: string; target: string }>;
    skipped: boolean;
  };
  restore(translated: string, tokens: Array<{ token: string; target: string }>): {
    ok: boolean;
    text: string;
  };
  fingerprint(entries: Entry[]): string;
};

const files = new Map<string, string>();
const context = vm.createContext({
  JSON,
  String,
  Array,
  Object,
  RegExp,
  Math,
  Error,
  NSString: {
    stringWithContentsOfFileEncoding: (path: string) => files.get(path) ?? null,
    stringWithContentsOfFile: (path: string) => files.get(path) ?? null,
  },
});
const path = fileURLToPath(new URL("../native/Glossary.js", import.meta.url));
for (const name of ["MathText", "TextProtection"]) {
  const dependency = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
  vm.runInContext(readFileSync(dependency, "utf8"), context);
}
vm.runInContext(readFileSync(path, "utf8"), context);
const glossary = (context as unknown as { MNITGlossary: Glossary }).MNITGlossary;

describe("Glossary", () => {
  it("按长度优先保护多词术语并还原", () => {
    const result = glossary.protect("language model and model", [
      { source: "language model", target: "语言模型" },
      { source: "model", target: "模型" },
    ]);

    expect(result.text).toBe("@%0%@ and @%1%@");
    expect(glossary.restore(result.text, result.tokens)).toEqual({
      ok: true,
      text: "语言模型 and 模型",
    });
  });

  it("支持大小写不敏感匹配", () => {
    const result = glossary.protect("Transformer", [
      { source: "transformer", target: "变压器" },
    ]);

    expect(result.text).toBe("@%0%@");
    expect(glossary.restore(result.text, result.tokens).text).toBe("变压器");
  });

  it("整词匹配不命中词内片段", () => {
    const result = glossary.protect("models", [
      { source: "model", target: "模型", wholeWord: true },
    ]);

    expect(result.tokens).toHaveLength(0);
    expect(result.text).toBe("models");
  });

  it("整词匹配检查全部出现位置", () => {
    expect(glossary.matches("models model", [
      { source: "model", target: "模型", wholeWord: true },
    ])).toBe(true);
  });

  it("占位符与原文冲突时切换候选标记", () => {
    const result = glossary.protect("@% %@ model", [
      { source: "model", target: "模型" },
    ]);

    expect(result.skipped).toBe(false);
    expect(result.tokens).toHaveLength(1);
    expect(result.text).toContain("@ @0# #");
  });

  it("全部候选标记冲突时跳过保护", () => {
    const result = glossary.protect("@% %@ @ @ # # \uE000 \uE001", [
      { source: "model", target: "模型" },
    ]);

    expect(result.skipped).toBe(true);
    expect(result.tokens).toHaveLength(0);
  });

  it("占位符丢失时返回还原失败", () => {
    const result = glossary.restore("译:缺少标记", [
      { token: "@%0%@", target: "模型" },
    ]);

    expect(result.ok).toBe(false);
  });

  it("术语指纹与条目顺序无关，与目标译文相关", () => {
    const left = glossary.fingerprint([
      { source: "Transformer", target: "Transformer" },
      { source: "model", target: "模型" },
    ]);
    const right = glossary.fingerprint([
      { source: "model", target: "模型" },
      { source: "Transformer", target: "Transformer" },
    ]);
    const changed = glossary.fingerprint([
      { source: "Transformer", target: "变换器" },
      { source: "model", target: "模型" },
    ]);

    expect(left).toBe(right);
    expect(changed).not.toBe(left);
  });

  it("从文件读取术语表并过滤空条目", () => {
    files.set("/glossary.json", JSON.stringify({
      version: 1,
      entries: [
        { source: "model", target: "模型" },
        { source: "", target: "空" },
      ],
    }));

    expect(glossary.load("/glossary.json")).toEqual([
      { source: "model", target: "模型", caseSensitive: false, wholeWord: true },
    ]);
  });

  it("合并内置术语与文档术语，文档条目覆盖同源内置条目", () => {
    const merged = glossary.merge(
      [
        { source: "Transformer", target: "Transformer" },
        { source: "dataset", target: "数据集" },
      ],
      [{ source: "transformer", target: "变压器" }],
    );

    expect(merged).toEqual([
      { source: "transformer", target: "变压器", caseSensitive: false, wholeWord: true },
      { source: "dataset", target: "数据集", caseSensitive: false, wholeWord: true },
    ]);
  });

  it("文档中的禁用条目可以移除同源内置术语", () => {
    const merged = glossary.merge(
      [{ source: "dataset", target: "数据集" }],
      [{ source: "dataset", target: "", enabled: false }],
    );

    expect(merged).toEqual([]);
  });
});
