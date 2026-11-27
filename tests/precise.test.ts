import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

function load(names: string[], extra: Record<string, unknown> = {}) {
  const scope = vm.createContext({ Promise, Date, Math, JSON, Number, String, Object, Array, Error, RegExp, isFinite, ...extra });
  for (const name of names) vm.runInContext(readFileSync(new URL(`../native/${name}.js`, import.meta.url), "utf8"), scope);
  return scope;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
const settings = { visionApi: "openai", visionModel: "model", visionBaseUrl: "https://example.invalid", visionApiKey: "test", sourceLang: "en", targetLang: "zh" };

describe("precise scheduler", () => {
  it("limits total concurrency to two and vision concurrency to one", async () => {
    const scope = load(["PreciseScheduler"]);
    const scheduler = scope.MNITPreciseScheduler.create();
    const a = deferred<void>(), b = deferred<void>(), c = deferred<void>();
    const started: string[] = [];
    const one = scheduler.submit(() => { started.push("vision1"); return a.promise; }, { vision: true });
    const two = scheduler.submit(() => { started.push("vision2"); return b.promise; }, { vision: true });
    const three = scheduler.submit(() => { started.push("text"); return c.promise; }, {});
    await flush();
    expect(started).toEqual(["vision1", "text"]);
    a.resolve(); await flush();
    expect(started).toEqual(["vision1", "text", "vision2"]);
    b.resolve(); c.resolve(); await Promise.all([one, two, three]); await flush();
    expect(scheduler.idle()).toBe(true);
  });
  it("discards stale queued work and prioritizes the current page", async () => {
    const scheduler = load(["PreciseScheduler"]).MNITPreciseScheduler.create();
    const gate = deferred<void>(), started: string[] = [];
    const active = [scheduler.submit(() => gate.promise, {}), scheduler.submit(() => gate.promise, {})];
    let valid = true;
    const stale = scheduler.submit(() => started.push("stale"), { valid: () => valid });
    const rejected = expect(stale).rejects.toThrow("任务已取消");
    const prefetch = scheduler.submit(() => started.push("prefetch"), { priority: 2 });
    const current = scheduler.submit(() => started.push("current"), { priority: 0 });
    valid = false; scheduler.prune(); await rejected;
    gate.resolve(); await Promise.all([...active, prefetch, current]);
    expect(started).toEqual(["current", "prefetch"]);
  });
});

describe("precise provider", () => {
  it("accepts complete objects from truncated results and rejects duplicate IDs", () => {
    const provider = load(["PreciseProvider"]).MNITPreciseProvider;
    expect(provider.parse('[{"id":"a","markdown":"完成"},{"id":"b","markdown":"未', ["a", "b"]))
      .toEqual({ a: { markdown: "完成" } });
    expect(provider.parse('[{"id":"a","markdown":"一"},{"id":"a","markdown":"二"}]', ["a"]))
      .toEqual({});
  });
  it("builds payloads for every supported API without changing model or gateway", () => {
    const provider = load(["TranslationKeys", "VisionProviders", "PreciseProvider"]).MNITPreciseProvider;
    for (const api of ["openai", "openai-responses", "anthropic", "gemini", "system-one"]) {
      const spec = provider.request({ ...settings, visionApi: api }, "translate", { mediaType: "image/jpeg", base64: "AAAA", dataUrl: "data:image/jpeg;base64,AAAA" }, {});
      const body = JSON.parse(spec.body);
      expect(spec.url).toContain("https://example.invalid");
      expect(spec.body).toContain("translate");
      expect(spec.body).toContain("AAAA");
      if (api !== "gemini") expect(body.model).toBe("model");
      expect(body.temperature).toBeUndefined();
    }
  });
  it("retries rejected reasoning controls once and remembers unsupported capability", async () => {
    const request = vi.fn().mockResolvedValueOnce({ status: 400, text: "unknown reasoning_effort parameter" })
      .mockResolvedValue({ status: 200, text: JSON.stringify({ choices: [{ message: { content: "完成" } }] }) });
    const provider = load(["TranslationKeys", "VisionProviders", "PreciseProvider"], { MNITProviders: { request } }).MNITPreciseProvider;
    const result = await provider.send(settings, "translate", null, {});
    expect(result.reasoningSupport).toBe("unsupported");
    await provider.send(settings, "again", null, {});
    expect(request).toHaveBeenCalledTimes(3);
    expect(JSON.parse(request.mock.calls[0][1].body).reasoning_effort).toBe("none");
    expect(JSON.parse(request.mock.calls[1][1].body).reasoning_effort).toBeUndefined();
    expect(JSON.parse(request.mock.calls[2][1].body).reasoning_effort).toBeUndefined();
  });
});

describe("precise translation service", () => {
  function setup(send: ReturnType<typeof vi.fn>) {
    const scope = load(["VisionPrompt", "TranslationKeys", "TextProtection", "TranslationCache", "PreciseScheduler", "PreciseProvider", "PreciseService"], {
      MNITTranslationFiles: { cacheRoot: () => "", readFile: () => "" },
    });
    scope.MNITPreciseProvider.send = send;
    return { service: scope.MNITPreciseService.create({}), api: scope.MNITPreciseService };
  }
  it("uses a small first batch and bounded later batches", () => {
    const { api } = setup(vi.fn());
    const items = Array.from({ length: 9 }, (_, id) => ({ id, text: "x".repeat(300) }));
    expect(api.batches(items).map((batch: unknown[]) => batch.length)).toEqual([2, 4, 3]);
    const source = "First sentence. Second sentence! Third sentence?";
    const split = api.split(source, 25);
    expect(split.join("")).toBe(source);
    expect(split.every((part: string) => part.length <= 25)).toBe(true);
  });
  it("keeps successful regions, retries only missing items, and reuses translation cache", async () => {
    const send = vi.fn().mockResolvedValueOnce({ text: '[{"id":"a:0","markdown":"甲"}]' })
      .mockResolvedValueOnce({ text: '[{"id":"b:0","markdown":"乙"}]' });
    const { service } = setup(send), onResult = vi.fn(), onError = vi.fn();
    const regions = [{ id: "a", text: "Alpha text" }, { id: "b", text: "Beta text" }];
    const options = { settings, docMd5: "doc", pageNo: 1, onResult, onError };
    await service.translate(regions, options);
    expect(onResult.mock.calls.map((call) => call[1].markdown)).toEqual(["甲", "乙"]);
    expect(onError).not.toHaveBeenCalled();
    expect(JSON.parse(send.mock.calls[1][1].split("\n").pop()).items).toHaveLength(1);
    await service.translate(regions, { ...options, pageNo: 2 });
    expect(send).toHaveBeenCalledTimes(2);
    expect(onResult).toHaveBeenCalledTimes(4);
    service.clear("all");
    service.dispose();
  });
  it("preserves explicit refusals without retrying and caches them", async () => {
    const send = vi.fn().mockResolvedValue({ text: '[{"id":"a:0","skipped":true,"reason":"公式"},{"id":"b:0","markdown":"乙"}]' });
    const { service } = setup(send), onResult = vi.fn(), onError = vi.fn(), onSkip = vi.fn();
    const regions = [{ id: "a", text: "Ambiguous region", complex: true }, { id: "b", text: "Beta text", complex: true }];
    const options = { settings, docMd5: "doc", pageNo: 1, onResult, onError, onSkip };
    await service.translate(regions, options);
    await service.translate(regions, options);
    expect(send).toHaveBeenCalledTimes(1);
    expect(onSkip).toHaveBeenCalledTimes(2);
    expect(onResult).toHaveBeenCalledTimes(2);
    expect(onError).not.toHaveBeenCalled();
    service.dispose();
  });
  it("retries a model refusal for ordinary prose instead of silently leaving the source", async () => {
    const send = vi.fn().mockResolvedValueOnce({ text: '[{"id":"a:0","skipped":true,"reason":"误判"}]' })
      .mockResolvedValueOnce({ text: '[{"id":"a:0","markdown":"完整译文"}]' });
    const { service } = setup(send), onResult = vi.fn(), onSkip = vi.fn(), onError = vi.fn();
    await service.translate([{ id: "a", text: "Complete English prose", label: "body" }], {
      settings, docMd5: "doc", pageNo: 1, onResult, onError, onSkip,
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(onResult).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ markdown: "完整译文" }));
    expect(onSkip).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    service.dispose();
  });
  it("仅公式档把纯文本交给系统翻译，公式块交给模型", async () => {
    const send = vi.fn().mockResolvedValue({ text: '[{"id":"b:0","markdown":"公式译文"}]' });
    const store: Record<string, string> = {};
    const system = {
      get: (doc: string, page: number, text: string) => store[doc + "|" + page + "|" + text] || "",
      translateBlocks: vi.fn(async (blocks: Array<{ id: string; text: string }>, ctx: { docMd5: string; pageNo: number }) => {
        blocks.forEach((item) => { store[ctx.docMd5 + "|" + ctx.pageNo + "|" + item.text] = "系统：" + item.text; });
        return { map: {}, error: "" };
      }),
    };
    const scope = load(["VisionPrompt", "TranslationKeys", "TextProtection", "TranslationCache", "PreciseScheduler", "PreciseProvider", "PreciseService"], {
      MNITTranslationFiles: { cacheRoot: () => "", readFile: () => "" },
    });
    scope.MNITPreciseProvider.send = send;
    const service = scope.MNITPreciseService.create({ system });
    const onResult = vi.fn(), onError = vi.fn();
    await service.translate([
      { id: "a", text: "Plain prose", formula: false },
      { id: "b", text: "Γ ⊢ t", formula: true },
    ], { settings: { ...settings, precisionScope: "formula" }, docMd5: "doc", pageNo: 1, onResult, onError });
    expect(send).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }),
      { markdown: "系统：Plain prose", literals: [], plain: true });
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }),
      expect.objectContaining({ markdown: "公式译文" }));
    expect(onError).not.toHaveBeenCalled();
    service.dispose();
  });
  it("全部档把纯文本也交给模型", async () => {
    const send = vi.fn().mockResolvedValue({ text: '[{"id":"a:0","markdown":"甲"}]' });
    const { service } = setup(send), onResult = vi.fn();
    await service.translate([{ id: "a", text: "Plain prose", formula: false }],
      { settings: { ...settings, precisionScope: "all" }, docMd5: "doc", pageNo: 1, onResult, onError: vi.fn() });
    expect(send).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ markdown: "甲" }));
    service.dispose();
  });
  it("模型给不出区域时回退到机翻，不保留原文", async () => {
    const store: Record<string, string> = {};
    const system = {
      get: (doc: string, page: number, text: string) => store[doc + "|" + page + "|" + text] || "",
      translateBlocks: vi.fn(async (blocks: Array<{ id: string; text: string }>, ctx: { docMd5: string; pageNo: number }) => {
        blocks.forEach((item) => { store[ctx.docMd5 + "|" + ctx.pageNo + "|" + item.text] = "机翻：" + item.text; });
        return { map: {}, error: "" };
      }),
    };
    const scope = load(["VisionPrompt", "TranslationKeys", "TextProtection", "TranslationCache", "PreciseScheduler", "PreciseProvider", "PreciseService"], {
      MNITTranslationFiles: { cacheRoot: () => "", readFile: () => "" },
    });
    scope.MNITPreciseProvider.send = vi.fn().mockResolvedValue({ text: "[]" });
    const service = scope.MNITPreciseService.create({ system });
    const onResult = vi.fn(), onError = vi.fn();
    await service.translate([{ id: "a", text: "Fallback prose" }],
      { settings: { ...settings, precisionScope: "all" }, docMd5: "doc", pageNo: 1, onResult, onError });
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }),
      { markdown: "机翻：Fallback prose", literals: [], plain: true });
    expect(onError).not.toHaveBeenCalled();
    service.dispose();
  });
  it("系统翻译失败时把区域交给 onError，不静默留白", async () => {
    const system = { get: () => "", translateBlocks: vi.fn(async () => ({ map: {}, error: "网络错误" })) };
    const scope = load(["VisionPrompt", "TranslationKeys", "TextProtection", "TranslationCache", "PreciseScheduler", "PreciseProvider", "PreciseService"], {
      MNITTranslationFiles: { cacheRoot: () => "", readFile: () => "" },
    });
    const service = scope.MNITPreciseService.create({ system });
    const onError = vi.fn();
    await service.translate([{ id: "a", text: "Plain prose", formula: false }],
      { settings: { ...settings, precisionScope: "formula" }, docMd5: "doc", pageNo: 1, onResult: vi.fn(), onError });
    expect(onError).toHaveBeenCalledTimes(1);
    await service.translate([{ id: "a", text: "Plain prose", formula: false }],
      { settings: { ...settings, precisionScope: "formula" }, docMd5: "doc", pageNo: 1, onResult: vi.fn(), onError });
    service.dispose();
  });
});

describe("compose queue ownership and timeout", () => {
  it("transports structured refusals only for region jobs and continues draining", async () => {
    const queue = load(["ComposeQueue"]).MNITComposeQueue.create();
    const region = queue.submit({ region: { markdown: "Unsupported" } });
    const taken = queue.take("host");
    expect(queue.done(taken.id, { skipped: true, reason: "原文保留" }, "host")).toBe(true);
    await expect(region).resolves.toEqual({ skipped: true, reason: "原文保留" });
    const next = queue.submit({ region: { markdown: "Prose" } });
    expect(queue.done(queue.take("host").id, "png", "host")).toBe(true);
    await expect(next).resolves.toBe("png");
    queue.dispose();
  });
  it("rejects stale owners, expires missing heartbeat and permits the next job", async () => {
    let now = 1000;
    const queue = load(["ComposeQueue"], { Date: { now: () => now } }).MNITComposeQueue.create();
    const first = queue.submit({ width: 10 });
    const rejected = expect(first).rejects.toThrow("超时");
    const taken = queue.take("host1");
    expect(queue.done(taken.id, "wrong", "host2")).toBe(false);
    now += 7000; queue.sweep(); await rejected;
    const second = queue.submit({ width: 20 });
    const next = queue.take("host2");
    expect(queue.done(next.id, "png", "host2")).toBe(true);
    await expect(second).resolves.toBe("png");
    queue.dispose();
  });
  it("expires unclaimed jobs even when a panel keeps polling", async () => {
    let now = 1000;
    const queue = load(["ComposeQueue"], { Date: { now: () => now } }).MNITComposeQueue.create();
    queue.take("panel");
    const promise = queue.submit({});
    const rejected = expect(promise).rejects.toThrow("超时");
    now += 31000; queue.sweep(); await rejected;
    expect(queue.pendingCount()).toBe(0);
    queue.dispose();
  });
});
