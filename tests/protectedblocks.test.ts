import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };
type Block = {
  bbox: Box;
  type: string;
  level: number;
  latex: string;
  original: string;
  translation: string;
  translatable: boolean;
  order: number;
};

type Schema = {
  PROTECTED: string[];
  normalizeBlocks(raw: unknown): Block[];
};
type Correct = {
  refine(blocks: Block[], options?: { level?: string }): Block[];
};

function load(): { schema: Schema; correct: Correct } {
  const context = vm.createContext({
    console,
    Math,
    Number,
    String,
    Object,
    Array,
    Error,
    Boolean,
    isFinite,
    JSON,
    RegExp,
  });
  for (const name of ["VisionSchema", "LayoutCorrect"]) {
    const path = fileURLToPath(new URL("../native/" + name + ".js", import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  }
  const scope = context as unknown as { MNITVisionSchema: Schema; MNITLayoutCorrect: Correct };
  return { schema: scope.MNITVisionSchema, correct: scope.MNITLayoutCorrect };
}

describe("保护类块保留", () => {
  it("既没有原文也没有译文的表格块不会被丢弃", () => {
    const { schema } = load();
    const blocks = schema.normalizeBlocks({
      page: { width: 886, height: 1207 },
      blocks: [
        { bbox: { x: 0.115, y: 0.035, width: 0.783, height: 0.242 }, type: "table" },
        { bbox: { x: 0.136, y: 0.288, width: 0.724, height: 0.017 }, type: "caption", translation: "表 1" },
      ],
    });
    expect(blocks).toHaveLength(2);
    expect(blocks[0].type).toBe("table");
    expect(blocks[0].translatable).toBe(false);
  });

  it("公式与图表同样保留，空的正文块仍然丢弃", () => {
    const { schema } = load();
    const blocks = schema.normalizeBlocks({
      blocks: [
        { bbox: { x: 0.1, y: 0.1, width: 0.3, height: 0.05 }, type: "formula" },
        { bbox: { x: 0.1, y: 0.2, width: 0.3, height: 0.05 }, type: "figure" },
        { bbox: { x: 0.1, y: 0.3, width: 0.3, height: 0.05 }, type: "text" },
      ],
    });
    expect(blocks).toHaveLength(2);
    expect(blocks.map((block) => block.type)).toEqual(["formula", "figure"]);
  });

  it("校正后仍带层级与公式源码", () => {
    const { schema, correct } = load();
    const blocks = schema.normalizeBlocks({
      blocks: [
        {
          bbox: { x: 0.1, y: 0.1, width: 0.3, height: 0.05 },
          type: "heading",
          level: 2,
          latex: "x^2",
          translation: "标题",
        },
        {
          bbox: { x: 0.1, y: 0.2, width: 0.3, height: 0.05 },
          type: "formula",
          latex: "E=mc^2",
        },
      ],
    });
    const refined = correct.refine(blocks, { level: "standard" });
    expect(refined[0].level).toBe(2);
    expect(refined[0].latex).toBe("x^2");
    expect(refined[1].latex).toBe("E=mc^2");
    expect(refined[1].translatable).toBe(false);
  });
});
