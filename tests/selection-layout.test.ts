import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };
type Frame = Box | null;

type Layout = {
  SAFE: number;
  GAP: number;
  PANEL_MAX: number;
  panelFrame(selection: Box, viewport: Box, height: number, blocks: Box[], limit?: number): Frame;
  panelWidth(viewport: Box, selection: Box): number;
};

type Mode = {
  active(settings: Record<string, unknown>): boolean;
  globalOn(settings: Record<string, unknown>): boolean;
  next(settings: Record<string, unknown>): boolean;
  tinted(settings: Record<string, unknown>): boolean;
  describe(settings: Record<string, unknown>): { peekMode: boolean; active: boolean };
};

let layout: Layout;
let mode: Mode;

function load(name: string, key: string): unknown {
  const context = vm.createContext({ console, Math, Number, isFinite, Object, Array, Boolean });
  const path = fileURLToPath(new URL(`../native/${name}`, import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  return (context as unknown as Record<string, unknown>)[key];
}

beforeAll(() => {
  layout = load("SelectionLayout.js", "MNITSelectionLayout") as Layout;
  mode = load("SelectionMode.js", "MNITSelectionMode") as Mode;
});

const VIEWPORT: Box = { x: 0, y: 0, width: 800, height: 900 };

describe("SelectionLayout.panelFrame", () => {
  it("顶边与选区齐平", () => {
    const selection = { x: 100, y: 300, width: 200, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 160, []);
    expect(frame).not.toBeNull();
    expect(frame!.y).toBe(300);
    expect(frame!.width).toBe(200);
  });

  it("浮窗覆盖选区而不是落在选区之外", () => {
    const selection = { x: 100, y: 300, width: 200, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 160, []);
    expect(frame!.y).toBeLessThanOrEqual(selection.y + selection.height);
    expect(frame!.y + frame!.height).toBeGreaterThan(selection.y);
  });

  it("靠近视口顶部时按安全边距下压", () => {
    const selection = { x: 100, y: 4, width: 200, height: 40 };
    expect(layout.panelFrame(selection, VIEWPORT, 160, [])!.y).toBe(layout.SAFE);
  });

  it("面板宽度跟随选区，窄选区不拉伸", () => {
    const selection = { x: 100, y: 300, width: 140, height: 40 };
    expect(layout.panelFrame(selection, VIEWPORT, 160, [])!.width).toBe(140);
  });

  it("面板宽度不超出视口", () => {
    const wide = { x: 0, y: 300, width: 900, height: 40 };
    expect(layout.panelFrame(wide, VIEWPORT, 160, [])!.width).toBeLessThanOrEqual(VIEWPORT.width - layout.SAFE * 2);
  });

  it("显式传入上限时高度不超过上限", () => {
    const selection = { x: 100, y: 400, width: 200, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 4000, [], layout.PANEL_MAX);
    expect(frame!.height).toBe(layout.PANEL_MAX);
  });

  it("上限传 0 时只受视口可用高度约束", () => {
    // 图片面板按图片比例定高，不受文本面板的 320 上限限制。
    const selection = { x: 100, y: 100, width: 200, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 700, [], 0);
    expect(frame!.height).toBe(700);
    expect(frame!.height).toBeGreaterThan(layout.PANEL_MAX);
  });

  it("顶边命中避让条带时下移到条带之下", () => {
    const selection = { x: 0, y: 40, width: 600, height: 40 };
    const bar = { x: 0, y: 0, width: 600, height: 120 };
    const frame = layout.panelFrame(selection, VIEWPORT, 160, [bar]);
    expect(frame!.y).toBe(120 + layout.GAP);
  });

  it("连续条带叠加时逐条下移", () => {
    const selection = { x: 0, y: 20, width: 600, height: 40 };
    const bars = [
      { x: 0, y: 0, width: 600, height: 60 },
      { x: 0, y: 60, width: 600, height: 100 },
    ];
    expect(layout.panelFrame(selection, VIEWPORT, 160, bars)!.y).toBe(160 + layout.GAP);
  });

  it("下移后越过视口底部时按视口夹紧", () => {
    const selection = { x: 0, y: 700, width: 600, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 160, []);
    expect(frame!.y + frame!.height).toBeLessThanOrEqual(VIEWPORT.height - layout.SAFE + 0.001);
  });

  it("水平方向按视口夹紧", () => {
    const selection = { x: 700, y: 300, width: 90, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 120, []);
    expect(frame!.x + frame!.width).toBeLessThanOrEqual(VIEWPORT.width - layout.SAFE + 0.001);
  });

  it("可用高度不足时不落位", () => {
    const narrow = { x: 0, y: 0, width: 800, height: 100 };
    expect(layout.panelFrame({ x: 0, y: 0, width: 200, height: 20 }, narrow, 160, [])).toBeNull();
  });

  it("窄视口下面板宽度随之收缩", () => {
    expect(layout.panelWidth({ x: 0, y: 0, width: 220, height: 600 }, null as unknown as Box))
      .toBe(220 - layout.SAFE * 2);
  });
});

describe("SelectionMode", () => {
  it("全文翻译关闭时点击切换选区翻译", () => {
    expect(mode.next({ enabled: false, selectionActive: false })).toBe(true);
    expect(mode.next({ enabled: false, selectionActive: true })).toBe(false);
  });

  it("全文翻译开启时点击不改变选区翻译", () => {
    expect(mode.next({ enabled: true, selectionActive: false })).toBe(false);
    expect(mode.next({ enabled: true, selectionActive: true })).toBe(true);
  });

  it("按钮行为随全文翻译开关切换", () => {
    expect(mode.describe({ enabled: true, selectionActive: false })).toEqual({ peekMode: true, active: false });
    expect(mode.describe({ enabled: false, selectionActive: true })).toEqual({ peekMode: false, active: true });
  });

  it("全文翻译开启时不显示绿色底色", () => {
    // 选区翻译开关先开、再开全文翻译：按钮转为眼睛图形，底色必须回到白色。
    expect(mode.describe({ enabled: true, selectionActive: true })).toEqual({ peekMode: true, active: false });
  });

  it("关闭全文翻译后绿色底色按选区翻译开关恢复", () => {
    const settings = { enabled: true, selectionActive: true };
    expect(mode.describe(settings).active).toBe(false);
    settings.enabled = false;
    expect(mode.describe(settings)).toEqual({ peekMode: false, active: true });
  });

  it("底色只在选区翻译开启且全文翻译关闭时为绿", () => {
    expect(mode.tinted({ enabled: false, selectionActive: true })).toBe(true);
    expect(mode.tinted({ enabled: true, selectionActive: true })).toBe(false);
    expect(mode.tinted({ enabled: false, selectionActive: false })).toBe(false);
    expect(mode.tinted({ enabled: true, selectionActive: false })).toBe(false);
  });

  it("设置缺失时两个开关都视为关闭", () => {
    expect(mode.active(null as unknown as Record<string, unknown>)).toBe(false);
    expect(mode.globalOn(undefined as unknown as Record<string, unknown>)).toBe(false);
  });
});
