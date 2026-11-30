import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };
type Block = {
  bbox: Box;
  type: string;
  original: string;
  translation: string;
  translatable: boolean;
  order: number;
};
type VisionSchema = {
  TRANSLATABLE: string[];
  coerceType(value: unknown): string;
  translatable(type: string): boolean;
  toMediaRect(bbox: Box, media: Box): Box;
  normalizeBlocks(raw: unknown): Block[];
  parseBlocks(text: string): { blocks: Block[]; page: Box | null; truncated: boolean };
};
type LayoutCorrect = {
  LEVELS: Record<string, { px: number; py: number; bottom: number }>;
  expand(bbox: Box, pad: { px: number; py: number; bottom: number }): Box;
  refine(blocks: Block[], options?: { level?: string }): Block[];
};
type VisionProviders = {
  parseModels(api: string, json: unknown): string[];
  modelsRequest(api: string, settings: { visionBaseUrl?: string; visionApiKey?: string }): {
    url: string;
    headers: Record<string, string>;
  };
  pingRequest(
    api: string,
    settings: { visionModel?: string; visionBaseUrl?: string; visionApiKey?: string },
  ): { url: string; headers: Record<string, string>; body: string };
  prompt(
    settings: { sourceLang?: string; targetLang?: string },
    meta?: { band: number; bands: number },
  ): string;
};

type VisionPrompt = {
  imagePrompt(settings: { sourceLang?: string; targetLang?: string }, title?: string): string;
  markdownPrompt(settings: { sourceLang?: string; targetLang?: string }, items?: unknown): string;
  extractFenced(text: string): string;
};

let schema: VisionSchema;
let correct: LayoutCorrect;
let providers: VisionProviders;
let promptApi: VisionPrompt;

beforeAll(() => {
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
    encodeURIComponent,
  });
  for (const name of ["Languages", "VisionPrompt", "VisionSchema", "LayoutCorrect", "VisionProviders"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  const scope = context as unknown as {
    MNITVisionSchema: VisionSchema;
    MNITLayoutCorrect: LayoutCorrect;
    MNITVision: VisionProviders;
    MNITVisionPrompt: VisionPrompt;
  };
  schema = scope.MNITVisionSchema;
  correct = scope.MNITLayoutCorrect;
  providers = scope.MNITVision;
  promptApi = scope.MNITVisionPrompt;
});

describe("VisionSchema", () => {
  it("解析带 ```json 围栏的模型输出，跳过空块", () => {
    const text = [
      "这里是说明文字",
      "```json",
      JSON.stringify({
        page: { width: 1000, height: 2000 },
        blocks: [
          { bbox: { x: 0.1, y: 0.2, width: 0.3, height: 0.05 }, type: "text", original: "Hello", translation: "你好" },
          { bbox: { x: 0.1, y: 0.3, width: 0.3, height: 0.05 }, type: "formula", original: "E=mc^2", translation: "" },
          { bbox: { x: 0.1, y: 0.4, width: 0, height: 0.05 }, type: "text", original: "bad", translation: "坏" },
        ],
      }),
      "```",
    ].join("\n");
    const result = schema.parseBlocks(text);
    expect(result.page).toEqual({ width: 1000, height: 2000 });
    expect(result.blocks).toHaveLength(2);
    expect(result.blocks[0].translation).toBe("你好");
    expect(result.blocks[0].translatable).toBe(true);
    expect(result.blocks[1].type).toBe("formula");
    expect(result.blocks[1].translatable).toBe(false);
    expect(result.blocks[0].order).toBe(0);
    expect(result.blocks[1].order).toBe(1);
  });

  it("把像素坐标按 page 尺寸归一化并夹取到 0..1", () => {
    const blocks = schema.normalizeBlocks({
      page: { width: 1000, height: 2000 },
      blocks: [{ bbox: [100, 200, 400, 500], type: "heading", original: "Title", translation: "标题" }],
    });
    expect(blocks).toHaveLength(1);
    expect(blocks[0].bbox.x).toBeCloseTo(0.1);
    expect(blocks[0].bbox.y).toBeCloseTo(0.1);
    expect(blocks[0].bbox.width).toBeCloseTo(0.3);
    expect(blocks[0].bbox.height).toBeCloseTo(0.15);
  });

  it("输出被截断时抢救出已完成的块", () => {
    const text = [
      '{"page":{"width":1000,"height":2000},"blocks":[',
      '{"bbox":{"x":0.1,"y":0.1,"width":0.3,"height":0.05},"type":"text","translation":"第一段"},',
      '{"bbox":{"x":0.1,"y":0.2,"width":0.3,"height":0.05},"type":"text","translation":"第二段"},',
      '{"bbox":{"x":0.1,"y":0.3,"width":0.3,"height":0.05},"type":"text","translation":"被截断的第三',
    ].join("");
    const result = schema.parseBlocks(text);
    expect(result.truncated).toBe(true);
    expect(result.blocks).toHaveLength(2);
    expect(result.blocks[1].translation).toBe("第二段");
  });

  it("修复字符串内的裸换行与多余的尾逗号", () => {
    const text = [
      '{"blocks":[',
      '{"bbox":{"x":0.1,"y":0.1,"width":0.3,"height":0.05},"type":"list","translation":"第一项\n- 第二项"},',
      "]}",
    ].join("");
    const result = schema.parseBlocks(text);
    expect(result.truncated).toBe(false);
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0].translation).toContain("\n");
  });

  it("没有完整块时报告截断", () => {
    expect(() => schema.parseBlocks('{"blocks":[{"bbox":{"x":0.1,"y":0.1,"wi')).toThrow(/截断/);
  });

  it("拒绝缺少 blocks 的结构", () => {
    expect(() => schema.normalizeBlocks({ page: { width: 1, height: 1 } })).toThrow();
    expect(() => schema.parseBlocks("not json")).toThrow();
  });

  it("toMediaRect 翻转 y 轴到 PDF 媒体坐标", () => {
    const media: Box = { x: 0, y: 0, width: 1000, height: 2000 };
    const rect = schema.toMediaRect({ x: 0, y: 0.1, width: 0.5, height: 0.2 }, media);
    expect(rect.x).toBeCloseTo(0);
    expect(rect.y).toBeCloseTo(2000 - (0.1 + 0.2) * 2000);
    expect(rect.width).toBeCloseTo(500);
    expect(rect.height).toBeCloseTo(400);
  });
});

describe("VisionProviders", () => {
  it("提示词不再要求回显原文，条带请求带条带说明", () => {
    const base = providers.prompt({ sourceLang: "en", targetLang: "zh-Hans" });
    expect(base).not.toContain('"original"');
    expect(base).toContain("简体中文");
    const band = providers.prompt({ sourceLang: "en", targetLang: "zh-Hans" }, { band: 2, bands: 3 });
    expect(band).toContain("第 2 条");
    expect(band).toContain("共 3 条");
  });

  it("解析 OpenAI 与 Gemini 的模型列表", () => {
    expect(providers.parseModels("openai", { data: [{ id: "gpt-4o" }, { id: "gpt-4.1-mini" }] })).toEqual([
      "gpt-4o",
      "gpt-4.1-mini",
    ]);
    expect(providers.parseModels("gemini", { models: [{ name: "models/gemini-2.5-flash" }, { name: "" }] })).toEqual([
      "gemini-2.5-flash",
    ]);
  });

  it("按协议生成 /models 请求，地址为空时明确报错", () => {
    const request = providers.modelsRequest("anthropic", {
      visionBaseUrl: "https://api.anthropic.com/v1",
      visionApiKey: "test-key",
    });
    expect(request.url).toBe("https://api.anthropic.com/v1/models");
    expect(request.headers["x-api-key"]).toBe("test-key");
    expect(request.headers["anthropic-version"]).toBe("2023-06-01");
    expect(
      providers.modelsRequest("anthropic", { visionBaseUrl: "https://api.anthropic.com", visionApiKey: "k" }).url,
    ).toBe("https://api.anthropic.com/v1/models");
    expect(
      providers.modelsRequest("openai", { visionBaseUrl: "https://api.openai.com", visionApiKey: "k" }).url,
    ).toBe("https://api.openai.com/v1/models");
    expect(() => providers.modelsRequest("openai", { visionBaseUrl: "", visionApiKey: "k" })).toThrow("请填写接口地址");
  });

  it("连通性测试只发文本 ping，不带图片", () => {
    const openai = providers.pingRequest("openai", {
      visionModel: "gpt-4o",
      visionBaseUrl: "https://api.openai.com/v1",
      visionApiKey: "test-key",
    });
    expect(openai.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(openai.headers.Authorization).toBe("Bearer test-key");
    expect(openai.body).toContain("Reply with OK.");
    expect(openai.body).not.toContain("image");
    const anthropic = providers.pingRequest("anthropic", {
      visionModel: "claude-sonnet-4-5",
      visionBaseUrl: "https://api.anthropic.com",
      visionApiKey: "test-key",
    });
    expect(anthropic.url).toBe("https://api.anthropic.com/v1/messages");
    expect(anthropic.headers["x-api-key"]).toBe("test-key");
    expect(JSON.parse(anthropic.body).max_tokens).toBe(8);
    const gemini = providers.pingRequest("gemini", {
      visionModel: "gemini-2.5-flash",
      visionBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
      visionApiKey: "test-key",
    });
    expect(gemini.url).toContain("/v1beta/models/gemini-2.5-flash:generateContent?key=test-key");
    expect(gemini.body).toContain("Reply with OK.");
    expect(() => providers.pingRequest("openai", { visionBaseUrl: "https://api.openai.com", visionApiKey: "k" })).toThrow(
      "未设置视觉模型名称",
    );
    expect(() => providers.pingRequest("openai", { visionModel: "gpt-4o", visionBaseUrl: "" })).toThrow("请填写接口地址");
  });
});

describe("LayoutCorrect", () => {
  const block = (over: Partial<Block>): Block => ({
    bbox: { x: 0.2, y: 0.2, width: 0.2, height: 0.1 },
    type: "text",
    original: "a",
    translation: "甲",
    translatable: true,
    order: 0,
    ...over,
  });

  it("可翻译块向四周外扩，向下多扩", () => {
    const out = correct.refine([block({})], { level: "standard" });
    expect(out[0].bbox.x).toBeLessThan(0.2);
    expect(out[0].bbox.y).toBeLessThan(0.2);
    const grownDown = out[0].bbox.y + out[0].bbox.height - (0.2 + 0.1);
    expect(grownDown).toBeGreaterThan(0);
    expect(out[0].translatable).toBe(true);
  });

  it("不可翻译块保持原框，且外扩不越界", () => {
    const formula = block({ type: "formula", translatable: false, bbox: { x: 0, y: 0, width: 0.2, height: 0.1 } });
    const out = correct.refine([formula], { level: "accurate" });
    expect(out[0].bbox).toEqual({ x: 0, y: 0, width: 0.2, height: 0.1 });
    expect(out[0].translatable).toBe(false);
    const edge = correct.refine([block({ bbox: { x: 0.95, y: 0.95, width: 0.2, height: 0.2 } })], { level: "accurate" });
    expect(edge[0].bbox.x + edge[0].bbox.width).toBeLessThanOrEqual(1.0000001);
    expect(edge[0].bbox.y + edge[0].bbox.height).toBeLessThanOrEqual(1.0000001);
  });

  it("expand 对已知 pad 精确计算", () => {
    const pad = { px: 0.01, py: 0.02, bottom: 0.03 };
    const out = correct.expand({ x: 0.2, y: 0.2, width: 0.2, height: 0.1 }, pad);
    expect(out.x).toBeCloseTo(0.19);
    expect(out.y).toBeCloseTo(0.18);
    expect(out.width).toBeCloseTo(0.22);
    expect(out.height).toBeCloseTo(0.15);
  });
});
describe("选区提示词与围栏取值", () => {
  it("要求模型直接给出 Typst 公式语法", () => {
    const text = promptApi.imagePrompt({ sourceLang: "en", targetLang: "zh-Hans" }, "集合论讲义");
    expect(text).toContain("集合论讲义");
    expect(text).toContain("简体中文");
    expect(text).toContain("使用 Typst 语法");
    expect(text).toContain("sum_(m prec n)");
    expect(text).toContain("不要使用 LaTeX 语法");
  });

  it("取出围栏内的译文并丢掉分隔行", () => {
    const text = ["---", "```", "第一段 $S(n)$", "", "第二段", "```", "---"].join("\n");
    expect(promptApi.extractFenced(text)).toBe("第一段 $S(n)$\n\n第二段");
  });

  it("没有围栏时原样返回", () => {
    expect(promptApi.extractFenced(" 直接给出的译文 ")).toBe("直接给出的译文");
  });
});
