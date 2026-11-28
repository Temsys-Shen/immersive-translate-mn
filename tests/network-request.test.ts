import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type NativeRequest = {
  setHTTPMethod(method: string): void;
  setTimeoutInterval(seconds: number): void;
  setValueForHTTPHeaderField(value: string, key: string): void;
  setHTTPBody(body: string): void;
};

type Providers = {
  request(url: string, options: { method?: string; timeout?: number }): Promise<{
    error?: string;
    status?: number;
    text?: string;
  }>;
};

function setup() {
  let completion: ((response: unknown, data: string, error: null) => void) | undefined;
  let timeoutHandler: (() => void) | undefined;
  let timerInvalidated = false;
  const requestOptions = { timeoutInterval: 0, method: "" };
  const request = {
    setHTTPMethod(method: string) { requestOptions.method = method; },
    setTimeoutInterval(seconds: number) { requestOptions.timeoutInterval = seconds; },
    setValueForHTTPHeaderField() {},
    setHTTPBody() {},
  };
  const context = vm.createContext({
    Promise,
    JSON,
    String,
    Array,
    Object,
    Number,
    Error,
    isFinite,
    console: { log() {} },
    NSMutableURLRequest: { requestWithURL: () => request },
    NSURL: { URLWithString: (value: string) => value },
    NSOperationQueue: { mainQueue: () => ({}) },
    NSURLConnection: {
      sendAsynchronousRequestQueueCompletionHandler(
        _request: NativeRequest,
        _queue: unknown,
        handler: typeof completion,
      ) { completion = handler; },
    },
    NSTimer: {
      scheduledTimerWithTimeInterval(seconds: number, _repeats: boolean, handler: () => void) {
        expect(seconds).toBe(95);
        timeoutHandler = handler;
        return { invalidate() { timerInvalidated = true; } };
      },
    },
    NSString: { stringWithContentsOfData: (value: string) => value },
  });
  for (const name of ["TextCodec", "HttpTransport", "Languages", "ProviderRegistry", "Providers"]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  const providers = (context as unknown as { MNITProviders: Providers }).MNITProviders;
  return {
    providers,
    requestOptions,
    complete: (status: number, data: string) => completion?.({ statusCode: () => status }, data, null),
    timeout: () => timeoutHandler?.(),
    timerInvalidated: () => timerInvalidated,
  };
}

describe("native network request watchdog", () => {
  it("returns the native response and clears the watchdog", async () => {
    const native = setup();
    const resultPromise = native.providers.request("https://example.com", { method: "POST", timeout: 90 });

    expect(native.requestOptions).toEqual({ method: "POST", timeoutInterval: 90 });
    native.complete(200, "ok");

    await expect(resultPromise).resolves.toEqual({ status: 200, text: "ok" });
    expect(native.timerInvalidated()).toBe(true);
  });

  it("finishes when the native callback never arrives and ignores a late callback", async () => {
    const native = setup();
    const resultPromise = native.providers.request("https://example.com", { timeout: 90 });

    native.timeout();
    await expect(resultPromise).resolves.toMatchObject({ error: "网络请求等待超时（90 秒）" });
    native.complete(200, "late");
    expect(native.timerInvalidated()).toBe(true);
  });
});
