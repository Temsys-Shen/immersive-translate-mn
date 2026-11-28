import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Queue = {
  submit(texts: string[], target: string): Promise<{ items: Array<{ ok: boolean; text?: string; error?: string }> }>;
  take(owner: string): { id: string; owner: string; texts: string[]; target: string; deadline: number } | null;
  heartbeat(id: string, owner: string): boolean;
  done(id: string, owner: string, items: unknown[]): boolean;
  fail(id: string, owner: string, message: string): boolean;
  pendingCount(): number;
  sweep(): void;
  dispose(): void;
};

let deviceQueue: { create(config?: unknown): Queue };

beforeAll(() => {
  const context = vm.createContext({ Promise, Date, JSON, String, Array, Object, Error, Math, Number, Boolean });
  const path = fileURLToPath(new URL("../native/DeviceTranslate.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  deviceQueue = (context as unknown as { MNITDeviceTranslate: typeof deviceQueue }).MNITDeviceTranslate;
});

const flush = async () => { for (let index = 0; index < 8; index++) await Promise.resolve(); };

describe("设备翻译队列", () => {
  it("按认领顺序派发任务，同一时刻只发放一个", async () => {
    const queue = deviceQueue.create({});
    void queue.submit(["一"], "zh-Hans");
    void queue.submit(["二"], "zh-Hans");

    const first = queue.take("page");
    expect(first?.texts).toEqual(["一"]);
    expect(queue.take("other")).toBeNull();
    queue.done(first!.id, "page", [{ ok: true, text: "one" }]);

    const second = queue.take("page");
    expect(second?.texts).toEqual(["二"]);
    queue.done(second!.id, "page", [{ ok: true, text: "two" }]);
    await flush();
  });

  it("结算后把结果交回提交方", async () => {
    const queue = deviceQueue.create({});
    const pending = queue.submit(["hello"], "zh-Hans");
    const task = queue.take("page")!;
    expect(task.target).toBe("zh-Hans");
    queue.done(task.id, "page", [{ ok: true, text: "你好" }]);
    await expect(pending).resolves.toEqual({ items: [{ ok: true, text: "你好" }] });
  });

  it("非认领方不能结算", async () => {
    const queue = deviceQueue.create({});
    const pending = queue.submit(["hello"], "");
    const task = queue.take("page")!;
    expect(queue.done(task.id, "intruder", [])).toBe(false);
    expect(queue.pendingCount()).toBe(1);
    queue.done(task.id, "page", [{ ok: true, text: "你好" }]);
    await expect(pending).resolves.toEqual({ items: [{ ok: true, text: "你好" }] });
  });

  it("失败回执把错误交给提交方", async () => {
    const queue = deviceQueue.create({});
    const pending = queue.submit(["hello"], "");
    const task = queue.take("page")!;
    queue.fail(task.id, "page", "网络中断");
    await expect(pending).rejects.toThrow("网络中断");
  });

  it("期限已过按超时结算", async () => {
    const queue = deviceQueue.create({ timeoutMs: 20 });
    const pending = queue.submit(["hello"], "");
    queue.take("page");
    await new Promise((resolve) => setTimeout(resolve, 40));
    queue.sweep();
    await expect(pending).rejects.toThrow("设备翻译超时");
    expect(queue.pendingCount()).toBe(0);
  });

  it("拆除时拒绝全部未完成任务", async () => {
    const queue = deviceQueue.create({});
    const pending = queue.submit(["hello"], "");
    queue.dispose();
    await expect(pending).rejects.toThrow("设备翻译已取消");
  });
});
