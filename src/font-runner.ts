// 补字字体的网页侧执行器：向宿主询问目标语言需要的字体，就绪后从媒体路由取回字节。
//
// /media/<键> 与 /translate/device 同属面板本地路由，只有面板网页能访问。
// 单款字体十几兆，走媒体缓存而不是 JSON 或 post()，避免序列化开销。

export type FontEntry = {
  id: string;
  family?: string;
  label?: string;
  status?: string;
  bytes?: number;
  error?: string;
  media?: boolean;
  key?: string;
};

export type FontSnapshot = {
  entries: FontEntry[];
  pending: boolean;
  failed: boolean;
  // 状态指纹：内容不变时不通知订阅者。
  stamp: string;
};

type FontState = { generation?: number; entries?: FontEntry[]; error?: string };

const POLL_ACTIVE_MS = 2000;
const POLL_IDLE_MS = 3000;
const POLL_FAILED_MS = 60000;

const EMPTY: FontSnapshot = { entries: [], pending: false, failed: false, stamp: "" };

let current: FontSnapshot = EMPTY;
const listeners = new Set<(snapshot: FontSnapshot) => void>();
// 重试入口需要立刻再问一次：失败后轮询间隔放慢，不主动催会等到下一轮。
let pollNow: (() => void) | null = null;

export function fontSnapshot(): FontSnapshot {
  return current;
}

export function subscribeFonts(listener: (snapshot: FontSnapshot) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// 立即重新询问字体状态，供界面上的重试入口调用。
export function refreshFonts(): void {
  pollNow?.();
}

function bridgeReady(): boolean {
  return typeof mn !== "undefined" && typeof mn.call === "function";
}

function report(message: string): void {
  if (typeof mn !== "undefined" && typeof mn.log === "function") mn.log("[font]", message);
}

// 首字节是 TrueType 的 0x00010000、'true' 或 'OTTO'：拿到 HTML 错误页时不要装进引擎。
function isFontBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  const magic = ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0;
  return magic === 0x00010000 || magic === 0x4f54544f || magic === 0x74727565;
}

function snapshotOf(entries: FontEntry[]): FontSnapshot {
  const pending = entries.some((entry) => entry.status === "pending" || entry.status === "idle");
  const failed = entries.some((entry) => entry.status === "failed");
  const stamp = entries.map((entry) => [entry.id, entry.status, entry.error].join(":")).join(",");
  return { entries, pending, failed, stamp };
}

function apply(next: FontSnapshot): void {
  if (next.stamp === current.stamp) return;
  current = next;
  listeners.forEach((listener) => { listener(next); });
}

export function startFontRunner(onReady: (id: string, bytes: Uint8Array) => void): () => void {
  const owner = "font-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  const loaded = new Set<string>();
  // 内容无效的字体本轮不再重试：宿主会清掉文件，十分钟后重新下载。
  const rejected = new Set<string>();
  let stopped = false;
  let timer = 0;

  function schedule(delay: number): void {
    if (stopped) return;
    globalThis.clearTimeout(timer);
    timer = globalThis.setTimeout(() => { void tick(); }, delay);
  }

  async function load(entry: FontEntry): Promise<void> {
    const response = await fetch("/media/" + (entry.key || "font-" + entry.id));
    if (!response.ok) throw new Error("字体读取失败：状态 " + response.status);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!isFontBytes(bytes)) {
      rejected.add(entry.id);
      report("invalid id=" + entry.id + " bytes=" + bytes.length);
      await mn.call("fontReject", { id: entry.id, reason: "字体文件无效" }).catch(() => undefined);
      return;
    }
    loaded.add(entry.id);
    onReady(entry.id, bytes);
    report("loaded id=" + entry.id + " bytes=" + bytes.length + " host=" + String(entry.bytes || 0));
    await mn.call("fontLoaded", { id: entry.id, owner }).catch(() => undefined);
  }

  async function tick(): Promise<void> {
    if (stopped || !bridgeReady()) return;
    let delay = POLL_IDLE_MS;
    try {
      const state = await mn.call<FontState>("fontState", {});
      const entries = Array.isArray(state?.entries) ? state.entries : [];
      apply(snapshotOf(entries));
      for (const entry of entries) {
        if (entry.status !== "ready" || !entry.media) continue;
        if (loaded.has(entry.id) || rejected.has(entry.id)) continue;
        await load(entry);
      }
      // 正在下载时问得勤一些，失败时放慢：宿主自己会在十分钟后重试。
      if (entries.some((entry) => entry.status === "pending")) delay = POLL_ACTIVE_MS;
      else if (entries.some((entry) => entry.status === "failed")) delay = POLL_FAILED_MS;
    } catch (error) {
      report("tick.failed " + String((error as Error).message || error));
    }
    schedule(delay);
  }

  pollNow = () => { schedule(0); };
  void tick();

  return () => {
    stopped = true;
    pollNow = null;
    globalThis.clearTimeout(timer);
  };
}
