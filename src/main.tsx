import { createRoot } from "react-dom/client";

import { App } from "./App";
import { startComposeRunner } from "./compose-runner";
import "./app.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("index.html 缺少 #root 挂载点");
}

async function start(): Promise<void> {
  try {
    if (typeof mn === "undefined" || typeof mn.call !== "function") throw new Error("Bridge not ready");
    const role = await mn.call<{ renderOnly?: boolean }>("composeRole", {});
    startComposeRunner(role?.renderOnly === true);
    if (!role?.renderOnly) createRoot(root!).render(<App />);
  } catch {
    // 网页面板可能先于原生桥接加载，重试时仍先确认宿主用途。
    setTimeout(() => { void start(); }, 250);
  }
}
void start();
