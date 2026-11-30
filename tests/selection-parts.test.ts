import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type LoadingApi = {
  create(target: unknown): { start(): void; stop(): void; isRunning(): boolean; advance(seconds: number): void };
};

let loading: LoadingApi;

const keys = {
  hash(value: string): string {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
      hash = (hash * 31 + value.charCodeAt(index)) | 0;
    }
    return "h" + String(hash);
  },
};

const languages = {
  label(value: string): string {
    return value === "zh-Hans" ? "简体中文" : value;
  },
};

beforeAll(() => {
  const context = vm.createContext({
    console, Math, Number, isFinite, Object, Array, Boolean, String, Date, JSON, Error, RegExp,
  });
  const scope = context as unknown as Record<string, unknown>;
  scope["MNITTranslationKeys"] = keys;
  scope["MNITLanguages"] = languages;
  scope["NSTimer"] = {
    scheduledTimerWithTimeInterval(_seconds: number, _repeat: boolean, callback: () => void) {
      return { invalidate() { callback(); } };
    },
  };
  for (const name of ["SelectionLoading"]) {
    const path = fileURLToPath(new URL("../native/" + name + ".js", import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  loading = scope["MNITSelectionLoading"] as unknown as LoadingApi;
});

describe("SelectionLoading", () => {
  it("启动与停止成对，停止后透明度复位", () => {
    const target = { bounds: { x: 0, y: 0, width: 200, height: 40 }, sweepFrame: null as unknown, alpha: 1 };
    const instance = loading.create(target) as { start(): void; stop(): void; isRunning(): boolean; advance(s: number): void };
    instance.start();
    expect(instance.isRunning()).toBe(true);
    instance.advance(0.3);
    instance.stop();
    expect(instance.isRunning()).toBe(false);
    expect(target.alpha).toBe(1);
  });

  it("重复启动不会叠加计时器", () => {
    const target = { bounds: { x: 0, y: 0, width: 200, height: 40 }, sweepFrame: null as unknown, alpha: 1 };
    const instance = loading.create(target) as { start(): void; stop(): void; isRunning(): boolean };
    instance.start();
    instance.start();
    expect(instance.isRunning()).toBe(true);
    instance.stop();
  });
});