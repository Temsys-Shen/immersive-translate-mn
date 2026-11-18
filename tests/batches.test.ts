import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Item = { text: string };

type Result = {
  results: Array<{ item: Item; value: string }>;
  failures: Array<{ item: Item; error: Error }>;
};

type Batches = {
  chunk(items: Item[], limits: { maxBatch: number; maxChars: number }): Item[][];
  create(config: {
    provider: string;
    limits: { maxBatch: number; maxChars: number };
    translate(texts: string[]): Promise<string[]>;
  }): { run(items: Item[]): Promise<Result> };
};

let batches: Batches;

beforeAll(() => {
  const context = vm.createContext({
    Promise,
    JSON,
    String,
    Array,
    Object,
    Error,
    Math,
    Number,
  });
  const path = fileURLToPath(new URL("../native/TranslationBatches.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  batches = (context as unknown as { MNITTranslationBatches: Batches }).MNITTranslationBatches;
});

describe("TranslationBatches", () => {
  it("按段落数量与字符上限切批", () => {
    const items = [
      { text: "aaa" },
      { text: "bbb" },
      { text: "ccc" },
      { text: "ddd" },
    ];
    const byCount = batches.chunk(items, { maxBatch: 2, maxChars: 100 });
    const byChars = batches.chunk(items, { maxBatch: 10, maxChars: 6 });

    expect(byCount.map((batch) => batch.length)).toEqual([2, 2]);
    expect(byChars.map((batch) => batch.length)).toEqual([2, 2]);
  });

  it("格式失败时二分拆批并保留全部结果", async () => {
    const calls: number[] = [];
    const runner = batches.create({
      provider: "test",
      limits: { maxBatch: 10, maxChars: 1000 },
      translate: (texts) => {
        calls.push(texts.length);
        if (texts.length > 1) {
          const error = new Error("batch too large") as Error & { split: boolean };
          error.split = true;
          return Promise.reject(error);
        }
        return Promise.resolve(texts.map((text) => `译:${text}`));
      },
    });

    const result = await runner.run([{ text: "a" }, { text: "b" }, { text: "c" }]);

    expect(result.failures).toHaveLength(0);
    expect(result.results.map((entry) => entry.value)).toEqual(["译:a", "译:b", "译:c"]);
    expect(calls).toEqual([3, 2, 1, 1, 1]);
  });

  it("传输错误不拆批", async () => {
    const calls: number[] = [];
    const runner = batches.create({
      provider: "test",
      limits: { maxBatch: 10, maxChars: 1000 },
      translate: (texts) => {
        calls.push(texts.length);
        const error = new Error("HTTP 429") as Error & { split: boolean };
        error.split = false;
        return Promise.reject(error);
      },
    });

    const result = await runner.run([{ text: "a" }, { text: "b" }]);

    expect(result.results).toHaveLength(0);
    expect(result.failures).toHaveLength(2);
    expect(calls).toEqual([2]);
  });

  it("相同请求并发进入时复用同一个进行中任务", async () => {
    let calls = 0;
    let resolveTranslate: ((values: string[]) => void) | null = null;
    const pending = new Promise<string[]>((resolve) => {
      resolveTranslate = resolve;
    });
    const runner = batches.create({
      provider: "test",
      limits: { maxBatch: 10, maxChars: 1000 },
      translate: () => {
        calls++;
        return pending;
      },
    });

    const first = runner.run([{ text: "a" }]);
    const second = runner.run([{ text: "a" }]);
    await Promise.resolve();
    expect(calls).toBe(1);
    resolveTranslate?.(["译:a"]);

    await expect(first).resolves.toMatchObject({
      results: [{ value: "译:a" }],
    });
    await expect(second).resolves.toMatchObject({
      results: [{ value: "译:a" }],
    });
  });
});
