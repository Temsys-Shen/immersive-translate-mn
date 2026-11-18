import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeEach, describe, expect, it } from "vitest";

type Entry = {
  setId?: string;
  source: string;
  target: string;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  enabled?: boolean;
};

type Payload = {
  version?: number;
  activeSetId: string;
  entries: Entry[];
};

type OfficialSet = {
  id: string;
  label: string;
  entries: [string, string][];
};

type Store = {
  read(scopeKey: string, legacyPath?: string): Payload | null;
  write(scopeKey: string, payload: Payload): boolean;
  revision(payload: Payload): string;
  keyOf(scopeKey: string): string;
};

type Model = {
  officialSets(): OfficialSet[];
  mergeSet(setId: string, entries: Entry[]): Entry[];
  activeEntries(activeSetId: string, entries: Entry[]): Entry[];
  validate(payload: Payload): Array<{ code: string; message: string }>;
};

type State = {
  read(
    resolver: () => { scope: string; key: string },
    legacyPath?: string,
  ): {
    available: boolean;
    scope: string;
    scopeKey: string;
    revision: string;
    activeSetId: string;
    entries: Entry[];
  };
  save(
    resolver: () => { scope: string; key: string },
    payload: {
      revision: string;
      activeSetId: string;
      entries: Entry[];
    },
    legacyPath?: string,
  ): { activeSetId?: string; entries?: Entry[]; error?: { code: string } };
  activeEntries(
    resolver: () => { scope: string; key: string },
    legacyPath?: string,
  ): Entry[];
};

let store: Store;
let model: Model;
let state: State;
let values: Map<string, string>;
let files: Map<string, string>;

beforeEach(() => {
  values = new Map();
  files = new Map();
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
    NSUserDefaults: {
      standardUserDefaults: () => ({
        stringForKey: (key: string) => values.get(key) ?? null,
        setObjectForKey: (payload: string, key: string) => {
          values.set(key, payload);
        },
      }),
    },
    NSString: {
      stringWithContentsOfFileEncoding: (path: string) => files.get(path) ?? null,
      stringWithContentsOfFile: (path: string) => files.get(path) ?? null,
    },
  });
  for (const name of [
    "OfficialGlossary",
    "MathText",
    "Glossary",
    "GlossaryStore",
    "GlossaryModel",
    "GlossaryState",
  ]) {
    const path = fileURLToPath(new URL(`../native/${name}.js`, import.meta.url));
    vm.runInContext(readFileSync(path, "utf8"), context);
  }
  const scope = context as unknown as {
    MNITGlossaryStore: Store;
    MNITGlossaryModel: Model;
    MNITGlossaryState: State;
  };
  store = scope.MNITGlossaryStore;
  model = scope.MNITGlossaryModel;
  state = scope.MNITGlossaryState;
});

describe("GlossaryStore 作用域与迁移", () => {
  it("不同学习集的术语互不影响", () => {
    store.write("studySet:a", {
      activeSetId: "tech",
      entries: [{ setId: "tech", source: "GPT", target: "生成式预训练模型" }],
    });
    store.write("studySet:b", {
      activeSetId: "medical",
      entries: [{ setId: "medical", source: "GPT", target: "医疗术语" }],
    });

    expect(store.read("studySet:a")?.entries[0]?.target).toBe("生成式预训练模型");
    expect(store.read("studySet:b")?.entries[0]?.target).toBe("医疗术语");
  });

  it("同一学习集在不同文档之间共享术语", () => {
    store.write("studySet:a", {
      activeSetId: "tech",
      entries: [{ setId: "tech", source: "GPT", target: "生成式预训练模型" }],
    });

    const resolver = () => ({ scope: "studySet", key: "studySet:a" });
    const first = state.read(resolver);
    const second = state.read(resolver);

    expect(first.scopeKey).toBe(second.scopeKey);
    expect(first.revision).toBe(second.revision);
    expect(first.entries).toEqual(second.entries);
  });

  it("修订号随当前术语集与覆盖内容变化，与条目顺序无关", () => {
    const left = store.revision({
      activeSetId: "tech",
      entries: [
        { setId: "tech", source: "a", target: "1" },
        { setId: "tech", source: "b", target: "2" },
      ],
    });
    const right = store.revision({
      activeSetId: "tech",
      entries: [
        { setId: "tech", source: "b", target: "2" },
        { setId: "tech", source: "a", target: "1" },
      ],
    });
    const changed = store.revision({
      activeSetId: "medical",
      entries: [{ setId: "tech", source: "a", target: "1" }],
    });

    expect(left).toBe(right);
    expect(changed).not.toBe(left);
  });

  it("旧版用户词条迁移到自定义术语集", () => {
    values.set("top.museday.imtrans.glossary.v1.studySet:a", JSON.stringify({
      version: 1,
      entries: [{ source: "Cordis", target: "科迪斯" }],
    }));

    const migrated = store.read("studySet:a");

    expect(migrated?.activeSetId).toBe("custom");
    expect(migrated?.entries).toEqual([
      {
        setId: "custom",
        source: "Cordis",
        target: "科迪斯",
        caseSensitive: false,
        wholeWord: true,
        enabled: true,
      },
    ]);
    expect(values.has("top.museday.imtrans.glossary.v2.studySet:a")).toBe(true);
  });

  it("旧文档术语文件迁移后保留原文件", () => {
    const path = "/documents/glossary.json";
    files.set(path, JSON.stringify({
      version: 1,
      entries: [{ source: "Cordis", target: "科迪斯" }],
    }));

    const migrated = store.read("studySet:a", path);

    expect(migrated?.entries[0]?.source).toBe("Cordis");
    expect(files.has(path)).toBe(true);
  });
});

describe("GlossaryModel 官方术语集", () => {
  it("加载官方术语集并包含多个学科", () => {
    const sets = model.officialSets();
    const labels = sets.map((set) => set.label);

    expect(sets.length).toBeGreaterThan(30);
    expect(labels).toContain("医疗");
    expect(labels).toContain("法律");
    expect(labels).toContain("编程");
    expect(labels).toContain("生物学");
  });

  it("同一源词可以在不同术语集中使用不同译文", () => {
    const errors = model.validate({
      activeSetId: "medical",
      entries: [
        { setId: "medical", source: "model", target: "模型" },
        { setId: "programming", source: "model", target: "模型" },
      ],
    });

    expect(errors).toEqual([]);
  });

  it("官方条目可以被用户覆盖，也可以追加自定义条目", () => {
    const medical = model.officialSets().find((set) => set.id === "medical");
    const pair = medical?.entries[0];
    expect(pair).toBeTruthy();
    const [source, target] = pair as [string, string];

    const merged = model.mergeSet("medical", [
      { setId: "medical", source, target: target + "（用户）" },
      { setId: "medical", source: "Cordis", target: "科迪斯" },
    ]);

    expect(merged.find((entry) => entry.source === source)?.target).toBe(target + "（用户）");
    expect(merged.find((entry) => entry.source === "Cordis")?.target).toBe("科迪斯");
  });

  it("生效条目只来自当前术语集并过滤禁用条目", () => {
    const tech = model.officialSets().find((set) => set.id === "tech");
    const [source] = (tech?.entries[0] ?? ["", ""]) as [string, string];
    const entries = model.activeEntries("tech", [
      { setId: "tech", source, target: "停用", enabled: false },
      { setId: "medical", source: "Cordis", target: "科迪斯" },
    ]);

    expect(entries.some((entry) => entry.source === source)).toBe(false);
    expect(entries.some((entry) => entry.source === "Cordis")).toBe(false);
    expect(entries.every((entry) => entry.setId === "tech")).toBe(true);
    expect(entries.length).toBeGreaterThan(0);
  });

  it("同术语集内重复源词会被拒绝", () => {
    const errors = model.validate({
      activeSetId: "custom",
      entries: [
        { setId: "custom", source: "model", target: "模型" },
        { setId: "custom", source: "MODEL", target: "模式" },
      ],
    });

    expect(errors.map((error) => error.code)).toContain("DUPLICATE");
  });

  it("自定义条目的启用状态要求译文", () => {
    const errors = model.validate({
      activeSetId: "custom",
      entries: [{ setId: "custom", source: "model", target: "", enabled: true }],
    });

    expect(errors.map((error) => error.code)).toContain("EMPTY_TARGET");
  });
});

describe("GlossaryState 保存", () => {
  const resolver = () => ({ scope: "studySet", key: "studySet:a" });

  it("保存当前术语集与用户条目", () => {
    const current = state.read(resolver);
    const result = state.save(resolver, {
      revision: current.revision,
      activeSetId: "legal",
      entries: [
        { setId: "legal", source: "court", target: "法院", enabled: true },
      ],
    });

    expect(result.activeSetId).toBe("legal");
    expect(result.entries?.[0]?.target).toBe("法院");
    expect(state.activeEntries(resolver).some((entry) => entry.source === "court")).toBe(true);
  });

  it("修订号不一致时拒绝保存", () => {
    const result = state.save(resolver, {
      revision: "过期修订号",
      activeSetId: "",
      entries: [],
    });

    expect(result.error?.code).toBe("REVISION_CONFLICT");
  });

  it("没有作用域时拒绝保存", () => {
    const empty = () => ({ scope: "none", key: "" });
    const result = state.save(empty, {
      revision: "",
      activeSetId: "",
      entries: [],
    });

    expect(result.error?.code).toBe("NO_SCOPE");
  });
});
