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
  cachePages(): number;
  save(): void;
};

type Harness = {
  create(config: { mainPath?: string }): Service;
  files: Map<string, string>;
  directories: string[];
  removed: string[];
  flush(): void;
};

const ADDON_DIR = "/addon";
const DOCUMENT_PATH = "/documents";
const CACHE_PATH = `${DOCUMENT_PATH}/.plugin/top.museday.imtrans/translations.json`;
const LEGACY_PATH = `${ADDON_DIR}/cache/translations.json`;

function setup(legacy?: string): Harness {
  const files = new Map<string, string>();
  const directories: string[] = [];
  const removed: string[] = [];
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
      translate: (texts: string[]) => Promise.resolve(texts.map((text) => `译:${text}`)),
    },
  });
  const path = fileURLToPath(new URL("../native/TranslationService.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  const scope = context as unknown as { MNITTranslationService: { create(config: unknown): Service } };

  return {
    create: (config) => scope.MNITTranslationService.create(config),
    files,
    directories,
    removed,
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
      entries: { "doc|1|5": "旧译文" },
      pages: { "doc|1": true },
    });
    harness = setup(legacy);
    const service = harness.create({ mainPath: ADDON_DIR });

    expect(service.get("doc", 1, "Hello")).toBe("旧译文");
    harness.flush();

    expect(harness.files.has(CACHE_PATH)).toBe(true);
    expect(JSON.parse(harness.files.get(CACHE_PATH) ?? "{}").entries).toEqual({
      "doc|1|5": "旧译文",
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

  it("清除旧缓存迁移后不会再次读回旧记录", async () => {
    const legacy = JSON.stringify({
      version: 1,
      entries: { "doc|1|5": "旧译文" },
      pages: { "doc|1": true },
    });
    harness = setup(legacy);
    const first = harness.create({ mainPath: ADDON_DIR });
    first.clear();

    const second = harness.create({ mainPath: ADDON_DIR });
    expect(second.get("doc", 1, "Hello")).toBe("");
    expect(second.cachePages()).toBe(0);
  });
});
