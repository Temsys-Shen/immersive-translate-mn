import catalog from "./data/official-glossary.json";
import type { GlossaryEntryConfig } from "./bridge";

export const CUSTOM_SET_ID = "custom";
export const CUSTOM_SET_LABEL = "自定义";

export interface GlossarySetView {
  id: string;
  label: string;
  count: number;
  custom: boolean;
  entries: GlossaryEntryView[];
}

export interface GlossaryEntryView extends GlossaryEntryConfig {
  origin: "official" | "custom";
  modified: boolean;
  defaultTarget?: string;
}

type OfficialSet = {
  id: string;
  label: string;
  entries: [string, string][];
};

const OFFICIAL_SETS = (catalog as unknown as { sets: OfficialSet[] }).sets;

function keyOf(source: string): string {
  return source.toLowerCase();
}

function applyOverride(
  base: GlossaryEntryView,
  override: GlossaryEntryConfig,
): GlossaryEntryView {
  return {
    ...base,
    target: override.target || base.target,
    caseSensitive: override.caseSensitive,
    wholeWord: override.wholeWord,
    enabled: override.enabled,
    modified: true,
  };
}

function mergeSet(
  id: string,
  label: string,
  official: [string, string][],
  configs: GlossaryEntryConfig[],
  custom: boolean,
): GlossarySetView {
  const overrides = new Map<string, GlossaryEntryConfig>();
  configs.forEach((entry) => {
    if (entry.setId === id) overrides.set(keyOf(entry.source), entry);
  });
  const entries: GlossaryEntryView[] = [];
  const used = new Set<string>();
  official.forEach(([source, target]) => {
    const key = keyOf(source);
    const base: GlossaryEntryView = {
      setId: id,
      source,
      target,
      caseSensitive: false,
      wholeWord: true,
      enabled: true,
      origin: "official",
      modified: false,
      defaultTarget: target,
    };
    const override = overrides.get(key);
    entries.push(override ? applyOverride(base, override) : base);
    used.add(key);
  });
  configs.forEach((config) => {
    const key = keyOf(config.source);
    if (config.setId !== id || used.has(key)) return;
    used.add(key);
    entries.push({ ...config, origin: "custom", modified: false });
  });
  return { id, label, custom, entries, count: entries.length };
}

export function buildGlossarySets(configs: GlossaryEntryConfig[]): GlossarySetView[] {
  const list = OFFICIAL_SETS.map((item) => (
    mergeSet(item.id, item.label, item.entries, configs, false)
  ));
  list.push(mergeSet(CUSTOM_SET_ID, CUSTOM_SET_LABEL, [], configs, true));
  return list;
}

export function findSet(
  sets: GlossarySetView[],
  setId: string,
): GlossarySetView | undefined {
  return sets.find((set) => set.id === setId);
}

export function isDefaultEntry(entry: GlossaryEntryView): boolean {
  return (
    entry.origin === "official" &&
    entry.enabled &&
    !entry.caseSensitive &&
    entry.wholeWord &&
    entry.target === (entry.defaultTarget ?? "")
  );
}

export function toConfig(entry: GlossaryEntryConfig): GlossaryEntryConfig {
  return {
    setId: entry.setId,
    source: entry.source,
    target: entry.target,
    caseSensitive: entry.caseSensitive,
    wholeWord: entry.wholeWord,
    enabled: entry.enabled,
  };
}

export function withoutEntry(
  configs: GlossaryEntryConfig[],
  setId: string,
  source: string,
): GlossaryEntryConfig[] {
  const key = keyOf(source);
  return configs.filter((entry) => (
    !(entry.setId === setId && keyOf(entry.source) === key)
  ));
}

export function withEntry(
  configs: GlossaryEntryConfig[],
  entry: GlossaryEntryView,
): GlossaryEntryConfig[] {
  const next = withoutEntry(configs, entry.setId, entry.source);
  if (isDefaultEntry(entry)) return next;
  next.push(toConfig(entry));
  return next;
}

export function officialSetCount(): number {
  return OFFICIAL_SETS.length;
}
