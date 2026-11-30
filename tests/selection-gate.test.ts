import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Gate = {
  blocked(settings: { enabled?: boolean } | null | undefined): boolean;
};

let gate: Gate;

beforeAll(() => {
  const context = vm.createContext({ console, Boolean, Object });
  const path = fileURLToPath(new URL("../native/SelectionGate.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  gate = (context as unknown as { MNITSelectionGate: Gate }).MNITSelectionGate;
});

describe("SelectionGate", () => {
  it("全文翻译开启时选区浮层让位", () => {
    expect(gate.blocked({ enabled: true })).toBe(true);
  });

  it("全文翻译关闭时选区浮层照常出现", () => {
    expect(gate.blocked({ enabled: false })).toBe(false);
  });

  it("设置缺失时按未开启处理", () => {
    expect(gate.blocked(null)).toBe(false);
    expect(gate.blocked(undefined)).toBe(false);
  });
});
