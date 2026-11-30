import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Transport = {
  download(url: string, filePath: string, options?: unknown): Promise<{ error?: string; bytes?: number }>;
};

// 桥接的 writeToFileAtomically 不返回值。这里按真机行为构造：写入成功返回 undefined。
function setup(writeReturn: unknown, options: { throwOnWrite?: boolean } = {}) {
  let completion: ((response: unknown, data: unknown, error: null) => void) | undefined;
  const written: string[] = [];
  const payload = {
    length: () => 1024,
    writeToFileAtomically(path: string) {
      if (options.throwOnWrite) throw new Error("write failed");
      written.push(path);
      return writeReturn;
    },
  };
  const context = vm.createContext({
    Promise,
    JSON,
    String,
    Array,
    Object,
    Number,
    Boolean,
    Error,
    isFinite,
    console: { log() {} },
    NSMutableURLRequest: { requestWithURL: () => ({ setHTTPMethod() {}, setTimeoutInterval() {}, setValueForHTTPHeaderField() {}, setHTTPBody() {} }) },
    NSURL: { URLWithString: (value: string) => value },
    NSOperationQueue: { mainQueue: () => ({}) },
    NSURLConnection: {
      sendAsynchronousRequestQueueCompletionHandler(_r: unknown, _q: unknown, handler: typeof completion) {
        completion = handler;
      },
    },
    NSTimer: { scheduledTimerWithTimeInterval: () => ({ invalidate() {} }) },
    NSString: { stringWithContentsOfData: () => "" },
  });
  const path = fileURLToPath(new URL("../native/HttpTransport.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  const transport = (context as unknown as { MNITHttpTransport: Transport }).MNITHttpTransport;
  return {
    transport,
    written,
    complete: (status: number) => completion?.({ statusCode: () => status }, payload, null),
  };
}

describe("binary download write handling", () => {
  it("treats an undefined write return as success", async () => {
    // 真机实测：写盘成功时不返回值，按假值处理会把每次成功下载判成失败。
    const local = setup(undefined);
    const result = local.transport.download("https://example.com/font.ttf", "/tmp/font.ttf");
    local.complete(200);
    await expect(result).resolves.toMatchObject({ status: 200, bytes: 1024 });
    expect(local.written).toEqual(["/tmp/font.ttf"]);
  });

  it("treats an explicit false as failure", async () => {
    const local = setup(false);
    const result = local.transport.download("https://example.com/font.ttf", "/tmp/font.ttf");
    local.complete(200);
    await expect(result).resolves.toMatchObject({ error: "文件写入失败" });
  });

  it("treats a thrown write as failure", async () => {
    const local = setup(undefined, { throwOnWrite: true });
    const result = local.transport.download("https://example.com/font.ttf", "/tmp/font.ttf");
    local.complete(200);
    await expect(result).resolves.toMatchObject({ error: "文件写入失败" });
  });
});
