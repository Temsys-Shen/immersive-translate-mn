export type Provider = "auto" | "bing" | "google";
export type PanelMode = "workspace" | "mini";
export type CacheScope = "page" | "document";
export type TranslateMode = "fast" | "precise";
export type VisionApi = "openai" | "openai-responses" | "anthropic" | "gemini" | "system-one";
export type PrecisionLevel = "standard" | "corrected" | "accurate";

export interface Settings {
  enabled: boolean;
  provider: Provider;
  minScale: number;
  panelMode: PanelMode;
  mode: TranslateMode;
  visionApi: VisionApi;
  visionBaseUrl: string;
  visionApiKey: string;
  visionModel: string;
  imageMaxEdge: number;
  precisionLevel: PrecisionLevel;
  sourceLang: string;
  targetLang: string;
}

export interface VisionTestResult {
  ok: boolean;
  latencyMs?: number;
  blockCount?: number;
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
  setEnabled(enabled: boolean): Promise<AddonState>;
  setPanelMode(mode: PanelMode): Promise<AddonState>;
  updateSettings(patch: Partial<Settings>): Promise<AddonState>;
  clearCache(scope?: CacheScope): Promise<AddonState>;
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

const PROVIDERS: Provider[] = ["auto", "bing", "google"];
const MODES: TranslateMode[] = ["fast", "precise"];
const VISION_APIS: VisionApi[] = ["openai", "openai-responses", "anthropic", "gemini", "system-one"];
const PRECISION_LEVELS: PrecisionLevel[] = ["standard", "corrected", "accurate"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function isSettings(value: unknown): value is Settings {
  if (!isRecord(value)) return false;
  return (
    typeof value.enabled === "boolean" &&
    PROVIDERS.includes(value.provider as Provider) &&
    typeof value.minScale === "number" &&
    Number.isFinite(value.minScale) &&
    (value.panelMode === "workspace" || value.panelMode === "mini") &&
    MODES.includes(value.mode as TranslateMode) &&
    VISION_APIS.includes(value.visionApi as VisionApi) &&
    typeof value.visionBaseUrl === "string" &&
    typeof value.visionApiKey === "string" &&
    typeof value.visionModel === "string" &&
    typeof value.imageMaxEdge === "number" &&
    Number.isFinite(value.imageMaxEdge) &&
    PRECISION_LEVELS.includes(value.precisionLevel as PrecisionLevel) &&
    typeof value.sourceLang === "string" &&
    typeof value.targetLang === "string"
  );
}

export function isAddonState(value: unknown): value is AddonState {
  if (!isRecord(value)) return false;
  if (!isSettings(value.settings)) return false;
  if (value.status !== null && !isRecord(value.status)) return false;
  if (value["document"] !== undefined && value["document"] !== null) {
    if (!isRecord(value["document"])) return false;
    if (typeof value["document"]["docMd5"] !== "string" || typeof value["document"]["pageNo"] !== "number") return false;
  }
  if (value.glossaryScopeKey !== undefined && typeof value.glossaryScopeKey !== "string") {
    return false;
  }
  if (value.visionModels !== undefined) {
    const models = value.visionModels;
    if (!isRecord(models) || !Array.isArray(models.models)) return false;
    if (!["idle", "pending", "done"].includes(models.status as string)) return false;
  }
  return typeof value.immersive === "boolean";
}

function isGlossaryScope(value: unknown): value is GlossaryScope {
  return value === "studySet" || value === "document" || value === "none";
}

function isGlossaryEntry(value: unknown): value is GlossaryEntryConfig {
  if (!isRecord(value)) return false;
  return (
    typeof value.setId === "string" &&
    typeof value.source === "string" &&
    typeof value.target === "string" &&
    typeof value.caseSensitive === "boolean" &&
    typeof value.wholeWord === "boolean" &&
    typeof value.enabled === "boolean"
  );
}

export function isGlossaryState(value: unknown): value is GlossaryState {
  if (!isRecord(value)) return false;
  if (typeof value.available !== "boolean") return false;
  if (!isGlossaryScope(value.scope)) return false;
  if (typeof value.scopeKey !== "string") return false;
  if (typeof value.revision !== "string") return false;
  if (typeof value.activeSetId !== "string") return false;
  if (!Array.isArray(value.entries)) return false;
  return value.entries.every(isGlossaryEntry);
}

function reasonOf(value: unknown): string {
  if (isRecord(value)) {
    const error = value.error;
    if (isRecord(error) && typeof error.message === "string") return error.message;
    if (typeof error === "string") return error;
    if (typeof value.message === "string") return value.message;
  }
  return "插件返回了无法识别的状态";
}

export function parseAddonState(value: unknown): AddonState {
  if (!isAddonState(value)) throw new Error(reasonOf(value));
  return value;
}

export function parseGlossaryState(value: unknown): GlossaryState {
  if (!isGlossaryState(value)) throw new Error(reasonOf(value));
  return value;
}

export function parseVisionTest(value: unknown): VisionTestResult {
  if (!isRecord(value)) throw new Error(reasonOf(value));
  const ok = value.ok === true;
  const result: VisionTestResult = { ok };
  if (typeof value.latencyMs === "number") result.latencyMs = value.latencyMs;
  if (typeof value.blockCount === "number") result.blockCount = value.blockCount;
  if (typeof value.error === "string") result.error = value.error;
  return result;
}

export function createBridge(): Bridge {
  const request = (name: string, payload?: unknown) =>
    mn.call<unknown>(name, payload).then(parseAddonState);
  const glossary = (name: string, payload?: unknown) =>
    mn.call<unknown>(name, payload).then(parseGlossaryState);

  return {
    getState() {
      return request("getState");
    },
    loadPageBlocks(docMd5, pageNo) {
      return mn.api<{ pages?: Array<{ page?: number; blocks?: Array<{ index?: number; text?: string; label?: string; rect?: { x?: number; y?: number; width?: number; height?: number } }> }> }>(
        `/documents/${encodeURIComponent(docMd5)}/pages?start=${pageNo}&end=${pageNo}&blocks=1`,
      ).then((response) => {
        if (response.error) throw new Error(response.error.message || "无法读取页面识别块");
        const page = response.pages?.find((item) => item.page === pageNo);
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
        return { docMd5, pageNo, status: "ready", blocks };
      });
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
