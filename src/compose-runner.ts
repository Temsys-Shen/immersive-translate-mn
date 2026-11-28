// 渲染任务的网页侧调度：轮询原生队列，取到任务后在面板进程里执行 Typst 编译。
//
// 面板网页属于独立的内容进程，长任务不占用 MarginNote 主程序。
// 编译逻辑复用 `typst/compiler-entry.ts` 打出的 TypstCompiler.js，与原生侧同一份代码。

type TakeResponse = { id?: string; job?: ComposeJob; deadline?: number };
type ComposeJob = {
  id?: string;
  width: number;
  height: number;
  blocks: unknown[];
  base64Image: string;
  region?: unknown;
  sourceKey?: string;
};
type ComposeAssets = {
  compilerWasm: Uint8Array;
  rendererWasm: Uint8Array;
  resvgWasm: Uint8Array;
  fonts: Uint8Array[];
};

type ComposeResult = string | { skipped: true; reason: string };
declare const MNITTypstCompiler: { compile(job: unknown): Promise<ComposeResult> };

const POLL_INTERVAL_MS = 200;
const FONT_FILES = [
  "LibertinusSerif-Regular.otf",
  "LibertinusSerif-Bold.otf",
  "LibertinusSerif-Italic.otf",
  "LibertinusSerif-BoldItalic.otf",
  "DejaVuSansMono.ttf",
  "NotoSerifCJKsc-Regular.otf",
  "STIXTwoMath.otf",
];

let assetsPromise: Promise<ComposeAssets> | null = null;
let loadedAssets: ComposeAssets | null = null;
let baseFonts: Uint8Array[] = [];
// 补字字体在运行时按目标语言下载。键为字体标识，同一款字体重复登记不产生重复项。
const extraFonts = new Map<string, Uint8Array>();

function fontList(): Uint8Array[] {
  return baseFonts.concat(Array.from(extraFonts.values()));
}

async function bytesOf(relative: string): Promise<Uint8Array> {
  const response = await fetch(new URL(relative, new URL("../", import.meta.url)).href);
  if (!response.ok) {
    throw new Error("资源加载失败：" + relative + " 状态 " + response.status);
  }
  return new Uint8Array(await response.arrayBuffer());
}

function loadAssets(): Promise<ComposeAssets> {
  if (!assetsPromise) {
    assetsPromise = (async () => {
      const [compilerWasm, rendererWasm, resvgWasm] = await Promise.all([
        bytesOf("typst/typst_ts_web_compiler_bg.wasm"),
        bytesOf("typst/typst_ts_renderer_bg.wasm"),
        bytesOf("typst/resvg.wasm"),
      ]);
      baseFonts = await Promise.all(FONT_FILES.map((name) => bytesOf("typst/fonts/" + name)));
      loadedAssets = { compilerWasm, rendererWasm, resvgWasm, fonts: fontList() };
      return loadedAssets;
    })().catch((error) => { assetsPromise = null; throw error; });
  }
  return assetsPromise;
}

let worker: Worker | null = null;
let workerReady: Promise<Worker> | null = null;
let workerEpoch = 0;
let rejectWorkerJob: ((error: Error) => void) | null = null;
let resetAfterJob = false;
function resetWorker(): void {
  workerEpoch++;
  worker?.terminate();
  worker = null;
  workerReady = null;
  const reject = rejectWorkerJob;
  rejectWorkerJob = null;
  reject?.(new Error("渲染任务已取消"));
}
function prepareWorker(): Promise<Worker> {
  if (!workerReady) {
    const epoch = workerEpoch;
    workerReady = loadAssets().then((assets) => {
    if (epoch !== workerEpoch) throw new Error("渲染任务已取消");
    const assetRoot = new URL("../", import.meta.url);
    const created = new Worker(new URL("TypstWorker.js", assetRoot));
    worker = created;
    created.postMessage({ assets });
    return created;
  }).catch((error) => { if (epoch === workerEpoch) resetWorker(); throw error; });
  }
  return workerReady;
}
let compilerScript: Promise<void> | null = null;
function loadFallbackCompiler(): Promise<void> {
  // 固定的插件资源路径，不接收模型结果或用户输入。
  // eslint-disable-next-line no-unsanitized/method
  if (!compilerScript) compilerScript = import(/* @vite-ignore */ new URL("TypstCompiler.js", new URL("../", import.meta.url)).href)
    .then(() => undefined).catch((error) => { compilerScript = null; throw error; });
  return compilerScript;
}
async function composeJob(id: string, job: ComposeJob, deadline: number, renderOnly: boolean): Promise<ComposeResult> {
  if (typeof Worker === "undefined") {
    if (!renderOnly) throw new Error("WORKER_UNAVAILABLE");
    await loadFallbackCompiler();
    return MNITTypstCompiler.compile({ ...job, ...await loadAssets() });
  }
  // 资源加载也计入期限；超时后终止实际工作线程。
  return new Promise((resolve, reject) => {
    function finish(error?: Error, value?: ComposeResult): void {
      clearTimeout(timeout);
      rejectWorkerJob = null;
      if (error) reject(error); else resolve(value || "");
      if (resetAfterJob) { resetAfterJob = false; resetWorker(); }
    }
    const timeout = setTimeout(() => { finish(new Error("区域渲染超时")); resetWorker(); }, Math.max(1, deadline - Date.now()));
    rejectWorkerJob = (error) => finish(error);
    void prepareWorker().then((created) => {
      if (Date.now() >= deadline) return;
      created.onmessage = (event: MessageEvent<{id: string; base64?: string; skipped?: boolean; reason?: string; error?: string}>) => {
        if (event.data.id !== id) return;
        if (event.data.error) finish(new Error(event.data.error));
        else finish(undefined, event.data.skipped ? { skipped: true, reason: event.data.reason || "该区域保留原文" } : event.data.base64);
      };
      created.onerror = () => { finish(new Error("渲染工作线程加载失败")); resetWorker(); };
      created.postMessage({ id, job });
    }).catch((error: Error) => { finish(error); });
  });
}

// 字体到位后换一个工作线程：已装载的编译引擎不会重新读字体表。
// 正在渲染的任务照常收尾，空闲之后才重建，避免把渲染结果打断成失败。
export function registerExtraFont(id: string, bytes: Uint8Array): void {
  if (!id || !bytes || !bytes.length) return;
  if (extraFonts.get(id) === bytes) return;
  extraFonts.set(id, bytes);
  // 已加载的引擎资源只重建字体表：重新取一遍 27 MB 的编译器没有意义。
  if (loadedAssets) loadedAssets.fonts = fontList();
  if (rejectWorkerJob) resetAfterJob = true;
  else resetWorker();
}

// 隐藏面板可能在宿主注入桥接之前就把脚本跑起来，这里先判断桥接是否可用。
function bridgeReady(): boolean {
  return typeof mn !== "undefined" && typeof mn.call === "function";
}

function report(message: string): void {
  if (!bridgeReady()) {
    return;
  }
  void mn.call("composeLog", { message: message.slice(0, 300) }).catch(() => undefined);
}

export function startComposeRunner(renderOnly = false): () => void {
  const owner = "web-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  let busy = false;
  let stopped = false;
  report("runner.start href=" + String(globalThis.location ? globalThis.location.href : ""));

  // 宿主主动通知时立即取任务，不必等下一次轮询。
  if (bridgeReady()) {
    mn.on("composePing", () => { void tick(); });
  }

  async function tick(): Promise<void> {
    if (busy || stopped || !bridgeReady()) {
      return;
    }
    busy = true;
    let completedJob = false;
    try {
      const taken = await mn.call<TakeResponse>("composeTake", { owner, worker: typeof Worker !== "undefined", renderOnly });
      const id = taken && taken.id;
      if (!id || !taken.job) {
        return;
      }
      const heartbeat = setInterval(() => { void mn.call<{ok: boolean}>("composeHeartbeat", { id, owner }).then((result) => { if (!result.ok) resetWorker(); }).catch(() => undefined); }, 1000);
      try {
        const started = Date.now();
        const result = await composeJob(id, taken.job, taken.deadline || Date.now() + 30000, renderOnly);
        report("job.done id=" + id + " bytes=" + (typeof result === "string" ? result.length : 0) + " ms=" + (Date.now() - started));
        await mn.call("composeDone", { id, base64: typeof result === "string" ? result : "", skipped: typeof result !== "string", reason: typeof result !== "string" ? result.reason : "", owner });
      } catch (error) {
        const message = String((error as Error).message || error).slice(0, 300);
        report("job.failed id=" + id + " " + message);
        await mn.call("composeFail", { id, message, owner });
      } finally { clearInterval(heartbeat); completedJob = true; }
    } catch (error) {
      report("tick.failed " + String((error as Error).message || error));
    } finally {
      busy = false;
      if (completedJob && !stopped) void tick();
    }
  }

  const timer = setInterval(() => { void tick(); }, POLL_INTERVAL_MS);
  void tick();

  return () => {
    stopped = true;
    clearInterval(timer);
    resetWorker();
  };
}
