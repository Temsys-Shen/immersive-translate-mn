import { useEffect, useRef, useState } from "react";

import { createBridge, type AddonState, type PanelMode, type Settings } from "./bridge";
import { MiniCapsule } from "./MiniCapsule";
import { Workspace } from "./Workspace";

const bridge = createBridge();

const WORKSPACE_WIDTH = 340;

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const value = error as { message?: unknown; error?: unknown };
    if (typeof value.message === "string") return value.message;
    if (typeof value.error === "string") return value.error;
    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }
  return String(error);
}

function stateKey(value: AddonState): string {
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

export function App() {
  const [state, setState] = useState<AddonState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<PanelMode>(() => mn.currentMode === "mini" ? "mini" : "workspace");
  const scaleTimer = useRef<number | null>(null);
  const lastKey = useRef("");
  const modeRef = useRef<PanelMode>(mode);
  const [workspaceEl, setWorkspaceEl] = useState<HTMLElement | null>(null);
  const [capsuleEl, setCapsuleEl] = useState<HTMLDivElement | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });

  const applyMode = (next: PanelMode) => {
    modeRef.current = next;
    setMode(next);
    mn.mode(next);
  };

  useEffect(() => {
    const element = mode === "mini" ? capsuleEl : workspaceEl;
    if (!element) return;
    let frame = 0;
    let timer = 0;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 8) return;
      const width = mode === "mini" ? Math.ceil(rect.width) : WORKSPACE_WIDTH;
      const height = mode === "mini"
        ? Math.ceil(rect.bottom)
        : Math.ceil(element.offsetTop + Math.max(rect.height, element.scrollHeight) + 6);
      if (width < 60 || height < 60) return;
      if (width === sizeRef.current.width && height === sizeRef.current.height) return;
      sizeRef.current = { width, height };
      mn.size(width, height);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    timer = globalThis.setTimeout(schedule, 120);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      globalThis.clearTimeout(timer);
      observer.disconnect();
    };
  }, [mode, workspaceEl, capsuleEl]);

  useEffect(() => {
    let active = true;
    const pull = () => {
      bridge
        .getState()
        .then((next) => {
          if (!active) return;
          const key = stateKey(next);
          if (key === lastKey.current) return;
          lastKey.current = key;
          setState(next);
          setError("");
          if (next.settings.panelMode !== modeRef.current) {
            applyMode(next.settings.panelMode);
          }
        })
        .catch((reason: unknown) => {
          if (active) setError(messageOf(reason));
        });
    };
    pull();
    const timer = setInterval(pull, 1000);
    return () => {
      active = false;
      clearInterval(timer);
      if (scaleTimer.current !== null) clearTimeout(scaleTimer.current);
    };
  }, []);

  const applyState = (next: AddonState) => {
    lastKey.current = stateKey(next);
    setState(next);
    setError("");
  };

  const run = (operation: Promise<AddonState>) => {
    operation.then(applyState).catch((reason: unknown) => setError(messageOf(reason)));
  };

  const act = (operation: Promise<AddonState>) => {
    setBusy(true);
    operation
      .then(applyState)
      .catch((reason: unknown) => setError(messageOf(reason)))
      .finally(() => setBusy(false));
  };

  const update = (patch: Partial<Settings>) => {
    run(bridge.updateSettings(patch));
  };

  const changeScale = (value: number) => {
    setState((previous) => {
      if (!previous) return previous;
      const next = { ...previous, settings: { ...previous.settings, minScale: value } };
      lastKey.current = stateKey(next);
      return next;
    });
    if (scaleTimer.current !== null) clearTimeout(scaleTimer.current);
    scaleTimer.current = setTimeout(() => {
      scaleTimer.current = null;
      update({ minScale: value });
    }, 260);
  };

  const switchMode = (next: PanelMode) => {
    if (next === modeRef.current) return;
    applyMode(next);
    run(bridge.setPanelMode(next));
  };

  useEffect(() => {
    mn.mode(mode);
    // The first render only aligns the panel with the persisted mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!state) {
    return (
      <main className="workspace" ref={setWorkspaceEl}>
        <section className="band band-first">
          <div className="head">
            <h1>沉浸式翻译</h1>
          </div>
        </section>
        {error ? <section className="band"><p className="notice notice-error">{error}</p></section> : null}
      </main>
    );
  }

  const shared = {
    state,
    busy,
    error,
    onToggle: () => act(bridge.setEnabled(!state.settings.enabled)),
    onClear: () => act(bridge.clearCache()),
    onUpdate: update,
    onScale: changeScale,
  };

  if (mode === "mini") {
    return <MiniCapsule {...shared} rootRef={setCapsuleEl} onExpand={() => switchMode("workspace")} />;
  }

  return <Workspace {...shared} rootRef={setWorkspaceEl} onCollapse={() => switchMode("mini")} />;
}
