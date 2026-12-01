import { useEffect, useState } from "react";

import type {
  AddonState,
  LanguageOption,
  PrecisionScope,
  Provider,
  Settings,
  TranslateMode,
  VisionApi,
  VisionModelQuery,
} from "./bridge";
import { ClearButton } from "./ClearButton";
import type { FontSnapshot } from "./font-runner";
import {
  Band,
  IconArrowRight,
  IconCollapse,
  InlineSwitch,
  ScopeSwitch,
  Segmented,
  Select,
  TextField,
} from "./controls";

// 宿主未返回语言清单时的兜底，与 native/Languages.js 的默认项一致。
const DEFAULT_LANGUAGES: LanguageOption[] = [
  { code: "en", label: "英语" },
  { code: "zh-Hans", label: "简体中文" },
  { code: "zh-Hant", label: "繁体中文" },
  { code: "ja", label: "日语" },
  { code: "ko", label: "韩语" },
];

const PROVIDERS: { value: Provider; label: string }[] = [
  { value: "device", label: "Apple 内置" },
  { value: "bing", label: "Bing" },
  { value: "google", label: "Google" },
];

const MODES: { value: TranslateMode; label: string }[] = [
  { value: "fast", label: "快速" },
  { value: "precise", label: "精准" },
];

const PRECISION_SCOPES: { value: PrecisionScope; label: string }[] = [
  { value: "formula", label: "仅公式" },
  { value: "all", label: "全部" },
];

const VISION_APIS: { value: VisionApi; label: string }[] = [
  { value: "openai", label: "OpenAI" },
  { value: "openai-responses", label: "OpenAI Responses" },
  { value: "anthropic", label: "Anthropic" },
  { value: "gemini", label: "Gemini" },
  { value: "system-one", label: "System One" },
];

const BASE_HINTS: Record<VisionApi, string> = {
  openai: "https://.../v1",
  "openai-responses": "https://.../v1",
  anthropic: "https://.../v1",
  gemini: "https://.../v1beta",
  "system-one": "https://...",
};

const REASONING: { value: "auto" | "off" | "low"; label: string }[] = [
  { value: "auto", label: "自动" }, { value: "off", label: "关闭" }, { value: "low", label: "低" },
];

// 顶部范围控件：三段互斥，同时表达范围与开关。
export type Scope = "off" | "global" | "selection";
const SCOPES: { value: Scope; label: string }[] = [
  { value: "off", label: "关闭" },
  { value: "global", label: "全文" },
  { value: "selection", label: "选区" },
];

const SELECTION_MODES: { value: "model" | "machine"; label: string }[] = [
  { value: "model", label: "使用模型" },
  { value: "machine", label: "不用模型" },
];

const SELECTION_RENDERS: { value: "precise" | "fast"; label: string }[] = [
  { value: "precise", label: "精准渲染" },
  { value: "fast", label: "快速渲染" },
];

interface WorkspaceProps {
  state: AddonState;
  busy: boolean;
  error: string;
  rootRef: (element: HTMLElement | null) => void;
  onScope: (scope: Scope) => void;
  onClear: (scope: "page" | "document") => void;
  onUpdate: (patch: Partial<Settings>) => void;
  onCollapse: () => void;
  onOpenGlossary: () => void;
  onTestVision: () => void;
  onRetry: () => void;
  onFetchModels: (query: VisionModelQuery) => void;
  fonts?: FontSnapshot;
  onRetryFont: () => void;
}

export function Workspace({
  state,
  busy,
  error,
  rootRef,
  onScope,
  onClear,
  onUpdate,
  onCollapse,
  onOpenGlossary,
  onTestVision,
  onRetry,
  onFetchModels,
  fonts,
  onRetryFont,
}: WorkspaceProps) {
  const { settings, status, immersive, visionTest, visionModels, deviceSupport } = state;
  const enabled = settings.enabled;
  // 当前范围：全文翻译开启即全文，否则看选区翻译开关。
  const scope: Scope = enabled ? "global" : settings.selectionActive ? "selection" : "off";
  const precise = settings.mode === "precise";
  const [showVisionConfig, setShowVisionConfig] = useState(false);
  const missingKey = precise && !settings.visionApiKey && settings.visionApi !== "system-one";
  const missingModel = precise && !settings.visionModel;

  const needsVisionConfig = precise && (missingKey || missingModel);
  // 设备翻译只在本机系统具备翻译框架时可用；不可用时按钮直接置灰，不留在可选状态。
  const deviceMissing = deviceSupport?.status === "done" && !deviceSupport.supported;
  const providerOptions = PROVIDERS.map((item) =>
    item.value === "device" && deviceMissing
      ? { ...item, disabled: true, title: "当前系统不提供设备翻译" }
      : item,
  );
  // 设备翻译超时多半是系统正在下载语言包，此时不给错误文案，只给重试入口。
  const timedOut = status?.lastErrorCode === "DEVICE_TIMEOUT";
  const languages = state.languages && state.languages.length ? state.languages : DEFAULT_LANGUAGES;
  const sourceOptions = [
    { value: "auto", label: "自动" },
    ...languages.map((item) => ({ value: item.code, label: item.label })),
  ];
  const targetOptions = languages.map((item) => ({ value: item.code, label: item.label }));
  const notes: string[] = [];
  if (error) notes.push(error);
  else if (status?.lastError && !timedOut) notes.push(status.lastError);
  else if (!immersive) notes.push("当前不在沉浸模式，译文不会显示");
  const note = notes[0] ?? "";
  const noteError = Boolean(error || (status?.lastError && !timedOut));
  const canRetry = Boolean(status?.lastError) || timedOut;
  // 目标语言需要补字字体时给出下载状态：字体到位之前译文可能显示为方框。
  const fontEntry = fonts?.entries.find((item) => item.status === "pending" || item.status === "failed") ?? null;
  const fontFailed = fontEntry?.status === "failed";
  const fontNote = fontEntry
    ? fontFailed
      ? `${fontEntry.label || "当前语言"}字体下载失败，译文可能显示为方框`
      : `正在下载${fontEntry.label || ""}字体`
    : "";

  const testError =
    visionTest?.status === "done" && !visionTest.ok ? visionTest.error || "模型连接不可用" : "";
  const testPassLabel = `模型连接可用${visionTest?.latencyMs ? `（${visionTest.latencyMs}ms）` : ""}`;

  // 选区翻译不用模型时走翻译服务，服务行只在此时出现。
  const selectionUsesModel = settings.selectionModel !== false;
  const showProvider = scope === "global" || (scope === "selection" && !selectionUsesModel);

  // 设备翻译不可用时把选中的服务换成 Bing。原生侧同样会换，
  // 这里再兜一次，避免面板停在点不动的选项上。
  useEffect(() => {
    if (!deviceMissing || settings.provider !== "device") return;
    onUpdate({ provider: "bing" });
  }, [deviceMissing, settings.provider, onUpdate]);

  useEffect(() => {
    if (!precise || visionModels?.status !== "done" || visionModels.models.length === 0) return;
    const current = settings.visionModel;
    const first = visionModels.models[0];
    if (first && !current) {
      onUpdate({ visionModel: first });
    }
  }, [precise, visionModels, settings.visionModel, onUpdate]);

  const providerRow = (
    <>
      <span className="spec-key">服务</span>
      <Segmented
        label="翻译服务"
        value={settings.provider}
        options={providerOptions}
        disabled={busy}
        onChange={(value) => onUpdate({ provider: value })}
      />
    </>
  );

  return (
    <main className="workspace" ref={rootRef}>
      <Band first>
        <div className="head">
          <h1>沉浸式翻译</h1>
          <div className="head-tools">
            <button
              type="button"
              className="button"
              aria-label="管理术语"
              title="管理术语"
              onClick={onOpenGlossary}
            >
              术语
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={onCollapse}
              aria-label="切换为迷你模式"
              title="切换为迷你模式"
            >
              <IconCollapse />
            </button>
            <ClearButton disabled={busy} onClear={onClear} />
          </div>
        </div>
      </Band>

      <Band>
        <ScopeSwitch
          label="翻译范围"
          value={scope}
          options={SCOPES}
          disabled={busy}
          onChange={(next) => onScope(next)}
        />
      </Band>

      {/* 共有项：两种范围共用同一组语言设置，放在顶部固定位置。 */}
      <Band>
        <div className="spec">
          <span className="spec-key">语言</span>
          <div className="lang-row">
            <Select
              label="源语言"
              value={settings.sourceLang}
              options={sourceOptions}
              disabled={busy}
              compact
              onChange={(value) => onUpdate({ sourceLang: value })}
            />
            <span className="lang-arrow" aria-hidden="true">
              <IconArrowRight />
            </span>
            <Select
              label="目标语言"
              value={settings.targetLang}
              options={targetOptions}
              disabled={busy}
              compact
              onChange={(value) => onUpdate({ targetLang: value })}
            />
          </div>
        </div>
      </Band>

      {/* 特有项：全文翻译。关闭状态下收起，避免展示不生效的设置。 */}
      {scope === "global" ? (
        <Band>
          <div className="spec">
            <span className="spec-key">模式</span>
            <Segmented
              label="翻译模式"
              value={settings.mode}
              options={MODES}
              disabled={busy}
              onChange={(value) => onUpdate({ mode: value })}
            />
            {precise ? (
              <>
                <span className="spec-key">精度</span>
                <Segmented
                  label="翻译精度"
                  value={settings.precisionScope}
                  options={PRECISION_SCOPES}
                  disabled={busy}
                  onChange={(value) => onUpdate({ precisionScope: value })}
                />
              </>
            ) : null}
            {providerRow}
            {precise ? (
              <>
                <span className="spec-key">模型</span>
                <button
                  type="button"
                  className="vision-toggle"
                  onClick={() => setShowVisionConfig((value) => !value)}
                  disabled={busy}
                  aria-expanded={showVisionConfig}
                  aria-label="展开模型设置"
                >
                  <span className="vision-summary">
                    {settings.visionModel ? <span className="vision-model">{settings.visionModel}</span> : null}
                    {needsVisionConfig ? (
                      <span
                        className="vision-warn"
                        role="img"
                        aria-label={settings.visionModel ? "缺少模型密钥" : "模型未配置"}
                        title={settings.visionModel ? "缺少模型密钥" : "模型未配置"}
                      >
                        !
                      </span>
                    ) : null}
                  </span>
                  <span className={showVisionConfig ? "vision-caret vision-caret-up" : "vision-caret"} aria-hidden="true" />
                </button>
              </>
            ) : null}
          </div>
          {fontNote ? (
            <div className="notice-row">
              <p className={fontFailed ? "notice notice-error" : "notice"}>{fontNote}</p>
              {fontFailed ? (
                <button type="button" className="button" onClick={onRetryFont} disabled={busy}>
                  重试
                </button>
              ) : null}
            </div>
          ) : null}
        </Band>
      ) : null}

      {/* 特有项：选区翻译。两项选项从浮层底栏移到这里。 */}
      {scope === "selection" ? (
        <Band>
          <div className="spec">
            <span className="spec-key">方式</span>
            <Segmented
              label="选区翻译方式"
              value={selectionUsesModel ? "model" : "machine"}
              options={SELECTION_MODES}
              disabled={busy}
              onChange={(value) => onUpdate({ selectionModel: value === "model" })}
            />
            <span className="spec-key">渲染</span>
            <Segmented
              label="选区渲染方式"
              value={settings.selectionPrecise ? "precise" : "fast"}
              options={SELECTION_RENDERS}
              disabled={busy}
              onChange={(value) => onUpdate({ selectionPrecise: value === "precise" })}
            />
            {showProvider ? providerRow : null}
            <span className="spec-key">用量</span>
            <InlineSwitch
              on={Boolean(settings.selectionShowTokens)}
              label="显示 Token"
              disabled={busy}
              onClick={() => onUpdate({ selectionShowTokens: !settings.selectionShowTokens })}
            />
          </div>
        </Band>
      ) : null}

      {/* 关闭状态不展示特有项：此时没有任何译文在生成，参数改了也看不到效果。 */}
      {scope === "off" ? (
        <Band>
          <p className="notice">在文档区点击浮动按钮，或在此选择范围，即可开始翻译。</p>
        </Band>
      ) : null}

      {scope === "global" && precise && showVisionConfig ? (
        <Band>
          <div className="spec">
            <span className="spec-key">服务</span>
            <div className="vision-apis" role="group" aria-label="模型服务协议">
              {VISION_APIS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`vision-api${settings.visionApi === option.value ? " vision-api-on" : ""}`}
                  disabled={busy}
                  aria-pressed={settings.visionApi === option.value}
                  onClick={() => onUpdate({ visionApi: option.value })}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <span className="spec-key">地址</span>
            <TextField
              label="接口地址"
              value={settings.visionBaseUrl}
              placeholder={BASE_HINTS[settings.visionApi]}
              disabled={busy}
              onCommit={(value) => {
                onUpdate({ visionBaseUrl: value });
                onFetchModels({
                  visionApi: settings.visionApi,
                  visionBaseUrl: value,
                  visionApiKey: settings.visionApiKey,
                });
              }}
            />
            <span className="spec-key">模型</span>
            <TextField
              label="模型名称"
              value={settings.visionModel}
              placeholder="例如 gpt-4.1-mini"
              disabled={busy}
              onCommit={(value) => onUpdate({ visionModel: value })}
            />
            <span className="spec-key">密钥</span>
            <TextField
              label="API 密钥"
              value={settings.visionApiKey}
              type="password"
              placeholder="API Key"
              disabled={busy}
              onCommit={(value) => onUpdate({ visionApiKey: value })}
            />
            <span className="spec-key">推理</span>
            <Segmented label="推理策略" value={settings.reasoningPolicy ?? "auto"} options={REASONING}
              disabled={busy} onChange={(value) => onUpdate({ reasoningPolicy: value })} />
            <span className="spec-key">连接</span>
            <div className="spec-action">
              <button
                type="button"
                className="button"
                onClick={onTestVision}
                disabled={busy || missingKey || missingModel}
                aria-label="测试模型连接"
                title="测试模型连接"
              >
                测试连接
              </button>
              {visionTest?.status === "pending" ? (
                <span className="vision-status" role="status" aria-label="正在测试模型连接" title="正在测试模型连接">
                  <span className="vision-spinner" aria-hidden="true" />
                </span>
              ) : null}
              {visionTest?.status === "done" && visionTest.ok ? (
                <span className="vision-status" role="img" aria-label={testPassLabel} title={testPassLabel}>
                  <span className="vision-check" aria-hidden="true" />
                </span>
              ) : null}
            </div>
          </div>
          {visionTest?.status === "done" && visionTest.ok ? (
            <p className="notice">推理控制：{visionTest.reasoningSupport === "effective" ? "已生效" : visionTest.reasoningSupport === "unsupported" ? "接口不支持" : "未知"}；实际推理用量：{visionTest.reasoningTokens ?? "未知"}</p>
          ) : null}
          {testError ? <p className="notice notice-error vision-test-error">{testError}</p> : null}
        </Band>
      ) : null}

      {note || canRetry ? (
        <Band>
          {note ? <p className={noteError ? "notice notice-error" : "notice"}>{note}</p> : null}
          {canRetry ? (
            <button
              className="button"
              type="button"
              onClick={onRetry}
              disabled={busy || Boolean(status?.pending)}
            >
              重试翻译
            </button>
          ) : null}
        </Band>
      ) : null}
    </main>
  );
}
