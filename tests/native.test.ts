import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };
type Providers = {
  parseBing(value: unknown): string[];
  parseGoogle(value: unknown): string;
  jwtExpiry(value: string): number;
};
type PageFinder = {
  isMoving(page: unknown): boolean;
  anyMoving(pages: Array<{ view: unknown }>): boolean;
};

let providers: Providers;
let pageFinder: PageFinder;
let readKeys: string[] = [];
let MockUIView: new (frame: Box) => {
  frame: Box;
  bounds: Box;
  subviews: MockUIViewInstance[];
  superview: MockUIViewInstance | null;
  addSubview(child: MockUIViewInstance): void;
};

type MockUIViewInstance = InstanceType<typeof MockUIView>;

beforeAll(() => {
  MockUIView = class UIView {
    frame: Box;
    bounds: Box;
    subviews: MockUIViewInstance[] = [];
    superview: MockUIViewInstance | null = null;
    hidden = false;
    alpha = 1;
    userInteractionEnabled = true;
    clipsToBounds = false;
    backgroundColor: unknown = null;
    layer = { zPosition: 0 };

    constructor(frame: Box) {
      this.frame = frame;
      this.bounds = frame;
    }

    description(): string {
      return "<UIView: 0x1>";
    }

    addSubview(child: MockUIViewInstance): void {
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

    performSelectorWithObject(selector: string, key: string): unknown {
      readKeys.push(`${selector}:${key}`);
      throw new Error("普通视图不应通过 KVC 读取滚动状态");
    }
  };

  const context = vm.createContext({
    console,
    Promise,
    Date,
    Math,
    JSON,
    Number,
    String,
    Object,
    Array,
    Error,
    RegExp,
    isFinite,
    decodeURIComponent,
    encodeURIComponent,
    UIView: MockUIView,
    NSData: undefined,
  });
  for (const name of ["Geometry", "TextCodec", "HttpTransport", "Languages", "ProviderRegistry", "Providers", "PageFinder", "OverlayBounds"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  const scope = context as unknown as {
    MNITProviders: Providers;
    MNITPageFinder: PageFinder;
  };
  providers = scope.MNITProviders;
  pageFinder = scope.MNITPageFinder;
});

describe("Providers", () => {
  it("解析 Bing 批量结果", () => {
    const value = [
      { translations: [{ text: "你好" }] },
      { translations: [{ text: "世界" }] },
      { translations: [] },
    ];
    expect(providers.parseBing(value)).toEqual(["你好", "世界", ""]);
    expect(providers.parseBing({})).toEqual([]);
  });

  it("拼接 Google 分段结果", () => {
    expect(providers.parseGoogle([[["你好", "Hello"], ["世界", "world"]]])).toBe("你好世界");
    expect(providers.parseGoogle([["你好世界。"]])).toBe("你好世界。");
    expect(providers.parseGoogle(null)).toBe("");
  });

  it("从 JWT 读取过期时间", () => {
    const payload = Buffer.from(JSON.stringify({ exp: 1700000000 })).toString("base64url");
    expect(providers.jwtExpiry(`header.${payload}.signature`)).toBe(1700000000000);
    expect(providers.jwtExpiry("broken")).toBe(0);
    expect(providers.jwtExpiry("header.not-base64!.signature")).toBe(0);
  });
});

describe("PageFinder", () => {
  type ScrollView = MockUIViewInstance & {
    description: () => string;
    isDragging: boolean;
    isDecelerating: boolean;
  };

  function makeScrollView(): ScrollView {
    const scroll = new MockUIView({ x: 0, y: 0, width: 600, height: 800 }) as ScrollView;
    scroll.description = () => "<UIScrollView: 0x1>";
    scroll.isDragging = false;
    scroll.isDecelerating = false;
    return scroll;
  }

  it("拖动或减速时判定页面正在移动", () => {
    const scroll = makeScrollView();
    const page = new MockUIView({ x: 0, y: 0, width: 600, height: 800 });
    scroll.addSubview(page);

    scroll.isDragging = true;
    expect(pageFinder.isMoving(page)).toBe(true);

    scroll.isDragging = false;
    scroll.isDecelerating = true;
    expect(pageFinder.isMoving(page)).toBe(true);
  });

  it("滚动停止后判定页面静止", () => {
    const scroll = makeScrollView();
    const page = new MockUIView({ x: 0, y: 0, width: 600, height: 800 });
    scroll.addSubview(page);

    expect(pageFinder.isMoving(page)).toBe(false);
    expect(pageFinder.anyMoving([{ view: page }])).toBe(false);
  });

  it("不在普通视图上读取滚动状态键", () => {
    readKeys = [];
    const parent = new MockUIView({ x: 0, y: 0, width: 600, height: 800 });
    const page = new MockUIView({ x: 0, y: 0, width: 600, height: 800 });
    parent.addSubview(page);

    expect(pageFinder.isMoving(page)).toBe(false);
    expect(readKeys).toEqual([]);
  });
});
