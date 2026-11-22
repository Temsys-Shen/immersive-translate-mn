// 把文本层的片段与译文拼成 Typst 文档。
// 页面尺寸直接用像素值，渲染时按 1 像素 1 点处理，输出画布与页面栅格同尺寸。
//
// 合成顺序：
// 1. 擦除块铺白底，清掉原文；
// 2. 译文块按原坐标绘制；
// 3. 公式块用蒙版从原始页面图取回像素，覆盖在译文之上。

export type PageBlock = {
  id?: string;
  kind?: string;
  text?: string;
  translation?: string;
  typst?: string;
  rect: { x: number; y: number; width: number; height: number };
  size?: number;
};

function escapeTypst(text: string): string {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/#/g, "\\#")
    .replace(/\*/g, "\\*")
    .replace(/_/g, "\\_")
    .replace(/\$/g, "\\$")
    .replace(/@/g, "\\@")
    .replace(/</g, "\\<")
    .replace(/>/g, "\\>")
    .replace(/~/g, "\\~")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/`/g, "\\`");
}

// 中文按一字宽、西文按半字宽估算。
function textWidth(text: string): number {
  let width = 0;
  for (const char of String(text || "")) {
    width += /[\u3000-\u9fff\uff00-\uffef]/.test(char) ? 1 : 0.52;
  }
  return width;
}

// 译文按原框宽度缩排：字号从基准值往下试，容纳行数不超过框高。
export function fontSizeFor(text: string, width: number, height: number, base: number): number {
  const start = Math.max(6, Math.min(base || 12, height));
  for (let size = start; size >= 5.5; size -= 0.5) {
    const perLine = Math.max(1, Math.floor(width / size));
    const lines = Math.max(1, Math.ceil(textWidth(text) / perLine));
    if (lines * size * 1.32 <= height) return size;
  }
  return 5.5;
}

const MATH_SYMBOLS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", zeta: "ζ", eta: "η", theta: "θ",
  iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ",
  tau: "τ", upsilon: "υ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  in: "∈", notin: "∉", subseteq: "⊆", subset: "⊂", supseteq: "⊇", cup: "∪", cap: "∩", emptyset: "∅",
  to: "→", rightarrow: "→", leftarrow: "←", mapsto: "↦", times: "×", cdot: "·", pm: "±",
  le: "≤", ge: "≥", neq: "≠", approx: "≈", equiv: "≡", forall: "∀", exists: "∃",
  top: "⊤", bot: "⊥", ldots: "…", cdots: "⋯",
};

function sanitizeMath(source: string): string {
  return String(source || "").replace(/\$([^$]+)\$/g, (_match, body: string) => {
    let text = String(body);
    text = text.replace(/\\([a-zA-Z]+)/g, (_m, name: string) => MATH_SYMBOLS[name] ?? "");
    text = text.replace(/[{}]/g, "");
    return text;
  });
}

function blockBody(block: PageBlock): string {
  if (block.kind === "rich") return String(block.typst || "").trim();
  const raw = sanitizeMath(String(block.translation || "").trim());
  const lines = raw.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return "";
  return lines.map(escapeTypst).join("\\ ");
}

function richTextEstimate(source: string): string {
  return String(source || "")
    .replace(/#raw\s*\(\s*"((?:\\.|[^"\\])*)"\s*\)/g, (_match, value: string) => value.replace(/\\"/g, '"'))
    .replace(/#(?:strong|emph|linebreak)\s*|[*_`$]/g, "")
    .replace(/[\u005B\u005D]/g, "")
    .replace(/\\([A-Za-z]+)/g, "$1")
    .replace(/\\([\\{}])/g, "$1");
}

function richFontSizeFor(source: string, width: number, height: number, base: number): number {
  const lines = richTextEstimate(source).split(/\n+/);
  const lineWidths = lines.map(textWidth);
  const requiredLines = lineWidths.reduce((count, lineWidth) =>
    count + Math.max(1, Math.ceil(lineWidth / Math.max(1, width / Math.max(5.5, base || 12)))), 0);
  const bounded = Math.min(base || 12, height, width / Math.max(1, ...lineWidths) * Math.max(5.5, base || 12));
  return Math.max(5.5, Math.min(bounded, height / Math.max(1, requiredLines) / 1.32));
}

// 合成顺序：擦除块铺白底，译文块按原坐标绘制，公式块从原图取回像素。
export function buildTypstDocument(job: {
  width: number;
  height: number;
  blocks: PageBlock[];
  imageName?: string;
}): string {
  const width = Math.max(1, Math.round(job.width));
  const height = Math.max(1, Math.round(job.height));
  const parts: string[] = [];
  parts.push("#set page(width: " + width + "pt, height: " + height + "pt, margin: 0pt, fill: none)");
  parts.push('#set text(size: 11pt, lang: "zh", fallback: true)');
  parts.push("#set list(indent: 0pt, body-indent: 0.55em)");
  for (const block of job.blocks || []) {
    if (!block) continue;
    const rect = block.rect;
    if (!rect || rect.width <= 0 || rect.height <= 0) continue;
    if (block.kind === "keep") continue;
    if (block.kind === "erase") {
      // 擦除区略微外扩，覆盖字符边缘的抗锯齿残影。
      const pad = 1.2;
      parts.push(
        "#place(top + left, dx: " + (rect.x - pad).toFixed(2) + "pt, dy: " + (rect.y - pad).toFixed(2) + "pt, " +
          "rect(width: " + (rect.width + pad * 2).toFixed(2) + "pt, height: " + (rect.height + pad * 2).toFixed(2) + "pt, fill: rgb(\"#ffffff\")))",
      );
      continue;
    }
    const body = blockBody(block);
    if (!body) continue;
    const base = block.size || rect.height;
    const size = block.kind === "rich"
      ? richFontSizeFor(body, rect.width, rect.height, base)
      : fontSizeFor(String(block.translation || ""), rect.width, rect.height, base);
    parts.push(
      "#place(top + left, dx: " + rect.x.toFixed(2) + "pt, dy: " + rect.y.toFixed(2) + "pt, " +
        "block(width: " + rect.width.toFixed(2) + "pt, height: " + rect.height.toFixed(2) + "pt, clip: true)[" +
        "#set text(size: " + size.toFixed(1) + "pt)\n" +
        // 行距与 fontSizeFor 的 1.32 倍判定保持一致：0.32em 行距加 1em 字号等于 1.32em 行高。
        "#set par(justify: " + (block.kind === "body" ? "true" : "false") + ", leading: 0.32em)\n" +
        body + "])",
    );
  }
  return parts.join("\n");
}

// 公式块从原始页面图取回像素。用蒙版限定取回区域，再画回原位。
export function buildRestoreSvg(job: {
  width: number;
  height: number;
  base64Image: string;
  blocks: PageBlock[];
}): string {
  const width = Math.max(1, Math.round(job.width));
  const height = Math.max(1, Math.round(job.height));
  const mime = job.base64Image.indexOf("iVBOR") === 0 ? "png" : "jpeg";
  const clips: string[] = [];
  const uses: string[] = [];
  job.blocks.forEach((block, index) => {
    if (!block || block.kind !== "restore") return;
    const rect = block.rect;
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const id = "m" + index;
    clips.push('<clipPath id="' + id + '"><rect x="' + rect.x.toFixed(2) + '" y="' + rect.y.toFixed(2)
      + '" width="' + rect.width.toFixed(2) + '" height="' + rect.height.toFixed(2) + '"/></clipPath>');
    uses.push('<image href="data:image/' + mime + ';base64,' + job.base64Image
      + '" x="0" y="0" width="' + width + '" height="' + height + '" clip-path="url(#' + id + ')"/>');
  });
  if (!uses.length) return "";
  return '<defs>' + clips.join("") + '</defs>' + uses.join("");
}
