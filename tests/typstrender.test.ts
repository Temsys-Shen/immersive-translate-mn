import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Job = {
  width: number;
  height: number;
  blocks: Array<{ kind: string; translation: string }>;
  base64Image: string;
};

function setup(options: { queueError?: string; noQueue?: boolean } = {}) {
  const jobs: Job[] = [];
  const queue = {
    submit(job: Job) {
      if (options.queueError) return Promise.reject(new Error(options.queueError));
      jobs.push(job);
      return Promise.resolve("iVBORw0KGgo=");
    },
  };

  const context = vm.createContext({
    Promise,
    Math,
    String,
    Boolean,
    Array,
    Error,
    JSON,
    Date,
    Uint8Array,
    NSData: {
      dataWithStringEncoding: () => ({ length: 8 }),
    },
    UIImage: { imageWithData: () => ({ image: true }) },
    NSString: {},
    NSUserDefaults: { standardUserDefaults: () => ({ setObjectForKey: () => undefined }) },
    Application: { sharedInstance: () => ({ documentPath: "" }) },
  });
  const path = fileURLToPath(new URL("../native/TypstRender.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  const api = (context as {
    MNITTypstRender: {
      create(config: { mainPath: string; queue?: typeof queue }): { compose(...args: unknown[]): Promise<unknown> };
    };
  }).MNITTypstRender;
  return { api, jobs, queue: options.noQueue ? undefined : queue };
}

const blocks = [
  { type: "title", rect: { x: 10, y: 20, width: 100, height: 30 }, translation: "标题", translatable: true },
  { type: "text", rect: { x: 10, y: 60, width: 100, height: 40 }, translation: "正文", translatable: true },
  { type: "text", rect: { x: 10, y: 110, width: 100, height: 40 }, translation: "跳过", translatable: false },
];

const image = { jpegData: () => ({ base64Encoding: () => "AAAA" }) };

describe("TypstRender 渲染通道", () => {
  it("把块数据提交给网页渲染队列并返回截图", async () => {
    const { api, jobs, queue } = setup();
    const render = api.create({ mainPath: "/addon", queue });
    const result = await render.compose(image, blocks, 600, 800, {});
    expect(result).toEqual({ image: true });
    expect(jobs).toHaveLength(1);
    expect(jobs[0].blocks).toHaveLength(2);
    expect(jobs[0].blocks[0].kind).toBe("heading");
    expect(jobs[0].width).toBe(600);
    expect(jobs[0].base64Image).toBe("AAAA");
  });

  it("队列未初始化时拒绝", async () => {
    const { api } = setup({ noQueue: true });
    const render = api.create({ mainPath: "/addon" });
    await expect(render.compose(image, blocks, 600, 800, {})).rejects.toThrow("渲染队列未初始化");
  });

  it("网页渲染失败时返回带原因的错误", async () => {
    const { api, queue } = setup({ queueError: "字体加载失败" });
    const render = api.create({ mainPath: "/addon", queue });
    await expect(render.compose(image, blocks, 600, 800, {})).rejects.toThrow("字体加载失败");
  });

  it("没有可译块时拒绝", async () => {
    const { api, queue } = setup();
    const render = api.create({ mainPath: "/addon", queue });
    await expect(render.compose(image, [{ translatable: false }], 600, 800, {})).rejects.toThrow("没有可渲染的译文块");
  });
});
