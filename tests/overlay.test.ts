import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Overlay = {
  start(): void;
  refresh(): boolean;
  stop(): void;
  snapshot(): { enabled: boolean; page: number };
};

type Settings = { enabled: boolean; provider: string };

function harness(options?: { settings?: Partial<Settings>; withPage?: boolean }) {
  const settings: Settings = {
    enabled: true,
    provider: "auto",
    ...options?.settings,
  };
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
      scheduledTimerWithTimeInterval: () => ({ invalidate() {} }),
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
      create: () => ({
        update: () => ({ translated: 0, pending: 0, error: "", current: 1 }),
        peek: () => false,
        detach: () => {},
        clear: () => {},
        reset: () => {},
        forget: () => {},
      }),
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
    service: {
      get: () => "",
      cachePages: () => 0,
    },
    peekTarget: {},
    hud: () => {},
  });
  return {
    overlay,
    settings,
    advance: (ms: number) => { now += ms; },
    setPage: (value: unknown) => { pageView = value; },
  };
}

describe("TranslationOverlay 生命周期", () => {
  it("启动与刷新不因渲染器池变量遮蔽而抛错", () => {
    const { overlay, advance } = harness({ withPage: true });

    expect(() => overlay.start()).not.toThrow();
    advance(1000);
    expect(() => overlay.refresh()).not.toThrow();
    expect(overlay.snapshot().page).toBe(1);
    expect(overlay.snapshot().enabled).toBe(true);
  });

  it("停止后再次启动保持可用", () => {
    const { overlay } = harness();

    overlay.start();
    overlay.stop();
    expect(() => overlay.start()).not.toThrow();
  });

});
