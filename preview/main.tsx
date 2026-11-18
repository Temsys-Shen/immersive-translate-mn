import { createRoot } from "react-dom/client";

import { App } from "../src/App";
import "../src/app.css";
import "./preview.css";

const params = new URLSearchParams(location.search);
const testParam = params.get("visionTest");
const VISION_TEST =
  testParam === "pending"
    ? { status: "pending" as const, ok: false }
    : testParam === "pass"
      ? { status: "done" as const, ok: true, latencyMs: 820 }
      : testParam === "fail"
        ? {
            status: "done" as const,
            ok: false,
            error:
              "视觉服务请求失败：HTTP 400 {\"error\":{\"code\":null,\"message\":\"WorkBuddy: Please start a new conversation, replace the image, and try again.\"}}",
          }
        : undefined;
const SAMPLE_STATE = {
  settings: {
    enabled: true,
    provider: "auto",
    minScale: 0.55,
    panelMode: "workspace",
    mode: params.get("translation") === "precise" ? "precise" : "fast",
    visionApi: "openai",
    visionBaseUrl: "",
    visionApiKey: params.get("key") ?? "",
    visionModel: params.get("model") ?? "",
    imageMaxEdge: 1600,
    precisionLevel: "standard",
    sourceLang: "auto",
    targetLang: "zh",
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
  const mode = params.get("mode") === "mini" ? "mini" : "workspace";
  rootElement.dataset.mode = mode;
  SAMPLE_STATE.settings.panelMode = mode;
  const api = {
    currentMode: mode,
    theme: "light",
    call: () => Promise.resolve(VISION_TEST ? { ...SAMPLE_STATE, visionTest: VISION_TEST } : SAMPLE_STATE),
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
