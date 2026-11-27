import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type FakeFiles = Map<string, string>;

type Cache = {
  root: string;
  key(docMd5: string, pageNo: number, hash: string): string;
  write(name: string, image: unknown): boolean;
  writePng(name: string, image: unknown): boolean;
  read(name: string): unknown;
  readPng(name: string): unknown;
  clearPage(docMd5: string, pageNo: number): number;
  clearDocument(docMd5: string): number;
  clear(): number;
};

type Harness = {
  create(): Cache;
  files: FakeFiles;
  image(): unknown;
  names(): string[];
};

function setup(): Harness {
  const files: FakeFiles = new Map();
  const root = "/cache/pages";

  function names() {
    return [...files.entries()]
      .filter(([path, data]) => path.startsWith(root + "/") && data !== "")
      .map(([path]) => path.slice(root.length + 1).replace(/\.(jpg|png)$/, ""));
  }

  const context = vm.createContext({
    String,
    Boolean,
    Array,
    Object,
    Error,
    MNITTranslationFiles: { cacheRoot: () => "/cache" },
    NSFileManager: {
      defaultManager: () => ({
        createDirectoryAtPathWithIntermediateDirectoriesAttributes: () => true,
        fileExistsAtPath: (path: string) => files.has(path),
        contentsOfDirectoryAtPath: () => [...files.keys()].map((path) => path.slice(root.length + 1)),
      }),
    },
    NSData: {
      data: () => ({
        writeToFileAtomically: (path: string) => {
          files.set(path, "");
          return true;
        },
      }),
      dataWithContentsOfFile: (path: string) => files.get(path) ?? null,
    },
    UIImage: {
      imageWithData: (data: string) => (data ? { image: true } : null),
    },
  });
  const path = fileURLToPath(new URL("../native/PageImageCache.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  const factory = (context as { MNITPageImageCache: { create(config: { mainPath: string }): Cache } })
    .MNITPageImageCache;

  return {
    create: () => factory.create({ mainPath: "/addon" }),
    files,
    image: () => ({
      jpegData: () => ({
        writeToFileAtomically: (target: string) => {
          files.set(target, "JPEG");
          return true;
        },
      }),
      pngData: () => ({
        writeToFileAtomically: (target: string) => {
          files.set(target, "PNG");
          return true;
        },
      }),
    }),
    names,
  };
}

describe("PageImageCache 页图缓存", () => {
  it("精准译文使用 PNG 保留透明背景", () => {
    const harness = setup();
    const cache = harness.create();
    const name = cache.key("doc", 1, "alpha");
    cache.writePng(name, harness.image());

    expect([...harness.files.keys()]).toEqual(["/cache/pages/doc_1_alpha.png"]);
    expect(cache.readPng(name)).toEqual({ image: true });
  });

  it("按页清除只影响同一文档同一页", () => {
    const harness = setup();
    const cache = harness.create();
    cache.write(cache.key("doc", 1, "a"), harness.image());
    cache.write(cache.key("doc", 1, "b"), harness.image());
    cache.write(cache.key("doc", 2, "a"), harness.image());
    cache.write(cache.key("other", 1, "a"), harness.image());

    expect(cache.clearPage("doc", 1)).toBe(2);
    expect(harness.names()).toEqual(["doc_2_a", "other_1_a"]);
  });

  it("按文档清除覆盖该文档所有页，其他文档保留", () => {
    const harness = setup();
    const cache = harness.create();
    cache.write(cache.key("doc", 1, "a"), harness.image());
    cache.write(cache.key("doc", 2, "a"), harness.image());
    cache.write(cache.key("other", 1, "a"), harness.image());

    expect(cache.clearDocument("doc")).toBe(2);
    expect(harness.names()).toEqual(["other_1_a"]);
  });

  it("清除后用空数据覆写，读取视为未命中", () => {
    const harness = setup();
    const cache = harness.create();
    cache.write(cache.key("doc", 1, "a"), harness.image());
    expect(cache.read(cache.key("doc", 1, "a"))).toEqual({ image: true });

    cache.clearPage("doc", 1);

    expect(cache.read(cache.key("doc", 1, "a"))).toBeNull();
  });

  it("缺少文档标识时不清理任何页", () => {
    const harness = setup();
    const cache = harness.create();
    cache.write(cache.key("doc", 1, "a"), harness.image());

    expect(cache.clearPage("", 1)).toBe(0);
    expect(cache.clearDocument("")).toBe(0);
    expect(harness.names()).toEqual(["doc_1_a"]);
  });
});
