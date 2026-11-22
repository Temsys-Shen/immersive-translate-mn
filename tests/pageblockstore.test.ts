import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Store = {
  get(docMd5: string, pageNo: number): { status: string; blocks: unknown[]; version: number } | null;
  set(payload: { docMd5: string; pageNo: number; status: string; blocks: unknown[] }): void;
};

const context = vm.createContext({ Math, Number, String, Object, Array, isFinite });
vm.runInContext(
  readFileSync(fileURLToPath(new URL("../native/PageBlockStore.js", import.meta.url)), "utf8"),
  context,
);
const module = (context as unknown as {
  MNITPageBlockStore: { create(onChange?: () => void): Store };
}).MNITPageBlockStore;

describe("PageBlockStore", () => {
  it("按文档页保存识别块并通知精准渲染刷新", () => {
    let refreshes = 0;
    const store = module.create(() => { refreshes += 1; });
    const blocks = [{ text: "paragraph", rect: { x: 10, y: 20, width: 100, height: 30 } }];

    store.set({ docMd5: "doc-a", pageNo: 40, status: "ready", blocks });
    expect(store.get("doc-a", 40)).toMatchObject({ status: "ready", blocks, version: 1 });
    expect(store.get("doc-b", 40)).toBeNull();
    expect(refreshes).toBe(1);
  });

  it("记录接口不可用状态以触发文本层回退", () => {
    const store = module.create();
    store.set({ docMd5: "doc-a", pageNo: 40, status: "unavailable", blocks: [] });

    expect(store.get("doc-a", 40)).toMatchObject({ status: "unavailable", blocks: [], version: 1 });
  });
});
