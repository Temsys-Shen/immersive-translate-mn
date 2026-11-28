// 补字字体的网页侧执行器：向宿主询问下载进度，就绪后从媒体路由取回字体字节。
//
// /media/<键> 与 /translate/device 同属面板本地路由，只有面板网页能访问。
// 字体约 15 MB，走媒体缓存而不是 JSON 或 post()，避免序列化开销。

type FontState = { status?: string; bytes?: number; media?: boolean; error?: string };

const POLL_INTERVAL_MS = 1500;
// 宿主判定下载失败后会隔十分钟自己再试，面板放慢节奏继续问即可。
const RETRY_INTERVAL_MS = 60000;
const MEDIA_URL = "/media/cjk-font";

function bridgeReady(): boolean {
  return typeof mn !== "undefined" && typeof mn.call === "function";
}

function report(message: string): void {
  if (typeof mn !== "undefined" && typeof mn.log === "function") mn.log("[font]", message);
}

// 字体只装配一次：取到字节后交给渲染层，本轮会话不再轮询。
export function startFontRunner(onReady: (font: Uint8Array) => void): () => void {
  const owner = "font-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  let stopped = false;
  let timer = 0;
  let done = false;

  function schedule(delay = POLL_INTERVAL_MS): void {
    if (stopped || done) return;
    timer = globalThis.setTimeout(() => { void tick(); }, delay);
  }

  async function load(state: FontState): Promise<void> {
    const response = await fetch(MEDIA_URL);
    if (!response.ok) throw new Error("字体读取失败：状态 " + response.status);
    const bytes = new Uint8Array(await response.arrayBuffer());
    // 首字节是 TrueType 的 0x00010000、'true' 或 'OTTO'：拿到 HTML 错误页时不要装进引擎。
    const magic = bytes.length > 4
      ? ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0
      : 0;
    if (!bytes.length || (magic !== 0x00010000 && magic !== 0x4f54544f && magic !== 0x74727565)) {
      done = true;
      report("invalid bytes=" + bytes.length + " magic=" + magic.toString(16));
      await mn.call("fontReject", { reason: "字体文件无效" }).catch(() => undefined);
      return;
    }
    done = true;
    onReady(bytes);
    report("loaded bytes=" + bytes.length + " host=" + String(state.bytes || 0));
    await mn.call("fontLoaded", { owner }).catch(() => undefined);
  }

  async function tick(): Promise<void> {
    if (stopped || done || !bridgeReady()) return;
    try {
      const state = await mn.call<FontState>("fontState", {});
      if (state?.status === "ready" && state.media) {
        await load(state);
        return;
      }
      // 两个下载源都失败：宿主隔十分钟自己重试，面板放慢节奏继续问。
      if (state?.status === "failed") {
        report("failed " + String(state.error || ""));
        schedule(RETRY_INTERVAL_MS);
        return;
      }
    } catch (error) {
      report("tick.failed " + String((error as Error).message || error));
    }
    schedule();
  }

  void tick();

  return () => {
    stopped = true;
    globalThis.clearTimeout(timer);
  };
}
