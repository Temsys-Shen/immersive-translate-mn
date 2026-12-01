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
// 与 native/Languages.js 的清单保持一致。
const LANGUAGES = [
  { code: "en", label: "英语" },
  { code: "zh-Hans", label: "简体中文" },
  { code: "zh-Hant", label: "繁体中文" },
  { code: "ja", label: "日语" },
  { code: "ko", label: "韩语" },
  { code: "fr", label: "法语" },
  { code: "de", label: "德语" },
  { code: "es", label: "西班牙语" },
  { code: "ru", label: "俄语" },
  { code: "pt", label: "葡萄牙语" },
  { code: "it", label: "意大利语" },
  { code: "ar", label: "阿拉伯语" },
];
const TIMEOUT = params.get("timeout") === "1";
const SAMPLE_STATE = {
  settings: {
    enabled: params.get("scope") !== "selection" && params.get("scope") !== "off",
    provider: params.get("provider") ?? "bing",
    fontScale: 0.8,
    panelMode: "workspace",
    mode: params.get("translation") === "precise" ? "precise" : "fast",
    visionApi: "openai",
    visionBaseUrl: "",
    visionApiKey: params.get("key") ?? "",
    visionModel: params.get("model") ?? "",
    imageMaxEdge: 1600,
    precisionScope: "formula",
    reasoningPolicy: "auto",
    sourceLang: "en",
    targetLang: "zh-Hans",
    // 预览默认停在选区翻译，便于核对新增的分组与选项。
    selectionModel: params.get("useModel") !== "0",
    selectionPrecise: params.get("selection") === "precise",
    selectionShowTokens: params.get("tokens") === "1",
    selectionActive: params.get("scope") === "selection",
  },
  status: {
    enabled: params.get("scope") !== "selection" && params.get("scope") !== "off",
    page: 12,
    totalBlocks: 18,
    translatedBlocks: 15,
    clippedBlocks: 1,
    pending: 0,
    provider: "bing",
    lastError: TIMEOUT ? "设备翻译超时" : "",
    lastErrorCode: TIMEOUT ? "DEVICE_TIMEOUT" : "",
    cachePages: 7,
  },
  immersive: true,
  languages: LANGUAGES,
  deviceSupport: { status: "done" as const, supported: params.get("device") !== "off" },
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
