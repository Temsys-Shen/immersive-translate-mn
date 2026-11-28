// 设备翻译的网页侧执行器：轮询原生队列，取到任务后向 /translate/device 发请求。
//
// /translate/device 是面板本地路由，只有面板网页能访问；JavaScriptCore 环境没有 fetch。
// 因此原生侧排队、页面发请求、结果经 mn.call 回传，与渲染任务的通道形状一致。

type DeviceTask = { id?: string; owner?: string; texts?: string[]; target?: string };
type DeviceItem = { ok: boolean; text?: string; error?: string };

// 空闲时低频轮询即可：任务提交时原生侧会推一次 deviceWake，页面立即响应。
const POLL_INTERVAL_MS = 2000;
const REQUEST_TIMEOUT_MS = 15000;
const ENDPOINT = "/translate/device";

function bridgeReady(): boolean {
  return typeof mn !== "undefined" && typeof mn.call === "function";
}

function log(message: string, data: unknown): void {
  if (typeof mn !== "undefined" && typeof mn.log === "function") mn.log("[device]", message, data);
}

// 宿主明确表示没有设备翻译入口：501 TRANSLATE_UNAVAILABLE，或该版本没有这条路由。
// 403 ADDON_NOT_ACTIVE 不在此列，它说的是插件未在学习集中启用，与设备翻译无关。
async function failureCode(response: Response): Promise<string> {
  if (response.status === 501 || response.status === 404) return "unavailable";
  if (response.status === 403) {
    try {
      const body = (await response.json()) as { error?: { code?: string } };
      if (body?.error?.code === "TRANSLATE_UNAVAILABLE") return "unavailable";
    } catch {
      // 读不到错误体时按普通失败处理。
    }
    return "inactive";
  }
  return "failed";
}

async function translateOne(text: string, target: string): Promise<DeviceItem> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const body: { text: string; target?: string } = { text };
    if (target) body.target = target;
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) return { ok: false, error: await failureCode(response) };
    const payload = (await response.json()) as { ok?: boolean; text?: string; error?: string; source?: string; target?: string };
    if (payload && payload.ok === true) return { ok: true, text: String(payload.text ?? "") };
    // 系统判定的语种写进日志：土耳其语这类误判只有在这一层看得见。
    log("item", {
      error: String(payload?.error || "failed"),
      source: String(payload?.source || ""),
      target: String(payload?.target || ""),
      head: text.replace(/\s+/g, " ").slice(0, 60),
    });
    return { ok: false, error: String(payload?.error || "failed") };
  } catch {
    return { ok: false, error: "failed" };
  } finally {
    clearTimeout(timer);
  }
}

// 只有系统版本够、宿主也接了这条路时才算可用。探测给出否定结论时才上报不可用，
// 探测本身失败（网络中断、面板正在关闭）保持原状，下次打开面板再探。
async function probeSupport(): Promise<void> {
  try {
    const response = await fetch(ENDPOINT, { method: "GET" });
    if (!response.ok) {
      if ((await failureCode(response)) === "unavailable") {
        await mn.call("deviceSupport", { supported: false });
      }
      return;
    }
    const payload = (await response.json()) as { ok?: boolean; supported?: boolean };
    if (payload?.supported === true) {
      await mn.call("deviceSupport", { supported: true });
      return;
    }
    if (payload?.supported === false) await mn.call("deviceSupport", { supported: false });
  } catch {
    // 探测失败不改动状态。
  }
}

export function startDeviceRunner(): () => void {
  const owner = "device-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  let busy = false;
  let stopped = false;

  if (bridgeReady()) {
    mn.on("deviceWake", () => { void tick(); });
  }
  void probeSupport();

  async function tick(): Promise<void> {
    if (busy || stopped || !bridgeReady()) return;
    busy = true;
    let completed = false;
    let jobId = "";
    try {
      const task = await mn.call<DeviceTask>("deviceTake", { owner });
      jobId = task?.id || "";
      if (!jobId) return;
      const texts = task.texts || [];
      const target = task.target || "";
      const items: DeviceItem[] = [];
      for (const text of texts) {
        items.push(await translateOne(String(text), target));
      }
      await mn.call("deviceDone", { id: jobId, owner, items });
      completed = true;
    } catch (error) {
      const message = String((error as Error).message || error).slice(0, 200);
      if (jobId) await mn.call("deviceFail", { id: jobId, owner, message }).catch(() => undefined);
    } finally {
      busy = false;
      if (completed && !stopped) void tick();
    }
  }

  const timer = setInterval(() => { void tick(); }, POLL_INTERVAL_MS);
  void tick();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
