import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type TimerHandle = { invalidate(): void };

type FakeWebView = {
  parent: unknown;
  attempts: number;
  removed: boolean;
  loading: boolean;
  ready: string;
  takeSnapshotWithWidth(width: number, callback: (image: unknown) => void): void;
  removeFromSuperview(): void;
};

type Harness = {
  composer: {
    buildHtml(base: string, width: number, height: number, blocks: unknown[]): string;
    fontFor(text: string, width: number, height: number): number;
    snapshotHtml(html: string, width: number, height: number, env: unknown): Promise<unknown>;
    compose(baseImage: unknown, blocks: unknown[], width: number, height: number, env: unknown, cachedUrl?: string): Promise<unknown>;
  };
  repeating: Array<() => void>;
  oneShot: Array<() => void>;
  webviews: FakeWebView[];
  studyView: { added: unknown[] };
};

type SetupOptions = { snapshotAlwaysEmpty?: boolean };

function setup(options: SetupOptions = {}): Harness {
  const repeating: Array<() => void> = [];
  const oneShot: Array<() => void> = [];
  const webviews: FakeWebView[] = [];
  const studyView = {
    added: [] as unknown[],
    addSubview: (child: unknown) => studyView.added.push(child),
  };

  function FakeUIWebView(this: FakeWebView) {
    this.parent = null;
    this.attempts = 0;
    this.removed = false;
    this.loading = false;
    this.ready = "true";
    webviews.push(this);
  }
  FakeUIWebView.prototype.addSubview = function (child: unknown) {
    this.parent = child;
  };
  FakeUIWebView.prototype.loadHTMLStringBaseURL = function () {};
  FakeUIWebView.prototype.stringByEvaluatingJavaScriptFromString = function () {
    return this.ready;
  };
  FakeUIWebView.prototype.evaluateJavaScript = function (
    _script: string,
    callback: (raw: string) => void,
  ) {
    callback(this.ready);
  };
  FakeUIWebView.prototype.takeSnapshotWithWidth = function (
    _width: number,
    callback: (image: unknown) => void,
  ) {
    this.attempts += 1;
    const empty = options.snapshotAlwaysEmpty === true;
    callback(!empty && this.attempts >= 3 ? { snapshot: true } : null);
  };
  FakeUIWebView.prototype.removeFromSuperview = function () {
    this.removed = true;
  };

  const context = vm.createContext({
    Promise,
    Math,
    String,
    Boolean,
    Array,
    Error,
    UIWebView: FakeUIWebView,
    UIColor: { whiteColor: () => ({}) },
    NSURL: { URLWithString: () => ({}) },
    UIApplication: { sharedApplication: () => ({ keyWindow: null }) },
    NSTimer: {
      scheduledTimerWithTimeInterval: (_interval: number, repeat: boolean, callback: (timer: TimerHandle) => void) => {
        const timer: TimerHandle = { invalidate: () => undefined };
        if (repeat) repeating.push(() => callback(timer));
        else oneShot.push(() => callback(timer));
        return timer;
      },
    },
    Application: {
      sharedInstance: () => ({
        studyController: () => ({ view: studyView }),
      }),
    },
  });
  const path = fileURLToPath(new URL("../native/PageComposer.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  const composer = (context as { MNITPageComposer: Harness["composer"] }).MNITPageComposer;
  return { composer, repeating, oneShot, webviews, studyView };
}

async function drive(harness: Harness, cycles: number) {
  for (let index = 0; index < cycles; index += 1) {
    for (const tick of harness.repeating) tick();
    while (harness.oneShot.length > 0) {
      const tick = harness.oneShot.shift();
      if (tick) tick();
    }
  }
}

describe("PageComposer 版面合成", () => {
  it("转义译文并跳过不可译块", () => {
    const { composer } = setup();
    const html = composer.buildHtml("data:image/jpeg;base64,AA", 100, 200, [
      { rect: { x: 1, y: 2, width: 30, height: 20 }, translation: "<你好&>", translatable: true },
      { rect: { x: 3, y: 4, width: 30, height: 20 }, translation: "跳过", translatable: false },
    ]);

    expect(html).toContain("&lt;你好&amp;&gt;");
    expect(html).not.toContain("跳过");
  });

  it("根据矩形高度挑字号，不会小于 8", () => {
    const { composer } = setup();
    expect(composer.fontFor("短", 120, 20)).toBeGreaterThanOrEqual(8);
    expect(composer.fontFor("很长的一段文字".repeat(20), 40, 12)).toBe(8);
  });

  it("等待图片就绪并在截图返回 nil 时重试，父视图优先用控制器视图", async () => {
    const harness = setup();
    const { composer, webviews, studyView } = harness;
    const stale = { window: null };
    const result = composer.snapshotHtml("<html></html>", 100, 200, {
      parentView: stale,
      getWindow: () => ({}),
    });

    await drive(harness, 12);
    await expect(result).resolves.toEqual({ snapshot: true });
    expect(webviews).toHaveLength(1);
    expect(studyView.added).toEqual([webviews[0]]);
    expect(webviews[0].attempts).toBe(3);
    expect(webviews[0].removed).toBe(true);
  });

  it("已有编码好的底图地址时跳过重复编码", async () => {
    const harness = setup();
    const result = harness.composer.compose(
      { jpegData: () => { throw new Error("不应再次编码"); } },
      [],
      100,
      200,
      { parentView: { window: null }, getWindow: () => ({}) },
      "data:image/jpeg;base64,AA",
    );
    await drive(harness, 12);
    await expect(result).resolves.toEqual({ snapshot: true });
  });

  it("底图无法编码时抛出实际错误文本", async () => {
    const { composer } = setup();
    const result = composer.compose(
      { jpegData: () => { throw new Error("编码器不可用"); } },
      [],
      100,
      200,
      { parentView: { window: null }, getWindow: () => ({}) },
    );

    await expect(result).rejects.toThrow("版面合成失败：底图编码失败（编码器不可用）");
  });

  it("截图始终为空时抛出实际错误文本", async () => {
    const harness = setup({ snapshotAlwaysEmpty: true });
    const result = harness.composer.snapshotHtml("<html></html>", 100, 200, {
      parentView: { window: null },
      getWindow: () => ({}),
    });

    await drive(harness, 12);
    await expect(result).rejects.toThrow("页面截图失败：takeSnapshot 返回空（100×200）");
  });
});
