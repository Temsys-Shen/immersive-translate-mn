import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };

type RectApi = {
  raw(dc: unknown): Box | null;
  resolve(dc: unknown, pageView: unknown, viewport: Box | null): { rect: Box; space: string; raw: Box } | null;
  inspect(dc: unknown, pageView: unknown, viewport: Box | null): Record<string, unknown>;
  readRect(value: unknown): Box | null;
};

let rect: RectApi;

const geometry = {
  rect(value: unknown): Box | null {
    if (!value) return null;
    const source = value as Record<string, unknown>;
    const result = {
      x: Number(source["x"]),
      y: Number(source["y"]),
      width: Number(source["width"]),
      height: Number(source["height"]),
    };
    const valid = Object.values(result).every((item) => Number.isFinite(item));
    return valid && result.width > 0 && result.height > 0 ? result : null;
  },
  nativeRect(value: unknown): Box | null {
    const direct = geometry.rect(value);
    if (direct) return direct;
    const numbers = String(value).match(/-?\d+(?:\.\d+)?/g);
    return numbers && numbers.length >= 4
      ? geometry.rect({ x: numbers[0], y: numbers[1], width: numbers[2], height: numbers[3] })
      : null;
  },
  intersect(left: Box | null, right: Box | null): Box | null {
    if (!left || !right) return null;
    const x = Math.max(left.x, right.x);
    const y = Math.max(left.y, right.y);
    const far = Math.min(left.x + left.width, right.x + right.width);
    const top = Math.min(left.y + left.height, right.y + right.height);
    if (far <= x || top <= y) return null;
    return { x, y, width: far - x, height: top - y };
  },
};

const pageFinder = {
  read(object: Record<string, unknown>, key: string): unknown {
    return object[key];
  },
};

beforeAll(() => {
  const context = vm.createContext({ console, Math, Number, isFinite, Object, Array, Boolean, String });
  (context as unknown as Record<string, unknown>)["MNITGeometry"] = geometry;
  (context as unknown as Record<string, unknown>)["MNITPageFinder"] = pageFinder;
  const path = fileURLToPath(new URL("../native/SelectionRect.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  rect = (context as unknown as { MNITSelectionRect: RectApi }).MNITSelectionRect;
});

const VIEWPORT: Box = { x: 0, y: 0, width: 800, height: 900 };

describe("SelectionRect.readRect", () => {
  it("优先使用 CGRectValue()", () => {
    const value = { CGRectValue: () => ({ x: 10, y: 20, width: 100, height: 30 }) };
    expect(rect.readRect(value)).toEqual({ x: 10, y: 20, width: 100, height: 30 });
  });

  it("CGRectValue() 不可用时退回结构体读取", () => {
    const value = { x: 5, y: 6, width: 70, height: 8 };
    expect(rect.readRect(value)).toEqual({ x: 5, y: 6, width: 70, height: 8 });
  });

  it("只有字符串描述时也能解析", () => {
    expect(rect.readRect("{{1, 2}, {30, 40}}")).toEqual({ x: 1, y: 2, width: 30, height: 40 });
  });

  it("无效矩形返回空", () => {
    expect(rect.readRect(null)).toBeNull();
    expect(rect.readRect({ x: 1, y: 2, width: 0, height: 4 })).toBeNull();
  });
});

describe("SelectionRect.resolve", () => {
  it("原始矩形已在窗口坐标时直接采用", () => {
    const dc = { lastSelectionRect: { x: 100, y: 200, width: 120, height: 30 } };
    const result = rect.resolve(dc, null, VIEWPORT);
    expect(result).not.toBeNull();
    expect(result!.space).toBe("window");
    expect(result!.rect).toEqual({ x: 100, y: 200, width: 120, height: 30 });
  });

  it("取不到矩形时返回空", () => {
    expect(rect.resolve({}, null, VIEWPORT)).toBeNull();
  });

  it("两种解释都与视口不相交时返回空", () => {
    const dc = { lastSelectionRect: { x: 5000, y: 6000, width: 10, height: 10 } };
    expect(rect.resolve(dc, null, VIEWPORT)).toBeNull();
  });
});

describe("SelectionRect.inspect", () => {
  it("输出字段完整", () => {
    const dc = { lastSelectionRect: { x: 100, y: 200, width: 120, height: 30 } };
    const result = rect.inspect(dc, null, VIEWPORT);
    expect(result["raw"]).toEqual({ x: 100, y: 200, width: 120, height: 30 });
    expect(result["windowArea"]).toBeGreaterThan(0);
    expect(result["viewport"]).toEqual(VIEWPORT);
  });
});