export type Provider = "auto" | "bing" | "google";
export type PanelMode = "workspace" | "mini";

export interface Settings {
  enabled: boolean;
  provider: Provider;
  minScale: number;
  panelMode: PanelMode;
}

export interface Status {
  enabled: boolean;
  page: number;
  totalBlocks: number;
  translatedBlocks: number;
  clippedBlocks: number;
  pending: number;
  provider: Provider;
  lastError: string;
  cachePages: number;
}

export interface AddonState {
  settings: Settings;
  status: Status | null;
  immersive: boolean;
}

export interface Bridge {
  getState(): Promise<AddonState>;
  setEnabled(enabled: boolean): Promise<AddonState>;
  setPanelMode(mode: PanelMode): Promise<AddonState>;
  updateSettings(patch: Partial<Settings>): Promise<AddonState>;
  clearCache(): Promise<AddonState>;
}

export function createBridge(): Bridge {
  return {
    getState() {
      return mn.call<AddonState>("getState");
    },
    setEnabled(enabled) {
      return mn.call<AddonState>("setEnabled", { enabled });
    },
    setPanelMode(mode) {
      return mn.call<AddonState>("setPanelMode", { mode });
    },
    updateSettings(patch) {
      return mn.call<AddonState>("updateSettings", patch);
    },
    clearCache() {
      return mn.call<AddonState>("clearCache");
    },
  };
}
