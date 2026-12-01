import { useEffect, useRef, useState } from "react";

import { IconBroom } from "./controls";

type ClearScope = "page" | "document";

interface ClearButtonProps {
  disabled: boolean;
  onClear: (scope: ClearScope) => void;
}

const HOLD_MS = 3000;

// 短按清当前页；按住 3 秒清整个文档，期间方环从正上方顺时针描边。
export function ClearButton({ disabled, onClear }: ClearButtonProps) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const [holding, setHolding] = useState(false);

  function stop() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }

  useEffect(() => stop, []);

  function press() {
    if (disabled || timer.current) return;
    fired.current = false;
    setHolding(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      fired.current = true;
      setHolding(false);
      onClear("document");
    }, HOLD_MS);
  }

  function release() {
    stop();
    setHolding(false);
    if (!fired.current && !disabled) onClear("page");
    fired.current = false;
  }

  function cancel() {
    stop();
    setHolding(false);
    fired.current = false;
  }

  return (
    <button
      type="button"
      className="button clear-row"
      onPointerDown={press}
      onPointerUp={release}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (!disabled) onClear("page");
      }}
      disabled={disabled}
      aria-label="清除缓存"
      title="清除缓存（长按 3 秒清除整个文档）"
    >
      <IconBroom />
      <span className="clear-label">清除</span>
      {holding ? (
        <svg className="clear-progress" viewBox="0 0 34 34" preserveAspectRatio="none" aria-hidden="true">
          <path pathLength={1} d="M17 1 H30 A3 3 0 0 1 33 4 V30 A3 3 0 0 1 30 33 H4 A3 3 0 0 1 1 30 V4 A3 3 0 0 1 4 1 Z" />
        </svg>
      ) : null}
    </button>
  );
}
