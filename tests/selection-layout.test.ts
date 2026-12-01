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
  panelFrame(selection: Box, viewport: Box, height: number, blocks: Box[]): Frame;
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
  it("默认紧邻选区正上方", () => {
    const selection = { x: 100, y: 300, width: 200, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 160, []);
    expect(frame).not.toBeNull();
    expect(frame!.y + frame!.height).toBe(300 - layout.GAP);
    expect(frame!.width).toBe(200);
  });

  it("面板不与选区重叠", () => {
    const selection = { x: 100, y: 300, width: 200, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 160, []);
    expect(frame!.y + frame!.height).toBeLessThanOrEqual(selection.y);
  });

  it("上方空间不足时翻到选区下方", () => {
    const selection = { x: 100, y: 100, width: 200, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 160, []);
    expect(frame!.y).toBe(100 + 40 + layout.GAP);
  });

  it("面板宽度跟随选区，窄选区不拉伸", () => {
    const selection = { x: 100, y: 300, width: 140, height: 40 };
    expect(layout.panelFrame(selection, VIEWPORT, 160, [])!.width).toBe(140);
  });

  it("面板宽度不超出视口", () => {
    const wide = { x: 0, y: 300, width: 900, height: 40 };
    expect(layout.panelFrame(wide, VIEWPORT, 160, [])!.width).toBeLessThanOrEqual(VIEWPORT.width - layout.SAFE * 2);
  });

  it("面板高度不超过上限", () => {
    const selection = { x: 100, y: 400, width: 200, height: 40 };
    expect(layout.panelFrame(selection, VIEWPORT, 4000, [])!.height).toBeLessThanOrEqual(layout.PANEL_MAX);
  });

  it("水平方向按视口夹紧", () => {
    const selection = { x: 700, y: 300, width: 90, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 120, []);
    expect(frame!.x + frame!.width).toBeLessThanOrEqual(VIEWPORT.width - layout.SAFE + 0.001);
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
