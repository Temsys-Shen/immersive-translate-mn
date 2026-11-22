// 渲染任务的网页侧调度：轮询原生队列，取到任务后在面板进程里执行 Typst 编译。
//
// 面板网页属于独立的内容进程，长任务不占用 MarginNote 主程序。
// 编译逻辑复用 `typst/compiler-entry.ts` 打出的 TypstCompiler.js，与原生侧同一份代码。

type TakeResponse = { id?: string; job?: ComposeJob };
type ComposeJob = {
  id?: string;
  width: number;
  height: number;
  blocks: unknown[];
  base64Image: string;
};
type ComposeAssets = {
  compilerWasm: Uint8Array;
  rendererWasm: Uint8Array;
  resvgWasm: Uint8Array;
  fonts: Uint8Array[];
};

declare const MNITTypstCompiler: { compile(job: unknown): Promise<string> };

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
      const fonts = await Promise.all(FONT_FILES.map((name) => bytesOf("typst/fonts/" + name)));
      return { compilerWasm, rendererWasm, resvgWasm, fonts };
    })();
  }
  return assetsPromise;
}

async function composeJob(job: ComposeJob): Promise<string> {
  const assets = await loadAssets();
  return MNITTypstCompiler.compile({
    width: job.width,
    height: job.height,
    blocks: job.blocks,
    base64Image: job.base64Image,
    compilerWasm: assets.compilerWasm,
    rendererWasm: assets.rendererWasm,
    resvgWasm: assets.resvgWasm,
    fonts: assets.fonts,
  });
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

export function startComposeRunner(): () => void {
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
    try {
      const taken = await mn.call<TakeResponse>("composeTake", {});
      const id = taken && taken.id;
      if (!id || !taken.job) {
        return;
      }
      try {
        const started = Date.now();
        const base64 = await composeJob(taken.job);
        report("job.done id=" + id + " bytes=" + base64.length + " ms=" + (Date.now() - started));
        await mn.call("composeDone", { id, base64 });
      } catch (error) {
        const message = String((error as Error).message || error).slice(0, 300);
        report("job.failed id=" + id + " " + message);
        await mn.call("composeFail", { id, message });
      }
    } catch (error) {
      report("tick.failed " + String((error as Error).message || error));
    } finally {
      busy = false;
    }
  }

  const timer = setInterval(() => { void tick(); }, POLL_INTERVAL_MS);
  void tick();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
