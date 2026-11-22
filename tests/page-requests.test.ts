import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it, vi } from "vitest";

type PageRequests = {
  create(config: {
    service: {
      get: (docMd5: string, pageNo: number, text: string) => string;
      translateBlocks: (blocks: Array<{ id: string; text: string }>, context: unknown) => Promise<{ error: string }>;
    };
    getSettings: () => { provider: string };
    onError: () => void;
  }): {
    request(dc: { docMd5: string }, pageNo: number, blocks: Array<{ id: string; text: string; hasMath: boolean; pureMath: boolean }>): boolean;
  };
};

const context = vm.createContext({ Math, Number, String, Object, Array, Date, Promise, isFinite });
vm.runInContext(
  readFileSync(fileURLToPath(new URL("../native/PageRequests.js", import.meta.url)), "utf8"),
  context,
);
const pageRequests = (context as unknown as { MNITPageRequests: PageRequests }).MNITPageRequests;

describe("快速模式页面翻译请求", () => {
  it("提交带公式标记的段落进行翻译", () => {
    const translateBlocks = vi.fn(() => Promise.resolve({ error: "" }));
    const requests = pageRequests.create({
      service: { get: () => "", translateBlocks },
      getSettings: () => ({ provider: "auto" }),
      onError: () => {},
    });
    const formulaParagraph = {
      id: "mn-7",
      text: "For every x ∈ X, f(x) = y.",
      hasMath: true,
      pureMath: false,
    };

    expect(requests.request({ docMd5: "doc" }, 11, [formulaParagraph])).toBe(true);
    expect(translateBlocks).toHaveBeenCalledWith([formulaParagraph], {
      docMd5: "doc",
      pageNo: 11,
      provider: "auto",
    });
  });
});
