import { readFileSync, writeFileSync } from "node:fs";

const raster = readFileSync("tmp/p30/raster.png").toString("base64");
const dataUrl = "data:image/jpeg;base64," + raster;
const prompt = [
  "You are an OCR layout analyst. Translate a scanned PDF page into zh.",
  "Detect every text region and return STRICT JSON only, no prose, no markdown fence.",
  'Schema: {"page":{"width":<px>,"height":<px>},"blocks":[{"bbox":{"x":0-1,"y":0-1,"width":0-1,"height":0-1},"type":"text|heading|title|caption|list|formula|figure|table","level":0-7,"latex":"...","original":"...","translation":"..."}]}',
  "bbox is normalized to the page with origin at the TOP-LEFT. Cover each paragraph tightly. Set level to 0 for body text, 1-6 for heading levels, 7 for small print, captions and footnotes.",
  "Keep formulas, figures and tables as their own blocks with type formula/figure/table and empty translation; put the LaTeX source of formulas in the latex field.",
  "Inside translations, wrap every inline math token with $...$ and keep the formula unchanged, never convert it to plain text or to Unicode look-alikes.",
  "Express the translation as light Markdown so emphasis survives: **bold**, *italic*, ~~strike~~, `code`, '- ' for list items. Never add headings, fences, links or tables, and never wrap a whole block in Markdown.",
  "A paragraph block must cover all its lines, formula-heavy lines included; never drop a visible text line.",
  "Source language: auto. Preserve reading order from top to bottom.",
].join("\n");

const body = JSON.stringify({
  model: "group/ds-mm",
  temperature: 0,
  messages: [{ role: "user", content: [
    { type: "text", text: prompt },
    { type: "image_url", image_url: { url: dataUrl } },
  ] }],
});
const started = Date.now();
const res = await fetch("http://127.0.0.1:3425/v1/chat/completions", {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: "Bearer magpie" },
  body,
});
const text = await res.text();
writeFileSync("tmp/p30/response.json", text);
const json = JSON.parse(text);
const content = json.choices?.[0]?.message?.content ?? "";
writeFileSync("tmp/p30/content.txt", typeof content === "string" ? content : JSON.stringify(content));
console.log("status", res.status, "ms", Date.now() - started, "len", content.length);
console.log(content.slice(0, 600));
