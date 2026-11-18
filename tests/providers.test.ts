import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Provider = {
  id: string;
  label: string;
  capabilities: { batch: boolean; nativeGlossary: boolean; context: boolean };
  limits: { maxBatch: number; maxChars: number };
};

type Registry = {
  registerProvider(definition: Record<string, unknown>): Provider;
  registerRoute(id: string, providerIds: string[]): void;
  isProvider(id: string): boolean;
  resolve(id: string): Provider[];
  listProviders(): Provider[];
  translate(texts: string[], id: string): Promise<string[]>;
};

let registry: Registry;

beforeAll(() => {
  const context = vm.createContext({
    Promise,
    JSON,
    String,
    Array,
    Object,
    Error,
    RegExp,
    Math,
    Number,
    isFinite,
  });
  for (const name of ["ProviderRegistry", "Providers"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  registry = (context as unknown as { MNITProviderRegistry: Registry }).MNITProviderRegistry;
});

describe("ProviderRegistry", () => {
  it("注册内置服务与自动路由", () => {
    expect(registry.isProvider("auto")).toBe(true);
    expect(registry.resolve("auto").map((provider) => provider.id)).toEqual(["bing", "google"]);
    expect(registry.resolve("google")[0].limits.maxBatch).toBe(1);
    expect(registry.resolve("bing")[0].limits.maxBatch).toBe(20);
  });

  it("拒绝不完整的服务定义", () => {
    expect(() => registry.registerProvider({ id: "broken" })).toThrow("provider 定义不完整");
  });

  it("按路由顺序回退到可用服务", async () => {
    registry.registerProvider({
      id: "failing",
      translate: () => Promise.reject(new Error("down")),
    });
    registry.registerProvider({
      id: "working",
      translate: (texts: string[]) => Promise.resolve(texts.map((text) => `译:${text}`)),
    });
    registry.registerRoute("fallback-test", ["failing", "working"]);

    await expect(registry.translate(["hello"], "fallback-test")).resolves.toEqual(["译:hello"]);
  });

  it("未知服务标识不进入注册表", () => {
    expect(registry.isProvider("missing")).toBe(false);
    expect(registry.resolve("missing")).toEqual([]);
  });
});
