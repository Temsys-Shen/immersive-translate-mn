import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

/**
 * 插件启动阶段的术语读取：翻译服务创建期间会调用术语提供方，
 * 此时服务实例尚未赋值，提供方不能依赖服务实例。
 */
function startAddon(options: {
  study?: Record<string, unknown>;
  window?: unknown;
}) {
  const files = new Map<string, string>();
  const defaults = new Map<string, string>();
  const context = vm.createContext({
    JSON,
    String,
    Array,
    Object,
    RegExp,
    Math,
    Error,
    Number,
    Boolean,
    isFinite,
    Promise,
    Date,
    Application: {
      sharedInstance: () => ({
        documentPath: "/documents",
        studyController: () => options.study ?? null,
      }),
    },
    NSString: {
      stringWithContentsOfFileEncoding: (path: string) => files.get(path) ?? null,
      stringWithContentsOfFile: (path: string) => files.get(path) ?? null,
    },
    NSFileManager: {
      defaultManager: () => ({
        fileExistsAtPath: () => false,
        createDirectoryAtPathWithIntermediateDirectoriesAttributes: () => true,
      }),
    },
    NSData: {
      dataWithStringEncoding: () => ({ writeToFileAtomically: () => true }),
    },
    NSTimer: {
      scheduledTimerWithTimeInterval: () => ({ invalidate() {} }),
    },
    // 选区浮层在场景连接时注册 SelectionChanged 观察者。
    NSNotificationCenter: {
      defaultCenter: () => ({
        addObserverSelectorName: () => undefined,
        removeObserverName: () => undefined,
      }),
    },
    NSUserDefaults: {
      standardUserDefaults: () => ({
        stringForKey: (key: string) => defaults.get(key) ?? null,
        setObjectForKey: (payload: string, key: string) => {
          defaults.set(key, payload);
        },
      }),
    },
    MNITProviders: {
      translate: (texts: string[]) => Promise.resolve(texts.map((text) => `译:${text}`)),
    },
    JSB: {
      require: (name: string) => {
        const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
        vm.runInContext(readFileSync(path, "utf8"), context);
      },
      defineClass: (_name: string, members: Record<string, unknown>) => members,
    },
  });
  const source = readFileSync(
    fileURLToPath(new URL("../native/main.js", import.meta.url)),
    "utf8",
  );
  vm.runInContext(source, context);
  const scope = context as unknown as {
    JSB: { newAddon: (path: string) => Record<string, () => void> };
    MNITAddon: { entry: (path: string) => Record<string, () => void> };
  };
  return { context, defaults, members: scope.MNITAddon.entry("/addon") };
}

describe("插件启动", () => {
  it("连接场景时创建翻译服务不报错", () => {
    const study = {
      topicid: "study-1",
      readerController: { currentDocumentController: { docMd5: "doc-1" } },
    };
    const { members, context } = startAddon({ study });
    const instance = { window: null };
    (context as unknown as { self: unknown }).self = instance;
    expect(() => members.sceneWillConnect.call(instance)).not.toThrow();
  });

  it("宿主没有学习集时连接场景不报错", () => {
    const { members, context } = startAddon({ study: null });
    const instance = { window: null };
    (context as unknown as { self: unknown }).self = instance;
    expect(() => members.sceneWillConnect.call(instance)).not.toThrow();
  });

  it("宿主接口抛错时连接场景不报错", () => {
    const study = {
      get topicid(): string {
        throw new Error("窗口尚未就绪");
      },
    };
    const { members, context } = startAddon({ study });
    const instance = { window: null };
    (context as unknown as { self: unknown }).self = instance;
    expect(() => members.sceneWillConnect.call(instance)).not.toThrow();
  });
});
