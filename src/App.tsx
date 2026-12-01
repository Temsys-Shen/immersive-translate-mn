import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  createBridge,
  type AddonState,
  type GlossaryState,
  type PanelMode,
  type Settings,
  type VisionModelQuery,
} from "./bridge";
import { fontSnapshot, refreshFonts, subscribeFonts } from "./font-runner";
import { GlossaryPage } from "./GlossaryPage";
import {
  type GlossaryEntryView,
  withoutEntry,
  withEntry,
} from "./glossary";
import { MiniCapsule } from "./MiniCapsule";
import { type Scope, Workspace } from "./Workspace";

const bridge = createBridge();

const WORKSPACE_WIDTH = 340;
const EMPTY_GLOSSARY: GlossaryState = {
  available: false,
  scope: "none",
  scopeKey: "",
  revision: "",
  activeSetId: "",
  entries: [],
};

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
  const lastKey = useRef("");
  const failures = useRef(0);
  const pollError = useRef(false);
  const modeRef = useRef<PanelMode>(mode);
  const [workspaceEl, setWorkspaceEl] = useState<HTMLElement | null>(null);
  const [capsuleEl, setCapsuleEl] = useState<HTMLDivElement | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });
  const [view, setView] = useState<"workspace" | "glossary">("workspace");
  const [glossary, setGlossary] = useState<GlossaryState>(EMPTY_GLOSSARY);
  const [glossaryError, setGlossaryError] = useState("");
  const [glossaryBusy, setGlossaryBusy] = useState(false);
  const glossaryScope = useRef("");
  const [glossaryLoaded, setGlossaryLoaded] = useState(false);
  const pageBlockRequests = useRef(new Map<string, { pending: boolean; retryAt: number }>());
  // 字体下载状态由执行器提供，不额外占用宿主的轮询。
  const fonts = useSyncExternalStore(subscribeFonts, fontSnapshot);

  // 当前页与相邻页一并取回版面块，原生侧预取相邻页时直接可用。
  const requestBlockRange = useCallback((docMd5: string, pageNo: number) => {
    const key = `${docMd5}:${pageNo}`;
    const attempt = pageBlockRequests.current.get(key) || { pending: false, retryAt: 0 };
    if (attempt.pending || Date.now() < attempt.retryAt) return;
    attempt.pending = true;
    pageBlockRequests.current.set(key, attempt);
    if (pageBlockRequests.current.size > 48) {
      for (const [oldKey, old] of pageBlockRequests.current) {
        if (oldKey !== key && !old.pending) { pageBlockRequests.current.delete(oldKey); break; }
      }
    }

    const unavailable = () => bridge.setPageBlocks({
      docMd5,
      pageNo,
      status: "unavailable",
      blocks: [],
    });

    bridge.loadPageBlockRange(docMd5, pageNo - 1, pageNo + 1)
      .then((list) => Promise.all(list.map((payload) => bridge.setPageBlocks(payload))).then(() => true))
      .catch(() => unavailable().then(() => false))
      .catch(() => false)
      .then((loaded) => {
        attempt.pending = false;
        attempt.retryAt = loaded ? Number.POSITIVE_INFINITY : Date.now() + 10000;
      });
  }, []);

  const fetchPageBlocks = useCallback((next: AddonState) => {
    const pageContext = next["document"];
    if (!pageContext?.docMd5 || pageContext.pageNo < 1) return;
    requestBlockRange(pageContext.docMd5, pageContext.pageNo);
  }, [requestBlockRange]);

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
      // 迷你模式的面板尺寸贴合胶囊本身。
      // 面板窗口按宿主规则必须完整落在屏幕内，窗口一大四周就都拖不动了。
      const width = mode === "mini" ? Math.ceil(rect.width) : WORKSPACE_WIDTH;
      const height = mode === "mini"
        ? Math.ceil(rect.height)
        : Math.ceil(element.offsetTop + Math.max(rect.height, element.scrollHeight) + 6);
      // 迷你模式的上报尺寸取胶囊本身，容器的拖拽条高度只作兜底。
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
          fetchPageBlocks(next);
          failures.current = 0;
          if (pollError.current) {
            pollError.current = false;
            setError("");
          }
          const key = stateKey(next);
          if (key === lastKey.current) return;
          lastKey.current = key;
          setState(next);
          if (next.settings.panelMode !== modeRef.current) {
            applyMode(next.settings.panelMode);
          }
        })
        .catch((reason: unknown) => {
          if (!active) return;
          failures.current += 1;
          // 场景切换期间宿主会短暂返回失败回执，连续失败后再提示。
          if (failures.current >= 3) {
            pollError.current = true;
            setError(messageOf(reason));
          }
        });
    };
    pull();
    const timer = setInterval(pull, 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [fetchPageBlocks]);

  const applyState = (next: AddonState) => {
    failures.current = 0;
    pollError.current = false;
    lastKey.current = stateKey(next);
    setState(next);
    setError("");
  };

  const run = (operation: Promise<AddonState>) => {
    operation.then(applyState).catch((reason: unknown) => {
      pollError.current = false;
      setError(messageOf(reason));
    });
  };

  const act = (operation: Promise<AddonState>) => {
    setBusy(true);
    operation
      .then(applyState)
      .catch((reason: unknown) => {
        pollError.current = false;
        setError(messageOf(reason));
      })
      .finally(() => setBusy(false));
  };

  const update = (patch: Partial<Settings>) => {
    run(bridge.updateSettings(patch));
  };

  const switchMode = (next: PanelMode) => {
    if (next === modeRef.current) return;
    applyMode(next);
    run(bridge.setPanelMode(next));
  };

  const loadGlossary = () => {
    setGlossaryBusy(true);
    bridge
      .getGlossary()
      .then((next) => {
        setGlossary(next);
        glossaryScope.current = next.scopeKey;
        setGlossaryLoaded(true);
        setGlossaryError("");
      })
      .catch((reason: unknown) => {
        setGlossaryError(messageOf(reason));
      })
      .finally(() => setGlossaryBusy(false));
  };

  // 学习集切换后作用域随之变化，术语页需要重新载入。
  useEffect(() => {
    if (view !== "glossary") return;
    if (glossaryLoaded && glossaryScope.current === state?.glossaryScopeKey) return;
    loadGlossary();
    // 作用域变化时重新载入术语表。
  }, [view, state?.glossaryScopeKey, glossaryLoaded]);

  const openGlossary = () => {
    setView("glossary");
    loadGlossary();
  };

  const saveGlossary = (patch: Partial<Pick<GlossaryState, "activeSetId" | "entries">>) => {
    setGlossaryBusy(true);
    bridge
      .saveGlossary({
        scope: glossary.scope,
        revision: glossary.revision,
        activeSetId: patch.activeSetId ?? glossary.activeSetId,
        entries: patch.entries ?? glossary.entries,
      })
      .then((next) => {
        setGlossary(next);
        setGlossaryError("");
      })
      .catch((reason: unknown) => {
        setGlossaryError(messageOf(reason));
      })
      .finally(() => setGlossaryBusy(false));
  };

  const saveEntry = (
    original: GlossaryEntryView | null,
    entry: GlossaryEntryView,
  ) => {
    let entries = glossary.entries;
    if (original) {
      entries = withoutEntry(entries, original.setId, original.source);
    }
    saveGlossary({ entries: withEntry(entries, entry) });
  };

  const toggleEntry = (entry: GlossaryEntryView, enabled: boolean) => {
    saveGlossary({ entries: withEntry(glossary.entries, { ...entry, enabled }) });
  };

  const deleteEntry = (entry: GlossaryEntryView) => {
    saveGlossary({
      entries: withoutEntry(glossary.entries, entry.setId, entry.source),
    });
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

  // 范围切换：顶部三段互斥，最终落到两个开关上。
  // 选区状态要同时关掉全文翻译并打开选区翻译，两步按顺序发出，
  // 避免两次写设置互相覆盖。
  const setScope = (scope: Scope) => {
    const current = state.settings.enabled ? "global" : state.settings.selectionActive ? "selection" : "off";
    if (scope === current) return;
    const steps: (() => Promise<AddonState>)[] = [];
    if (scope === "global") {
      steps.push(() => bridge.updateSettings({ selectionActive: false }));
      steps.push(() => bridge.setEnabled(true));
    } else if (scope === "selection") {
      steps.push(() => bridge.setEnabled(false));
      steps.push(() => bridge.updateSettings({ selectionActive: true }));
    } else {
      steps.push(() => bridge.setEnabled(false));
      steps.push(() => bridge.updateSettings({ selectionActive: false }));
    }
    setBusy(true);
    steps
      .reduce((chain, step) => chain.then(step), Promise.resolve<AddonState | null>(null))
      .then(() => bridge.getState())
      .then(applyState)
      .catch((reason: unknown) => {
        pollError.current = false;
        setError(messageOf(reason));
      })
      .finally(() => setBusy(false));
  };

  const shared = {
    state,
    busy,
    error,
    onToggle: () => act(bridge.setEnabled(!state.settings.enabled)),
    onClear: (scope: "page" | "document") => act(bridge.clearCache(scope)),
    onUpdate: update,
  };

  const fetchModels = (query: VisionModelQuery) => {
    run(bridge.listVisionModels(query));
  };

  const testVision = () => {
    setBusy(true);
    bridge
      .testVision()
      .then(applyState)
      .catch((reason: unknown) => {
        pollError.current = false;
        setError(messageOf(reason));
      })
      .finally(() => setBusy(false));
  };

  if (mode === "mini") {
    return <MiniCapsule {...shared} rootRef={setCapsuleEl} onExpand={() => switchMode("workspace")} />;
  }

  if (view === "glossary") {
    return (
      <GlossaryPage
        state={glossary}
        busy={glossaryBusy}
        error={glossaryError}
        rootRef={setWorkspaceEl}
        onBack={() => setView("workspace")}
        onToggle={toggleEntry}
        onSave={saveEntry}
        onDelete={deleteEntry}
        onRestore={deleteEntry}
        onSetActive={(setId) => saveGlossary({ activeSetId: setId })}
      />
    );
  }

  return (
    <Workspace
      {...shared}
      onScope={setScope}
      rootRef={setWorkspaceEl}
      onCollapse={() => switchMode("mini")}
      onOpenGlossary={openGlossary}
      onRetry={() => act(bridge.retryPrecise())}
      onTestVision={testVision}
      onFetchModels={fetchModels}
      fonts={fonts}
      onRetryFont={() => {
        // 先让宿主清掉重试计时并重新开始，再立刻问一次状态，界面不必等到下一轮轮询。
        void mn.call("fontRetry", {}).then(refreshFonts).catch(refreshFonts);
      }}
    />
  );
}
