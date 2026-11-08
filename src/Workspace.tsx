import type { AddonState, Provider, Settings } from "./bridge";
import {
  Band,
  IconBroom,
  IconCollapse,
  PowerSwitch,
  ScaleSlider,
  Segmented,
} from "./controls";

const PROVIDERS: { value: Provider; label: string }[] = [
  { value: "auto", label: "自动" },
  { value: "bing", label: "Bing" },
  { value: "google", label: "Google" },
];

interface WorkspaceProps {
  state: AddonState;
  busy: boolean;
  error: string;
  rootRef: (element: HTMLElement | null) => void;
  onToggle: () => void;
  onClear: () => void;
  onUpdate: (patch: Partial<Settings>) => void;
  onScale: (value: number) => void;
  onCollapse: () => void;
}

export function Workspace({
  state,
  busy,
  error,
  rootRef,
  onToggle,
  onClear,
  onUpdate,
  onScale,
  onCollapse,
}: WorkspaceProps) {
  const { settings, status, immersive } = state;
  const enabled = settings.enabled;

  const note = error || status?.lastError || (immersive ? "" : "当前不在沉浸模式，译文不会显示");
  const noteError = Boolean(error || status?.lastError);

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
              className="icon-button"
              onClick={onCollapse}
              aria-label="切换为迷你模式"
              title="切换为迷你模式"
            >
              <IconCollapse />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={onClear}
              disabled={busy}
              aria-label="清除缓存"
              title="清除缓存"
            >
              <IconBroom />
            </button>
          </div>
        </div>
      </Band>

      <Band>
        <div className="spec">
          <span className="spec-key">服务</span>
          <Segmented
            label="翻译服务"
            value={settings.provider}
            options={PROVIDERS}
            disabled={busy}
            onChange={(value) => onUpdate({ provider: value })}
          />
          <span className="spec-key">字号</span>
          <ScaleSlider value={settings.minScale} disabled={busy} onChange={onScale} />
        </div>
      </Band>

      {note ? (
        <Band>
          <p className={noteError ? "notice notice-error" : "notice"}>{note}</p>
        </Band>
      ) : null}
    </main>
  );
}
