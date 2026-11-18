import { useMemo, useState } from "react";

import type { GlossaryState } from "./bridge";
import { IconArrowLeft, IconPlus, PowerSwitch } from "./controls";
import {
  buildGlossarySets,
  findSet,
  type GlossaryEntryView,
  type GlossarySetView,
} from "./glossary";

type GlossaryPageProps = {
  state: GlossaryState;
  busy: boolean;
  error: string;
  rootRef: (element: HTMLElement | null) => void;
  onBack: () => void;
  onToggle: (entry: GlossaryEntryView, enabled: boolean) => void;
  onSave: (original: GlossaryEntryView | null, entry: GlossaryEntryView) => void;
  onDelete: (entry: GlossaryEntryView) => void;
  onRestore: (entry: GlossaryEntryView) => void;
  onSetActive: (setId: string) => void;
};

function matches(entry: GlossaryEntryView, query: string): boolean {
  if (!query) return true;
  const needle = query.toLowerCase();
  return (
    entry.source.toLowerCase().includes(needle) ||
    entry.target.toLowerCase().includes(needle)
  );
}

function blankEntry(set: GlossarySetView): GlossaryEntryView {
  return {
    setId: set.id,
    source: "",
    target: "",
    caseSensitive: false,
    wholeWord: true,
    enabled: true,
    origin: "custom",
    modified: false,
  };
}

export function GlossaryPage({
  state,
  busy,
  error,
  rootRef,
  onBack,
  onToggle,
  onSave,
  onDelete,
  onRestore,
  onSetActive,
}: GlossaryPageProps) {
  const sets = useMemo(() => buildGlossarySets(state.entries), [state.entries]);
  const [selectedSetId, setSelectedSetId] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<GlossaryEntryView | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<GlossaryEntryView | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // 当前查看的术语集与“用于翻译”的术语集分开，切换查看不改变生效范围。
  // 未手动选择时的回退在渲染期推导，避免在 effect 里同步 setState。
  const selected =
    findSet(sets, selectedSetId) ??
    findSet(sets, state.activeSetId) ??
    sets[0];
  const active = Boolean(selected && selected.id === state.activeSetId);
  const visible = useMemo(() => {
    if (!selected) return [];
    return selected.entries.filter((entry) => matches(entry, query));
  }, [selected, query]);

  const openEditor = (entry: GlossaryEntryView) => {
    setEditing(entry);
    setDraft({ ...entry });
    setCreating(false);
    setConfirmDelete(false);
  };

  const openCreator = () => {
    if (!selected) return;
    const blank = blankEntry(selected);
    setEditing(blank);
    setDraft(blank);
    setCreating(true);
    setConfirmDelete(false);
  };

  if (editing && draft) {
    const official = draft.origin === "official" && !creating;
    const canRestore = official && draft.modified;
    const canSave = Boolean(
      draft.source.trim() && (!draft.enabled || draft.target.trim()),
    );
    return (
      <main className="workspace" ref={rootRef}>
        <section className="band band-first">
          <div className="head">
            <div className="head-leading">
              <button
                type="button"
                className="icon-button"
                onClick={() => setEditing(null)}
                aria-label="返回术语列表"
                title="返回术语列表"
              >
                <IconArrowLeft />
              </button>
              <h1>{creating ? "新增术语" : "编辑术语"}</h1>
            </div>
          </div>
        </section>

        <section className="band">
          <div className="field">
            <label className="field-label" htmlFor="glossary-source">原文</label>
            <input
              id="glossary-source"
              className="text-input"
              type="text"
              value={draft.source}
              maxLength={200}
              disabled={busy || official}
              onChange={(event) => setDraft({ ...draft, source: event.target.value })}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="glossary-target">译文</label>
            <input
              id="glossary-target"
              className="text-input"
              type="text"
              value={draft.target}
              maxLength={200}
              disabled={busy}
              onChange={(event) => setDraft({ ...draft, target: event.target.value })}
            />
          </div>
          <div className="field field-row">
            <span className="field-label">区分大小写</span>
            <PowerSwitch
              on={draft.caseSensitive}
              label="区分大小写"
              disabled={busy}
              onClick={() => setDraft({ ...draft, caseSensitive: !draft.caseSensitive })}
            />
          </div>
          <div className="field field-row">
            <span className="field-label">整词匹配</span>
            <PowerSwitch
              on={draft.wholeWord}
              label="整词匹配"
              disabled={busy}
              onClick={() => setDraft({ ...draft, wholeWord: !draft.wholeWord })}
            />
          </div>
        </section>

        {error ? <section className="band"><p className="notice notice-error">{error}</p></section> : null}

        <section className="band band-actions">
          {draft.origin === "custom" && !creating ? (
            <button
              type="button"
              className={confirmDelete ? "button button-danger" : "button"}
              disabled={busy}
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  return;
                }
                onDelete(draft);
                setEditing(null);
              }}
            >
              {confirmDelete ? "确认删除" : "删除"}
            </button>
          ) : null}
          {canRestore ? (
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => {
                onRestore(draft);
                setEditing(null);
              }}
            >
              恢复默认
            </button>
          ) : null}
          <button
            type="button"
            className="button button-primary"
            disabled={busy || !canSave || !state.available}
            onClick={() => {
              onSave(creating ? null : editing, draft);
              setEditing(null);
            }}
          >
            保存
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="workspace" ref={rootRef}>
      <section className="band band-first">
        <div className="head">
          <div className="head-leading">
            <button
              type="button"
              className="icon-button"
              onClick={onBack}
              aria-label="返回工作区"
              title="返回工作区"
            >
              <IconArrowLeft />
            </button>
            <h1>术语</h1>
          </div>
        </div>
      </section>

      <section className="band band-glossary">
        <div className="glossary-body">
          <aside className="glossary-side">
            <input
              className="text-input glossary-search"
              type="search"
              value={query}
              placeholder="搜索"
              aria-label="搜索术语"
              disabled={!state.available}
              onChange={(event) => setQuery(event.target.value)}
            />
            <div className="glossary-nav">
              {sets.map((set) => {
                const used = state.activeSetId === set.id;
                return (
                  <button
                    key={set.id}
                    type="button"
                    className={selected?.id === set.id ? "nav-item nav-item-on" : "nav-item"}
                    aria-pressed={selected?.id === set.id}
                    title={used ? `${set.label}，当前用于翻译` : set.label}
                    onClick={() => setSelectedSetId(set.id)}
                  >
                    {used ? <span className="nav-dot" aria-hidden="true" /> : null}
                    <span className="nav-label">{set.label}</span>
                    <span className="nav-count num">{set.count}</span>
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="glossary-pane">
            {error ? <p className="notice notice-error">{error}</p> : null}
            {!state.available ? (
              <p className="glossary-empty">当前没有可用的术语表范围</p>
            ) : null}
            {selected ? (
              <>
                <div className="glossary-pane-head">
                  <h2 className="glossary-set-name" title={selected.label}>{selected.label}</h2>
                  <span className="glossary-use-label">启用</span>
                  <PowerSwitch
                    on={active}
                    label={`${selected.label}用于翻译`}
                    disabled={busy || !state.available}
                    onClick={() => onSetActive(active ? "" : selected.id)}
                  />
                  <button
                    type="button"
                    className="icon-button glossary-add-entry"
                    aria-label="新增术语"
                    title="新增术语"
                    disabled={busy || !state.available}
                    onClick={openCreator}
                  >
                    <IconPlus />
                  </button>
                </div>

                {visible.length ? (
                  <div className="glossary-list">
                    {visible.map((entry) => (
                      <div className="glossary-row" key={`${entry.setId}:${entry.source}`}>
                        <button
                          type="button"
                          className="glossary-pair"
                          onClick={() => openEditor(entry)}
                          title={`${entry.source} → ${entry.target}`}
                        >
                          <span className="glossary-source">{entry.source}</span>
                          <span className="glossary-target">{entry.target}</span>
                        </button>
                        <button
                          type="button"
                          className={entry.enabled ? "mini-switch mini-switch-on" : "mini-switch"}
                          aria-pressed={entry.enabled}
                          aria-label={`启用术语 ${entry.source}`}
                          disabled={busy || !state.available}
                          onClick={() => onToggle(entry, !entry.enabled)}
                        >
                          <span className="mini-switch-knob" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="glossary-empty">
                    {query
                      ? "没有匹配的术语"
                      : (selected.custom ? "还没有自定义术语" : "当前术语集没有术语")}
                  </p>
                )}
              </>
            ) : (
              <p className="glossary-empty">没有可用的术语集</p>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
