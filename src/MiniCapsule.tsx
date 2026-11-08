import type { AddonState } from "./bridge";

interface MiniCapsuleProps {
  state: AddonState;
  busy: boolean;
  error: string;
  rootRef: (element: HTMLDivElement | null) => void;
  onToggle: () => void;
  onExpand: () => void;
}

export function MiniCapsule({
  state,
  busy,
  error,
  rootRef,
  onToggle,
  onExpand,
}: MiniCapsuleProps) {
  const enabled = state.settings.enabled;
  const note = error || state.status?.lastError || "";

  return (
    <main className="mini">
      <div className="capsule" ref={rootRef}>
        <button
          type="button"
          className={enabled ? "dot dot-on" : "dot"}
          aria-pressed={enabled}
          aria-label="翻译开关"
          disabled={busy}
          onClick={onToggle}
        />
        {note ? <span className="capsule-note capsule-note-error">{note}</span> : null}
        <button type="button" className="capsule-back" onClick={onExpand}>
          展开
        </button>
      </div>
    </main>
  );
}
