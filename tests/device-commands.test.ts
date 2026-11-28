import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Commands = {
  handle(addon: Record<string, unknown>, name: string, payload?: unknown): unknown;
  fatal(items: unknown[]): boolean;
};

let commands: Commands;

beforeAll(() => {
  const context = vm.createContext({ Promise, Date, JSON, String, Array, Object, Error, Number, Boolean });
  const path = fileURLToPath(new URL("../native/DeviceCommands.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  commands = (context as unknown as { MNITDeviceCommands: Commands }).MNITDeviceCommands;
});

function addon(provider = "device") {
  return { settings: { provider }, deviceSupport: { status: "idle", supported: true } };
}

describe("设备翻译命令", () => {
  it("只处理自己的命令", () => {
    expect(commands.handle(addon(), "getState", {})).toBeNull();
  });

  it("系统不支持时固定为不可用", () => {
    const state = addon();
    commands.handle(state, "deviceSupport", { supported: false });
    expect((state.deviceSupport as { supported: boolean }).supported).toBe(false);
    // 之后的「支持」上报不再改变结论。
    commands.handle(state, "deviceSupport", { supported: true });
    expect((state.deviceSupport as { supported: boolean }).supported).toBe(false);
  });

  it("判定不可用后把选中的服务回落到 Bing", () => {
    const state = addon();
    commands.handle(state, "deviceSupport", { supported: false });
    expect((state.settings as { provider: string }).provider).toBe("bing");
  });

  it("没有选中设备翻译时不改动服务", () => {
    const state = addon("google");
    commands.handle(state, "deviceSupport", { supported: false });
    expect((state.settings as { provider: string }).provider).toBe("google");
  });

  it("回执里出现系统级错误同样固定为不可用", () => {
    const queue = {
      done: () => true,
      take: () => null,
      fail: () => true,
    };
    const state = { ...addon(), deviceQueue: queue };
    commands.handle(state, "deviceDone", { id: "d1", owner: "page", items: [{ ok: false, error: "unsupported_os" }] });
    expect((state.deviceSupport as { supported: boolean }).supported).toBe(false);
    expect((state.settings as { provider: string }).provider).toBe("bing");
  });

  it("单条错误不算系统级不可用", () => {
    const queue = { done: () => true, take: () => null, fail: () => true };
    const state = { ...addon(), deviceQueue: queue };
    commands.handle(state, "deviceDone", { id: "d1", owner: "page", items: [{ ok: false, error: "not_installed" }] });
    expect((state.deviceSupport as { supported: boolean }).supported).toBe(true);
    expect((state.settings as { provider: string }).provider).toBe("device");
  });
});
