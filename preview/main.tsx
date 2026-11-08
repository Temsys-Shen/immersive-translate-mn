import { createRoot } from "react-dom/client";

import { App } from "../src/App";
import "../src/app.css";
import "./preview.css";

const SAMPLE_STATE = {
  settings: {
    enabled: true,
    provider: "auto",
    minScale: 0.55,
    panelMode: "workspace",
  },
  status: {
    enabled: true,
    page: 12,
    totalBlocks: 18,
    translatedBlocks: 15,
    clippedBlocks: 1,
    pending: 3,
    provider: "auto",
    lastError: "",
    cachePages: 7,
  },
  immersive: true,
};

function installMock() {
  const rootElement = document.documentElement;
  const mode = new URLSearchParams(location.search).get("mode") === "mini" ? "mini" : "workspace";
  rootElement.dataset.mode = mode;
  SAMPLE_STATE.settings.panelMode = mode;
  const api = {
    currentMode: mode,
    theme: "light",
    call: () => Promise.resolve(SAMPLE_STATE),
    mode: (next: string) => {
      rootElement.dataset.mode = next;
    },
    size: () => undefined,
    fit: () => undefined,
    close: () => undefined,
  };
  Object.assign(globalThis, { mn: api });
}

installMock();

const root = document.getElementById("root");
if (!root) throw new Error("缺少挂载点");
createRoot(root).render(
  <div className="preview-frame">
    <App />
  </div>,
);
