import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };
type Frame = Box | null;

type Layout = {
  SAFE: number;
  GAP: number;
  BUTTON: number;
  BUTTON_GAP: number;
  BUTTON_INSET: number;
  BUTTON_OVERSHOOT: number;
  BUTTON_MIN_WIDTH: number;
  PANEL_MAX: number;
  buttonFrame(selection: Box, viewport: Box, blocks: Box[]): Frame;
  panelFrame(selection: Box, viewport: Box, height: number, blocks: Box[], reserved?: Box | null): Frame;
  panelWidth(viewport: Box): number;
};

let layout: Layout;

beforeAll(() => {
  const context = vm.createContext({ console, Math, Number, isFinite, Object, Array, Boolean });
  const path = fileURLToPath(new URL("../native/SelectionLayout.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  layout = (context as unknown as { MNITSelectionLayout: Layout }).MNITSelectionLayout;
});

const VIEWPORT: Box = { x: 0, y: 0, width: 800, height: 900 };

describe("SelectionLayout.buttonFrame", () => {
  it("落在选区右下角内侧", () => {
    const selection = { x: 100, y: 200, width: 200, height: 40 };
    const frame = layout.buttonFrame(selection, VIEWPORT, []);
    expect(frame).not.toBeNull();
    // 按钮压在选区右下角：右边缘与下边缘各内缩 4 像素。
    expect(frame!.x + frame!.width).toBe(selection.x + selection.width - layout.BUTTON_INSET);
    expect(frame!.y + frame!.height).toBe(selection.y + selection.height - layout.BUTTON_INSET);
    expect(frame!.width).toBe(layout.BUTTON);
    expect(frame!.height).toBe(layout.BUTTON);
  });

  it("选区贴近视口右边界时仍落在右下角内侧", () => {
    const selection = { x: 700, y: 200, width: 90, height: 40 };
    const frame = layout.buttonFrame(selection, VIEWPORT, []);
    expect(frame).not.toBeNull();
    // 横向按安全边距夹紧，不翻到选区左侧。
    expect(frame!.x).toBeGreaterThanOrEqual(selection.x);
    expect(frame!.x + frame!.width).toBeLessThanOrEqual(VIEWPORT.width - layout.SAFE + 0.001);
  });

  it("选区过窄时退回右下外侧", () => {
    const selection = { x: 300, y: 200, width: 20, height: 40 };
    const frame = layout.buttonFrame(selection, VIEWPORT, []);
    expect(frame).not.toBeNull();
    expect(frame!.x).toBe(selection.x + selection.width + layout.BUTTON_GAP);
    expect(frame!.y).toBe(selection.y + selection.height + layout.BUTTON_GAP);
  });

  it("选区过矮时按钮上沿最多高出 8 像素", () => {
    const selection = { x: 100, y: 300, width: 200, height: 12 };
    const frame = layout.buttonFrame(selection, VIEWPORT, []);
    expect(frame).not.toBeNull();
    expect(frame!.y).toBe(selection.y - layout.BUTTON_OVERSHOOT);
  });

  it("选区过矮时按钮整体下移，上沿不超出 8 像素", () => {
    const selection = { x: 100, y: 300, width: 200, height: 4 };
    const frame = layout.buttonFrame(selection, VIEWPORT, []);
    expect(frame).not.toBeNull();
    expect(frame!.y).toBe(selection.y - layout.BUTTON_OVERSHOOT);
  });

  it("内侧位置被避让条带挡住时退回外侧候选位", () => {
    const selection = { x: 100, y: 200, width: 200, height: 40 };
    const inner = {
      x: selection.x + selection.width - layout.BUTTON - layout.BUTTON_INSET,
      y: selection.y + selection.height - layout.BUTTON - layout.BUTTON_INSET,
      width: layout.BUTTON,
      height: layout.BUTTON,
    };
    const frame = layout.buttonFrame(selection, VIEWPORT, [inner]);
    expect(frame).not.toBeNull();
    expect(frame!.x).toBe(selection.x + selection.width + layout.BUTTON_GAP);
  });

  it("纵向按视口夹紧，不越出安全边距", () => {
    const selection = { x: 100, y: 880, width: 200, height: 20 };
    const frame = layout.buttonFrame(selection, VIEWPORT, []);
    expect(frame).not.toBeNull();
    expect(frame!.y + frame!.height).toBeLessThanOrEqual(VIEWPORT.height - layout.SAFE + 0.001);
    expect(frame!.y).toBeGreaterThanOrEqual(layout.SAFE);
  });

  it("候选位全部被避让条带挡住时返回空", () => {
    const selection = { x: 300, y: 400, width: 200, height: 40 };
    const blocks = [{ x: 0, y: 0, width: 800, height: 900 }];
    expect(layout.buttonFrame(selection, VIEWPORT, blocks)).toBeNull();
  });
});

describe("SelectionLayout.panelFrame", () => {
  it("默认在选区下方展开", () => {
    const selection = { x: 100, y: 200, width: 200, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 160, []);
    expect(frame).not.toBeNull();
    expect(frame!.y).toBe(200 + 40 + layout.GAP);
    // 宽度跟随选区，不取固定值。
    expect(frame!.width).toBe(200);
    expect(frame!.height).toBe(160);
  });

  it("面板宽度跟随选区，窄选区不拉伸", () => {
    const selection = { x: 100, y: 200, width: 140, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 160, []);
    expect(frame!.width).toBe(140);
  });

  it("面板宽度不超出视口", () => {
    const wide = { x: 0, y: 200, width: 900, height: 40 };
    const frame = layout.panelFrame(wide, VIEWPORT, 160, []);
    expect(frame!.width).toBeLessThanOrEqual(VIEWPORT.width - layout.SAFE * 2);
  });

  it("下方空间不足时翻到选区上方", () => {
    const selection = { x: 100, y: 700, width: 200, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 160, []);
    expect(frame).not.toBeNull();
    expect(frame!.y + frame!.height).toBe(700 - layout.GAP);
  });

  it("翻到选区上方时底边让开按钮上沿", () => {
    const selection = { x: 100, y: 700, width: 200, height: 40 };
    // 按钮落在选区右下角内侧，翻到上方时面板底边需避开按钮。
    const button = {
      x: selection.x + selection.width - layout.BUTTON - layout.BUTTON_INSET,
      y: selection.y + selection.height - layout.BUTTON - layout.BUTTON_INSET,
      width: layout.BUTTON,
      height: layout.BUTTON,
    };
    const frame = layout.panelFrame(selection, VIEWPORT, 160, [], button);
    expect(frame).not.toBeNull();
    expect(frame!.y + frame!.height).toBeLessThanOrEqual(button.y - layout.GAP);
  });

  it("面板高度不超过上限", () => {
    const selection = { x: 100, y: 100, width: 200, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 4000, []);
    expect(frame).not.toBeNull();
    expect(frame!.height).toBeLessThanOrEqual(layout.PANEL_MAX);
  });

  it("水平方向按视口夹紧", () => {
    const selection = { x: 700, y: 100, width: 90, height: 40 };
    const frame = layout.panelFrame(selection, VIEWPORT, 120, []);
    expect(frame).not.toBeNull();
    expect(frame!.x + frame!.width).toBeLessThanOrEqual(VIEWPORT.width - layout.SAFE + 0.001);
  });

  it("窄视口下面板宽度随之收缩", () => {
    const narrow = { x: 0, y: 0, width: 220, height: 600 };
    expect(layout.panelWidth(narrow)).toBe(220 - layout.SAFE * 2);
  });
});
