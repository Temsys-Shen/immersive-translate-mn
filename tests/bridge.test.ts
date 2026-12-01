import { describe, expect, it } from "vitest";

import {
  isAddonState,
  isGlossaryState,
  parseAddonState,
  parseGlossaryState,
} from "../src/bridge";

const STATE = {
  settings: {
    enabled: true,
    provider: "bing",
    fontScale: 0.8,
    panelMode: "workspace",
    mode: "fast",
    visionApi: "openai",
    visionBaseUrl: "",
    visionApiKey: "",
    visionModel: "",
    imageMaxEdge: 1600,
    precisionScope: "formula",
    renderEngine: "typst",
    sourceLang: "auto",
    targetLang: "zh",
    selectionModel: true,
    selectionPrecise: false,
    selectionShowTokens: false,
    selectionActive: false,
  },
  status: null,
  immersive: true,
};

describe("AddonState", () => {
  it("接受完整状态", () => {
    expect(isAddonState(STATE)).toBe(true);
    expect(parseAddonState(STATE)).toBe(STATE);
  });

  it("拒绝宿主返回的失败回执", () => {
    const failure = {
      error: { code: "ADDON_CALL_FAILED", message: "callback returned nothing" },
    };
    expect(isAddonState(failure)).toBe(false);
    expect(() => parseAddonState(failure)).toThrow("callback returned nothing");
  });

  it("拒绝缺少 settings 的状态", () => {
    const partial = { status: null, immersive: false };
    expect(isAddonState(partial)).toBe(false);
    expect(() => parseAddonState(partial)).toThrow("无法识别的状态");
  });

  it("拒绝字段不合法的 settings", () => {
    expect(isAddonState({ ...STATE, settings: { ...STATE.settings, provider: "other" } })).toBe(false);
    expect(isAddonState({ ...STATE, settings: { ...STATE.settings, fontScale: "0.8" } })).toBe(false);
    expect(isAddonState({ ...STATE, settings: { ...STATE.settings, precisionScope: "other" } })).toBe(false);
    expect(isAddonState({ ...STATE, settings: { ...STATE.settings, panelMode: "full" } })).toBe(false);
  });

  it("接受可选的术语作用域标识", () => {
    expect(isAddonState({ ...STATE, glossaryScopeKey: "studySet:a" })).toBe(true);
    expect(isAddonState({ ...STATE, glossaryScopeKey: 1 })).toBe(false);
  });
});

const GLOSSARY = {
  available: true,
  scope: "studySet",
  scopeKey: "studySet:a",
  revision: "abc123",
  activeSetId: "custom",
  entries: [
    {
      setId: "custom",
      source: "model",
      target: "模型",
      caseSensitive: false,
      wholeWord: true,
      enabled: true,
    },
  ],
};

describe("GlossaryState", () => {
  it("接受完整术语状态", () => {
    expect(isGlossaryState(GLOSSARY)).toBe(true);
    expect(parseGlossaryState(GLOSSARY)).toBe(GLOSSARY);
  });

  it("拒绝宿主返回的失败回执", () => {
    const failure = {
      error: { code: "REVISION_CONFLICT", message: "术语表已在别处修改" },
    };
    expect(isGlossaryState(failure)).toBe(false);
    expect(() => parseGlossaryState(failure)).toThrow("术语表已在别处修改");
  });

  it("拒绝条目字段不合法的状态", () => {
    const broken = {
      ...GLOSSARY,
      entries: [{ ...GLOSSARY.entries[0], setId: 1 }],
    };
    expect(isGlossaryState(broken)).toBe(false);
  });

  it("拒绝作用域不合法的状态", () => {
    expect(isGlossaryState({ ...GLOSSARY, scope: "global" })).toBe(false);
  });
});
