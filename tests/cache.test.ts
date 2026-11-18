import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeEach, describe, expect, it } from "vitest";

type Service = {
  get(docMd5: string, pageNo: number, text: string): string;
  translateBlocks(
    blocks: Array<{ id: string; text: string }>,
    context: { provider: string; docMd5: string; pageNo: number },
  ): Promise<{ map: Record<string, string>; error: string }>;
  clear(): void;
  clearPage(docMd5: string, pageNo: number): number;
  clearDocument(docMd5: string): number;
  cachePages(): number;
  save(): void;
  reloadGlossary(): void;
};

type GlossaryEntry = {
  source: string;
  target: string;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  enabled?: boolean;
};

type ServiceConfig = {
  mainPath?: string;
  glossaryEntries?: GlossaryEntry[];
  builtinGlossaryEntries?: GlossaryEntry[];
  includeBuiltinGlossary?: boolean;
};

type Harness = {
  create(config: ServiceConfig): Service;
  files: Map<string, string>;
  directories: string[];
  removed: string[];
  calls: string[][];
  flush(): void;
};

const ADDON_DIR = "/addon";
const DOCUMENT_PATH = "/documents";
const CACHE_PATH = `${DOCUMENT_PATH}/.plugin/top.museday.imtrans/translations.json`;
const LEGACY_PATH = `${ADDON_DIR}/cache/translations.json`;

type Translate = (texts: string[]) => Promise<string[]>;

function hashOf(text: string): string {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(16);
}

function setup(legacy?: string, translate?: Translate): Harness {
  const files = new Map<string, string>();
  const directories: string[] = [];
  const removed: string[] = [];
  const calls: string[][] = [];
  let timer: (() => void) | null = null;
  if (legacy !== undefined) files.set(LEGACY_PATH, legacy);

  const context = vm.createContext({
    Promise,
    Date,
    JSON,
    Number,
    String,
    Object,
    Array,
    Error,
    isFinite,
    Application: {
      sharedInstance: () => ({ documentPath: DOCUMENT_PATH }),
    },
    NSString: {
      stringWithContentsOfFileEncoding: (path: string) => files.get(path) ?? null,
      stringWithContentsOfFile: (path: string) => files.get(path) ?? null,
    },
    NSFileManager: {
      defaultManager: () => ({
        fileExistsAtPath: (path: string) => files.has(path) || directories.includes(path),
        createDirectoryAtPathWithIntermediateDirectoriesAttributes: (path: string) => {
          directories.push(path);
          return true;
        },
        removeItemAtPath: (path: string) => {
          removed.push(path);
          return files.delete(path);
        },
      }),
    },
    NSData: {
      dataWithStringEncoding: (payload: string) => ({
        writeToFileAtomically: (path: string) => {
          files.set(path, payload);
          return true;
        },
      }),
    },
    NSTimer: {
      scheduledTimerWithTimeInterval: (_interval: number, _repeats: boolean, callback: () => void) => {
        timer = callback;
        return { invalidate: () => { timer = null; } };
      },
    },
    MNITProviders: {
      translate: (texts: string[]) => {
        calls.push(texts.slice());
        if (translate) return translate(texts);
        return Promise.resolve(texts.map((text) => `译:${text}`));
      },
    },
  });
  for (const name of [
    "AcademicGlossary",
    "MathText",
    "TextProtection",
    "Glossary",
    "TranslationKeys",
    "TranslationBatches",
    "TranslationBlocks",
    "TranslationFiles",
    "TranslationCache",
    "TranslationService",
  ]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  const scope = context as unknown as { MNITTranslationService: { create(config: unknown): Service } };

  return {
    create: (config) => scope.MNITTranslationService.create(config),
    files,
    directories,
    removed,
    calls,
    flush: () => {
      const callback = timer;
      timer = null;
      if (callback) callback();
    },
  };
}

describe("TranslationService 缓存位置", () => {
  let harness: Harness;

  beforeEach(() => {
    harness = setup();
  });

  it("把缓存写到文档目录下的插件目录，不写插件包目录", async () => {
    const service = harness.create({ mainPath: ADDON_DIR });
    await service.translateBlocks([{ id: "a", text: "Hello" }], {
      provider: "auto",
      docMd5: "doc",
      pageNo: 1,
    });
    harness.flush();

    expect(harness.files.has(CACHE_PATH)).toBe(true);
    expect(harness.directories).toContain(`${DOCUMENT_PATH}/.plugin/top.museday.imtrans`);
    expect([...harness.files.keys()].every((path) => !path.startsWith(`${ADDON_DIR}/`))).toBe(true);
  });

  it("只读取一次旧缓存并迁移到新位置", async () => {
    const legacy = JSON.stringify({
      version: 1,
      entries: { "doc|1|f55c314b": "旧译文" },
      pages: { "doc|1": true },
    });
    harness = setup(legacy);
    const service = harness.create({ mainPath: ADDON_DIR });

    expect(service.get("doc", 1, "Hello")).toBe("旧译文");
    harness.flush();

    expect(harness.files.has(CACHE_PATH)).toBe(true);
    expect(JSON.parse(harness.files.get(CACHE_PATH) ?? "{}").entries).toEqual({
      "doc|1|f55c314b": "旧译文",
    });
  });

  it("清除缓存写入空记录，不触碰插件包目录", async () => {
    const service = harness.create({ mainPath: ADDON_DIR });
    await service.translateBlocks([{ id: "a", text: "Hello" }], {
      provider: "auto",
      docMd5: "doc",
      pageNo: 1,
    });
    harness.flush();
    expect(harness.files.has(CACHE_PATH)).toBe(true);

    service.clear();

    expect(JSON.parse(harness.files.get(CACHE_PATH) ?? "{}").entries).toEqual({});
    expect(harness.removed).toEqual([]);
    expect(service.cachePages()).toBe(0);
  });

  it("按页清除只删除当前页，其他页仍然命中", async () => {
    const service = harness.create({ mainPath: ADDON_DIR });
    await service.translateBlocks([{ id: "a", text: "Hello" }], {
      provider: "auto", docMd5: "doc", pageNo: 1,
    });
    await service.translateBlocks([{ id: "b", text: "World" }], {
      provider: "auto", docMd5: "doc", pageNo: 2,
    });
    expect(service.get("doc", 1, "Hello")).toBe("译:Hello");

    expect(service.clearPage("doc", 1)).toBeGreaterThan(0);

    expect(service.get("doc", 1, "Hello")).toBe("");
    expect(service.get("doc", 2, "World")).toBe("译:World");
    expect(service.cachePages()).toBe(1);
  });

  it("按文档清除删除该文档所有页，其他文档不受影响", async () => {
    const service = harness.create({ mainPath: ADDON_DIR });
    await service.translateBlocks([{ id: "a", text: "Hello" }], {
      provider: "auto", docMd5: "doc", pageNo: 1,
    });
    await service.translateBlocks([{ id: "b", text: "World" }], {
      provider: "auto", docMd5: "doc", pageNo: 2,
    });
    await service.translateBlocks([{ id: "c", text: "Other" }], {
      provider: "auto", docMd5: "doc2", pageNo: 1,
    });

    expect(service.clearDocument("doc")).toBeGreaterThan(0);

    expect(service.get("doc", 1, "Hello")).toBe("");
    expect(service.get("doc", 2, "World")).toBe("");
    expect(service.get("doc2", 1, "Other")).toBe("译:Other");
    expect(service.cachePages()).toBe(1);
  });

  it("清除旧缓存迁移后不会再次读回旧记录", async () => {
    const legacy = JSON.stringify({
      version: 1,
      entries: { "doc|1|f55c314b": "旧译文" },
      pages: { "doc|1": true },
    });
    harness = setup(legacy);
    const first = harness.create({ mainPath: ADDON_DIR });
    first.clear();

    const second = harness.create({ mainPath: ADDON_DIR });
    expect(second.get("doc", 1, "Hello")).toBe("");
    expect(second.cachePages()).toBe(0);
  });

  it("相同文本在不同页面复用缓存", async () => {
    const service = harness.create({ mainPath: ADDON_DIR });
    await service.translateBlocks([{ id: "a", text: "Same text" }], {
      provider: "auto",
      docMd5: "doc",
      pageNo: 1,
    });
    await service.translateBlocks([{ id: "b", text: "Same text" }], {
      provider: "auto",
      docMd5: "doc",
      pageNo: 2,
    });

    expect(harness.calls).toHaveLength(1);
    expect(service.get("doc", 2, "Same text")).toBe("译:Same text");
  });

  it("按术语表保护并还原命中术语", async () => {
    harness.files.set(
      `${DOCUMENT_PATH}/.plugin/top.museday.imtrans/glossary.json`,
      JSON.stringify({
        version: 1,
        entries: [{ source: "Transformer", target: "变压器" }],
      }),
    );
    const service = harness.create({ mainPath: ADDON_DIR });
    const result = await service.translateBlocks([{ id: "a", text: "The Transformer model" }], {
      provider: "auto",
      docMd5: "doc",
      pageNo: 1,
    });

    expect(result.error).toBe("");
    expect(result.map.a).toBe("译:The 变压器 model");
  });

  it("术语表变化后不使用旧缓存", async () => {
    const glossaryPath = `${DOCUMENT_PATH}/.plugin/top.museday.imtrans/glossary.json`;
    harness.files.set(glossaryPath, JSON.stringify({
      version: 1,
      entries: [{ source: "Transformer", target: "变压器" }],
    }));
    const service = harness.create({ mainPath: ADDON_DIR });
    await service.translateBlocks([{ id: "a", text: "Transformer model" }], {
      provider: "auto",
      docMd5: "doc",
      pageNo: 1,
    });

    harness.files.set(glossaryPath, JSON.stringify({
      version: 1,
      entries: [{ source: "Transformer", target: "变换器" }],
    }));
    service.reloadGlossary();
    const result = await service.translateBlocks([{ id: "b", text: "Transformer model" }], {
      provider: "auto",
      docMd5: "doc",
      pageNo: 1,
    });

    expect(result.map.b).toBe("译:变换器 model");
    expect(harness.calls).toHaveLength(2);
  });

  it("批级格式失败时二分拆批", async () => {
    harness = setup(undefined, (texts) => {
      if (texts.length > 1) {
        const error = new Error("batch too large") as Error & { split: boolean };
        error.split = true;
        return Promise.reject(error);
      }
      return Promise.resolve(texts.map((text) => `译:${text}`));
    });
    const service = harness.create({ mainPath: ADDON_DIR });
    const result = await service.translateBlocks(
      [
        { id: "a", text: "Alpha" },
        { id: "b", text: "Beta" },
        { id: "c", text: "Gamma" },
      ],
      { provider: "auto", docMd5: "doc", pageNo: 1 },
    );

    expect(result.error).toBe("");
    expect(result.map).toEqual({
      a: "译:Alpha",
      b: "译:Beta",
      c: "译:Gamma",
    });
    expect(harness.calls.map((call) => call.length)).toEqual([3, 2, 1, 1, 1]);
  });

  it("传输错误不拆批并保留错误信息", async () => {
    harness = setup(undefined, () => {
      const error = new Error("HTTP 429") as Error & { split: boolean };
      error.split = false;
      return Promise.reject(error);
    });
    const service = harness.create({ mainPath: ADDON_DIR });
    const result = await service.translateBlocks(
      [
        { id: "a", text: "Alpha" },
        { id: "b", text: "Beta" },
      ],
      { provider: "auto", docMd5: "doc", pageNo: 1 },
    );

    expect(result.map).toEqual({});
    expect(result.error).toBe("HTTP 429");
    expect(harness.calls).toHaveLength(1);
  });

  it("没有文档术语表时使用内置学术术语", async () => {
    const service = harness.create({ mainPath: ADDON_DIR });
    const result = await service.translateBlocks(
      [{ id: "a", text: "large language model" }],
      { provider: "auto", docMd5: "doc", pageNo: 1 },
    );

    expect(result.map.a).toBe("译:大语言模型");
  });

  it("文档术语覆盖内置学术术语", async () => {
    harness.files.set(
      `${DOCUMENT_PATH}/.plugin/top.museday.imtrans/glossary.json`,
      JSON.stringify({
        version: 1,
        entries: [{ source: "transformer", target: "变压器" }],
      }),
    );
    const service = harness.create({ mainPath: ADDON_DIR });
    const result = await service.translateBlocks(
      [{ id: "a", text: "Transformer model" }],
      { provider: "auto", docMd5: "doc", pageNo: 1 },
    );

    expect(result.map.a).toBe("译:变压器 model");
  });

  it("文档术语条目可以禁用内置学术术语", async () => {
    harness.files.set(
      `${DOCUMENT_PATH}/.plugin/top.museday.imtrans/glossary.json`,
      JSON.stringify({
        version: 1,
        entries: [{ source: "dataset", target: "", enabled: false }],
      }),
    );
    const service = harness.create({ mainPath: ADDON_DIR });
    const result = await service.translateBlocks(
      [{ id: "a", text: "dataset" }],
      { provider: "auto", docMd5: "doc", pageNo: 1 },
    );

    expect(result.map.a).toBe("译:dataset");
  });

  it("术语还原失败后改用原文重试并缓存结果", async () => {
    harness = setup(undefined, (texts) => {
      if (texts[0].includes("@%")) return Promise.resolve(["译:缺少标记"]);
      return Promise.resolve(texts.map((text) => `译:${text}`));
    });
    harness.files.set(
      `${DOCUMENT_PATH}/.plugin/top.museday.imtrans/glossary.json`,
      JSON.stringify({
        version: 1,
        entries: [{ source: "Transformer", target: "变压器" }],
      }),
    );
    const service = harness.create({ mainPath: ADDON_DIR });
    const result = await service.translateBlocks(
      [{ id: "a", text: "Transformer" }],
      { provider: "auto", docMd5: "doc", pageNo: 1 },
    );

    expect(result.map.a).toBe("译:Transformer");
    expect(harness.calls).toHaveLength(2);

    await service.translateBlocks(
      [{ id: "b", text: "Transformer" }],
      { provider: "auto", docMd5: "doc", pageNo: 2 },
    );
    expect(harness.calls).toHaveLength(2);
  });

  it("含数学片段的文本不读取旧页级缓存", async () => {
    const legacy = JSON.stringify({
      version: 1,
      entries: { ["doc|1|" + hashOf("the term 𝑡")]: "旧译文" },
      pages: { "doc|1": true },
    });
    harness = setup(legacy);
    const service = harness.create({ mainPath: ADDON_DIR });

    const result = await service.translateBlocks(
      [{ id: "a", text: "the term 𝑡" }],
      { provider: "auto", docMd5: "doc", pageNo: 1 },
    );

    expect(result.map.a).not.toBe("旧译文");
    expect(harness.calls).toHaveLength(1);
  });

  it("不含数学片段的文本仍可读取旧页级缓存", async () => {
    const legacy = JSON.stringify({
      version: 1,
      entries: { ["doc|1|" + hashOf("plain text")]: "旧译文" },
      pages: { "doc|1": true },
    });
    harness = setup(legacy);
    const service = harness.create({ mainPath: ADDON_DIR });

    const result = await service.translateBlocks(
      [{ id: "a", text: "plain text" }],
      { provider: "auto", docMd5: "doc", pageNo: 1 },
    );

    expect(result.map).toEqual({});
    expect(harness.calls).toHaveLength(0);
  });
});
