import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

function load(names: string[], extra: Record<string, unknown> = {}) {
  const scope = vm.createContext({ Promise, Date, Math, JSON, Number, String, Object, Array, Error, RegExp, isFinite, ...extra });
  for (const name of names) vm.runInContext(readFileSync(new URL(`../native/${name}.js`, import.meta.url), "utf8"), scope);
  return scope;
}

type Rect = { x: number; y: number; width: number; height: number };
const media = { x: 0, y: 0, width: 600, height: 800 };

type Planner = {
  make(pageBlocks: unknown, media: Rect): {
    regions: Array<{ id: string; text: string; rect: Rect; size: number; topInset: number; formula: boolean }>;
    media: Rect;
  };
  fontSize(rect: Rect, text: string): number;
  unitsOf(text: string): number;
  hasMath(text: string): boolean;
};

function planner(): Planner {
  return load(["Geometry", "MathText", "PrecisePlan"]).MNITPrecisePlan as unknown as Planner;
}

function block(text: string, rect: Rect, index = 0) {
  return { index, text, label: "Text", rect };
}

describe("precise region planning from page blocks", () => {
  it("把块矩形翻到媒体坐标并估算字号", () => {
    const plan = planner().make({ status: "ready", blocks: [block("Hello world prose", { x: 20, y: 100, width: 200, height: 18 })] }, media);
    expect(plan.regions).toHaveLength(1);
    const region = plan.regions[0];
    expect(region.id).toBe("b0");
    expect(region.text).toBe("Hello world prose");
    // 媒体原点在左下，块矩形在右上：y = 800 - 100 - 18。
    expect(region.rect).toEqual({ x: 20, y: 682, width: 200, height: 18 });
    expect(region.size).toBeGreaterThan(4);
    expect(region.topInset).toBe(0);
    expect(region.formula).toBe(false);
  });

  it("含数学字符的块标记为公式块", () => {
    const plan = planner().make({ blocks: [
      block("Let Γ ⊢ 𝑡 : 𝑇 hold here", { x: 10, y: 10, width: 200, height: 20 }, 0),
      block("Ordinary prose", { x: 10, y: 40, width: 200, height: 20 }, 1),
    ] }, media);
    expect(plan.regions.map((region) => region.formula)).toEqual([true, false]);
  });

  it("丢弃空文本、无效矩形与超出页面的块", () => {
    const plan = planner().make({ blocks: [
      block("   ", { x: 10, y: 10, width: 100, height: 20 }, 0),
      { index: 1, text: "bad rect", rect: { x: 10, y: 10, width: 0, height: 20 } },
      { index: 2, text: "no rect" },
      block("outside page", { x: 10, y: 10, width: 900, height: 20 }, 3),
      block("ok", { x: 10, y: 10, width: 100, height: 20 }, 4),
    ] }, media);
    expect(plan.regions.map((region) => region.text)).toEqual(["ok"]);
  });

  it("字号随块面积增大、随文本量减小", () => {
    const api = planner();
    const narrow = api.fontSize({ x: 0, y: 0, width: 100, height: 40 }, "same prose here");
    const wide = api.fontSize({ x: 0, y: 0, width: 400, height: 40 }, "same prose here");
    expect(wide).toBeGreaterThan(narrow);
    const long = api.fontSize({ x: 0, y: 0, width: 400, height: 40 }, "word ".repeat(80));
    expect(long).toBeLessThan(wide);
  });

  it("按加权字符数计量中英文", () => {
    const api = planner();
    expect(api.unitsOf("中文")).toBe(2);
    expect(api.unitsOf("ab")).toBe(1);
    expect(api.hasMath("𝜕Γ ≔ Γ × (Γ → Γ)")).toBe(true);
    expect(api.hasMath("plain english sentence")).toBe(false);
  });
});

const flush = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };

function pageEngine(options: {
  blocks?: unknown;
  composeRegion?: unknown;
  translate?: unknown;
  imageView?: Record<string, unknown>;
  machine?: unknown;
  imageCache?: Record<string, unknown>;
  fireTimers?: boolean;
  repair?: unknown;
  commit?: unknown;
  drop?: unknown;
}) {
  const scope = load(["TranslationKeys", "RepairLoop", "PrecisePage"], {
    MNITGeometry: { nativeRect: () => media },
    MNITPageFinder: { read: () => media },
    MNITPrecisePlan: {
      make: () => options.blocks || { regions: [], media },
    },
    NSTimer: {
      scheduledTimerWithTimeInterval: (_interval: number, _repeats: boolean, fn?: () => void) => {
        if (options.fireTimers && fn) fn();
        return { invalidate: () => {} };
      },
    },
  });
  return scope.MNITPrecisePage.create({
    notify: vi.fn(),
    getSettings: () => ({ precisionScope: "formula", provider: "auto", imageMaxEdge: 1600, mode: "precise" }),
    getPageBlocks: () => ({ status: "ready", digest: "digest", blocks: [] }),
    imageView: options.imageView || { showRegion: vi.fn(), hide: vi.fn() },
    imageCache: options.imageCache || { key: () => "key", readPng: () => null, writePng: vi.fn() },
    typst: { composeRegion: options.composeRegion, cancel: vi.fn() },
    preciseService: {
      signature: () => "v3",
      prune: vi.fn(),
      idle: () => true,
      translate: options.translate,
      machine: options.machine,
      repair: options.repair,
      commit: options.commit,
      drop: options.drop,
    },
  });
}

describe("progressive precise page rendering", () => {
  it("区域译文就绪后显示区域图片", async () => {
    const showRegion = vi.fn();
    const page = { pageNo: 1, docMd5: "doc", pageView: {}, bounds: {} };
    const engine = pageEngine({
      blocks: { regions: [{ id: "a", text: "Source", rect: { x: 1, y: 2, width: 30, height: 20 }, size: 10 }], media },
      imageView: { showRegion, hide: vi.fn() },
      composeRegion: vi.fn().mockResolvedValue({ image: "translation" }),
      translate: async (items: Array<{ id: string }>, options: { onResult: (r: unknown, v: unknown) => void }) => {
        items.forEach((region) => options.onResult(region, { markdown: "译文" }));
      },
    });
    const result = engine.request(page); await flush();
    expect(showRegion).toHaveBeenCalledTimes(1);
    expect(showRegion.mock.calls[0][1]).toBe("a");
    expect(engine.request(page).translated).toBe(1);
    expect(result.total).toBe(1);
  });

  it("跳过区域保留原文，失败区域可重试", async () => {
    const showRegion = vi.fn();
    const regions = ["good", "unsupported", "broken"].map((id) => ({ id, text: id, rect: { x: 1, y: 2, width: 30, height: 20 }, size: 10 }));
    const composeRegion = vi.fn()
      .mockResolvedValueOnce({ image: "success" })
      .mockResolvedValueOnce({ skipped: true, reason: "不支持" })
      .mockRejectedValueOnce(new Error("worker failure"));
    const page = { pageNo: 1, docMd5: "doc", pageView: {}, bounds: {} };
    const engine = pageEngine({
      blocks: { regions, media },
      imageView: { showRegion, hide: vi.fn() },
      composeRegion,
      translate: async (items: Array<{ id: string }>, options: { onResult: (r: unknown, v: unknown) => void }) => {
        items.forEach((region) => options.onResult(region, { markdown: "translated" }));
      },
    });
    engine.request(page); await flush();
    expect(showRegion).toHaveBeenCalledTimes(1);
    expect(composeRegion).toHaveBeenCalledTimes(3);
    const state = engine.request(page);
    expect(state.status).toBe("error");
    expect(state.error).toContain("worker failure");
    composeRegion.mockResolvedValue({ image: "retry" });
    engine.retry(); await flush();
    expect(composeRegion).toHaveBeenCalledTimes(4);
    expect(composeRegion.mock.calls[3][0].region.id).toBe("broken");
    expect(engine.request(page).translated).toBe(2);
  });

  it("排版放弃时改用机翻译文重新排版", async () => {
    const showRegion = vi.fn();
    const regions = [{ id: "a", text: "Source", rect: { x: 1, y: 2, width: 30, height: 20 }, size: 10 }];
    const composeRegion = vi.fn()
      .mockResolvedValueOnce({ skipped: true, reason: "术语占位符缺失或重复" })
      .mockResolvedValueOnce({ image: "fallback" });
    const page = { pageNo: 1, docMd5: "doc", pageView: {}, bounds: {} };
    const engine = pageEngine({
      blocks: { regions, media },
      imageView: { showRegion, hide: vi.fn() },
      composeRegion,
      machine: async () => ({ markdown: "机翻译文", literals: [], plain: true }),
      translate: async (items: Array<{ id: string }>, options: { onResult: (r: unknown, v: unknown) => void }) => {
        items.forEach((region) => options.onResult(region, { markdown: "译文" }));
      },
    });
    engine.request(page); await flush();
    expect(composeRegion).toHaveBeenCalledTimes(2);
    expect(composeRegion.mock.calls[1][0].value.plain).toBe(true);
    expect(showRegion).toHaveBeenCalledTimes(1);
  });


  it("排版失败时把原文、错误译文与编译错误交回模型修正", async () => {
    const showRegion = vi.fn();
    const regions = [{ id: "a", text: "Source", rect: { x: 1, y: 2, width: 30, height: 20 }, size: 10 }];
    const composeRegion = vi.fn()
      .mockRejectedValueOnce(new Error("Typst 编译失败：unknown variable: dom"))
      .mockResolvedValueOnce({ image: "repaired" });
    const repair = vi.fn().mockResolvedValue("$S(n)$");
    const engine = pageEngine({
      blocks: { regions, media },
      imageView: { showRegion, hide: vi.fn() },
      composeRegion,
      repair,
      translate: async (items: Array<{ id: string }>, options: { onResult: (r: unknown, v: unknown) => void }) => {
        items.forEach((region) => options.onResult(region, { markdown: "译文" }));
      },
    });
    engine.request({ pageNo: 1, docMd5: "doc", pageView: {}, bounds: {} }); await flush();
    expect(repair).toHaveBeenCalledTimes(1);
    expect(repair.mock.calls[0][2]).toContain("unknown variable: dom");
    expect(repair.mock.calls[0][1]).toBe("译文");
    expect(showRegion).toHaveBeenCalledTimes(1);
  });

  it("修正三次仍失败时改用翻译服务", async () => {
    const showRegion = vi.fn();
    const regions = [{ id: "a", text: "Source", rect: { x: 1, y: 2, width: 30, height: 20 }, size: 10 }];
    // 前四次是原文与三次修正，全部编译失败；机翻的纯文本随后排版成功。
    let calls = 0;
    const composeRegion = vi.fn().mockImplementation(() => {
      calls += 1;
      return calls <= 4 ? Promise.reject(new Error("Typst 编译失败")) : Promise.resolve({ image: "fallback" });
    });
    const repair = vi.fn().mockResolvedValue("$still bad$");
    const machine = vi.fn().mockResolvedValue({ markdown: "机翻译文", literals: [], plain: true });
    const engine = pageEngine({
      blocks: { regions, media },
      imageView: { showRegion, hide: vi.fn() },
      composeRegion,
      repair,
      machine,
      translate: async (items: Array<{ id: string }>, options: { onResult: (r: unknown, v: unknown) => void }) => {
        items.forEach((region) => options.onResult(region, { markdown: "译文" }));
      },
    });
    engine.request({ pageNo: 1, docMd5: "doc", pageView: {}, bounds: {} }); await flush();
    expect(repair).toHaveBeenCalledTimes(3);
    expect(machine).toHaveBeenCalledTimes(1);
    expect(showRegion).toHaveBeenCalledTimes(1);
  });

  it("排版成功的译文才写入缓存，失败的段落不进缓存", async () => {
    const showRegion = vi.fn();
    // 区域带缓存键：排版失败时这条译文必须从缓存里撤下。
    const regions = [{ id: "a", text: "Source", rect: { x: 1, y: 2, width: 30, height: 20 }, size: 10, key: "cache-key" }];
    const composeRegion = vi.fn().mockRejectedValue(new Error("Typst 编译失败"));
    const commit = vi.fn();
    const drop = vi.fn();
    const engine = pageEngine({
      blocks: { regions, media },
      imageView: { showRegion, hide: vi.fn() },
      composeRegion,
      commit,
      drop,
      repair: vi.fn().mockResolvedValue(""),
      translate: async (items: Array<{ id: string }>, options: { onResult: (r: unknown, v: unknown) => void }) => {
        items.forEach((region) => options.onResult(region, { markdown: "译文" }));
      },
    });
    engine.request({ pageNo: 1, docMd5: "doc", pageView: {}, bounds: {} }); await flush();
    expect(commit).not.toHaveBeenCalled();
    expect(drop).toHaveBeenCalled();
  });
  it("当前页优先，空闲后预取下一页与上一页", async () => {
    const translate = vi.fn(async () => undefined);
    const engine = pageEngine({
      blocks: { regions: [{ id: "a", text: "Source", rect: { x: 1, y: 2, width: 30, height: 20 }, size: 10 }], media },
      translate,
      fireTimers: true,
    });
    engine.request({ pageNo: 5, docMd5: "doc", pageView: {}, bounds: {} });
    await flush();
    const calls = translate.mock.calls.map((call) => call[1] as { pageNo: number; prefetch?: boolean });
    expect(calls[0].pageNo).toBe(5);
    expect(calls.some((call) => call.pageNo === 6 && call.prefetch === true)).toBe(true);
    expect(calls.some((call) => call.pageNo === 4 && call.prefetch === true)).toBe(true);
  });

  it("预取相邻页时渲染图片并写入缓存，但不上屏", async () => {
    const showRegion = vi.fn();
    const composeRegion = vi.fn().mockResolvedValue({ image: "region" });
    const imageCache = { key: () => "cache-key", readPng: () => null, writePng: vi.fn() };
    const engine = pageEngine({
      blocks: { regions: [{ id: "a", text: "Source", rect: { x: 1, y: 2, width: 30, height: 20 }, size: 10 }], media },
      imageView: { showRegion, hide: vi.fn() },
      composeRegion,
      imageCache,
      translate: async (items: Array<{ id: string }>, options: { onResult: (r: unknown, v: unknown) => void }) => {
        items.forEach((region) => options.onResult(region, { markdown: "译文" }));
      },
      fireTimers: true,
    });
    engine.request({ pageNo: 5, docMd5: "doc", pageView: {}, bounds: {} });
    await flush();
    // 当前页 1 张图，相邻两页各 1 张，合计 3 次渲染。
    expect(composeRegion).toHaveBeenCalledTimes(3);
    expect(imageCache.writePng).toHaveBeenCalledTimes(3);
    // 只有当前页上屏。
    expect(showRegion).toHaveBeenCalledTimes(1);
  });

  it("翻页后重放上一页已渲染的区域图片", async () => {
    const showRegion = vi.fn();
    const engine = pageEngine({
      blocks: { regions: [{ id: "a", text: "Source", rect: { x: 1, y: 2, width: 30, height: 20 }, size: 10 }], media },
      imageView: { showRegion, hide: vi.fn() },
      composeRegion: vi.fn().mockResolvedValue({ image: "region" }),
      translate: async (items: Array<{ id: string }>, options: { onResult: (r: unknown, v: unknown) => void }) => {
        items.forEach((region) => options.onResult(region, { markdown: "译文" }));
      },
    });
    engine.request({ pageNo: 3, docMd5: "doc", pageView: {}, bounds: {} });
    await flush();
    expect(showRegion).toHaveBeenCalledTimes(1);

    engine.reset();
    showRegion.mockClear();
    engine.replay({ pageNo: 3, docMd5: "doc", pageView: {}, bounds: {} });
    expect(showRegion).toHaveBeenCalledTimes(1);
    expect(showRegion.mock.calls[0][0]).toBe(3);
    expect(showRegion.mock.calls[0][1]).toBe("a");
  });

  it("页面重置后丢弃迟到的渲染结果", async () => {
    let finish!: (image: unknown) => void;
    const showRegion = vi.fn();
    const engine = pageEngine({
      blocks: { regions: [{ id: "p", text: "Source", rect: { x: 1, y: 2, width: 30, height: 20 }, size: 10 }], media },
      imageView: { showRegion, hide: vi.fn() },
      composeRegion: () => new Promise((resolve) => { finish = resolve; }),
      translate: async (items: Array<{ id: string }>, options: { onResult: (r: unknown, v: unknown) => void }) => {
        items.forEach((region) => options.onResult(region, { markdown: "译文" }));
      },
    });
    engine.request({ pageNo: 1, docMd5: "doc", pageView: {} }); await flush();
    engine.reset(); finish({ image: "late" }); await flush();
    expect(showRegion).not.toHaveBeenCalled();
  });
});
