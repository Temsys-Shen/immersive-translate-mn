import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Size = { width: number; height: number };

type ImageApi = {
  FALLBACK: number;
  sizeOf(image: unknown): Size | null;
  naturalHeight(image: unknown, available: number): number;
  fit(image: unknown, available: number, maxHeight: number): Size;
};

let image: ImageApi;

function picture(width: number, height: number): { size: Size } {
  return { size: { width, height } };
}

beforeAll(() => {
  const context = vm.createContext({ Math, Number, isFinite });
  const path = fileURLToPath(new URL("../native/SelectionImage.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  image = (context as unknown as { MNITSelectionImage: ImageApi }).MNITSelectionImage;
});

describe("译文图片按原始比例换算", () => {
  it("按原始比例求高度，不做截断", () => {
    // 宽 400、高 1200 的窄长图：宽度取 200 时高度应为 600，超过旧的 420 上限也照算。
    expect(image.naturalHeight(picture(400, 1200), 200)).toBe(600);
    expect(image.naturalHeight(picture(400, 1200), 200)).toBeGreaterThan(420);
  });

  it("取不到图片尺寸时退回兜底高度", () => {
    expect(image.naturalHeight(null, 200)).toBe(image.FALLBACK);
    expect(image.sizeOf(picture(0, 100))).toBeNull();
  });
});

describe("译文图片等比适配", () => {
  it("高度不受限时按可用宽度铺满", () => {
    expect(image.fit(picture(400, 200), 300, 1000)).toEqual({ width: 300, height: 150 });
  });

  it("高度受限时同时缩小宽度与高度，比例不变", () => {
    const box = image.fit(picture(400, 1200), 200, 300);
    expect(box.height).toBe(300);
    expect(box.width).toBeCloseTo(100, 5);
    expect(box.width / box.height).toBeCloseTo(400 / 1200, 5);
  });

  it("高度上限为 0 或无效时不缩小", () => {
    expect(image.fit(picture(400, 200), 300, 0)).toEqual({ width: 300, height: 150 });
    expect(image.fit(picture(400, 200), 300, Number.NaN)).toEqual({ width: 300, height: 150 });
  });

  it("宽度不小于最小值，比例仍然守恒", () => {
    const box = image.fit(picture(400, 200), 1, 0);
    expect(box.width).toBe(image.MIN_WIDTH);
    expect(box.width / box.height).toBeCloseTo(2, 5);
  });
});
