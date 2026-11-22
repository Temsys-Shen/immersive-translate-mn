import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Rect = { x: number; y: number; width: number; height: number };
type PageBlocks = {
  sanitize(blocks: Array<{ index?: number; text?: string; rect: Rect }>): Array<{ index: number; text: string; rect: Rect }>;
  toFastBlocks(blocks: Array<{ index?: number; text?: string; label?: string; rect: Rect }>): Array<{ id: string; index: number; text: string; label: string; rect: Rect; height: number; hasMath: boolean; pureMath: boolean }>;
  fitParagraphs(paragraphs: Array<{ rect: Rect; textRect: Rect; rows: Array<{ rect: Rect; band: Rect }> }>, blocks: Array<{ rect: Rect }>, scaleRect: (rect: Rect) => Rect | null): Array<{ rect: Rect; textRect: Rect; rows: Array<{ rect: Rect | null; band: Rect | null }> }>;
  sanitizeParagraphs(paragraphs: Array<{ rect: Rect; textRect: Rect; rows: Array<{ rect: Rect | null; band: Rect | null } | null> }>): Array<{ rect: Rect; textRect: Rect; rows: Array<{ rect: Rect | null; band: Rect | null }> }>;
  isAlgorithmLabel(value: string): boolean;
  fitsTypst(typst: string, rect: Rect, baseSize: number): boolean;
  fittingTranslations(paragraphs: Array<{ id: string; rect: Rect; textRect: Rect; size: number }>, translations: Record<string, { typst?: string; translation?: string }>): Record<string, { typst?: string; translation?: string }>;
};

const context = vm.createContext({ Math, Number, String, Object, Array, isFinite });
vm.runInContext(
  readFileSync(fileURLToPath(new URL("../native/MathText.js", import.meta.url)), "utf8"),
  context,
);
vm.runInContext(
  readFileSync(fileURLToPath(new URL("../native/PageBlocks.js", import.meta.url)), "utf8"),
  context,
);
const pageBlocks = (context as unknown as { MNITPageBlocks: PageBlocks }).MNITPageBlocks;

describe("PageBlocks", () => {
  it("丢弃被完整包含的识别块", () => {
    const result = pageBlocks.sanitize([
      { text: "outer", rect: { x: 0, y: 0, width: 100, height: 100 } },
      { text: "inner", rect: { x: 20, y: 20, width: 30, height: 30 } },
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("outer");
  });

  it("快速模式保留全部识别块及原始矩形", () => {
    const blocks = Array.from({ length: 16 }, (_item, index) => ({
      index,
      text: `Paragraph ${index}`,
      label: "text",
      rect: { x: 20 + index, y: 30 + index * 20, width: 180, height: 16 },
    }));
    blocks[1].rect = { x: 24, y: 38, width: 40, height: 8 };
    const result = pageBlocks.toFastBlocks(blocks);

    expect(result).toHaveLength(16);
    expect(result[0].rect).toEqual(blocks[0].rect);
    expect(result[1].rect).toEqual(blocks[1].rect);
    expect(result[1].id).toBe("mn-1");
  });

  it("扣除交叠区域并保留面积最大的剩余矩形", () => {
    const result = pageBlocks.sanitize([
      { text: "first", rect: { x: 0, y: 0, width: 60, height: 40 } },
      { text: "second", rect: { x: 40, y: 0, width: 60, height: 40 } },
    ]);

    expect(result).toHaveLength(2);
    expect(result[1].rect).toEqual({ x: 60, y: 0, width: 40, height: 40 });
    expect(result[0].rect.x + result[0].rect.width).toBeLessThanOrEqual(result[1].rect.x);
  });

  it("将段落排版区域约束到匹配的识别块", () => {
    const paragraph = {
      rect: { x: 10, y: 10, width: 90, height: 30 },
      textRect: { x: 10, y: 10, width: 90, height: 30 },
      rows: [
        { rect: { x: 12, y: 12, width: 36, height: 10 }, band: { x: 12, y: 12, width: 36, height: 10 } },
        { rect: { x: 52, y: 12, width: 36, height: 10 }, band: { x: 52, y: 12, width: 36, height: 10 } },
      ],
    };
    const recognition = { rect: { x: 20, y: 10, width: 50, height: 30 } };
    const result = pageBlocks.fitParagraphs([paragraph], [recognition], (rect) => rect);

    expect(result[0].rect).toEqual(recognition.rect);
    expect(result[0].textRect).toEqual(recognition.rect);
    expect(result[0].rows.map((row) => row.rect)).toEqual([
      { x: 20, y: 12, width: 28, height: 10 },
      { x: 52, y: 12, width: 18, height: 10 },
    ]);
  });

  it("不让包含多个段落的大识别框扩张单个译文区域", () => {
    const paragraph = {
      rect: { x: 30, y: 40, width: 70, height: 16 },
      textRect: { x: 30, y: 40, width: 70, height: 16 },
      rows: [],
    };
    const recognition = { rect: { x: 10, y: 10, width: 400, height: 180 } };
    const result = pageBlocks.fitParagraphs([paragraph], [recognition], (rect) => rect);

    expect(result[0].textRect).toEqual(paragraph.textRect);
  });

  it("识别接口不可用时净化文本层交叠段落", () => {
    const paragraphs = [
      { rect: { x: 0, y: 0, width: 80, height: 40 }, textRect: { x: 0, y: 0, width: 80, height: 40 }, rows: [] },
      { rect: { x: 60, y: 0, width: 80, height: 40 }, textRect: { x: 60, y: 0, width: 80, height: 40 }, rows: [] },
    ];

    const result = pageBlocks.sanitizeParagraphs(paragraphs);
    expect(result).toHaveLength(2);
    expect(result[1].rect).toEqual({ x: 80, y: 0, width: 60, height: 40 });
  });

  it("忽略没有有效矩形的文本行", () => {
    const paragraphs = [{
      rect: { x: 0, y: 0, width: 80, height: 40 },
      textRect: { x: 0, y: 0, width: 80, height: 40 },
      rows: [
        { rect: null, band: null },
        { rect: { x: 10, y: 10, width: 20, height: 8 }, band: { x: 10, y: 10, width: 20, height: 8 } },
      ],
    }];

    const result = pageBlocks.sanitizeParagraphs(paragraphs);
    expect(result[0].rows).toEqual([
      { rect: { x: 10, y: 10, width: 20, height: 8 }, band: { x: 10, y: 10, width: 20, height: 8 } },
    ]);
  });

  it("保留算法块标签并拒绝无法放入原区域的译文", () => {
    const rect = { x: 0, y: 0, width: 40, height: 14 };
    const paragraphs = [{ id: "p1", rect, textRect: rect, size: 10 }];
    const filtered = pageBlocks.fittingTranslations(paragraphs, {
      p1: { typst: "#raw(\"for i in range(n):\\n    total += values[i]\")" },
    });

    expect(pageBlocks.isAlgorithmLabel("Algorithm 2")).toBe(true);
    expect(filtered).toEqual({});
    expect(pageBlocks.fitsTypst("短句", { x: 0, y: 0, width: 100, height: 30 }, 10)).toBe(true);
  });
});
