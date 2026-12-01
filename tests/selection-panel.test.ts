import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };

type MockView = {
  frame: Box;
  bounds: Box;
  subviews: MockView[];
  hidden: boolean;
  text?: string;
  image?: { size: { width: number; height: number } };
  sizeThatFits(size: { width: number; height: number }): { width: number; height: number };
  addSubview(child: MockView): void;
  removeFromSuperview(): void;
};

type Panel = {
  create(config: unknown): {
    build(): MockView;
    heightFor(mode: string, content: string, width: number, meta?: { cost?: string }): number;
    present(frame: Box, mode: string, content: string, meta?: { cost?: string }): MockView;
    showPicture(image: unknown): boolean;
    view(): MockView;
  };
  PAD: number;
};

let panel: Panel;

// 一张宽 400、高 800 的竖长图：宽度铺满时高度应是宽度的两倍。
function picture(): { size: { width: number; height: number } } {
  return { size: { width: 400, height: 800 } };
}

beforeAll(() => {
  const MockUIView = class UIView {
    frame: Box;
    bounds: Box;
    subviews: MockView[] = [];
    hidden = false;
    text?: string;
    image?: { size: { width: number; height: number } };
    alpha = 1;

    constructor(frame: Box) {
      this.frame = frame;
      this.bounds = frame;
    }

    sizeThatFits(size: { width: number; height: number }): { width: number; height: number } {
      // 按每行 20 像素、每 10 个字折行估算，足够区分「有文字」与「无文字」。
      const lines = Math.max(1, Math.ceil(String(this.text || "").length / 10));
      return { width: size.width, height: lines * 20 };
    }

    addSubview(child: MockView): void {
      this.subviews.push(child);
    }

    removeFromSuperview(): void {
      // 面板只移除自身，测试不跟踪父视图。
    }
  };

  const context = vm.createContext({
    Math, Number, String, Object, Array, Boolean, isFinite,
    UIView: MockUIView,
    UILabel: MockUIView,
    UIImageView: MockUIView,
    UIButton: MockUIView,
    UIColor: {
      colorWithHexString: (hex: string) => hex,
      clearColor: () => ({ clear: true }),
      whiteColor: () => ({ white: true }),
    },
    UIFont: { systemFontOfSize: () => ({}) },
    NSString: {
      stringWithString: (text: string) => ({
        sizeWithAttributes: () => ({ width: String(text).length * 6 }),
      }),
    },
    MNITSelectionLoading: { create: () => ({ start: () => {}, stop: () => {} }) },
    MNITSelectionImage: undefined as unknown,
  });
  const dir = fileURLToPath(new URL("../native/", import.meta.url));
  for (const name of ["SelectionImage", "SelectionFooter", "SelectionPanel"]) {
    vm.runInContext(readFileSync(dir + name + ".js", "utf8"), context);
  }
  panel = (context as unknown as { MNITSelectionPanel: Panel }).MNITSelectionPanel;
});

const COST = "输入 1,200 Tokens · 输出 340 Tokens";

describe("译文面板按用量调整高度", () => {
  it("显示用量时面板高度增加一行", () => {
    const instance = panel.create({});
    instance.build();
    instance.showPicture(picture());
    const without = instance.heightFor("image", "", 300, { cost: "" });
    const withCost = instance.heightFor("image", "", 300, { cost: COST });
    expect(withCost).toBeGreaterThan(without);
  });

  it("量高时先写入用量，不沿用上一轮的结论", () => {
    // 开启显示 Token 的那一次量高必须已知道用量，否则面板少算一行，
    // 图片被剩余高度挤小。
    const instance = panel.create({});
    instance.build();
    instance.showPicture(picture());
    const first = instance.heightFor("image", "", 300, { cost: COST });
    expect(first).toBeGreaterThan(instance.heightFor("image", "", 300, { cost: "" }));
  });
});

describe("译文图片不被底栏挤小", () => {
  it("图片高度等于面板正文高度，比例不变", () => {
    const instance = panel.create({});
    instance.build();
    instance.showPicture(picture());
    const width = 300;
    const height = instance.heightFor("image", "", width, { cost: COST });
    const view = instance.present({ x: 0, y: 0, width, height }, "image", "", { cost: COST });
    const inner = width - panel.PAD * 2;
    // 图片视图是面板的第一个子视图。
    const image = view.subviews[0];
    expect(image.frame.width).toBeCloseTo(inner, 5);
    expect(image.frame.height / image.frame.width).toBeCloseTo(800 / 400, 5);
  });
});
