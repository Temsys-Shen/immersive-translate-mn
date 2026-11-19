import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Page = { docMd5: string; pageNo: number; pageView: unknown; bounds: unknown };

type Result = {
  status: string;
  translated: number;
  total: number;
  error?: string;
};

type Engine = { request(page: Page): Result };

type Rect = { x: number; y: number; width: number; height: number };

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function blockAt(y: number) {
  return {
    bbox: { x: 0.1, y, width: 0.2, height: 0.2 },
    type: "text",
    translatable: true,
    translation: "译文",
  };
}

function harness() {
  const notes: string[] = [];
  const calls = { capture: 0, raster: 0, crops: 0, vision: 0, compose: 0, show: 0 };
  const metas: unknown[] = [];
  const composed: Rect[][] = [];
  const visionQueue: (() => Promise<unknown>)[] = [];
  let clock = 0;

  const context = vm.createContext({
    Math,
    Number,
    String,
    Object,
    Error,
    Boolean,
    Array,
    isFinite,
    Promise,
    Date: { now: () => clock },
    MNITTranslationKeys: { hash: () => "hash" },
    MNITPageRaster: {
      capture: () => {
        calls.capture += 1;
        return { image: {}, width: 100, height: 200 };
      },
      toRaster: () => {
        calls.raster += 1;
        return Promise.resolve({ image: {}, width: 100, height: 200 });
      },
      cropToBand: () => {
        calls.crops += 1;
        return Promise.resolve({ image: {}, width: 100, height: 100 });
      },
    },
    MNITVision: {
      translate: (_raster: unknown, options: { meta?: unknown }) => {
        calls.vision += 1;
        metas.push(options && options.meta ? options.meta : null);
        const next = visionQueue.shift();
        if (next) return next();
        return Promise.resolve({ blocks: [blockAt(0.1)], truncated: false });
      },
    },
    MNITLayoutCorrect: { refine: (blocks: unknown) => blocks },
    MNITPageComposer: {
      compose: (_image: unknown, blocks: { rect: Rect }[]) => {
        calls.compose += 1;
        composed.push(blocks.map((item) => item.rect));
        return Promise.resolve({});
      },
    },
  });
  const dir = fileURLToPath(new URL("../native/", import.meta.url));
  for (const name of ["PageBands", "PageTranslate"]) {
    vm.runInContext(readFileSync(dir + name + ".js", "utf8"), context);
  }
  const scope = context as unknown as { MNITPageTranslate: { create(config: unknown): Engine } };
  const engine = scope.MNITPageTranslate.create({
    getSettings: () => ({
      mode: "precise",
      visionApi: "openai",
      visionBaseUrl: "https://example.com/v1",
      visionModel: "model",
      visionApiKey: "key",
      imageMaxEdge: 1600,
      precisionLevel: "standard",
      sourceLang: "en",
      targetLang: "zh",
    }),
    getWindow: () => null,
    imageCache: { key: () => "k", read: () => null, write: () => true },
    imageView: { show: () => { calls.show += 1; } },
    notify: () => { notes.push("notify"); },
  });
  const page: Page = { docMd5: "doc", pageNo: 1, pageView: {}, bounds: {} };
  return {
    engine,
    page,
    notes,
    calls,
    metas,
    composed,
    queueVision: (job: () => Promise<unknown>) => { visionQueue.push(job); },
    setClock: (value: number) => { clock = value; },
  };
}

describe("PageTranslate 忙碌窗口与重试", () => {
  it("发起请求立即通知，识别期间保持进行中", async () => {
    const h = harness();
    const gate = deferred<unknown>();
    h.queueVision(() => gate.promise);

    const first = h.engine.request(h.page);
    expect(first.status).toBe("pending");
    expect(h.notes).toHaveLength(1);

    await flush();
    expect(h.calls.raster).toBe(1);
    expect(h.calls.vision).toBe(1);
    expect(h.engine.request(h.page).status).toBe("pending");
    expect(h.calls.raster).toBe(1);

    gate.resolve({ blocks: [blockAt(0.1)], truncated: false });
    await flush();
    const done = h.engine.request(h.page);
    expect(done.status).toBe("done");
    expect(h.calls.compose).toBe(1);
  });

  it("首次识别失败后按退避重试，并用两条横带并行识别", async () => {
    const h = harness();
    h.queueVision(() => Promise.reject(new Error("视觉输出被截断")));

    h.engine.request(h.page);
    await flush();
    expect(h.engine.request(h.page).status).toBe("error");

    expect(h.engine.request(h.page).status).toBe("error");
    expect(h.calls.vision).toBe(1);

    h.setClock(4100);
    h.engine.request(h.page);
    await flush();
    expect(h.calls.crops).toBe(2);
    expect(h.calls.vision).toBe(3);
    expect(h.metas.slice(1)).toEqual([
      { band: 1, bands: 2 },
      { band: 2, bands: 2 },
    ]);

    const composedRects = h.composed[0];
    expect(composedRects).toHaveLength(2);
    expect(composedRects[0].y).toBeCloseTo(10);
    expect(composedRects[0].height).toBeCloseTo(20);
    expect(composedRects[1].y).toBeCloseTo(110);
    expect(h.engine.request(h.page).status).toBe("done");
  });
});
