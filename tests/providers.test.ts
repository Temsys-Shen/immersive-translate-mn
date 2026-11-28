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
  translate(texts: string[], id: string, options?: unknown): Promise<string[]>;
};

type DeviceQueue = {
  submit(texts: string[], target: string): Promise<{ items: Array<{ ok: boolean; text?: string; error?: string }> }>;
  take(owner: string): { id: string; texts: string[]; target: string } | null;
  done(id: string, owner: string, items: unknown[]): boolean;
};

let registry: Registry;
let device: { mapTarget(target: string): string; translate(texts: string[], options?: unknown): Promise<string[]> };
let deviceQueueModule: { create(config?: unknown): DeviceQueue; use(queue: DeviceQueue | null): void };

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
  for (const name of ["Languages", "TextCodec", "HttpTransport", "ProviderRegistry", "DeviceTranslate", "DeviceProvider", "Providers"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  const scope = context as unknown as {
    MNITProviderRegistry: Registry;
    MNITDeviceProvider: typeof device;
    MNITDeviceTranslate: typeof deviceQueueModule;
  };
  registry = scope.MNITProviderRegistry;
  device = scope.MNITDeviceProvider;
  deviceQueueModule = scope.MNITDeviceTranslate;
});

describe("ProviderRegistry", () => {
  it("注册设备、Bing 与 Google 三个服务，不再有自动路由", () => {
    expect(registry.isProvider("auto")).toBe(false);
    expect(registry.listProviders().map((provider) => provider.id).sort()).toEqual(["bing", "device", "google"]);
    expect(registry.resolve("device")[0].label).toBe("Apple 内置");
    expect(registry.resolve("device")[0].limits.maxBatch).toBe(8);
    expect(registry.resolve("google")[0].limits.maxBatch).toBe(1);
    expect(registry.resolve("bing")[0].limits.maxBatch).toBe(20);
  });

  it("拒绝不完整的服务定义", () => {
    expect(() => registry.registerProvider({ id: "broken" })).toThrow("provider 定义不完整");
  });

  it("未知服务标识直接拒绝，不回退到其他服务", async () => {
    await expect(registry.translate(["hello"], "auto")).rejects.toThrow("没有可用的翻译服务");
    await expect(registry.translate(["hello"], "missing")).rejects.toThrow("没有可用的翻译服务");
  });

  it("显式路由仍按顺序回退", async () => {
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

describe("设备翻译服务", () => {
  it("把目标语言映射为 BCP47", () => {
    expect(device.mapTarget("")).toBe("");
    expect(device.mapTarget("auto")).toBe("");
    expect(device.mapTarget("zh")).toBe("zh-Hans");
    expect(device.mapTarget("zh-CN")).toBe("zh-Hans");
    expect(device.mapTarget("zh-tw")).toBe("zh-Hant");
    expect(device.mapTarget("ja")).toBe("ja");
    expect(device.mapTarget("en")).toBe("en");
  });

  it("未装配队列时直接拒绝", async () => {
    deviceQueueModule.use(null);
    await expect(device.translate(["hello"], { targetLang: "zh" })).rejects.toThrow("设备翻译不可用");
  });

  it("原文与目标语言相同时保留原文", async () => {
    const queue = deviceQueueModule.create({});
    deviceQueueModule.use(queue);
    const pending = device.translate(["hello"], { targetLang: "en" });
    const task = queue.take("page")!;
    expect(task.texts).toEqual(["hello"]);
    queue.done(task.id, "page", [{ ok: false, error: "same_language" }]);
    await expect(pending).resolves.toEqual(["hello"]);
    deviceQueueModule.use(null);
  });

  it("系统级错误给出中文说明且不拆分批次", async () => {
    const queue = deviceQueueModule.create({});
    deviceQueueModule.use(queue);
    const pending = device.translate(["hello"], { targetLang: "zh" });
    const task = queue.take("page")!;
    queue.done(task.id, "page", [{ ok: false, error: "not_installed" }]);
    await expect(pending).rejects.toThrow("系统尚未下载该语言，请按系统提示下载");
    await expect(pending.catch((error: Error & { split?: boolean }) => error.split)).resolves.toBe(false);
    deviceQueueModule.use(null);
  });

  it("单条过长按可拆分错误处理", async () => {
    const queue = deviceQueueModule.create({});
    deviceQueueModule.use(queue);
    const pending = device.translate(["hello"], { targetLang: "zh" });
    const task = queue.take("page")!;
    queue.done(task.id, "page", [{ ok: false, error: "too_long" }]);
    const error = await pending.catch((reason: Error & { split?: boolean }) => reason);
    expect((error as Error).message).toBe("该段超过设备翻译的长度上限");
    expect((error as Error & { split?: boolean }).split).toBe(true);
    deviceQueueModule.use(null);
  });
});
