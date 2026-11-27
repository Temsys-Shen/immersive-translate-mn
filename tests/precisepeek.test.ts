import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };

type MockView = {
  frame: Box;
  bounds: Box;
  subviews: MockView[];
  superview: MockView | null;
  hidden: boolean;
  image: unknown;
  backgroundColor: unknown;
  userInteractionEnabled: boolean;
  opaque: boolean;
  addSubview(child: MockView): void;
  removeFromSuperview(): void;
  bringSubviewToFront(child: MockView): void;
};

type Precise = {
  update(
    candidates: { pageNo: number; view: MockView }[],
    currentPageNo: number,
    docMd5: string,
  ): { translated: number; pending: number; error: string };
  peek(state: number): void;
  detach(): void;
  clear(): void;
};

class UIView {
  frame: Box;
  bounds: Box;
  subviews: MockView[] = [];
  superview: MockView | null = null;
  hidden = false;
  image: unknown = null;
  backgroundColor: unknown = null;
  userInteractionEnabled = true;
  opaque = false;

  constructor(frame: Box) {
    this.frame = frame;
    this.bounds = frame;
  }

  addSubview(child: MockView): void {
    child.removeFromSuperview();
    this.subviews.push(child);
    child.superview = this;
  }

  removeFromSuperview(): void {
    if (!this.superview) return;
    const index = this.superview.subviews.indexOf(this);
    if (index >= 0) this.superview.subviews.splice(index, 1);
    this.superview = null;
  }

  bringSubviewToFront(child: MockView): void {
    const index = this.subviews.indexOf(child);
    if (index < 0) return;
    this.subviews.splice(index, 1);
    this.subviews.push(child);
  }
}

function scope() {
  const context = vm.createContext({
    Math,
    Number,
    String,
    Object,
    Error,
    Boolean,
    isFinite,
    UIView,
    UIImageView: UIView,
    UIColor: { whiteColor: () => ({ white: true }) },
    MNITPageImageCache: {
      create: () => ({ write: () => true, read: () => null, key: () => "key" }),
    },
    // 视觉模型每次刷新都会重新贴回页图，与真实实现一致。
    MNITPrecisePage: {
      create: (config: { imageView: { showRegion(pageNo: number, id: string, image: unknown, rect: Box, media: Box, key: string): boolean } }) => ({
        request(page: { pageNo: number }) {
          config.imageView.showRegion(page.pageNo, "p" + page.pageNo, { page: page.pageNo },
            { x: 0, y: 0, width: 10, height: 10 }, { x: 0, y: 0, width: 100, height: 100 }, "key-" + page.pageNo);
          return { status: "done", translated: 1, total: 1 };
        },
        replay() { return 0; },
        reset() {},
        clear() {},
      }),
    },
    MNITGeometry: { rect: (bounds: Box) => bounds },
    MNITPageFinder: { read: (_view: MockView, key: string) => (key === "rotation" ? 0 : null) },
  });
  const dir = fileURLToPath(new URL("../native/", import.meta.url));
  for (const name of ["PageImageView", "PreciseOverlay"]) {
    vm.runInContext(readFileSync(dir + name + ".js", "utf8"), context);
  }
  return context as unknown as {
    MNITPreciseOverlay: { create(config: unknown): Precise };
    MNITPageImageView: { create(): {
      attach(pageNo: number, view: MockView, bounds: Box): unknown;
      showRegion(pageNo: number, id: string, image: unknown, rect: Box, media: Box, key: string): boolean;
      hide(pageNo: number): void;
    } };
  };
}

function setup() {
  const precise = scope().MNITPreciseOverlay.create({
    getSettings: () => ({ mode: "precise" }),
    getWindow: () => null,
    mainPath: "/addon",
  });
  const pageView = new UIView({ x: 0, y: 0, width: 600, height: 800 }) as unknown as MockView;
  const candidates = [{ pageNo: 1, view: pageView }];
  return { precise, pageView, candidates };
}

describe("PreciseOverlay 原文对照", () => {
  it("区域白底在译文下方，隐藏页面时一同移除", () => {
    const imageView = scope().MNITPageImageView.create();
    const pageView = new UIView({ x: 0, y: 0, width: 600, height: 800 }) as unknown as MockView;
    imageView.attach(1, pageView, { x: 0, y: 0, width: 600, height: 800 });
    const overlay = pageView.subviews[0];
    imageView.showRegion(1, "p1", { text: "translation" }, { x: 20, y: 30, width: 200, height: 40 }, { x: 0, y: 0, width: 600, height: 800 }, "key");
    const maskLayer = overlay.subviews[0];
    const textLayer = overlay.subviews[1];
    expect(maskLayer.subviews).toHaveLength(1);
    expect(textLayer.subviews).toHaveLength(1);
    expect(maskLayer.subviews[0].frame).toEqual({ x: 20, y: 30, width: 200, height: 40 });
    expect(maskLayer.subviews[0].backgroundColor).toEqual({ white: true });
    expect(textLayer.subviews[0].image).toEqual({ text: "translation" });
    imageView.hide(1);
    expect(maskLayer.subviews).toHaveLength(0);
    expect(textLayer.subviews).toHaveLength(0);
  });
  it("长按期间刷新页图不会恢复译文", () => {
    const { precise, pageView, candidates } = setup();
    precise.update(candidates, 1, "doc");
    const overlay = pageView.subviews[0];
    expect(overlay.hidden).toBe(false);

    precise.peek(1);
    expect(overlay.hidden).toBe(true);

    precise.update(candidates, 1, "doc");
    expect(overlay.hidden).toBe(true);

    precise.update(candidates, 1, "doc");
    expect(overlay.hidden).toBe(true);

    precise.peek(3);
    expect(overlay.hidden).toBe(false);
  });

  it("相邻页也挂载译文图层，当前页渲染，相邻页重放缓存", () => {
    const { precise, pageView, candidates } = setup();
    const secondView = new UIView({ x: 0, y: 0, width: 600, height: 800 }) as unknown as MockView;
    precise.update(candidates, 1, "doc");
    precise.peek(1);

    precise.update([...candidates, { pageNo: 2, view: secondView }], 1, "doc");
    // 每个可见页各有一个译文图层，相邻页还没有区域图片时图层为空。
    expect(pageView.subviews).toHaveLength(1);
    expect(secondView.subviews).toHaveLength(1);

    precise.peek(3);
    expect(pageView.subviews[0].hidden).toBe(false);
  });

  it("手势取消后保持隐藏，松开后恢复", () => {
    const { precise, pageView, candidates } = setup();
    precise.update(candidates, 1, "doc");
    const overlay = pageView.subviews[0];

    precise.peek(1);
    precise.peek(2);
    precise.update(candidates, 1, "doc");
    expect(overlay.hidden).toBe(true);

    precise.peek(3);
    expect(overlay.hidden).toBe(false);
  });
});
