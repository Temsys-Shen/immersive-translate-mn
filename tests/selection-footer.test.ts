import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };

type MockView = {
  frame: Box;
  subviews: MockView[];
  hidden: boolean;
  text?: string;
  backgroundColor?: unknown;
  addSubview(child: MockView): void;
};

type Footer = {
  create(): {
    build(): MockView;
    present(frame: { width: number; height: number }, cost: string): MockView;
    measure(width: number, cost: string): number;
    height(): number;
    hide(): void;
  };
};

type Options = {
  create(config: { getSettings(): Record<string, unknown> | null }): {
    current(): { model: boolean; precise: boolean };
  };
};

let footer: Footer;
let options: Options;
let settings: Record<string, unknown> | null = null;

beforeAll(() => {
  const MockUIView = class UIView {
    frame: Box;
    subviews: MockView[] = [];
    hidden = false;
    text?: string;
    backgroundColor?: unknown;

    constructor(frame: Box) {
      this.frame = frame;
    }

    addSubview(child: MockView): void {
      this.subviews.push(child);
    }
  };

  const context = vm.createContext({
    Math, Number, String, Object, Array, Boolean, isFinite,
    UIView: MockUIView,
    UILabel: MockUIView,
    UIColor: {
      colorWithHexString: (hex: string) => hex,
      clearColor: () => ({ clear: true }),
    },
    UIFont: { systemFontOfSize: () => ({}) },
    NSString: { stringWithString: (text: string) => ({ sizeWithAttributes: () => ({ width: String(text).length * 6 }) }) },
  });
  for (const name of ["SelectionFooter", "SelectionOptions"]) {
    const path = fileURLToPath(new URL("../native/" + name + ".js", import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  const scope = context as unknown as { MNITSelectionFooter: Footer; MNITSelectionOptions: Options };
  footer = scope.MNITSelectionFooter;
  options = scope.MNITSelectionOptions;
});

describe("选区底栏只显示用量", () => {
  it("没有用量文字时不占高度", () => {
    const bar = footer.create();
    bar.build();
    expect(bar.measure(200, "")).toBe(0);
  });

  it("有用量文字时占一行", () => {
    const bar = footer.create();
    bar.build();
    expect(bar.measure(400, "输入 1,200 Tokens · 输出 340 Tokens")).toBe(footer.ROW);
  });

  it("底栏不再绘制开关", () => {
    // 两个选项已经移到设置面板，底栏只剩一个文字标签。
    const bar = footer.create();
    const view = bar.build();
    bar.present({ width: 200, height: footer.ROW }, "输入 10 Tokens");
    expect(view.subviews).toHaveLength(1);
    expect(view.subviews[0]?.text).toBe("输入 10 Tokens");
  });
});

describe("选区选项读取设置", () => {
  it("每次都按当前设置取值", () => {
    settings = { selectionModel: true, selectionPrecise: false };
    const instance = options.create({ getSettings: () => settings });
    expect(instance.current()).toEqual({ model: true, precise: false });

    // 面板改动设置之后，浮层下一次取值即生效，不需要额外同步。
    settings = { selectionModel: false, selectionPrecise: true };
    expect(instance.current()).toEqual({ model: false, precise: true });
  });

  it("设置不可用时退回默认值", () => {
    const instance = options.create({ getSettings: () => null });
    expect(instance.current()).toEqual({ model: true, precise: false });
  });
});
