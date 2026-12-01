// 面板与原生侧的契约：设置、状态与解析入口。
export type Provider = "device" | "bing" | "google";
export type PanelMode = "workspace" | "mini";
export type CacheScope = "page" | "document";
export type TranslateMode = "fast" | "precise";
export type VisionApi = "openai" | "openai-responses" | "anthropic" | "gemini" | "system-one";
// 精准模式的精度档：仅公式把纯文本交给系统翻译，全部交给视觉模型。
export type PrecisionScope = "formula" | "all";

export interface Settings {
  enabled: boolean;
  provider: Provider;
  fontScale: number;
  panelMode: PanelMode;
  mode: TranslateMode;
  visionApi: VisionApi;
  visionBaseUrl: string;
  visionApiKey: string;
  visionModel: string;
  imageMaxEdge: number;
  precisionScope: PrecisionScope;
  reasoningPolicy?: "auto" | "off" | "low";
  sourceLang: string;
  targetLang: string;
  // 选区翻译的选项：使用模型、精准渲染、显示累计用量。
  selectionModel: boolean;
  selectionPrecise: boolean;
  selectionShowTokens: boolean;
  // 常显浮动按钮的选区翻译开关。
  selectionActive: boolean;
}

export interface LanguageOption {
  code: string;
  label: string;
}

export interface VisionTestResult {
  ok: boolean;
  latencyMs?: number;
  blockCount?: number;
  reasoningSupport?: "effective" | "unsupported" | "unknown";
  reasoningTokens?: number | null;
  error?: string;
}

export interface Status {
  enabled: boolean;
  page: number;
  totalBlocks: number;
  translatedBlocks: number;
  clippedBlocks: number;
  pending: number;
  provider: Provider;
  lastError: string;
  // 设备翻译超时以 DEVICE_TIMEOUT 上报，面板据此改为给出重试入口。
  lastErrorCode?: string;
  cachePages: number;
}

export interface AddonState {
  settings: Settings;
  status: Status | null;
  immersive: boolean;
  document?: { docMd5: string; pageNo: number } | null;
  glossaryScopeKey?: string;
  visionTest?: VisionTestState;
  visionModels?: VisionModelsState;
  deviceSupport?: DeviceSupportState;
  languages?: LanguageOption[];
}

export interface DeviceSupportState {
  status: "idle" | "done";
  supported: boolean;
  reportedAt?: number;
}

export interface VisionModelsState {
  status: "idle" | "pending" | "done";
  models: string[];
  error?: string;
}

export interface VisionModelQuery {
  visionApi: VisionApi;
  visionBaseUrl: string;
  visionApiKey: string;
}

export interface VisionTestState {
  status: "idle" | "pending" | "done";
  ok: boolean;
  latencyMs?: number;
  blockCount?: number;
  reasoningSupport?: "effective" | "unsupported" | "unknown";
  reasoningTokens?: number | null;
  error?: string;
}

export type GlossaryScope = "studySet" | "document" | "none";

export interface GlossaryEntryConfig {
  setId: string;
  source: string;
  target: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  enabled: boolean;
}

export interface GlossaryState {
  available: boolean;
  scope: GlossaryScope;
  scopeKey: string;
  revision: string;
  activeSetId: string;
  entries: GlossaryEntryConfig[];
}

export interface GlossarySaveInput {
  scope: GlossaryScope;
  revision: string;
  activeSetId: string;
  entries: GlossaryEntryConfig[];
}

export interface Bridge {
  getState(): Promise<AddonState>;
  loadPageBlocks(docMd5: string, pageNo: number): Promise<PageBlocksInput>;
  loadPageBlockRange(docMd5: string, start: number, end: number): Promise<PageBlocksInput[]>;
  setEnabled(enabled: boolean): Promise<AddonState>;
  setPanelMode(mode: PanelMode): Promise<AddonState>;
  updateSettings(patch: Partial<Settings>): Promise<AddonState>;
  clearCache(scope?: CacheScope): Promise<AddonState>;
  retryPrecise(): Promise<AddonState>;
  testVision(): Promise<AddonState>;
  listVisionModels(query: VisionModelQuery): Promise<AddonState>;
  getGlossary(): Promise<GlossaryState>;
  saveGlossary(input: GlossarySaveInput): Promise<GlossaryState>;
  setPageBlocks(input: PageBlocksInput): Promise<void>;
}

export interface PageBlocksInput {
  docMd5: string;
  pageNo: number;
  status: "ready" | "unavailable";
  blocks: Array<{
    index: number;
    text: string;
    label: string;
    rect: { x: number; y: number; width: number; height: number };
  }>;
}

import {
  isAddonState,
  isGlossaryState,
  parseAddonState,
  parseGlossaryState,
  parseVisionTest,
} from "./bridge-state";

export {
  isAddonState,
  isGlossaryState,
  parseAddonState,
  parseGlossaryState,
  parseVisionTest,
};

export function createBridge(): Bridge {
  const request = (name: string, payload?: unknown) =>
    mn.call<unknown>(name, payload).then(parseAddonState);
  const glossary = (name: string, payload?: unknown) =>
    mn.call<unknown>(name, payload).then(parseGlossaryState);

  // 一次读一段页码的版面块：当前页与相邻页一起取回，供预取使用。
  const loadPageBlockRange = (docMd5: string, start: number, end: number): Promise<PageBlocksInput[]> => {
    const from = Math.max(1, Math.min(start, end));
    const to = Math.max(start, end);
    return mn.api<{ pages?: Array<{ page?: number; blocks?: Array<{ index?: number; text?: string; label?: string; rect?: { x?: number; y?: number; width?: number; height?: number } }> }> }>(
      `/documents/${encodeURIComponent(docMd5)}/pages?start=${from}&end=${to}&blocks=1`,
    ).then((response) => {
      if (response.error) throw new Error(response.error.message || "无法读取页面识别块");
      const pages = response.pages || [];
      const result: PageBlocksInput[] = [];
      for (let pageNo = from; pageNo <= to; pageNo += 1) {
        const page = pages.find((item) => item.page === pageNo);
        const blocks = (page?.blocks || []).flatMap((block, order) => {
          const rect = block.rect;
          if (!rect || ![rect.x, rect.y, rect.width, rect.height].every((value) => typeof value === "number" && Number.isFinite(value))) return [];
          return [{
            index: typeof block.index === "number" ? block.index : order,
            text: typeof block.text === "string" ? block.text : "",
            label: typeof block.label === "string" ? block.label : "",
            rect: { x: rect.x!, y: rect.y!, width: rect.width!, height: rect.height! },
          }];
        });
        result.push({ docMd5, pageNo, status: page ? "ready" : "unavailable", blocks });
      }
      return result;
    });
  };

  return {
    getState() {
      return request("getState");
    },
    loadPageBlocks(docMd5, pageNo) {
      return loadPageBlockRange(docMd5, pageNo, pageNo).then((list) => list[0] ?? {
        docMd5,
        pageNo,
        status: "unavailable" as const,
        blocks: [],
      });
    },
    loadPageBlockRange(docMd5, start, end) {
      return loadPageBlockRange(docMd5, start, end);
    },
    setEnabled(enabled) {
      return request("setEnabled", { enabled });
    },
    setPanelMode(mode) {
      return request("setPanelMode", { mode });
    },
    updateSettings(patch) {
      return request("updateSettings", patch);
    },
    clearCache(scope) {
      return request("clearCache", scope ? { scope } : {});
    },
    retryPrecise() { return request("retryPrecise"); },
    testVision() {
      return request("testVision");
    },
    listVisionModels(query) {
      return request("listVisionModels", query);
    },
    getGlossary() {
      return glossary("getGlossary");
    },
    saveGlossary(input) {
      return glossary("saveGlossary", input);
    },
    setPageBlocks(input) {
      return mn.call<void>("setPageBlocks", input);
    },
  };
}