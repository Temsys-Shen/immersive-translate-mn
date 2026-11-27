import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";

// Only this module generates Typst syntax. Model and glossary strings remain data.
export type MarkdownLiteral = { token: string; target: string };
export type WidthGuard = { content: string; indent: number };
export class UnsupportedMarkdown extends Error {}
const parser = new MarkdownIt({ html: true, linkify: false, typographer: false });
function literal(value: string): string { return JSON.stringify(value); }
export function markdownToTypst(markdown: string, literals: MarkdownLiteral[] = []): string {
  return parseMarkdown(markdown, literals).content;
}
// 纯文本译文（例如系统翻译的结果）按字面排版，不经过 Markdown 解析。
export function parsePlain(text: string): { content: string; guards: WidthGuard[] } {
  const source = String(text || "");
  if (!source.trim() || source.length > 24000) throw new UnsupportedMarkdown("区域内容为空或过长");
  const guards: WidthGuard[] = [];
  for (const word of source.match(/[^\s\u2e80-\u9fff\uac00-\ud7af\u{20000}-\u{323af}]+/gu) || []) {
    guards.push({ content: "#text(" + literal(word) + ")", indent: 0 });
  }
  return { content: "#text(" + literal(source) + ")", guards };
}
export function parseMarkdown(markdown: string, literals: MarkdownLiteral[] = []): { content: string; guards: WidthGuard[] } {
  let source = String(markdown || "").trim();
  if (!source || source.length > 24000 || Array.from(source).some((char) => {
    const code = char.charCodeAt(0);
    return (code < 32 && code !== 9 && code !== 10 && code !== 13) ||
      (code >= 0xe100 && code <= 0xe1ff) || (code >= 0xe300 && code <= 0xe3ff);
  })) {
    throw new UnsupportedMarkdown("Markdown 内容为空、过长或含控制字符");
  }
  // 术语占位符先换成私有区标记，再处理公式定界符。
  // 占位符与公式共用同一段文本，先剥离定界符会把两个占位符之间的正文整体吞掉。
  const literalValues: Record<string, string> = Object.create(null);
  literals.forEach((item, index) => {
    if (!item.token || source.split(item.token).length !== 2) throw new UnsupportedMarkdown("术语占位符缺失或重复");
    if (index > 255) throw new UnsupportedMarkdown("术语数量超出限制");
    const marker = String.fromCharCode(0xe100 + index);
    literalValues[marker] = String(item.target);
    source = source.replace(item.token, marker);
  });
  // 模型偶尔用 $...$ 包裹公式。定界符没有排版意义，去掉后按普通字符排版。
  source = source.replace(/\$([^$\n]+)\$/g, "$1");
  // 含公式的块整块交给模型翻译，公式按原字符或简明记号写回；
  // 这里不再拒绝公式字符，保证模型返回的数学内容可以按普通文字排版。
  function renderText(value: string): string {
    const pieces: string[] = [];
    let cursor = 0;
    value.replace(/[\uE100-\uE1ff]/g, (marker: string, offset: number) => {
      if (offset > cursor) pieces.push("#text(" + literal(value.slice(cursor, offset)) + ")");
      pieces.push("#text(" + literal(literalValues[marker] ?? marker) + ")");
      cursor = offset + marker.length;
      return marker;
    });
    if (cursor < value.length) pieces.push("#text(" + literal(value.slice(cursor)) + ")");
    return pieces.length ? pieces.join("") : "#text(" + literal(value) + ")";
  }
  function inlineContent(value: string): string {
    return value.replace(/[\uE100-\uE1ff]/g, (marker) => literalValues[marker] ?? marker);
  }
  const guards: WidthGuard[] = [];
  const indents: number[] = [];
  const styles: string[] = [];
  function guard(content: string) {
    guards.push({ content: styles.reduceRight((body, style) => "#" + style + "[" + body + "]", content), indent: indents.reduce((sum, n) => sum + n, 0) });
  }
  function render(tokens: Token[]): string {
    return tokens.map((token) => {
      switch (token.type) {
        case "inline": return render(token.children || []);
        case "text": {
          const text = token.content;
          for (const word of inlineContent(text).match(/[^\s\u2e80-\u9fff\uac00-\ud7af\u{20000}-\u{323af}]+/gu) || []) {
            guard("#text(" + literal(word) + ")");
          }
          return renderText(text);
        }
        case "code_inline": {
          const content = "#raw(" + literal(inlineContent(token.content)) + ")";
          guard(content);
          return content;
        }
        case "softbreak": return " ";
        case "hardbreak": return "#linebreak()";
        case "strong_open": styles.push("strong"); return "#strong[";
        case "em_open": styles.push("emph"); return "#emph[";
        case "strong_close": case "em_close": styles.pop(); return "]";
        case "paragraph_open": return "";
        case "paragraph_close": return token.hidden ? "" : "#parbreak()\n";
        case "bullet_list_open": indents.push(1); return "#list(\n";
        case "ordered_list_open": indents.push(1.5); return "#enum(start: " + Number(token.attrGet("start") || 1) + ",\n";
        case "bullet_list_close": case "ordered_list_close": indents.pop(); return ")\n";
        case "list_item_open": return "[";
        case "list_item_close": return "],\n";
        default: throw new UnsupportedMarkdown("Markdown 结构不受支持：" + token.type);
      }
    }).join("");
  }
  return { content: render(parser.parse(source, {})), guards };
}
