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

  bringSubviewToFront(): void {
    // 层级顺序不影响本用例断言。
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
    MNITPageImageCache: {
      create: () => ({ write: () => true, read: () => null, key: () => "key" }),
    },
    // 视觉模型每次刷新都会重新贴回页图，与真实实现一致。
    MNITPageTranslate: {
      create: (config: { imageView: { show(pageNo: number, image: unknown, key: string): void } }) => ({
        request(page: { pageNo: number }) {
          config.imageView.show(page.pageNo, { page: page.pageNo }, "key-" + page.pageNo);
          return { status: "done", translated: 1, total: 1 };
        },
        reset() {},
      }),
    },
    MNITGeometry: { rect: (bounds: Box) => bounds },
    MNITPageFinder: { read: (_view: MockView, key: string) => (key === "rotation" ? 0 : null) },
  });
  const dir = fileURLToPath(new URL("../native/", import.meta.url));
  for (const name of ["PageImageView", "PreciseOverlay"]) {
    vm.runInContext(readFileSync(dir + name + ".js", "utf8"), context);
  }
  return context as unknown as { MNITPreciseOverlay: { create(config: unknown): Precise } };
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

  it("长按期间新到位的页图保持隐藏", () => {
    const { precise, pageView, candidates } = setup();
    precise.update(candidates, 1, "doc");
    precise.peek(1);

    precise.update([...candidates, { pageNo: 2, view: pageView }], 1, "doc");
    expect(pageView.subviews).toHaveLength(2);
    expect(pageView.subviews[1].hidden).toBe(true);

    precise.peek(3);
    expect(pageView.subviews[1].hidden).toBe(false);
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
