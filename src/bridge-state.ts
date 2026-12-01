// 宿主返回值的形状校验：只判断结构，不做业务转换。
import type {
  AddonState,
  GlossaryEntryConfig,
  GlossaryScope,
  GlossaryState,
  PrecisionScope,
  Provider,
  Settings,
  TranslateMode,
  VisionApi,
  VisionTestResult,
} from "./bridge";

const PROVIDERS: Provider[] = ["device", "bing", "google"];
const MODES: TranslateMode[] = ["fast", "precise"];
const VISION_APIS: VisionApi[] = ["openai", "openai-responses", "anthropic", "gemini", "system-one"];
const PRECISION_SCOPES: PrecisionScope[] = ["formula", "all"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function isSettings(value: unknown): value is Settings {
  if (!isRecord(value)) return false;
  return (
    typeof value.enabled === "boolean" &&
    PROVIDERS.includes(value.provider as Provider) &&
    typeof value.fontScale === "number" &&
    Number.isFinite(value.fontScale) &&
    (value.panelMode === "workspace" || value.panelMode === "mini") &&
    MODES.includes(value.mode as TranslateMode) &&
    VISION_APIS.includes(value.visionApi as VisionApi) &&
    typeof value.visionBaseUrl === "string" &&
    typeof value.visionApiKey === "string" &&
    typeof value.visionModel === "string" &&
    typeof value.imageMaxEdge === "number" &&
    Number.isFinite(value.imageMaxEdge) &&
    PRECISION_SCOPES.includes(value.precisionScope as PrecisionScope) &&
    typeof value.sourceLang === "string" &&
    typeof value.targetLang === "string" &&
    typeof value.selectionModel === "boolean" &&
    typeof value.selectionPrecise === "boolean" &&
    typeof value.selectionShowTokens === "boolean" &&
    typeof value.selectionActive === "boolean"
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
  if (value.deviceSupport !== undefined) {
    const support = value.deviceSupport;
    if (!isRecord(support) || typeof support.supported !== "boolean") return false;
    if (!["idle", "done"].includes(support.status as string)) return false;
  }
  if (value.languages !== undefined) {
    if (!Array.isArray(value.languages)) return false;
    const valid = value.languages.every((item) =>
      isRecord(item) && typeof item.code === "string" && typeof item.label === "string");
    if (!valid) return false;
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