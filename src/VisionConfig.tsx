import type { Settings, VisionApi, VisionModelQuery, VisionTestState } from "./bridge";
import { Band, Segmented, TextField } from "./controls";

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

// 模型行：一行摘要加折叠箭头。全文精准模式与选区「使用模型」共用同一份配置，
// 因此两处调用同一个组件，展开状态也由同一处管理。
export function VisionModelRow({
  model,
  warn,
  warnLabel,
  expanded,
  disabled,
  onToggle,
}: {
  model: string;
  warn: boolean;
  warnLabel: string;
  expanded: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <span className="spec-key">模型</span>
      <button
        type="button"
        className="vision-toggle"
        onClick={onToggle}
        disabled={disabled}
        aria-expanded={expanded}
        aria-label="展开模型设置"
      >
        <span className="vision-summary">
          {model ? <span className="vision-model">{model}</span> : null}
          {warn ? (
            <span className="vision-warn" role="img" aria-label={warnLabel} title={warnLabel}>
              !
            </span>
          ) : null}
        </span>
        <span className={expanded ? "vision-caret vision-caret-up" : "vision-caret"} aria-hidden="true" />
      </button>
    </>
  );
}

// 模型配置展开区：协议、地址、模型名、密钥、推理策略与连接测试。
export function VisionConfig({
  settings,
  busy,
  visionTest,
  missingKey,
  missingModel,
  onUpdate,
  onTestVision,
  onFetchModels,
}: {
  settings: Settings;
  busy: boolean;
  visionTest: VisionTestState | undefined;
  missingKey: boolean;
  missingModel: boolean;
  onUpdate: (patch: Partial<Settings>) => void;
  onTestVision: () => void;
  onFetchModels: (query: VisionModelQuery) => void;
}) {
  const testError = visionTest?.status === "done" && !visionTest.ok ? visionTest.error || "模型连接不可用" : "";
  const testPassLabel = `模型连接可用${visionTest?.latencyMs ? `（${visionTest.latencyMs}ms）` : ""}`;

  return (
    <Band>
      <div className="spec">
        <span className="spec-key">协议</span>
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
        <span className="spec-key">名称</span>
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
  );
}
