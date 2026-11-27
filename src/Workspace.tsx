import { useEffect, useState } from "react";

import type {
  AddonState,
  PrecisionScope,
  Provider,
  Settings,
  TranslateMode,
  VisionApi,
  VisionModelQuery,
} from "./bridge";
import { ClearButton } from "./ClearButton";
import {
  Band,
  IconCollapse,
  PowerSwitch,
  Segmented,
  TextField,
} from "./controls";

const PROVIDERS: { value: Provider; label: string }[] = [
  { value: "auto", label: "自动" },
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

interface WorkspaceProps {
  state: AddonState;
  busy: boolean;
  error: string;
  rootRef: (element: HTMLElement | null) => void;
  onToggle: () => void;
  onClear: (scope: "page" | "document") => void;
  onUpdate: (patch: Partial<Settings>) => void;
  onCollapse: () => void;
  onOpenGlossary: () => void;
  onTestVision: () => void;
  onRetry: () => void;
  onFetchModels: (query: VisionModelQuery) => void;
}

export function Workspace({
  state,
  busy,
  error,
  rootRef,
  onToggle,
  onClear,
  onUpdate,
  onCollapse,
  onOpenGlossary,
  onTestVision,
  onRetry,
  onFetchModels,
}: WorkspaceProps) {
  const { settings, status, immersive, visionTest, visionModels } = state;
  const enabled = settings.enabled;
  const precise = settings.mode === "precise";
  const [showVisionConfig, setShowVisionConfig] = useState(false);
  const missingKey = precise && !settings.visionApiKey && settings.visionApi !== "system-one";
  const missingModel = precise && !settings.visionModel;

  const needsVisionConfig = precise && (missingKey || missingModel);
  const notes: string[] = [];
  if (error) notes.push(error);
  else if (status?.lastError) notes.push(status.lastError);
  else if (!immersive) notes.push("当前不在沉浸模式，译文不会显示");
  const note = notes[0] ?? "";
  const noteError = Boolean(error || status?.lastError);

  const testError =
    visionTest?.status === "done" && !visionTest.ok ? visionTest.error || "模型连接不可用" : "";
  const testPassLabel = `模型连接可用${visionTest?.latencyMs ? `（${visionTest.latencyMs}ms）` : ""}`;

  useEffect(() => {
    if (!precise || visionModels?.status !== "done" || visionModels.models.length === 0) return;
    const current = settings.visionModel;
    const first = visionModels.models[0];
    if (first && !current) {
      onUpdate({ visionModel: first });
    }
  }, [precise, visionModels, settings.visionModel, onUpdate]);

  return (
    <main className="workspace" ref={rootRef}>
      <Band first>
        <div className="head">
          <h1>沉浸式翻译</h1>
          <div className="head-tools">
            <PowerSwitch
              on={enabled}
              label="翻译开关"
              disabled={busy}
              onClick={onToggle}
            />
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
              {settings.precisionScope === "formula" ? (
                <>
                  <span className="spec-key">服务</span>
                  <Segmented
                    label="系统翻译服务"
                    value={settings.provider}
                    options={PROVIDERS}
                    disabled={busy}
                    onChange={(value) => onUpdate({ provider: value })}
                  />
                </>
              ) : null}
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
          ) : (
            <>
              <span className="spec-key">服务</span>
              <Segmented
                label="翻译服务"
                value={settings.provider}
                options={PROVIDERS}
                disabled={busy}
                onChange={(value) => onUpdate({ provider: value })}
              />
            </>
          )}
        </div>
      </Band>

      {precise && showVisionConfig ? (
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

      {note ? (
        <Band>
          <p className={noteError ? "notice notice-error" : "notice"}>{note}</p>
          {precise && status?.lastError ? <button className="button" type="button" onClick={onRetry} disabled={busy || Boolean(status.pending)}>重试失败区域</button> : null}
        </Band>
      ) : null}
    </main>
  );
}
