import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Settings = {
  DEFAULTS: { provider: string; minScale: number; panelMode: string; peekAnchor: number };
  normalize(value: unknown): { enabled: boolean; provider: string; minScale: number; panelMode: string; peekAnchor: number };
};

type Keys = {
  PIPELINE_VERSION: string;
  hash(text: string): string;
  keyFor(docMd5: string, glossaryHash: string, text: string): string;
};

let settings: Settings;
let keys: Keys;

beforeAll(() => {
  const context = vm.createContext({
    JSON,
    String,
    Array,
    Object,
    Error,
    Math,
    Number,
    Boolean,
    isFinite,
  });
  for (const name of ["Settings", "TranslationKeys"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  const scope = context as unknown as { MNITSettings: Settings; MNITTranslationKeys: Keys };
  settings = scope.MNITSettings;
  keys = scope.MNITTranslationKeys;
});

describe("设置规范化", () => {
  it("缺少字段时使用默认值", () => {
    expect(settings.normalize({})).toEqual({ ...settings.DEFAULTS, enabled: false });
  });

  it("拒绝未知服务与非法面板模式", () => {
    const result = settings.normalize({ provider: "other", panelMode: "full" });
    expect(result.provider).toBe("auto");
    expect(result.panelMode).toBe("workspace");
  });

  it("把停靠点限制在 0 到 7", () => {
    expect(settings.normalize({ peekAnchor: -1 }).peekAnchor).toBe(settings.DEFAULTS.peekAnchor);
    expect(settings.normalize({ peekAnchor: 9 }).peekAnchor).toBe(settings.DEFAULTS.peekAnchor);
    expect(settings.normalize({ peekAnchor: 2 }).peekAnchor).toBe(2);
  });

  it("把最小字号限制在 0.5 到 0.8", () => {
    expect(settings.normalize({ minScale: 0.2 }).minScale).toBe(0.5);
    expect(settings.normalize({ minScale: 0.95 }).minScale).toBe(0.8);
  });
});

describe("缓存键", () => {
  it("包含流水线版本、文档标识、术语指纹与内容键", () => {
    const key = keys.keyFor("doc", "glossary", "text");

    expect(key.startsWith(keys.PIPELINE_VERSION + "|")).toBe(true);
    expect(key).toContain("|doc|glossary|");
  });

  it("相同文本生成相同缓存键", () => {
    expect(keys.keyFor("doc", "glossary", "text")).toBe(keys.keyFor("doc", "glossary", "text"));
  });

  it("导出精准翻译签名所需的 hash", () => {
    expect(keys.hash("a|b")).toBe(keys.hash("a|b"));
    expect(keys.hash("a|b")).not.toBe(keys.hash("a|c"));
  });
});
