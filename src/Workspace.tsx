import { useEffect, useState } from "react";

import type {
  AddonState,
  LanguageOption,
  PrecisionScope,
  Provider,
  Settings,
  TranslateMode,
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
} from "./controls";
import { VisionConfig, VisionModelRow } from "./VisionConfig";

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

// 顶部范围控件：两段互斥，同时表达范围与开关。
// 全文翻译开启时点亮「全文」，关闭时点亮「选区」。
export type Scope = "global" | "selection";
const SCOPES: { value: Scope; label: string }[] = [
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
  // 当前范围只看全文翻译开关：关闭时面板停在选区组。
  // 选区翻译是否开启由浮动按钮的底色表达，不参与顶部高亮。
  const scope: Scope = enabled ? "global" : "selection";
  const precise = settings.mode === "precise";
  // 全文精准模式与选区「使用模型」都要填模型，两者共用同一份配置，
  // 展开状态也共用：从一处展开，另一处不需要再点一次。
  const [showVisionConfig, setShowVisionConfig] = useState(false);
  const missingKey = !settings.visionApiKey && settings.visionApi !== "system-one";
  const missingModel = !settings.visionModel;
  const needsVisionConfig = missingKey || missingModel;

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

  // 选区翻译不用模型时走翻译服务，服务行只在此时出现。
  const selectionUsesModel = settings.selectionModel !== false;
  const showProvider = scope === "global" || (scope === "selection" && !selectionUsesModel);
  // 模型行在全文精准模式与选区「使用模型」时出现，两处指向同一份配置。
  const showVisionRow = scope === "global" ? precise : selectionUsesModel;

  // 设备翻译不可用时把选中的服务换成 Bing。原生侧同样会换，
  // 这里再兜一次，避免面板停在点不动的选项上。
  useEffect(() => {
    if (!deviceMissing || settings.provider !== "device") return;
    onUpdate({ provider: "bing" });
  }, [deviceMissing, settings.provider, onUpdate]);

  useEffect(() => {
    if (!showVisionRow || visionModels?.status !== "done" || visionModels.models.length === 0) return;
    const current = settings.visionModel;
    const first = visionModels.models[0];
    if (first && !current) {
      onUpdate({ visionModel: first });
    }
  }, [showVisionRow, visionModels, settings.visionModel, onUpdate]);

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

  const visionRow = (
    <VisionModelRow
      model={settings.visionModel}
      warn={needsVisionConfig}
      warnLabel={settings.visionModel ? "缺少模型密钥" : "模型未配置"}
      expanded={showVisionConfig}
      disabled={busy}
      onToggle={() => setShowVisionConfig((value) => !value)}
    />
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

      {/* 特有项：全文翻译。 */}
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
            <span className="spec-key">缓存</span>
            <div className="spec-action">
              <ClearButton disabled={busy} onClear={onClear} />
            </div>
            {precise ? visionRow : null}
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
            {/* 用量只统计模型请求的 Token：不用模型时没有该项可显示，整行收起。 */}
            {selectionUsesModel ? (
              <>
                <span className="spec-key">用量</span>
                <InlineSwitch
                  on={Boolean(settings.selectionShowTokens)}
                  label="显示 Token"
                  disabled={busy}
                  onClick={() => onUpdate({ selectionShowTokens: !settings.selectionShowTokens })}
                />
              </>
            ) : null}
            {selectionUsesModel ? visionRow : null}
          </div>
        </Band>
      ) : null}

      {showVisionRow && showVisionConfig ? (
        <VisionConfig
          settings={settings}
          busy={busy}
          visionTest={visionTest}
          missingKey={missingKey}
          missingModel={missingModel}
          onUpdate={onUpdate}
          onTestVision={onTestVision}
          onFetchModels={onFetchModels}
        />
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
