import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Entry = {
  id: string;
  family: string;
  label: string;
  file: string;
  status: string;
  bytes: number;
  error: string;
  media?: boolean;
  key?: string;
};

type Store = {
  ensure(languages: string[]): unknown;
  state(): { generation: number; entries: Entry[] };
  data(id: string): unknown;
  markLoaded(id: string, owner?: string): boolean;
  loadedIds(): string[];
  signature(): string;
  reject(id: string, reason?: string): unknown;
  retry(): unknown;
  clear(): void;
  pathOf(id: string): string;
};

type StoreModule = {
  create(config: { mainPath?: string }): Store;
  use(store: Store | null): void;
  signature(): string;
  loadedIds(): string[];
};

type FilesModule = {
  dirOf(config: { mainPath?: string }): string;
  inside(parent: string, path: string): boolean;
};

type Commands = {
  handle(addon: Record<string, unknown>, name: string, payload?: unknown): unknown;
};

const ROOT = "/documents/.plugin/top.museday.imtrans";
const BIG = 12 * 1024 * 1024;
const SMALL = 4096;

let commands: Commands;

// 每个用例都从干净的桥接对象开始：字体下载只走一次真实的网络路径。
function harness(options: {
  cached?: Record<string, number>;
  downloads?: Array<{ error?: string; bytes?: number }>;
  cacheRoot?: () => string;
} = {}) {
  const downloads: string[] = [];
  const published: Array<{ key: string; type: string }> = [];
  const invalidated = { count: 0 };
  const queued = (options.downloads || []).slice();
  const files = new Map<string, number>();
  Object.keys(options.cached || {}).forEach((name) => {
    files.set(ROOT + "/fonts/" + name, Number((options.cached || {})[name]));
  });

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
        removeItemAtPathError: (path: string) => files.delete(path),
      }),
    },
    NSData: {
      dataWithContentsOfFile: (path: string) => {
        const size = files.get(path);
        return size ? { length: () => size } : null;
      },
      data: () => ({ writeToFileAtomically: () => true }),
    },
    MNITTranslationFiles: {
      // 缓存根目录由文档目录给出，与插件包目录无关；插件包目录另由 mainPath 表示。
      cacheRoot: options.cacheRoot || (() => ROOT),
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
  for (const name of ["FontCatalog", "FontFiles", "FontStore", "FontCommands"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  }
  const api = (context as unknown as { MNITFontStore: StoreModule }).MNITFontStore;
  const fontFiles = (context as unknown as { MNITFontFiles: FilesModule }).MNITFontFiles;
  const handle = (context as unknown as { MNITFontCommands: Commands }).MNITFontCommands;

  const panel = {
    putMedia(key: string, _data: unknown, type: string) {
      published.push({ key, type });
      return true;
    },
  };
  const addon: Record<string, unknown> = {
    panelBridge: panel,
    fontStore: api.create({ mainPath: "/addon" }),
    settings: { targetLang: "zh-Hans" },
    overlay: { invalidate: () => { invalidated.count += 1; } },
  };
  return { api, fontFiles, handle, addon, downloads, published, invalidated, files };
}

const flush = async () => { for (let index = 0; index < 24; index++) await Promise.resolve(); };

beforeAll(() => {
  commands = harness().handle;
});

describe("字体缓存", () => {
  it("缓存已存在时直接可用，不再联网", async () => {
    const local = harness({ cached: { "NotoSerifSC-Regular.ttf": BIG } });
    const store = local.api.create({ mainPath: "/addon" });
    store.ensure(["zh-Hans"]);
    await flush();
    expect(local.downloads).toEqual([]);
    expect(store.state().entries[0]?.status).toBe("ready");
    expect(store.signature()).toBe("fonts:none");
  });

  it("韩语首次使用时下载对应字体并落到字体目录", async () => {
    const local = harness({ downloads: [{ bytes: BIG }] });
    const store = local.api.create({ mainPath: "/addon" });
    expect(store.ensure(["ko"]).valueOf()).toBeTruthy();
    expect(store.state().entries[0]?.status).toBe("pending");
    await flush();
    expect(local.downloads).toHaveLength(1);
    expect(local.downloads[0]).toContain("notoserifkr");
    expect(store.state().entries[0]?.status).toBe("ready");
    expect(store.pathOf("ko")).toBe(ROOT + "/fonts/NotoSerifKR-Regular.ttf");
    expect(local.files.get(ROOT + "/fonts/NotoSerifKR-Regular.ttf")).toBe(BIG);
  });

  it("首个源失败后换下一个源", async () => {
    const local = harness({ downloads: [{ error: "HTTP 500" }, { bytes: BIG }] });
    const store = local.api.create({ mainPath: "/addon" });
    store.ensure(["ja"]);
    await flush();
    expect(local.downloads).toHaveLength(2);
    expect(local.downloads[0]).toContain("fonts.gstatic.cn");
    expect(local.downloads[1]).toContain("jsdelivr.net");
    expect(store.state().entries[0]?.status).toBe("ready");
  });

  it("全部源失败时记下失败原因", async () => {
    const local = harness({ downloads: [{ error: "HTTP 500" }, { error: "HTTP 404" }, { error: "HTTP 403" }, { error: "HTTP 410" }] });
    const store = local.api.create({ mainPath: "/addon" });
    store.ensure(["ja"]);
    await flush();
    expect(store.state().entries[0]?.status).toBe("failed");
    expect(store.state().entries[0]?.error).toBe("HTTP 410");
  });

  it("下载内容不足下限时不认作可用", async () => {
    const local = harness({ downloads: [{ bytes: SMALL }, { bytes: SMALL }, { bytes: SMALL }, { bytes: SMALL }] });
    const store = local.api.create({ mainPath: "/addon" });
    store.ensure(["ko"]);
    await flush();
    expect(store.state().entries[0]?.status).toBe("failed");
  });

  it("取不到缓存根目录时拒绝下载", async () => {
    const local = harness({ cacheRoot: () => "" });
    const store = local.api.create({ mainPath: "/addon" });
    store.ensure(["ko"]);
    await flush();
    expect(local.downloads).toEqual([]);
    expect(store.state().entries[0]?.status).toBe("failed");
    expect(store.state().entries[0]?.error).toBe("字体目录不可用");
  });

  it("解析结果落在插件包目录内时拒绝下载", async () => {
    const local = harness();
    const store = local.api.create({ mainPath: ROOT });
    expect(local.fontFiles.dirOf({ mainPath: ROOT })).toBe("");
    store.ensure(["ko"]);
    await flush();
    expect(local.downloads).toEqual([]);
    expect(store.state().entries[0]?.status).toBe("failed");
  });

  it("路径判断覆盖同名前缀的目录", () => {
    const local = harness();
    expect(local.fontFiles.inside("/addon", "/addon/fonts/a.ttf")).toBe(true);
    expect(local.fontFiles.inside("/addon", "/addon-other/fonts/a.ttf")).toBe(false);
    expect(local.fontFiles.inside("", "/addon/fonts/a.ttf")).toBe(false);
  });
});

describe("字体命令", () => {
  it("只处理自己的命令", () => {
    expect(commands.handle({}, "getState", {})).toBeNull();
  });

  it("就绪后按字体标识写入媒体缓存", async () => {
    const local = harness({ cached: { "NotoSerifKR-Regular.ttf": BIG } });
    local.addon.settings = { targetLang: "ko" };
    const korean = local.handle.handle(local.addon, "fontState", {}) as { entries: Entry[] };
    expect(korean.entries[0]?.id).toBe("ko");
    expect(korean.entries[0]?.status).toBe("ready");
    expect(korean.entries[0]?.media).toBe(true);
    expect(korean.entries[0]?.key).toBe("font-ko");
    expect(local.published.map((item) => item.key)).toContain("font-ko");
  });

  it("下载期间报告 pending，不重复发起下载", async () => {
    const local = harness({ downloads: [{ bytes: BIG }] });
    local.addon.settings = { targetLang: "ja" };
    const first = local.handle.handle(local.addon, "fontState", {}) as { entries: Entry[] };
    const second = local.handle.handle(local.addon, "fontState", {}) as { entries: Entry[] };
    expect(first.entries[0]?.status).toBe("pending");
    expect(second.entries[0]?.status).toBe("pending");
    await flush();
    expect(local.downloads).toHaveLength(1);
  });

  it("面板装载字体后签名变化，同一个面板只重做一次区域图", () => {
    const local = harness({ cached: { "NotoSerifKR-Regular.ttf": BIG } });
    local.addon.settings = { targetLang: "ko" };
    local.handle.handle(local.addon, "fontState", {});
    const store = local.addon.fontStore as Store;
    expect(store.signature()).toBe("fonts:none");
    local.handle.handle(local.addon, "fontLoaded", { id: "ko", owner: "page-a" });
    local.handle.handle(local.addon, "fontLoaded", { id: "ko", owner: "page-a" });
    expect(store.signature()).toBe("fonts:ko");
    expect(local.invalidated.count).toBe(1);
  });

  it("另一个面板首次装载同一款字体时再重做一次", () => {
    const local = harness({ cached: { "NotoSerifKR-Regular.ttf": BIG } });
    local.addon.settings = { targetLang: "ko" };
    local.handle.handle(local.addon, "fontState", {});
    local.handle.handle(local.addon, "fontLoaded", { id: "ko", owner: "page-a" });
    local.handle.handle(local.addon, "fontLoaded", { id: "ko", owner: "host-b" });
    expect(local.invalidated.count).toBe(2);
  });

  it("内容无效时清掉缓存并记录失败", async () => {
    const local = harness({ cached: { "NotoSerifKR-Regular.ttf": BIG } });
    local.addon.settings = { targetLang: "ko" };
    local.handle.handle(local.addon, "fontState", {});
    const state = local.handle.handle(local.addon, "fontReject", { id: "ko", reason: "字体文件无效" }) as { entries: Entry[] };
    expect(state.entries[0]?.status).toBe("failed");
    expect(state.entries[0]?.error).toBe("字体文件无效");
    expect((local.addon.fontStore as Store).data("ko")).toBeNull();
    await flush();
  });

  it("重试命令让失败的字体重新开始下载", async () => {
    const local = harness({
      downloads: [{ error: "HTTP 500" }, { error: "HTTP 500" }, { error: "HTTP 500" }, { error: "HTTP 500" }, { bytes: BIG }],
    });
    local.addon.settings = { targetLang: "ko" };
    local.handle.handle(local.addon, "fontState", {});
    await flush();
    const store = local.addon.fontStore as Store;
    expect(store.state().entries[0]?.status).toBe("failed");
    local.handle.handle(local.addon, "fontRetry", {});
    await flush();
    expect(store.state().entries[0]?.status).toBe("ready");
  });
});
