// 块级批量翻译：把抽取出的可译块交给 OpenAI 兼容接口，返回 id 到译文的映射。
// 含公式的块在原文里带 ⟦n⟧ 占位符，译文必须原样保留这些占位符。
// 结果按内容哈希缓存，重复运行不重复计费。
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { SLOT_OPEN, SLOT_CLOSE } from './paragraph.mjs';

const MODEL = process.env.TRANSLATE_MODEL || 'auto/deepseek-v4.1-flash';
const BASE_URL = process.env.TRANSLATE_BASE_URL || 'http://127.0.0.1:3425/v1';
const API_KEY = process.env.TRANSLATE_API_KEY || 'magpie';
const PROMPT_VERSION = 'typst-zh-2';
const TARGET = process.env.TRANSLATE_TARGET || '简体中文';

function hash(text) {
  return crypto.createHash('sha1').update(text).digest('hex');
}

export function cachePath(workDir) {
  return path.join(workDir, 'translate-cache.json');
}
export function loadCache(workDir) {
  try { return JSON.parse(fs.readFileSync(cachePath(workDir), 'utf8')); } catch (error) { return {}; }
}
export function saveCache(workDir, cache) {
  fs.mkdirSync(workDir, { recursive: true });
  fs.writeFileSync(cachePath(workDir), JSON.stringify(cache));
}

export function packBlocks(blocks, limit = 1800) {
  const packs = [];
  let current = [];
  let size = 0;
  for (const block of blocks) {
    const length = block.text.length;
    if (current.length && size + length > limit) { packs.push(current); current = []; size = 0; }
    current.push(block);
    size += length;
  }
  if (current.length) packs.push(current);
  return packs;
}

function systemPrompt() {
  return [
    '你是专业学术译者，负责把 PDF 段落逐块译成' + TARGET + '。',
    '要求：',
    '1. 只输出 JSON 数组，每项 {"id": "块标识", "zh": "译文"}，不得输出解释或 Markdown 代码围栏。',
    '2. 保持原文语义与术语一致；数学符号、引用编号（如 [1]、[8–10]）、URL、DOI、代码标识符原样保留。',
    '3. ' + SLOT_OPEN + '数字' + SLOT_CLOSE + ' 形式的占位符代表原文中的公式，必须原样保留，数量与顺序不变。',
    '4. 列表块保留项目符号，每个条目单独一行，使用原文的编号或符号。',
    '5. 不添加原文没有的内容，不省略原文信息。',
    '6. 译文使用现代汉语书面语，避免口语化。',
  ].join('\n');
}

async function requestOnce(blocks) {
  const body = {
    model: MODEL,
    temperature: 0,
    messages: [
      { role: 'system', content: systemPrompt() },
      { role: 'user', content: JSON.stringify(blocks.map((b) => ({ id: b.id, text: b.text, kind: b.kind }))) },
    ],
    max_tokens: 8000,
  };
  const response = await fetch(BASE_URL + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + API_KEY },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + (await response.text()).slice(0, 200));
  const json = await response.json();
  const content = json.choices && json.choices[0] && json.choices[0].message
    ? String(json.choices[0].message.content || '') : '';
  const start = content.indexOf('[');
  const end = content.lastIndexOf(']');
  if (start < 0 || end <= start) throw new Error('响应缺少 JSON 数组：' + content.slice(0, 160));
  const list = JSON.parse(content.slice(start, end + 1));
  const out = {};
  for (const item of list) {
    if (item && item.id && typeof item.zh === 'string') out[item.id] = item.zh;
  }
  return out;
}

// 检查译文是否保留了全部占位符；缺失时把原文占位符补回。
function repairSlots(text, source) {
  const pattern = new RegExp(SLOT_OPEN + '(\\d+)' + SLOT_CLOSE, 'g');
  const want = [];
  let match = pattern.exec(String(source || ''));
  while (match) { want.push(Number(match[1])); match = pattern.exec(String(source || '')); }
  if (!want.length) return text;
  const have = new Set();
  const target = new RegExp(SLOT_OPEN + '(\\d+)' + SLOT_CLOSE, 'g');
  match = target.exec(String(text || ''));
  while (match) { have.add(Number(match[1])); match = target.exec(String(text || '')); }
  const missing = want.filter((n) => !have.has(n));
  if (!missing.length) return text;
  let repaired = String(text || '').trim();
  for (const index of missing) repaired += ' ' + SLOT_OPEN + index + SLOT_CLOSE;
  return repaired;
}

export async function translateBlocks(blocks, translations, workDir, log = () => {}) {
  const cache = loadCache(workDir);
  const result = {};
  const pending = [];
  for (const block of blocks) {
    const key = hash(PROMPT_VERSION + '|' + MODEL + '|' + block.text);
    if (cache[key]) result[block.id] = repairSlots(cache[key], block.text);
    else pending.push({ block, key });
  }
  log('缓存命中 ' + (blocks.length - pending.length) + ' 块，待译 ' + pending.length + ' 块');
  const packs = packBlocks(pending.map((p) => p.block));
  for (let i = 0; i < packs.length; i += 1) {
    const pack = packs[i];
    let translated = null;
    for (let attempt = 0; attempt < 3 && !translated; attempt += 1) {
      try {
        translated = await requestOnce(pack);
      } catch (error) {
        log('第 ' + (i + 1) + ' 批第 ' + (attempt + 1) + ' 次失败：' + String(error.message || error).slice(0, 120));
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
    if (!translated) continue;
    for (const block of pack) {
      const zh = translated[block.id];
      if (!zh) continue;
      const entry = pending.find((p) => p.block.id === block.id);
      if (entry) cache[entry.key] = zh;
      result[block.id] = repairSlots(zh, block.text);
    }
    saveCache(workDir, cache);
    log('完成批次 ' + (i + 1) + '/' + packs.length);
  }
  return result;
}

if (process.argv[1] && process.argv[1].endsWith('translate.mjs')) {
  const extractFile = process.argv[2];
  const outFile = process.argv[3] || extractFile.replace(/\.json$/, '-zh.json');
  const data = JSON.parse(fs.readFileSync(extractFile, 'utf8'));
  const workDir = path.dirname(path.resolve(outFile));
  const blocks = [];
  for (const page of data.pages) {
    for (const block of page.blocks) {
      if (block.translatable) blocks.push(block);
    }
  }
  const result = await translateBlocks(blocks, {}, workDir, (m) => console.log(m));
  fs.writeFileSync(outFile, JSON.stringify({ pdf: data.pdf, translations: result }, null, 1));
  console.log('译块', Object.keys(result).length, '写入', outFile);
}
