import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Overlay = {
  start(): void;
  refresh(): boolean;
  stop(): void;
  snapshot(): { enabled: boolean; page: number; totalBlocks: number };
};

type Settings = { enabled: boolean; provider: string; mode: string };

type BusyCall = boolean;

function harness(options?: { settings?: Partial<Settings>; withPage?: boolean; precisePending?: number }) {
  const settings: Settings = {
    enabled: true,
    provider: "auto",
    mode: "fast",
    ...options?.settings,
  };
  const busyCalls: BusyCall[] = [];
  const peekPlaceCalls: boolean[] = [];
  const peekDetachCalls: (() => void)[] = [];
  const renderedPages: number[] = [];
  let precisePending = options?.precisePending ?? 0;
  let preciseNotify: (() => void) | null = null;
  let preciseService: unknown;
  type FakeTimer = { interval: number; repeats: boolean; fn: () => void; live: boolean };
  const timers: FakeTimer[] = [];
  const view = { hidden: false, bounds: { x: 0, y: 0, width: 600, height: 800 } };
  const media = { x: 0, y: 0, width: 600, height: 800 };
  let pageView: unknown = options?.withPage ? view : null;
  let hasDocument = true;
  let selectionText = false;
  let now = 0;
  const context = vm.createContext({
    JSON,
    String,
    Array,
    Object,
    Error,
    RegExp,
    Math,
    Number,
    Boolean,
    isFinite,
    Date: { now: () => now },
    Application: {
      sharedInstance: () => ({
        documentPath: "/documents",
        studyController: () => ({
          readerController: {
            currentDocumentController: hasDocument ? {
              docMd5: "doc",
              currPageNo: 1,
              get isSelectionText() { return selectionText; },
              document: { textContentsForPageNo: () => [] },
              view: { subviews: options?.withPage ? [view] : [] },
            } : null,
          },
        }),
      }),
    },
    NSTimer: {
      scheduledTimerWithTimeInterval: (interval: number, repeats: boolean, fn: () => void) => {
        const timer = { interval, repeats, fn, live: true };
        timers.push(timer);
        return {
          invalidate() { timer.live = false; },
        };
      },
    },
    NSUserDefaults: {
      standardUserDefaults: () => ({
        stringForKey: () => "",
        setObjectForKey: () => undefined,
      }),
    },
    MNITPageFinder: {
      listPages: () => (options?.withPage ? [{ pageNo: 1, view }] : []),
      viewport: () => (options?.withPage ? media : null),
      anyMoving: () => false,
      geometryKey: () => "geometry",
      findPage: () => pageView,
      read: (_view: unknown, key: string) => {
        if (key === "rotation") return 0;
        return options?.withPage ? media : null;
      },
      layers: () => [],
      signature: () => "signature",
    },
    MNITGeometry: {
      rect: () => (options?.withPage ? media : null),
      nativeRect: () => (options?.withPage ? media : null),
      union: () => (options?.withPage ? media : null),
      intersect: () => (options?.withPage ? media : null),
    },
    MNITPreciseOverlay: {
      create: (config: { notify?: () => void; preciseService?: unknown }) => {
        preciseNotify = config.notify ?? null;
        preciseService = config.preciseService;
        return {
          update: (_candidates: unknown[], pageNo: number) => {
            renderedPages.push(pageNo);
            return {
              translated: 0,
              pending: precisePending,
              error: "",
              status: precisePending > 0 ? "pending" : "done",
              current: { translated: 1, total: 1 },
            };
          },
          peek: () => false,
          detach: () => {},
          clear: () => {},
          retry: () => {},
        };
      },
    },
    MNITOverlayBounds: {
      windowRect: () => (options?.withPage ? media : null),
      windowBounds: () => (options?.withPage ? media : null),
    },
    MNITPeekControl: {
      create: () => ({
        place(_window: unknown, _region: unknown, visible: boolean) {
          peekPlaceCalls.push(visible);
        },
        hide() {},
        setPressed() {},
        setBusy(value: boolean) { busyCalls.push(value); },
        handleGesture() {},
        handlePanGesture() {},
        detach() { peekDetachCalls.push(() => {}); },
        isVisible: () => false,
        getAnchor: () => 4,
      }),
    },
    MNITOverlayRegion: {
      compute: () => (options?.withPage ? { x: 0, y: 0, width: 600, height: 800, blocks: [] } : null),
    },
    MNITTextLayerDump: { dump: () => undefined },
  });
  for (const name of ["TranslationKeys", "OverlayRender", "OverlayEngine", "TranslationOverlay"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  const scope = context as unknown as {
    MNITOverlay: { create(config: unknown): Overlay };
  };
  const overlay = scope.MNITOverlay.create({
    getWindow: () => null,
    getSettings: () => settings,
    getPageBlocks: () => options?.withPage ? {
      status: "ready",
      blocks: [{ index: 0, text: "Hello", rect: { x: 10, y: 700, width: 100, height: 12 } }],
    } : null,
    service: {
      get: () => "",
      cachePages: () => 0,
    },
    preciseService: { translate: () => Promise.resolve() },
    peekTarget: {},
    hud: () => {},
  });
  return {
    overlay,
    settings,
    busyCalls,
    peekPlaceCalls,
    peekDetachCalls,
    renderedPages,
    setPrecisePending: (value: number) => { precisePending = value; },
    preciseService: () => preciseService,
    notifyPrecise: () => { preciseNotify?.(); },
    fireOnce: () => {
      const timer = timers.filter((item) => !item.repeats && item.live).pop();
      if (!timer) return false;
      timer.live = false;
      timer.fn();
      return true;
    },
    advance: (ms: number) => { now += ms; },
    setPage: (value: unknown) => { pageView = value; },
    setDocument: (value: boolean) => { hasDocument = value; },
    setSelectionText: (value: boolean) => { selectionText = value; },
    hidePage: () => { view.hidden = true; },
  };
}

describe("TranslationOverlay 生命周期", () => {
  it("将视觉翻译回调传递到页面引擎", () => {
    const { preciseService } = harness();
    expect(preciseService()).toHaveProperty("translate");
  });

  it("启动与刷新不因渲染分支合并而抛错", () => {
    const { overlay, advance } = harness({ withPage: true });

    expect(() => overlay.start()).not.toThrow();
    advance(1000);
    expect(() => overlay.refresh()).not.toThrow();
    expect(overlay.snapshot().page).toBe(1);
    expect(overlay.snapshot().totalBlocks).toBe(1);
    expect(overlay.snapshot().enabled).toBe(true);
  });

  it("快速模式与精准模式共用区域渲染", () => {
    const fast = harness({ withPage: true, settings: { mode: "fast" } });
    fast.overlay.start();
    fast.advance(1000);
    expect(fast.overlay.refresh()).toBe(true);
    expect(fast.renderedPages).toEqual([1]);

    const precise = harness({ withPage: true, settings: { mode: "precise" } });
    precise.overlay.start();
    precise.advance(1000);
    expect(precise.overlay.refresh()).toBe(true);
    expect(precise.renderedPages).toEqual([1]);
  });

  it("精准模式正在翻译时眼睛进入呼吸状态，翻译结束退出", () => {
    const { overlay, advance, busyCalls, setPrecisePending } = harness({
      withPage: true,
      settings: { mode: "precise" },
      precisePending: 1,
    });

    overlay.start();
    advance(1000);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(true);

    advance(600);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(true);

    setPrecisePending(0);
    advance(600);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(false);
  });

  it("精准翻译状态一变就安排刷新，不必等下一次轮询", () => {
    const { overlay, advance, busyCalls, setPrecisePending, notifyPrecise, fireOnce } = harness({
      withPage: true,
      settings: { mode: "precise" },
      precisePending: 0,
    });

    overlay.start();
    advance(1000);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(false);

    setPrecisePending(1);
    notifyPrecise();
    expect(fireOnce()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(true);
  });

  it("精准翻译请求期间尚未产生译文时按钮仍由独立模块摆放", () => {
    const { overlay, advance, peekPlaceCalls } = harness({
      withPage: true,
      settings: { mode: "precise" },
      precisePending: 1,
    });

    overlay.start();
    advance(1000);
    expect(overlay.refresh()).toBe(true);
    // 按钮的摆放归 PeekHost 独占，渲染层不再调用 place。
    expect(peekPlaceCalls).toHaveLength(0);
  });

  it("刷新精准模式页面状态时不会卸载眼睛按钮", () => {
    const { overlay, advance, peekDetachCalls, setDocument } = harness({
      withPage: true,
      settings: { mode: "precise" },
      precisePending: 1,
    });

    overlay.start();
    advance(1000);
    expect(overlay.refresh()).toBe(true);
    const detachCount = peekDetachCalls.length;
    setDocument(false);
    expect(overlay.refresh()).toBe(false);
    expect(peekDetachCalls).toHaveLength(detachCount);
  });

  it("快速模式的忙碌动画同样由区域翻译状态决定", () => {
    const { overlay, advance, busyCalls } = harness({
      withPage: true,
      settings: { mode: "fast" },
      precisePending: 1,
    });

    overlay.start();
    advance(1000);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(true);
  });

  it("停止后再次启动保持可用", () => {
    const { overlay } = harness();

    overlay.start();
    overlay.stop();
    expect(() => overlay.start()).not.toThrow();
  });

  it("停止后把忙碌状态复位为假", () => {
    // 关闭全文翻译走的是 stop：按钮必须立即退出呼吸。
    const { overlay, advance, busyCalls, setPrecisePending } = harness({
      withPage: true,
      settings: { mode: "precise" },
      precisePending: 1,
    });

    overlay.start();
    advance(1000);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(true);

    overlay.stop();
    expect(busyCalls[busyCalls.length - 1]).toBe(false);
    setPrecisePending(1);
  });

  it("挂起时把忙碌状态复位为假", () => {
    const { overlay, advance, busyCalls } = harness({
      withPage: true,
      settings: { mode: "precise" },
      precisePending: 1,
    });

    overlay.start();
    advance(1000);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(true);

    overlay.suspend();
    expect(busyCalls[busyCalls.length - 1]).toBe(false);
  });

  it("没有文档时把忙碌状态复位为假", () => {
    const { overlay, advance, busyCalls, setDocument } = harness({
      withPage: true,
      settings: { mode: "precise" },
      precisePending: 1,
    });

    overlay.start();
    advance(1000);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(true);

    setDocument(false);
    expect(overlay.refresh()).toBe(false);
    expect(busyCalls[busyCalls.length - 1]).toBe(false);
  });

  it("进入文字选择状态时把忙碌状态复位为假", () => {
    const { overlay, advance, busyCalls, setSelectionText } = harness({
      withPage: true,
      settings: { mode: "precise" },
      precisePending: 1,
    });

    overlay.start();
    advance(1000);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(true);

    setSelectionText(true);
    expect(overlay.refresh()).toBe(false);
    expect(busyCalls[busyCalls.length - 1]).toBe(false);
  });

  it("页面全部不可见时把忙碌状态复位为假", () => {
    const { overlay, advance, busyCalls, hidePage } = harness({
      withPage: true,
      settings: { mode: "precise" },
      precisePending: 1,
    });

    overlay.start();
    advance(1000);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(true);

    // 页面视图被宿主隐藏：扫描不到候选页，按钮不应继续呼吸。
    hidePage();
    expect(overlay.refresh()).toBe(false);
    expect(busyCalls[busyCalls.length - 1]).toBe(false);
  });
});
