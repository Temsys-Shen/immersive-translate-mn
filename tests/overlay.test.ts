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
  let precisePending = options?.precisePending ?? 0;
  let preciseNotify: (() => void) | null = null;
  let preciseTranslate: unknown;
  type FakeTimer = { interval: number; repeats: boolean; fn: () => void; live: boolean };
  const timers: FakeTimer[] = [];
  const view = { hidden: false, bounds: { x: 0, y: 0, width: 600, height: 800 } };
  const media = { x: 0, y: 0, width: 600, height: 800 };
  const pageView: unknown = options?.withPage ? view : null;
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
        studyController: () => ({
          readerController: {
            currentDocumentController: {
              docMd5: "doc",
              currPageNo: 1,
              isSelectionText: false,
              document: { textContentsForPageNo: () => [] },
              view: { subviews: options?.withPage ? [view] : [] },
            },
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
    MNITTextBlocks: {
      build: () => (options?.withPage
        ? [{ id: "b0", text: "Hello", rect: { x: 10, y: 700, width: 100, height: 12 }, height: 12 }]
        : []),
    },
    MNITPageBlocks: {
      toFastBlocks: (blocks: Array<{ index: number; text: string; rect: Box }>) => blocks.map((block) => ({
        id: `mn-${block.index}`,
        text: block.text,
        rect: block.rect,
        height: block.rect.height,
      })),
    },
    MNITPageRequests: {
      create: () => ({
        request() {},
        prefetch() {},
        cancelPage() {},
        cancelPrefetch() {},
        reset() {},
      }),
    },
    MNITPreciseOverlay: {
      create: (config: { notify?: () => void; translateTypst?: unknown }) => {
        preciseNotify = config.notify ?? null;
        preciseTranslate = config.translateTypst;
        return {
          update: () => ({
            translated: 0,
            pending: precisePending,
            error: "",
            current: { translated: 1, total: 1 },
          }),
          peek: () => false,
          detach: () => {},
          clear: () => {},
          reset: () => {},
          forget: () => {},
        };
      },
    },
    MNITOverlayPages: {
      create: () => ({
        rendererFor: () => ({
          attach() {},
          render: () => ({ translated: 0, clipped: 0 }),
          detach() {},
          hide() {},
          peek() {},
        }),
        release() {},
        each() {},
        clear() {},
      }),
    },
    MNITOverlayBounds: {
      windowRect: () => (options?.withPage ? media : null),
      windowBounds: () => (options?.withPage ? media : null),
    },
    MNITPeekControl: {
      create: () => ({
        place() {},
        hide() {},
        setPressed() {},
        setBusy(value: boolean) { busyCalls.push(value); },
        handleGesture() {},
        handlePanGesture() {},
        detach() {},
        isVisible: () => false,
        getAnchor: () => 4,
      }),
    },
    MNITOverlayRegion: {
      compute: () => (options?.withPage ? { x: 0, y: 0, width: 600, height: 800, blocks: [] } : null),
    },
    MNITRenderer: { create: () => ({}) },
  });
  for (const name of ["OverlayRender", "OverlayEngine", "TranslationOverlay"]) {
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
    translateTypst: () => Promise.resolve({ translations: {} }),
    peekTarget: {},
    hud: () => {},
  });
  return {
    overlay,
    settings,
    busyCalls,
    setPrecisePending: (value: number) => { precisePending = value; },
    preciseTranslate: () => preciseTranslate,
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
  };
}

describe("TranslationOverlay 生命周期", () => {
  it("将视觉翻译回调传递到页面引擎", () => {
    const { preciseTranslate } = harness();
    expect(typeof preciseTranslate()).toBe("function");
  });

  it("启动与刷新不因渲染器池变量遮蔽而抛错", () => {
    const { overlay, advance } = harness({ withPage: true });

    expect(() => overlay.start()).not.toThrow();
    advance(1000);
    expect(() => overlay.refresh()).not.toThrow();
    expect(overlay.snapshot().page).toBe(1);
    expect(overlay.snapshot().totalBlocks).toBe(1);
    expect(overlay.snapshot().enabled).toBe(true);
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

  it("普通模式使用 MarginNote 识别块渲染并停止忙碌动画", () => {
    const { overlay, settings, advance, busyCalls } = harness({
      withPage: true,
      settings: { mode: "precise" },
      precisePending: 1,
    });

    overlay.start();
    advance(1000);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(true);

    settings.mode = "fast";
    advance(600);
    expect(overlay.refresh()).toBe(true);
    expect(busyCalls[busyCalls.length - 1]).toBe(false);
  });

  it("停止后再次启动保持可用", () => {
    const { overlay } = harness();

    overlay.start();
    overlay.stop();
    expect(() => overlay.start()).not.toThrow();
  });

});
