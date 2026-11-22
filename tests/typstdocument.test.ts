import { describe, expect, it } from "vitest";

import { buildTypstDocument, buildRestoreSvg, fontSizeFor } from "../typst/document";

describe("Typst 文档生成", () => {
  it("普通译文以纯文本输出并转义特殊字符", () => {
    const source = buildTypstDocument({
      width: 600,
      height: 800,
      blocks: [
        { kind: "heading", rect: { x: 10, y: 10, width: 300, height: 20 }, translation: "1. 引言 #1" },
        { kind: "body", rect: { x: 10, y: 40, width: 500, height: 60 }, translation: "价格 $5 与 50% 的 **重点**" },
      ],
    });
    expect(source).toContain("1. 引言 \\#1");
    expect(source).toContain("\\$5");
    expect(source).toContain("\\*\\*重点\\*\\*");
  });

  it("普通模式保留文本内容但不生成列表样式", () => {
    const source = buildTypstDocument({
      width: 600,
      height: 800,
      blocks: [{ kind: "list", rect: { x: 10, y: 10, width: 400, height: 50 }, translation: "• 第一项\n• 第二项" }],
    });
    expect(source).toContain("• 第一项\\ • 第二项");
    expect(source).not.toContain("#list(");
  });

  it("字号随可用高度收缩", () => {
    const wide = fontSizeFor("短句", 300, 40, 16);
    const narrow = fontSizeFor("很长的一段中文内容".repeat(8), 100, 20, 16);
    expect(wide).toBeGreaterThan(narrow);
    expect(narrow).toBeGreaterThanOrEqual(5.5);
  });

  it("精准译文保留 Typst 标记并使用默认字体", () => {
    const source = buildTypstDocument({
      width: 600,
      height: 800,
      blocks: [{ kind: "rich", rect: { x: 10, y: 10, width: 300, height: 60 }, typst: "*标题*\\n#raw(\"for i in range(n):\")" }],
    });
    expect(source).toContain("*标题*");
    expect(source).toContain('#raw("for i in range(n):")');
    expect(source).toContain('#set text(size: 11pt, lang: "zh", fallback: true)');
    expect(source).not.toContain("font: (");
  });

  it("擦除块铺白底，译文块按原坐标绘制", () => {
    const source = buildTypstDocument({
      width: 600,
      height: 800,
      blocks: [
        { kind: "erase", rect: { x: 10, y: 10, width: 100, height: 20 } },
        { kind: "body", rect: { x: 10, y: 10, width: 100, height: 20 }, translation: "内容" },
      ],
    });
    const erase = source.indexOf('fill: rgb("#ffffff")');
    const text = source.indexOf("block(width:");
    expect(erase).toBeGreaterThan(-1);
    expect(text).toBeGreaterThan(erase);
  });

  it("公式片段用蒙版从原图取回像素", () => {
    const svg = buildRestoreSvg({
      width: 600,
      height: 800,
      base64Image: "AAAA",
      blocks: [{ kind: "restore", rect: { x: 20, y: 30, width: 40, height: 50 } }],
    });
    expect(svg).toContain("clipPath");
    expect(svg).toContain("data:image/jpeg;base64,AAAA");
    expect(svg).toContain('width="40.00"');
  });
});
