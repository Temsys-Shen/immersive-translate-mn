import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Store = {
  start(): { status: string; bytes: number; error: string };
  status(): { status: string; bytes: number; error: string; loaded: boolean };
  data(): unknown;
  markLoaded(): void;
  usable(): boolean;
};

type StoreModule = {
  create(config: { mainPath?: string }): Store;
  use(store: Store | null): void;
  usable(): boolean;
  MIN_BYTES: number;
  SOURCES: string[];
};

type Commands = {
  handle(addon: Record<string, unknown>, name: string, payload?: unknown): unknown;
};

let commands: Commands;

const BIG = 12 * 1024 * 1024;

// 每个用例都从干净的桥接对象开始：字体下载只走一次真实的网络路径。
function harness(options: { cached?: number; downloads?: Array<{ error?: string; bytes?: number }> } = {}) {
  const downloads: string[] = [];
  const published: Array<{ key: string; type: string; size: number }> = [];
  const invalidated = { count: 0 };
  const queued = (options.downloads || [{ bytes: BIG }]).slice();
  const files = new Map<string, number>();
  if (options.cached) files.set("/documents/.plugin/top.museday.imtrans/fonts/NotoSerifSC-Regular.ttf", options.cached);

  const context = vm.createContext({
    Promise,
    Date,
    JSON,
    String,
    Number,
    Boolean,
    Array,
    Object,
    Error,
    isFinite,
    console: { log() {} },
    Application: { sharedInstance: () => ({ documentPath: "/documents" }) },
    NSFileManager: {
      defaultManager: () => ({
        createDirectoryAtPathWithIntermediateDirectoriesAttributes: () => true,
      }),
    },
    NSData: {
      dataWithContentsOfFile: (path: string) => {
        const size = files.get(path);
        return size ? { length: () => size } : null;
      },
    },
    MNITTranslationFiles: {
      cacheRoot: (config: { mainPath?: string }) => (config.mainPath || "/documents") + "/.plugin/top.museday.imtrans",
    },
    MNITTrace: { write: () => undefined },
    MNITHttpTransport: {
      byteLength: (data: { length?: unknown } | null) => {
        if (!data) return 0;
        const value = data.length;
        return Number(typeof value === "function" ? (value as () => number).call(data) : value) || 0;
      },
      download: (url: string, path: string) => {
        downloads.push(url);
        const next = queued.shift() || { error: "no-more-sources" };
        if (!next.error && Number(next.bytes) >= 0) files.set(path, Number(next.bytes));
        return Promise.resolve(next);
      },
    },
  });
  for (const name of ["FontStore", "FontCommands"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  }
  const api = (context as unknown as { MNITFontStore: StoreModule }).MNITFontStore;
  const handle = (context as unknown as { MNITFontCommands: Commands }).MNITFontCommands;

  const panel = {
    putMedia(key: string, data: { length?: unknown }, type: string) {
      published.push({ key, type, size: api.MIN_BYTES });
      void data;
      return true;
    },
  };
  const addon: Record<string, unknown> = {
    panelBridge: panel,
    fontStore: api.create({ mainPath: "/documents" }),
    overlay: { invalidate: () => { invalidated.count += 1; } },
  };
  return { api, handle, addon, downloads, published, invalidated, files };
}

const flush = async () => { for (let index = 0; index < 12; index++) await Promise.resolve(); };

beforeAll(() => {
  commands = harness().handle;
});

describe("补字字体缓存", () => {
  it("缓存已存在时直接可用，不再联网", async () => {
    const local = harness({ cached: BIG });
    const created = local.api.create({ mainPath: "/documents" });
    expect(created.start().status).toBe("ready");
    await flush();
    expect(local.downloads).toEqual([]);
    expect(created.usable()).toBe(false);
  });

  it("缓存小于下限时重新下载", async () => {
    const local = harness({ cached: 1024, downloads: [{ bytes: BIG }] });
    const created = local.api.create({ mainPath: "/documents" });
    expect(created.start().status).toBe("pending");
    await flush();
    expect(local.downloads).toHaveLength(1);
    expect(created.status().status).toBe("ready");
    expect(created.status().bytes).toBe(BIG);
  });

  it("首个源失败后换下一个源", async () => {
    const local = harness({ downloads: [{ error: "HTTP 500" }, { bytes: BIG }] });
    const created = local.api.create({ mainPath: "/documents" });
    created.start();
    await flush();
    expect(local.downloads).toEqual(local.api.SOURCES);
    expect(created.status().status).toBe("ready");
  });

  it("全部源失败时记下失败原因", async () => {
    const local = harness({ downloads: [{ error: "HTTP 500" }, { error: "HTTP 404" }] });
    const created = local.api.create({ mainPath: "/documents" });
    created.start();
    await flush();
    expect(created.status().status).toBe("failed");
    expect(created.status().error).toBe("HTTP 404");
  });

  it("下载内容不足下限时不认作可用", async () => {
    const local = harness({ downloads: [{ bytes: 4096 }, { bytes: 4096 }] });
    const created = local.api.create({ mainPath: "/documents" });
    created.start();
    await flush();
    expect(created.status().status).toBe("failed");
  });
});

describe("补字字体命令", () => {
  it("只处理自己的命令", () => {
    expect(commands.handle({}, "getState", {})).toBeNull();
  });

  it("就绪后把字节放进媒体缓存", async () => {
    const local = harness({ cached: BIG });
    const state = local.handle.handle(local.addon, "fontState", {}) as { status: string; media: boolean };
    expect(state.status).toBe("ready");
    expect(state.media).toBe(true);
    expect(local.published).toEqual([{ key: "cjk-font", type: "font/ttf", size: local.api.MIN_BYTES }]);
  });

  it("下载期间报告 pending，不重复发起下载", async () => {
    const local = harness({ downloads: [{ bytes: BIG }] });
    const first = local.handle.handle(local.addon, "fontState", {}) as { status: string };
    const second = local.handle.handle(local.addon, "fontState", {}) as { status: string };
    expect(first.status).toBe("pending");
    expect(second.status).toBe("pending");
    await flush();
    expect(local.downloads).toHaveLength(1);
  });

  it("面板装载字体后标记可用，同一个面板只重做一次区域图", () => {
    const local = harness({ cached: BIG });
    local.handle.handle(local.addon, "fontState", {});
    local.handle.handle(local.addon, "fontLoaded", { owner: "page-a" });
    local.handle.handle(local.addon, "fontLoaded", { owner: "page-a" });
    expect((local.addon.fontStore as Store).usable()).toBe(true);
    expect(local.invalidated.count).toBe(1);
  });

  it("内容无效时清掉缓存并记录失败", async () => {
    const local = harness({ cached: BIG });
    const created = local.addon.fontStore as Store & { reject(reason?: string): void };
    local.handle.handle(local.addon, "fontState", {});
    local.handle.handle(local.addon, "fontReject", { reason: "字体文件无效" });
    expect(created.status().status).toBe("failed");
    expect(created.status().error).toBe("字体文件无效");
    expect(created.data()).toBeNull();
    await flush();
  });

  it("另一个面板首次装载字体时再重做一次", () => {
    const local = harness({ cached: BIG });
    local.handle.handle(local.addon, "fontLoaded", { owner: "page-a" });
    local.handle.handle(local.addon, "fontLoaded", { owner: "host-b" });
    expect(local.invalidated.count).toBe(2);
  });
});
