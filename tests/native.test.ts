import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };
type Row = Array<{ char: number; rect: Box }>;
type TextBlocks = {
  build(rows: Row[], media: Box): Array<{ text: string; rect: Box; lines: number }>;
  joinText(rows: Array<{ text: string }>): string;
};
type Layout = {
  fit(
    text: string,
    width: number,
    height: number,
    startSize: number,
    minScale: number,
    measure: (text: string, width: number, size: number) => number,
  ): { size: number; height: number; clipped: boolean };
  estimateSize(charHeight: number): number;
};
type Providers = {
  parseBing(value: unknown): string[];
  parseGoogle(value: unknown): string;
  jwtExpiry(value: string): number;
};
type PageFinder = {
  isMoving(page: unknown): boolean;
  anyMoving(pages: Array<{ view: unknown }>): boolean;
  layers(page: { subviews: unknown[] }, bounds: Box): unknown[];
};
type Renderer = {
  create(config: {
    service: { get(docMd5: string, pageNo: number, text: string): string };
    getSettings(): { minScale: number };
  }): {
    attach(page: unknown, bounds: Box, layers: unknown[], signature: string): void;
    render(
      blocks: Array<{ id: string; text: string; rect: Box; height: number }>,
      docMd5: string,
      pageNo: number,
      media: Box,
      bounds: Box,
    ): { translated: number };
  };
};

let blocks: TextBlocks;
let layout: Layout;
let providers: Providers;
let pageFinder: PageFinder;
let renderer: Renderer;
let readKeys: string[] = [];
let MockUIView: new (frame: Box) => {
  frame: Box;
  bounds: Box;
  subviews: MockUIViewInstance[];
  superview: MockUIViewInstance | null;
  addSubview(child: MockUIViewInstance): void;
  insertSubviewAboveSubview(child: MockUIViewInstance, sibling: MockUIViewInstance): void;
};

type MockUIViewInstance = InstanceType<typeof MockUIView>;

function makeRow(text: string, x: number, y: number, width: number, height = 10): Row {
  return Array.from(text).map((ch, index) => ({
    char: ch.charCodeAt(0),
    rect: {
      x: x + (index * width) / text.length,
      y,
      width: width / text.length,
      height,
    },
  }));
}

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
      this.insert(child, this.subviews.length);
    }

    insertSubviewAboveSubview(child: MockUIViewInstance, sibling: MockUIViewInstance): void {
      const index = this.subviews.indexOf(sibling);
      this.insert(child, index < 0 ? this.subviews.length : index + 1);
    }

    removeFromSuperview(): void {
      if (!this.superview) return;
      const index = this.superview.subviews.indexOf(this);
      if (index >= 0) this.superview.subviews.splice(index, 1);
      this.superview = null;
    }

    sizeThatFits(): { width: number; height: number } {
      return { width: 100, height: 20 };
    }

    performSelectorWithObject(selector: string, key: string): unknown {
      readKeys.push(`${selector}:${key}`);
      throw new Error("普通视图不应通过 KVC 读取滚动状态");
    }

    private insert(child: MockUIViewInstance, index: number): void {
      child.removeFromSuperview();
      const safeIndex = Math.max(0, Math.min(index, this.subviews.length));
      this.subviews.splice(safeIndex, 0, child);
      child.superview = this;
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
    UILabel: MockUIView,
    UIColor: {
      clearColor: () => ({}),
      colorWithHexString: () => ({}),
    },
    UIFont: {
      fontWithNameSize: (_name: string, size: number) => ({ size }),
      systemFontOfSize: (size: number) => ({ size }),
    },
    NSData: undefined,
  });
  for (const name of [
    "Geometry",
    "MathText",
    "TextFilters",
    "TextColumns",
    "TextBlocks",
    "Layout",
    "ProviderRegistry",
    "Providers",
    "PageFinder",
    "OverlayBounds",
    "Renderer",
  ]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  const scope = context as unknown as {
    MNITTextBlocks: TextBlocks;
    MNITLayout: Layout;
    MNITProviders: Providers;
    MNITPageFinder: PageFinder;
    MNITRenderer: Renderer;
  };
  blocks = scope.MNITTextBlocks;
  layout = scope.MNITLayout;
  providers = scope.MNITProviders;
  pageFinder = scope.MNITPageFinder;
  renderer = scope.MNITRenderer;
});

describe("TextBlocks", () => {
  it("把连续行聚成同一段，遇到大间距另起一段", () => {
    const rows: Row[] = [
      makeRow("Tomorrow", 50, 700, 100),
      makeRow("is another", 50, 688, 100),
      makeRow("day for us", 50, 676, 100),
      makeRow("Second part", 50, 600, 100),
      makeRow("starts here", 50, 588, 100),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 600, height: 800 });
    expect(result).toHaveLength(2);
    expect(result[0].text).toBe("Tomorrow is another day for us");
    expect(result[1].text).toBe("Second part starts here");
  });

  it("合并行尾连字符", () => {
    expect(blocks.joinText([{ text: "trans-" }, { text: "lation" }])).toBe("translation");
    expect(blocks.joinText([{ text: "well-" }, { text: "Known" }])).toBe("well- Known");
  });

  it("保留没有矩形的空格字符", () => {
    const row = makeRow("Hi there", 50, 700, 80);
    row[2].rect = { x: 50, y: 700, width: 0, height: 0 };
    const result = blocks.build([row], { x: 0, y: 0, width: 600, height: 800 });
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("Hi there");
  });

  it("按列切分双栏页面", () => {
    const rows: Row[] = [];
    for (let index = 0; index < 3; index++) {
      rows.push(makeRow("Left column words", 50, 700 - index * 12, 250));
      rows.push(makeRow("Right column words", 320, 700 - index * 12, 250));
    }
    const result = blocks.build(rows, { x: 0, y: 0, width: 600, height: 800 });
    expect(result).toHaveLength(2);
    expect(result.map((block) => block.text).sort()).toEqual([
      "Left column words Left column words Left column words",
      "Right column words Right column words Right column words",
    ]);
  });

  it("跨栏页眉不破坏双栏切分", () => {
    const rows: Row[] = [
      makeRow("Centered journal header", 150, 700, 300),
    ];
    for (let index = 0; index < 3; index++) {
      rows.push(makeRow("Left column body", 50, 680 - index * 12, 250));
      rows.push(makeRow("Right column body", 320, 680 - index * 12, 250));
    }
    const result = blocks.build(rows, { x: 0, y: 0, width: 600, height: 800 });
    expect(result.map((block) => block.text).sort()).toEqual([
      "Centered journal header",
      "Left column body Left column body Left column body",
      "Right column body Right column body Right column body",
    ]);
  });

  it("把同一行里相隔很远的双栏文字拆成两行", () => {
    const rows: Row[] = [];
    for (let index = 0; index < 3; index++) {
      rows.push([
        ...makeRow("Left text", 50, 700 - index * 12, 180),
        ...makeRow("Right text", 380, 700 - index * 12, 180),
      ]);
    }
    const result = blocks.build(rows, { x: 0, y: 0, width: 600, height: 800 });
    expect(result.map((block) => block.text).sort()).toEqual([
      "Left text Left text Left text",
      "Right text Right text Right text",
    ]);
  });

  it("丢弃页码行", () => {
    const rows: Row[] = [
      makeRow("Body text here", 50, 700, 200),
      makeRow("12", 300, 40, 10),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 600, height: 800 });
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("Body text here");
  });

  it("丢弃页眉、页脚与期刊页脚", () => {
    const rows: Row[] = [
      makeRow("Impact of Tokenization on Language Models", 45, 654, 188, 12),
      makeRow("Body text starts here", 45, 628, 400, 14),
      makeRow("and continues on this line.", 45, 616, 240, 14),
      makeRow("1We publish our pretrained models online.", 45, 64, 391, 12),
      makeRow("ACM Trans. Asian Low-Resour. Lang. Inf. Process., Vol. 22.", 91, 42, 356, 12),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 500, height: 720 });
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("Body text starts here and continues on this line.");
  });

  it("丢弃居中且字号接近正文的期刊页眉", () => {
    const rows: Row[] = [
      makeRow("Journal of Advances in Information Technology Vol. 8", 140, 795, 300, 12),
      makeRow("Body text starts here", 50, 700, 400, 14),
      makeRow("and continues on this line.", 50, 688, 240, 14),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 600, height: 842 });
    expect(result.map((block) => block.text)).toEqual([
      "Body text starts here and continues on this line.",
    ]);
  });

  it("按行基线间距区分正文行距与段间距", () => {
    const rows: Row[] = [
      makeRow("First paragraph line one", 50, 700, 200),
      makeRow("first paragraph line two", 50, 688, 200),
      makeRow("second paragraph line one", 50, 668, 200),
      makeRow("second paragraph line two", 50, 656, 200),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 600, height: 800 });
    expect(result).toHaveLength(2);
    expect(result[0].text).toBe("First paragraph line one first paragraph line two");
    expect(result[1].text).toBe("second paragraph line one second paragraph line two");
  });

  it("在 ACM 元数据前缀处强制断段", () => {
    const rows: Row[] = [
      makeRow("Abstract body line one", 45, 540, 400),
      makeRow("Abstract body line two", 45, 529, 400),
      makeRow("CCS Concepts: Natural language processing", 45, 517, 400),
      makeRow("Additional Key Words and Phrases: language model", 45, 506, 400),
      makeRow("ACM Reference format:", 45, 495, 103),
      makeRow("Cagri Toraman. 2023. Impact of Tokenization", 45, 484, 400),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 500, height: 800 });
    expect(result.map((block) => block.text)).toEqual([
      "Abstract body line one Abstract body line two",
      "CCS Concepts: Natural language processing",
      "Additional Key Words and Phrases: language model",
      "ACM Reference format:",
      "Cagri Toraman. 2023. Impact of Tokenization",
    ]);
  });

  it("在首行缩进处另起自然段", () => {
    const rows: Row[] = [
      makeRow("First paragraph line one continues", 45, 700, 400),
      makeRow("through this line.", 45, 688, 140),
      makeRow("Second paragraph starts here", 55, 676, 390),
      makeRow("and continues here.", 45, 664, 180),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 500, height: 800 });
    expect(result.map((block) => block.text)).toEqual([
      "First paragraph line one continues through this line.",
      "Second paragraph starts here and continues here.",
    ]);
  });

  it("悬挂缩进的续行不逐行断段", () => {
    const rows: Row[] = [
      makeRow("Bullet starts on the previous page", 70, 700, 350),
      makeRow("and all continuation lines keep the", 70, 688, 350),
      makeRow("same hanging indent on this page.", 70, 676, 350),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 500, height: 800 });
    expect(result.map((block) => block.text)).toEqual([
      "Bullet starts on the previous page and all continuation lines keep the same hanging indent on this page.",
    ]);
  });

  it("每个项目符号另起一段并保留续行", () => {
    const rows: Row[] = [
      makeRow("Research questions follow.", 45, 700, 180),
      makeRow("• First question starts", 61, 682, 250),
      makeRow("with a continuation line.", 70, 670, 220),
      makeRow("• Second question starts", 61, 652, 250),
      makeRow("with another continuation.", 70, 640, 220),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 500, height: 800 });
    expect(result.map((block) => block.text)).toEqual([
      "Research questions follow.",
      "• First question starts with a continuation line.",
      "• Second question starts with another continuation.",
    ]);
  });

  it("章节标题与后续正文分开", () => {
    const rows: Row[] = [
      makeRow("A. Approach 1 – Selected Keywords", 50, 700, 320),
      makeRow("In this approach, we build a keyword list", 60, 688, 300),
      makeRow("and classify poems by frequency.", 50, 676, 260),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 500, height: 800 });
    expect(result.map((block) => block.text)).toEqual([
      "A. Approach 1 – Selected Keywords",
      "In this approach, we build a keyword list and classify poems by frequency.",
    ]);
  });

  it("丢弃被相邻块压到只剩窄条的表格碎片", () => {
    const rows: Row[] = [
      makeRow("Table caption and full text", 45, 620, 400),
      makeRow("Header cell", 45, 600, 120),
      makeRow("Second column header", 200, 596, 120),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 500, height: 720 });
    expect(result.map((block) => block.text)).toContain("Table caption and full text");
    expect(result.every((block) => block.rect.height >= 6)).toBe(true);
  });

  it("跳过由单行短块组成的表格列", () => {
    const rows: Row[] = [
      makeRow("Table 1. Word examples", 60, 640, 240),
      makeRow("word one", 60, 624, 90),
      makeRow("word two", 60, 612, 90),
      makeRow("word three", 60, 600, 90),
      makeRow("word four", 60, 588, 90),
      makeRow("word five", 60, 576, 90),
      makeRow("Body paragraph starts here", 45, 520, 400),
      makeRow("and continues on the next line.", 45, 508, 320),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 500, height: 720 });
    expect(result.map((block) => block.text)).toEqual([
      "Body paragraph starts here and continues on the next line.",
    ]);
  });

  it("按表题坐标跳过整段表格区域", () => {
    const rows: Row[] = [
      makeRow("TABLE I. Keywords", 80, 500, 120),
      makeRow("Nature", 80, 480, 60),
      makeRow("apple", 80, 460, 60),
      makeRow("tree", 80, 440, 60),
      makeRow("Body paragraph starts here", 50, 420, 400),
      makeRow("and continues on the next line.", 50, 408, 320),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 500, height: 720 });
    expect(result.map((block) => block.text)).toEqual([
      "Body paragraph starts here and continues on the next line.",
    ]);
  });

  it("跳过没有表题的多列短行表格", () => {
    const rows: Row[] = [
      makeRow("Study", 50, 600, 60),
      makeRow("Task", 300, 600, 60),
      makeRow("Paper one", 50, 584, 60),
      makeRow("Tagging", 300, 584, 60),
      makeRow("Paper two", 50, 568, 60),
      makeRow("Segmentation", 300, 568, 60),
      makeRow("Paper three", 50, 552, 60),
      makeRow("Translation", 300, 552, 60),
      makeRow("Paper four", 50, 536, 60),
      makeRow("Tagging", 300, 536, 60),
      makeRow("Body paragraph starts here", 45, 480, 400),
      makeRow("and continues on the next line.", 45, 468, 320),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 500, height: 720 });
    expect(result.map((block) => block.text)).toEqual([
      "Body paragraph starts here and continues on the next line.",
    ]);
  });

  it("快速模式跳过公式行，并保留相邻正文", () => {
    const rows: Row[] = [
      makeRow("E = mc^2 + 3.5", 50, 700, 200),
      makeRow("Body paragraph starts here", 50, 660, 400),
      makeRow("and continues on this line.", 50, 648, 320),
    ];
    const result = blocks.build(rows, { x: 0, y: 0, width: 500, height: 720 });

    expect(result.filter((block) => !block.hasMath && !block.pureMath).map((block) => block.text)).toEqual([
      "Body paragraph starts here and continues on this line.",
    ]);
  });

  it("公式字形不扩大正文行的矩形和字号估算高度", () => {
    const text = "Text Γ";
    const row = Array.from(text).map((character, index) => ({
      char: character.charCodeAt(0),
      rect: {
        x: 50 + index * 5,
        y: 600,
        width: character === "Γ" ? 38 : 5,
        height: character === "Γ" ? 51 : 18,
      },
    }));
    const result = blocks.build([row], { x: 0, y: 0, width: 500, height: 720 });

    expect(result).toHaveLength(1);
    expect(result[0].rect.height).toBe(18);
    expect(result[0].rect.width).toBe(25);
    expect(result[0].height).toBe(18);
    expect(result[0].hasMath).toBe(true);
  });
});

describe("Layout", () => {
  it("把初始字号限制在 7 到 26 点", () => {
    expect(layout.estimateSize(2)).toBe(7);
    expect(layout.estimateSize(10)).toBe(12);
    expect(layout.estimateSize(40)).toBe(26);
  });

  it("空间足够时保留初始字号", () => {
    const result = layout.fit("hello", 100, 40, 12, 0.55, (_text, _width, size) => size);
    expect(result).toEqual({ size: 12, height: 12, clipped: false });
  });

  it("空间不足时向下二分查找可用字号", () => {
    const result = layout.fit("hello", 100, 8, 12, 0.55, (_text, _width, size) => size);
    expect(result.clipped).toBe(false);
    expect(result.size).toBeLessThan(12);
    expect(result.size).toBeGreaterThanOrEqual(6.5);
    expect(result.height).toBeLessThanOrEqual(8.5);
  });

  it("缩到下限仍放不下时标记截断", () => {
    const result = layout.fit("hello", 100, 2, 12, 0.55, (_text, _width, size) => size);
    expect(result.clipped).toBe(true);
    expect(result.size).toBe(6.5);
  });
});

describe("Renderer", () => {
  it("为每个段落添加底色与译文视图，并置于页面绘制层之后", () => {
    const page = new MockUIView({ x: 0, y: 0, width: 600, height: 800 });
    const firstLayer = new MockUIView(page.bounds);
    const lastLayer = new MockUIView(page.bounds);
    page.addSubview(firstLayer);
    page.addSubview(lastLayer);

    const runtime = renderer.create({
      service: { get: () => "译文" },
      getSettings: () => ({ minScale: 0.55 }),
    });
    runtime.attach(page, page.bounds, [firstLayer, lastLayer], "page");
    const result = runtime.render(
      [{
        id: "b0",
        text: "Original text",
        rect: { x: 20, y: 600, width: 300, height: 30 },
        height: 12,
      }],
      "doc",
      1,
      page.bounds,
      page.bounds,
    );

    expect(result.translated).toBe(1);
    expect(page.subviews).toHaveLength(4);
    expect(page.subviews[2]).not.toBe(firstLayer);
    expect(page.subviews[2]).not.toBe(lastLayer);
    expect(page.subviews[2].backgroundColor).not.toBeNull();
    expect((page.subviews[3] as unknown as { text: string }).text).toBe("译文");
  });

  it("相同原文字高的单行块与多行块使用相同字号", () => {
    const page = new MockUIView({ x: 0, y: 0, width: 600, height: 800 });
    const runtime = renderer.create({
      service: { get: (_docMd5: string, _pageNo: number, text: string) => `译:${text}` },
      getSettings: () => ({ minScale: 0.55 }),
    });
    runtime.attach(page, page.bounds, [], "page");
    runtime.render(
      [
        { id: "single", text: "one line", rect: { x: 20, y: 600, width: 300, height: 60 }, height: 16, lines: 1 },
        { id: "multi", text: "multiple lines", rect: { x: 20, y: 500, width: 300, height: 100 }, height: 16, lines: 3 },
      ],
      "doc",
      1,
      page.bounds,
      page.bounds,
    );

    const labelFonts = page.subviews
      .filter((view) => view instanceof MockUIView && (view as unknown as { text?: string }).text)
      .map((view) => (view as unknown as { font: { size: number } }).font.size);
    expect(labelFonts).toEqual([19, 19]);
  });

  it("绘制含公式块的译文", () => {
    const page = new MockUIView({ x: 0, y: 0, width: 600, height: 800 });
    const runtime = renderer.create({
      service: { get: () => "错误的公式译文" },
      getSettings: () => ({ minScale: 0.55 }),
    });
    runtime.attach(page, page.bounds, [], "page");
    const result = runtime.render(
      [{
        id: "formula",
        text: "E = mc^2",
        rect: { x: 20, y: 600, width: 300, height: 30 },
        height: 12,
        hasMath: true,
      }],
      "doc",
      1,
      page.bounds,
      page.bounds,
    );

    expect(result.translated).toBe(1);
    expect(page.subviews).toHaveLength(2);
    expect((page.subviews[1] as unknown as { text: string }).text).toBe("错误的公式译文");
  });

  it("重复刷新复用同一批视图，也不重复插入", () => {
    const page = new MockUIView({ x: 0, y: 0, width: 600, height: 800 });
    const layer = new MockUIView(page.bounds);
    page.addSubview(layer);
    const runtime = renderer.create({
      service: { get: () => "译文" },
      getSettings: () => ({ minScale: 0.55 }),
    });
    const block = {
      id: "b0",
      text: "Original text",
      rect: { x: 20, y: 600, width: 300, height: 30 },
      height: 12,
    };
    runtime.attach(page, page.bounds, [layer], "page");
    runtime.render([block], "doc", 1, page.bounds, page.bounds);
    const patch = page.subviews[1];
    const label = page.subviews[2];
    for (let index = 0; index < 5; index += 1) {
      runtime.attach(page, page.bounds, [layer], "page");
      runtime.render([block], "doc", 1, page.bounds, page.bounds);
    }
    expect(page.subviews).toHaveLength(3);
    expect(page.subviews[1]).toBe(patch);
    expect(page.subviews[2]).toBe(label);
  });

  it("译文铺满段落矩形，不在页面顶部预留空白", () => {
    const page = new MockUIView({ x: 0, y: 0, width: 600, height: 800 });
    const runtime = renderer.create({
      service: { get: () => "译文" },
      getSettings: () => ({ minScale: 0.55 }),
    });
    runtime.attach(page, page.bounds, [], "page");
    runtime.render(
      [{
        id: "b0",
        text: "Original text",
        rect: { x: 20, y: 770, width: 300, height: 30 },
        height: 12,
      }],
      "doc",
      1,
      page.bounds,
      page.bounds,
    );
    const patch = page.subviews[0];
    expect(patch.frame.y).toBe(-2);
    expect(patch.frame.height).toBe(34);
  });

  it("媒体框变化时重新计算译文位置", () => {
    const page = new MockUIView({ x: 0, y: 0, width: 600, height: 800 });
    const runtime = renderer.create({
      service: { get: () => "译文" },
      getSettings: () => ({ minScale: 0.55 }),
    });
    const block = {
      id: "b0",
      text: "Original text",
      rect: { x: 20, y: 600, width: 300, height: 30 },
      height: 12,
    };
    runtime.attach(page, page.bounds, "page");
    runtime.render(
      [block],
      "doc",
      1,
      { x: 0, y: 0, width: 600, height: 800 },
      page.bounds,
    );
    const patch = page.subviews[0];
    const firstY = patch.frame.y;
    runtime.render(
      [block],
      "doc",
      1,
      { x: 0, y: 100, width: 600, height: 800 },
      page.bounds,
    );
    expect(patch.frame.y).not.toBe(firstY);
  });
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

  it("捕获原始页面图片时跳过插件的整页译文层", () => {
    const bounds = { x: 0, y: 0, width: 600, height: 800 };
    const original = {
      description: () => "<UIImageView: 0x1>",
      frame: bounds,
      hidden: false,
      alpha: 1,
    };
    const translated = {
      description: () => "<UIImageView: 0x2>",
      frame: bounds,
      hidden: false,
      alpha: 1,
      accessibilityIdentifier: "top.museday.imtrans.page-overlay",
    };

    expect(pageFinder.layers({ subviews: [original, translated] }, bounds)).toEqual([original]);
  });
});
