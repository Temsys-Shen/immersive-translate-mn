import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type TitleApi = { read(dc: unknown): string; clear(): void };

let api: TitleApi;
const docs: Record<string, { docTitle: string }> = {
  "md5-a": { docTitle: "Walkable Streets" },
  "md5-empty": { docTitle: "" },
};

beforeAll(() => {
  const context = vm.createContext({
    console, String, Object, Number, Boolean, JSON, Error,
    Database: {
      sharedInstance: () => ({
        getDocumentById: (md5: string) => docs[md5] ?? null,
      }),
    },
  });
  const path = fileURLToPath(new URL("../native/DocTitle.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  api = (context as unknown as { MNITDocTitle: TitleApi }).MNITDocTitle;
});

describe("DocTitle", () => {
  it("按文档标识读取标题", () => {
    expect(api.read({ docMd5: "md5-a" })).toBe("Walkable Streets");
  });

  it("标题为空时返回空串", () => {
    expect(api.read({ docMd5: "md5-empty" })).toBe("");
  });

  it("文档不存在时返回空串", () => {
    expect(api.read({ docMd5: "md5-missing" })).toBe("");
  });

  it("没有文档标识时返回空串", () => {
    expect(api.read({})).toBe("");
    expect(api.read(null)).toBe("");
  });

  it("同一文档重复读取命中缓存", () => {
    api.clear();
    const dc = { docMd5: "md5-a" };
    expect(api.read(dc)).toBe("Walkable Streets");
    docs["md5-a"] = { docTitle: "Changed" };
    expect(api.read(dc)).toBe("Walkable Streets");
    docs["md5-a"] = { docTitle: "Walkable Streets" };
  });
});
