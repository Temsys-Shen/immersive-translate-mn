import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Run = { y0: number; y1: number; x0: number; x1: number };
type Group = { y0: number; y1: number; x0: number; x1: number; lines?: number };
type Block = { x: number; y: number; width: number; height: number };
type Placed = { index: number; first: number; last: number };

type Aligner = {
  groupRuns(runs: Run[], gap: number, splits?: number[]): Run[][];
  alignGroups(groups: Group[], blocks: Block[], width: number, height: number): Placed[];
  script(width: number, height: number, blocks: unknown[]): string;
};

function load(): Aligner {
  const context = vm.createContext({ Math, Number, String, Boolean, Array, JSON, RegExp, Error });
  const path = fileURLToPath(new URL("../native/PageAligner.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  return (context as { MNITPageAligner: Aligner }).MNITPageAligner;
}

function group(y0: number, y1: number, x0 = 60, x1 = 900): Group {
  return { y0, y1, x0, x1, lines: 1 };
}

describe("PageAligner 墨迹对齐", () => {
  it("按行间距合并段落，并在标题边界强制切开", () => {
    const aligner = load();
    const runs: Run[] = [
      { y0: 0, y1: 10, x0: 60, x1: 900 },
      { y0: 12, y1: 22, x0: 60, x1: 900 },
      { y0: 30, y1: 40, x0: 60, x1: 900 },
    ];
    expect(aligner.groupRuns(runs, 7)).toHaveLength(1);
    expect(aligner.groupRuns(runs, 2)).toHaveLength(2);
    const split = aligner.groupRuns(
      [
        { y0: 0, y1: 10, x0: 60, x1: 900 },
        { y0: 12, y1: 22, x0: 60, x1: 900 },
      ],
      10,
      [11],
    );
    expect(split).toHaveLength(2);
  });

  it("按顺序把墨迹段分配给对应块", () => {
    const aligner = load();
    const groups = [group(98, 148), group(168, 232), group(248, 290)];
    const blocks: Block[] = [
      { x: 60, y: 100, width: 840, height: 50 },
      { x: 60, y: 170, width: 840, height: 60 },
      { x: 110, y: 250, width: 300, height: 40 },
    ];
    expect(aligner.alignGroups(groups, blocks, 1000, 1000)).toEqual([
      { index: 0, first: 0, last: 0 },
      { index: 1, first: 1, last: 1 },
      { index: 2, first: 2, last: 2 },
    ]);
  });

  it("块比墨迹段多时允许空块，块比段多时合并相邻段", () => {
    const aligner = load();
    const groups = [group(100, 200)];
    const twoBlocks: Block[] = [
      { x: 60, y: 100, width: 840, height: 50 },
      { x: 60, y: 160, width: 840, height: 40 },
    ];
    const empty = aligner.alignGroups(groups, twoBlocks, 1000, 1000);
    expect(empty).toHaveLength(2);
    expect(empty.filter((item) => item.first < 0)).toHaveLength(1);

    const manyGroups = [group(100, 140), group(142, 180), group(182, 220)];
    const oneBlock: Block[] = [{ x: 60, y: 100, width: 840, height: 120 }];
    expect(aligner.alignGroups(manyGroups, oneBlock, 1000, 1000)).toEqual([
      { index: 0, first: 0, last: 2 },
    ]);
  });

  it("生成的页面脚本可编译且带上对齐完成标记", () => {
    const aligner = load();
    const source = aligner.script(1000, 2000, [
      { rect: { x: 60, y: 100, width: 840, height: 50 }, type: "text", translation: "你好", translatable: true },
      { rect: { x: 300, y: 200, width: 400, height: 60 }, type: "formula", translation: "", translatable: false },
    ]);
    expect(source).toContain("__mnAligned");
    expect(source).toContain("groupRuns");
    expect(source).toContain("var boxOf=");
    expect(source).toContain("var mismatch=");
    expect(source).toContain("function blankBelow");
    expect(source).toContain("Math.max(0.85");
    expect(source).toContain("bodyXh");
    expect(source).toContain("HEAD_MIN");
    expect(() => new Function(source)).not.toThrow();
  });
});