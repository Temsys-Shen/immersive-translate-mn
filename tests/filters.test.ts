import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };
type Block = {
  text: string;
  rect: Box;
  height: number;
  lines: number;
  region?: string;
};
type Filters = {
  classify(blocks: Block[], media: Box): Block[];
  filterFormulas(blocks: Block[], media: Box): Block[];
};

let filters: Filters;

function block(text: string, x: number, y: number, width: number, lines = 1): Block {
  return {
    text,
    rect: { x, y, width, height: lines * 12 },
    height: 12,
    lines,
  };
}

beforeAll(() => {
  const context = vm.createContext({
    JSON,
    String,
    Array,
    Object,
    Error,
    RegExp,
    Math,
    Number,
    isFinite,
  });
  for (const name of ["Geometry", "MathText", "TextFilters"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  filters = (context as unknown as { MNITTextFilters: Filters }).MNITTextFilters;
});

describe("TextFilters 区域分类", () => {
  const media = { x: 0, y: 0, width: 500, height: 700 };

  it("区分正文、标题、图注、公式、参考文献与噪声", () => {
    const blocks = [
      block("Body paragraph starts here", 50, 620, 400, 2),
      block("A. Approach 1 – Selected Keywords", 50, 580, 300),
      block("Figure 1. Architecture overview", 50, 550, 300),
      block("E = mc^2 + 3.5", 50, 520, 200),
      block("[1] Smith. 2023. A study of models.", 50, 490, 300),
      block("CCS Concepts: Natural language processing", 50, 460, 300),
    ];

    const result = filters.classify(blocks, media);

    expect(result.map((item) => item.region)).toEqual([
      "body",
      "heading",
      "caption",
      "formula",
      "reference",
      "noise",
    ]);
  });

  it("识别双列短行组成的表格区域", () => {
    const blocks = [
      block("Study", 50, 320, 80),
      block("Task", 300, 320, 80),
      block("Paper one", 50, 308, 80),
      block("Tagging", 300, 308, 80),
      block("Paper two", 50, 296, 80),
      block("Translation", 300, 296, 80),
      block("Body paragraph starts here", 50, 240, 400, 2),
    ];

    const result = filters.classify(blocks, media);

    expect(result.slice(0, 6).every((item) => item.region === "table")).toBe(true);
    expect(result[6].region).toBe("body");
  });

  it("参考文献标题后的条目归入参考文献区域", () => {
    const blocks = [
      block("References", 50, 620, 120),
      block("Smith, J. 2023. A study of models.", 50, 590, 300),
      block("Lee, K. 2022. Another study.", 50, 560, 300),
    ];

    const result = filters.classify(blocks, media);

    expect(result.map((item) => item.region)).toEqual([
      "heading",
      "reference",
      "reference",
    ]);
  });

  it("公式过滤只移除公式区域", () => {
    const blocks = [
      block("E = mc^2 + 3.5", 50, 620, 200),
      block("Body paragraph starts here", 50, 580, 400, 2),
    ];

    expect(filters.filterFormulas(blocks, media).map((item) => item.text)).toEqual([
      "Body paragraph starts here",
    ]);
  });
});
