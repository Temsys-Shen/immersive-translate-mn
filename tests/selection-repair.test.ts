import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it, vi } from "vitest";

type Usage = { inputTokens: number; outputTokens: number };
type RepairResult = { text: string; usage: Usage; image: unknown } | null;
type RequestApi = {
  repair(options: {
    settings: { targetLang?: string };
    raster: { base64: string };
    markdown: string;
    error: string;
    verify(next: string): Promise<{ failure: string; image?: unknown }>;
  }): Promise<RepairResult>;
  REPAIR_LIMIT: number;
};

let api: RequestApi;
let calls: string[] = [];
let replies: string[] = [];

beforeAll(() => {
  const context = vm.createContext({
    console, Math, Number, String, Boolean, Array, JSON, Error, RegExp, Object, Promise, Date,
  });
  const scope = context as unknown as Record<string, unknown>;
  scope["MNITVisionPrompt"] = {
    imagePrompt: () => "image prompt",
    repairPrompt: (_settings: unknown, markdown: string, error: string) => "修复\n" + error + "\n" + markdown,
    extractFenced: (text: string) => String(text || "").trim(),
  };
  // 每次请求依次取用预置回复，同时记录提示词，便于断言重试时带上了错误。
  scope["MNITPreciseProvider"] = {
    send: (_settings: unknown, prompt: string) => {
      calls.push(prompt);
      const next = replies.shift();
      if (next === undefined) return Promise.reject(new Error("没有预置回复"));
      return Promise.resolve({ text: next, inputTokens: 10, outputTokens: 5 });
    },
  };
  // 修正循环是真实模块：重试次数与用量累加都由它决定，不能用替身。
  for (const name of ["RepairLoop", "SelectionRequest"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  }
  api = (context as { MNITSelectionRequest: RequestApi }).MNITSelectionRequest;
});

function reset(nextReplies: string[]) {
  calls = [];
  replies = nextReplies.slice();
}

const base = {
  settings: { targetLang: "zh-Hans" },
  raster: { base64: "AAAA" },
  markdown: "第一次译文",
  error: "unknown variable: dom",
};

describe("选区排版失败的修正", () => {
  it("第一次修正通过时返回译文与累计用量", async () => {
    reset(["修正后的译文"]);
    const result = await api.repair({
      ...base,
      verify: () => Promise.resolve({ failure: "", image: { image: true } }),
    });
    expect(result?.text).toBe("修正后的译文");
    expect(result?.usage).toEqual({ inputTokens: 10, outputTokens: 5 });
    expect(calls[0]).toContain("unknown variable: dom");
    expect(calls[0]).toContain("第一次译文");
  });

  it("前两次仍失败时带着新错误继续修正", async () => {
    reset(["第二版", "第三版", "第四版"]);
    // 前两次排版失败，第三次通过：修正循环把最新错误逐次带回模型。
    const failures = ["unknown variable: dom", "unclosed delimiter"];
    let index = 0;
    const result = await api.repair({
      ...base,
      verify: () => Promise.resolve({ failure: failures[index++] || "", image: null }),
    });
    expect(result?.text).toBe("第四版");
    expect(calls).toHaveLength(3);
    expect(calls[1]).toContain("unknown variable: dom");
    expect(calls[2]).toContain("unclosed delimiter");
    expect(result?.usage).toEqual({ inputTokens: 30, outputTokens: 15 });
  });

  it("最多尝试三次，全部失败时返回空", async () => {
    reset(["第二版", "第三版", "第四版", "第五版"]);
    const result = await api.repair({
      ...base,
      verify: () => Promise.resolve({ failure: "仍然失败", image: null }),
    });
    expect(result).toBeNull();
    expect(calls).toHaveLength(api.REPAIR_LIMIT);
  });

  it("请求本身失败时停止重试", async () => {
    reset([]);
    const result = await api.repair({
      ...base,
      verify: () => Promise.resolve({ failure: "", image: null }),
    });
    expect(result).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it("没有图片时不发请求", async () => {
    reset([]);
    const result = await api.repair({
      ...base,
      raster: undefined as unknown as { base64: string },
      verify: () => Promise.resolve({ failure: "", image: null }),
    });
    expect(result).toBeNull();
    expect(calls).toHaveLength(0);
  });
});
describe("选区不切换到翻译服务", () => {
  function loadRequest(extra: Record<string, unknown> = {}) {
    const scope = vm.createContext({
      console, Math, Number, String, Boolean, Array, JSON, Error, RegExp, Object, Promise, Date, ...extra,
    });
    const target = scope as unknown as Record<string, unknown>;
    target["MNITVisionPrompt"] = {
      imagePrompt: () => "image prompt",
      repairPrompt: () => "repair prompt",
      extractFenced: (text: string) => String(text || "").trim(),
    };
    for (const name of ["RepairLoop", "SelectionRequest"]) {
      const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
      vm.runInContext(readFileSync(path, "utf8"), scope, { filename: path });
    }
    return (scope as { MNITSelectionRequest: Record<string, (...args: never[]) => Promise<unknown>> }).MNITSelectionRequest;
  }

  it("开着模型时只发图片请求，不调用翻译服务", async () => {
    const machine = vi.fn();
    const send = vi.fn().mockResolvedValue({ text: "译文", inputTokens: 1, outputTokens: 2 });
    const api = loadRequest({ MNITPreciseProvider: { send } });
    await api.forward({
      useModel: true,
      settings: { targetLang: "zh-Hans" },
      source: { image: { base64: "AAAA" }, text: "选区文字" },
      service: { machine },
      title: "文档",
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(machine).not.toHaveBeenCalled();
  });

  it("关掉模型时才用翻译服务，用选区识别出的文字", async () => {
    const machine = vi.fn().mockResolvedValue({ markdown: "机翻译文", literals: [], plain: true });
    const send = vi.fn();
    const api = loadRequest({ MNITPreciseProvider: { send } });
    const result = await api.forward({
      useModel: false,
      settings: { targetLang: "zh-Hans" },
      source: { image: { base64: "AAAA" }, text: "选区文字" },
      service: { machine },
      docMd5: "doc",
      pageNo: 3,
    }) as { text: string };
    expect(result.text).toBe("机翻译文");
    expect(send).not.toHaveBeenCalled();
    expect(machine.mock.calls[0][0].text).toBe("选区文字");
  });

  it("选区没有文字时如实报错，不退化成空译文", async () => {
    const api = loadRequest({ MNITPreciseProvider: { send: vi.fn() } });
    await expect(api.forward({
      useModel: false,
      settings: {},
      source: { image: { base64: "AAAA" }, text: "   " },
      service: { machine: vi.fn() },
    })).rejects.toThrow(/没有可翻译的文字/);
  });
});