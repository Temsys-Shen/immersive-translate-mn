import { useState, type ReactNode } from "react";

export function Band({ children, first }: { children: ReactNode; first?: boolean }) {
  return <section className={first ? "band band-first" : "band"}>{children}</section>;
}

export function PowerSwitch({
  on,
  label,
  disabled,
  onClick,
}: {
  on: boolean;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={on ? "switch switch-on" : "switch"}
      aria-pressed={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="switch-track" aria-hidden="true">
        <span className="switch-knob" />
      </span>
    </button>
  );
}

// 三态范围控件：关闭、全文、选区。
// 一个控件同时表达范围与开关，省掉单独一行电源开关，
// 三段都带文字，不需要额外的状态说明。
export function ScopeSwitch<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  disabled?: boolean;
  onChange: (next: T) => void;
}) {
  return (
    <div className="scope-switch" role="radiogroup" aria-label={label}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            className={on ? "scope-option scope-option-on" : "scope-option"}
            disabled={disabled}
            onClick={() => {
              if (on) return;
              onChange(option.value);
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// 行内开关：左侧标签，右侧轨道。用于「显示 Token」这类单句选项。
export function InlineSwitch({
  on,
  label,
  disabled,
  onClick,
}: {
  on: boolean;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="inline-switch"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="inline-switch-label">{label}</span>
      <span className={on ? "inline-switch-track inline-switch-track-on" : "inline-switch-track"} aria-hidden="true">
        <span className="inline-switch-knob" />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; disabled?: boolean; title?: string }[];
  disabled?: boolean;
  onChange: (next: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={option.value === value ? "segment segment-on" : "segment"}
          aria-pressed={option.value === value}
          disabled={disabled || option.disabled}
          title={option.title}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Select<T extends string>({
  label,
  value,
  options,
  disabled,
  compact,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  disabled?: boolean;
  compact?: boolean;
  onChange: (next: T) => void;
}) {
  return (
    <select
      className={compact ? "text-input select select-compact" : "text-input select"}
      value={value}
      aria-label={label}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as T)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function TextField({
  label,
  value,
  placeholder,
  type,
  disabled,
  onCommit,
}: {
  label: string;
  value: string;
  placeholder?: string;
  type?: "text" | "password";
  disabled?: boolean;
  onCommit: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const shown = editing ? draft : value;
  return (
    <input
      className="text-input"
      type={type ?? "text"}
      value={shown}
      placeholder={placeholder}
      aria-label={label}
      disabled={disabled}
      onChange={(event) => {
        setEditing(true);
        setDraft(event.target.value);
      }}
      onBlur={() => {
        setEditing(false);
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          setEditing(false);
          if (draft !== value) onCommit(draft);
        }
      }}
    />
  );
}

export function IconBroom() {
  // 图形取自 Phosphor Icons 的 Broom，MIT 许可，来源见 README。
  return (
    <svg className="icon" viewBox="0 0 256 256" aria-hidden="true">
      <path
        d="M235.5,216.81c-22.56-11-35.5-34.58-35.5-64.8V134.73a15.94,15.94,0,0,0-10.09-14.87L165,110a8,8,0,0,1-4.48-10.34l21.32-53a28,28,0,0,0-16.1-37,28.14,28.14,0,0,0-35.82,16,.61.61,0,0,0,0,.12L108.9,79a8,8,0,0,1-10.37,4.49L73.11,73.14A15.89,15.89,0,0,0,55.74,76.8C34.68,98.45,24,123.75,24,152a111.45,111.45,0,0,0,31.18,77.53A8,8,0,0,0,61,232H232a8,8,0,0,0,3.5-15.19ZM67.14,88l25.41,10.3a24,24,0,0,0,31.23-13.45l21-53c2.56-6.11,9.47-9.27,15.43-7a12,12,0,0,1,6.88,15.92L145.69,93.76a24,24,0,0,0,13.43,31.14L184,134.73V152c0,.33,0,.66,0,1L55.77,101.71A108.84,108.84,0,0,1,67.14,88Zm48,128a87.53,87.53,0,0,1-24.34-42,8,8,0,0,0-15.49,4,105.16,105.16,0,0,0,18.36,38H64.44A95.54,95.54,0,0,1,40,152a85.9,85.9,0,0,1,7.73-36.29l137.8,55.12c3,18,10.56,33.48,21.89,45.16Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function IconCollapse() {
  // 图形取自 Phosphor Icons 的 Corners In，MIT 许可，来源见 README。
  return (
    <svg className="icon" viewBox="0 0 256 256" aria-hidden="true">
      <path
        d="M152,96V48a8,8,0,0,1,16,0V88h40a8,8,0,0,1,0,16H160A8,8,0,0,1,152,96ZM96,152H48a8,8,0,0,0,0,16H88v40a8,8,0,0,0,16,0V160A8,8,0,0,0,96,152Zm112,0H160a8,8,0,0,0-8,8v48a8,8,0,0,0,16,0V168h40a8,8,0,0,0,0-16ZM96,40a8,8,0,0,0-8,8V88H48a8,8,0,0,0,0,16H96a8,8,0,0,0,8-8V48A8,8,0,0,0,96,40Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function IconArrowRight() {
  // 图形取自 Phosphor Icons 的 Arrow Right，MIT 许可，来源见 README。
  return (
    <svg className="icon" viewBox="0 0 256 256" aria-hidden="true">
      <path
        d="M221.66,133.66l-72,72a8,8,0,0,1-11.32-11.32L196.69,136H40a8,8,0,0,1,0-16H196.69L138.34,61.66a8,8,0,0,1,11.32-11.32l72,72A8,8,0,0,1,221.66,133.66Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function IconArrowLeft() {
  // 图形取自 Phosphor Icons 的 Arrow Left，MIT 许可，来源见 README。
  return (
    <svg className="icon" viewBox="0 0 256 256" aria-hidden="true">
      <path
        d="M224,128a8,8,0,0,1-8,8H59.66l58.34,58.34a8,8,0,0,1-11.42,11.42l-72-72a8,8,0,0,1,0-11.42l72-72a8,8,0,1,1,11.42,11.42L59.66,120H216a8,8,0,0,1,8,8Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function IconPlus() {
  // 图形取自 Phosphor Icons 的 Plus，MIT 许可，来源见 README。
  return (
    <svg className="icon" viewBox="0 0 256 256" aria-hidden="true">
      <path
        d="M224,128a8,8,0,0,1-8,8H136v80a8,8,0,0,1-16,0V136H40a8,8,0,0,1,0-16h80V40a8,8,0,0,1,16,0v80h80A8,8,0,0,1,224,128Z"
        fill="currentColor"
      />
    </svg>
  );
}
