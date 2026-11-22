import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };
type Item = { char: string; rect: Box };

function scope() {
  const context = vm.createContext({
    Math,
    Number,
    String,
    Object,
    Error,
    Boolean,
    Array,
    isFinite,
    RegExp,
    MNITGeometry: {
      rect: (value: Box) => value,
      nativeRect: (value: Box) => value,
      union(list: Box[]) {
        const items = (list || []).filter(Boolean);
        if (!items.length) return null;
        const left = Math.min(...items.map((item) => item.x));
        const bottom = Math.min(...items.map((item) => item.y));
        const right = Math.max(...items.map((item) => item.x + item.width));
        const top = Math.max(...items.map((item) => item.y + item.height));
        return { x: left, y: bottom, width: right - left, height: top - bottom };
      },
      median(values: number[]) {
        const list = (values || []).filter(Number.isFinite).sort((a, b) => a - b);
        if (!list.length) return 0;
        const middle = Math.floor(list.length / 2);
        return list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2;
      },
    },
  });
  context.globalThis = context;
  const dir = fileURLToPath(new URL("../native/", import.meta.url));
  for (const name of ["TextLayer", "TextParagraphs", "LayerTranslate", "LayerCompose"]) {
    vm.runInContext(readFileSync(dir + name + ".js", "utf8"), context);
  }
  return context as unknown as {
    MNITTextLayer: { build(rows: unknown): TextLine[] };
    MNITTextParagraphs: { groupLines(lines: TextLine[], media: Box): Paragraph[] };
    MNITLayerTranslate: {
      splitText(text: string, weights: number[]): string[];
      groupUnits(units: unknown[]): unknown[];
      distribute(groups: unknown[], translations: Record<string, string>): Record<string, string>;
    };
  };
}

type TextLine = {
  rect: Box;
  band: Box;
  height: number;
  text: string;
  pieces: { text: string; rect: Box; math: boolean; chars: { text: string; rect: Box }[] }[];
};
type Paragraph = {
  id: string;
  text: string;
  rect: Box;
  band: Box;
  rows: { segments: { text: string; rect: Box; math: boolean }[] }[];
};

// 正文 18 点、字距 7 点；公式字符外框 38 点、行高 51 点。
function row(text: string, y: number, options: { align?: number; formula?: string } = {}): Item[] {
  const items: Item[] = [];
  let x = options.align ?? 100;
  for (const ch of text) {
    const tall = /[?Γℑ≔→×]/.test(ch);
    items.push({
      char: ch,
      rect: { x, y: tall ? y - 16 : y, width: tall ? 38 : 13, height: tall ? 51 : 18 },
    });
    x += 7;
  }
  if (options.formula) {
    x += 6;
    for (const ch of options.formula) {
      items.push({ char: ch, rect: { x, y: y - 16, width: 38, height: 51 } });
      x += 6;
    }
  }
  return items;
}

describe("文本层切分", () => {
  it("公式片段按字距取范围，不覆盖相邻文字", () => {
    const context = scope();
    const lines = context.MNITTextLayer.build([row("value", 700, { formula: "??" })]);
    expect(lines).toHaveLength(1);
    const pieces = lines[0].pieces;
    const formula = pieces.filter((piece) => piece.math);
    expect(formula.length).toBeGreaterThan(0);
    // 公式字体的外框宽度是 38 点，字距只有 6 点，取范围必须按字距。
    expect(formula[0].rect.width).toBeLessThan(20);
  });

  it("公式字体词按高度识别，不进入正文", () => {
    const context = scope();
    const lines = context.MNITTextLayer.build([row("text", 700, { formula: "??" })]);
    expect(lines[0].text).toBe("text");
  });

  it("行按文本带排序，公式行不会打乱顺序", () => {
    const context = scope();
    const lines = context.MNITTextLayer.build([
      row("second", 680),
      row("first", 700, { formula: "???" }),
    ]);
    expect(lines[0].text).toBe("first");
    expect(lines[1].text).toBe("second");
  });
});

describe("段落重建", () => {
  it("行距正常的多行合成一段", () => {
    const context = scope();
    const lines = context.MNITTextLayer.build([
      row("first line of the paragraph", 700),
      row("second line of the paragraph", 686),
      row("third line of the paragraph", 672),
    ]);
    const paragraphs = context.MNITTextParagraphs.groupLines(lines, { x: 0, y: 0, width: 600, height: 800 });
    expect(paragraphs).toHaveLength(1);
    expect(paragraphs[0].text).toContain("first line");
    expect(paragraphs[0].text).toContain("third line");
  });

  it("行距拉开时分成两段", () => {
    const context = scope();
    const lines = context.MNITTextLayer.build([
      row("first paragraph line one", 700),
      row("first paragraph line two", 686),
      row("first paragraph line three", 672),
      row("second paragraph starts here", 640),
      row("second paragraph line two", 626),
    ]);
    const paragraphs = context.MNITTextParagraphs.groupLines(lines, { x: 0, y: 0, width: 600, height: 800 });
    expect(paragraphs).toHaveLength(2);
  });

  it("段落矩形不重叠", () => {
    const context = scope();
    const lines = context.MNITTextLayer.build([
      row("first paragraph here", 700),
      row("second paragraph here", 686),
      row("third paragraph here", 640),
      row("fourth paragraph here", 626),
    ]);
    const paragraphs = context.MNITTextParagraphs.groupLines(lines, { x: 0, y: 0, width: 600, height: 800 });
    for (let index = 1; index < paragraphs.length; index += 1) {
      const previous = paragraphs[index - 1].rect;
      const current = paragraphs[index].rect;
      const overlap = Math.min(previous.y + previous.height, current.y + current.height)
        - Math.max(previous.y, current.y);
      expect(overlap).toBeLessThanOrEqual(1);
    }
  });
});

describe("译文分配", () => {
  it("按权重切分且不丢字", () => {
    const context = scope();
    const pieces = context.MNITLayerTranslate.splitText("第一句。第二句。第三句。", [10, 10, 10]);
    expect(pieces.join("")).toBe("第一句。第二句。第三句。");
    expect(pieces).toHaveLength(3);
  });

  it("权重为零时返回空串", () => {
    const context = scope();
    expect(context.MNITLayerTranslate.splitText("内容", [0, 0])).toEqual(["", ""]);
  });
});
