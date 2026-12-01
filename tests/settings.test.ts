import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Settings = {
  DEFAULTS: { provider: string; fontScale: number; panelMode: string; peekAnchor: number; precisionScope: string; sourceLang: string; targetLang: string };
  normalize(value: unknown): {
    enabled: boolean;
    provider: string;
    fontScale: number;
    panelMode: string;
    peekAnchor: number;
    precisionScope: string;
    sourceLang: string;
    targetLang: string;
  };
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
  for (const name of ["Languages", "Settings", "TranslationKeys"]) {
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
    expect(result.provider).toBe("bing");
    expect(result.panelMode).toBe("workspace");
  });

  it("把停靠点限制在 0 到 7", () => {
    expect(settings.normalize({ peekAnchor: -1 }).peekAnchor).toBe(settings.DEFAULTS.peekAnchor);
    expect(settings.normalize({ peekAnchor: 9 }).peekAnchor).toBe(settings.DEFAULTS.peekAnchor);
    expect(settings.normalize({ peekAnchor: 2 }).peekAnchor).toBe(2);
  });

  it("把字号上限限制在 0.3 到 1", () => {
    expect(settings.normalize({ fontScale: 0.2 }).fontScale).toBe(0.3);
    expect(settings.normalize({ fontScale: 1.4 }).fontScale).toBe(1);
    expect(settings.normalize({ fontScale: 0.9 }).fontScale).toBe(0.9);
  });

  it("旧版最小字号按同值迁移为字号上限", () => {
    expect(settings.normalize({ minScale: 0.55 }).fontScale).toBe(0.55);
  });

  it("语言默认英语与简体中文，旧写法自动归一", () => {
    expect(settings.normalize({}).sourceLang).toBe("en");
    expect(settings.normalize({}).targetLang).toBe("zh-Hans");
    expect(settings.normalize({ sourceLang: "auto", targetLang: "zh" }).targetLang).toBe("zh-Hans");
    expect(settings.normalize({ targetLang: "zh-TW" }).targetLang).toBe("zh-Hant");
    expect(settings.normalize({ sourceLang: "auto" }).sourceLang).toBe("auto");
    expect(settings.normalize({ targetLang: "auto" }).targetLang).toBe("zh-Hans");
    expect(settings.normalize({ targetLang: "nonsense" }).targetLang).toBe("zh-Hans");
  });

  it("精度档只接受仅公式与全部", () => {
    expect(settings.normalize({}).precisionScope).toBe("formula");
    expect(settings.normalize({ precisionScope: "all" }).precisionScope).toBe("all");
    expect(settings.normalize({ precisionScope: "other" }).precisionScope).toBe("formula");
  });

  it("选区用量显示默认关闭", () => {
    expect(settings.normalize({}).selectionShowTokens).toBe(false);
    expect(settings.normalize({ selectionShowTokens: true }).selectionShowTokens).toBe(true);
    expect(settings.normalize({ selectionShowTokens: "1" }).selectionShowTokens).toBe(true);
  });

  it("选区选项默认使用模型与快速渲染", () => {
    const value = settings.normalize({});
    expect(value.selectionModel).toBe(true);
    expect(value.selectionPrecise).toBe(false);
    expect(value.selectionActive).toBe(false);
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
