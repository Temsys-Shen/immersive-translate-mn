import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

// 选区为空时的行为：取消翻译，面板与按钮一并收起，进行中的请求作废。

type Box = { x: number; y: number; width: number; height: number };

type Service = {
  create(config: Record<string, unknown>): {
    refresh(): boolean;
    toggleActive(): boolean;
    hide(): void;
    snapshot(): { state: string; expanded: boolean; busy: boolean };
    active(): boolean;
  };
};

let ServiceModule: Service;
// 服务在 beforeAll 中创建一次，面板收起次数因此记在同一个 stub 上。
let shared = null as unknown as { calls: { panelHide: number }; settings: Record<string, unknown> };

function stub() {
  const calls = { panelHide: 0, request: 0 };
  // modelReady 需要视觉模型配置，否则请求层不参与。
  const settings: Record<string, unknown> = {
    enabled: false, selectionActive: true, mode: "fast", provider: "bing",
    visionModel: "m", visionApi: "openai", visionApiKey: "k",
  };
  // 面板由 create 返回实例，收起动作记在 calls 上。
  const panel = {
    create: () => ({
      hide: () => { calls.panelHide += 1; },
      detach: () => {},
      show: () => true,
      loading: () => {},
      render: () => {},
      failure: () => {},
      place: () => true,
      heightFor: () => 100,
    }),
  };
  return { calls, settings, panel };
}

beforeAll(() => {
  shared = stub();
  const { panel } = shared;
  const context = vm.createContext({
    Math, Number, String, Object, Array, Boolean, isFinite, Date,
    MNITSelectionScene: {
      studyController: () => ({}),
      docController: () => ({ document: {}, docMd5: "m", currPageNo: 0, view: {} }),
      pageViewFor: () => ({}),
      hostView: () => ({}),
      viewportOf: () => ({ x: 0, y: 0, width: 800, height: 900 }),
      windowViewport: () => ({ x: 0, y: 0, width: 800, height: 900 }),
      toHostSpace: (rect: Box) => rect,
      toMediaSpace: (rect: Box) => rect,
      pageMedia: () => ({ width: 1, height: 1 }),
      windowHost: () => null,
      windowBlocks: () => [],
    },
    MNITSelectionPanel: panel,
    MNITSelectionPresenter: { create: () => ({ frameFor: () => null, show: () => true }) },
    MNITSelectionOptions: { create: () => ({ current: () => ({ model: true, precise: false }), toggle: () => {} }) },
    MNITSelectionView: { create: () => ({ loading: () => {}, render: () => {}, failure: () => {}, show: () => {} }) },
    MNITSelectionAnchor: {
      create: () => ({ set: () => {}, resolve: () => null, clear: () => {}, hasRecent: () => false, isPressing: () => false, gap: () => 0, press: () => {} }),
      build: () => null,
    },
    MNITSelectionSource: { read: () => null },
    MNITSelectionProbe: { document: () => ({}), note: () => {} },
    MNITSelectionTarget: { inspect: () => ({ ok: false }), resolve: () => null, report: () => ({}) },
    MNITSelectionRect: { raw: () => null },
    MNITSelectionMode: {
      active: (s: Record<string, unknown>) => Boolean(s && s.selectionActive === true),
      globalOn: (s: Record<string, unknown>) => Boolean(s && s.enabled),
      next: () => true,
      describe: () => ({ peekMode: false, active: true }),
    },
    MNITSelectionLayout: { panelWidth: () => 200 },
    MNITDocTitle: { read: () => "t" },
    MNITSelectionUsage: { add: () => {} },
    MNITSelectionRequest: { forward: () => Promise.resolve({ text: "x" }) },
    NSTimer: { scheduledTimerWithTimeInterval: () => ({ invalidate: () => {} }) },
    NSUserDefaults: { standardUserDefaults: () => ({ stringForKey: () => "", setObjectForKey: () => {} }) },
  });
  const dir = fileURLToPath(new URL("../native/", import.meta.url));
  vm.runInContext(readFileSync(dir + "SelectionService.js", "utf8"), context);
  ServiceModule = (context as unknown as { MNITSelectionService: Service }).MNITSelectionService;
});

describe("选区为空时取消翻译", () => {
  it("读取不到选区时收起面板", () => {
    const { calls, settings } = shared;
    const service = ServiceModule.create({
      getWindow: () => ({}),
      getSettings: () => settings,
      maxImageBytes: 1024,
      saveSelection: () => {},
    });
    // 前几轮属于「选区刚建立、状态尚未写入」，会短延迟重试。
    // 重试次数用尽后仍然读不到选区，即视为取消选区。
    for (let round = 0; round < 6; round += 1) service.refresh();
    expect(service.snapshot().expanded).toBe(false);
    expect(service.snapshot().busy).toBe(false);
    expect(service.snapshot().state).toBe("idle");
    expect(calls.panelHide).toBeGreaterThan(0);
  });

  it("选区为空时不保留已展开的面板", () => {
    const { settings } = stub();
    const service = ServiceModule.create({
      getWindow: () => ({}),
      getSettings: () => settings,
      maxImageBytes: 1024,
      saveSelection: () => {},
    });
    service.refresh();
    expect(service.snapshot().state).toBe("idle");
    expect(service.snapshot().busy).toBe(false);
  });
});
