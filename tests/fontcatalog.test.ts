import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Entry = {
  id: string;
  family: string;
  file: string;
  languages: string[];
  minBytes: number;
  sources: string[];
  promote?: boolean;
  rtl?: boolean;
};

type Catalog = {
  BASE_STACK: string[];
  FONTS: Entry[];
  byId(id: string): Entry | null;
  entryForLanguage(code: string): Entry | null;
  forLanguages(codes: string[]): Entry[];
  stackFor(code: string, loadedIds: string[]): string;
  directionFor(code: string): string;
  labelOf(code: string): string;
};

function load(): Catalog {
  const context = vm.createContext({ String, Boolean, Array, Object });
  const path = fileURLToPath(new URL("../native/FontCatalog.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  return (context as unknown as { MNITFontCatalog: Catalog }).MNITFontCatalog;
}

const catalog = load();

// 下载源按域名归族：境内与境外都要有可用的族。
function families(sources: string[]): string[] {
  const out = new Set<string>();
  for (const source of sources) {
    if (source.includes("gstatic.cn")) out.add("gstatic");
    else if (source.includes("jsdelivr.net")) out.add("jsdelivr");
    else if (source.includes("unpkg.com")) out.add("unpkg");
    else out.add("other");
  }
  return Array.from(out).sort();
}

describe("语言与字体的对应", () => {
  it("简体与繁体共用一款补字字体", () => {
    expect(catalog.forLanguages(["zh-Hans"]).map((entry) => entry.id)).toEqual(["zh"]);
    expect(catalog.forLanguages(["zh-Hant"]).map((entry) => entry.id)).toEqual(["zh"]);
  });

  it("韩语、日语、阿拉伯语各有一款字体", () => {
    expect(catalog.forLanguages(["ko"]).map((entry) => entry.id)).toEqual(["ko"]);
    expect(catalog.forLanguages(["ja"]).map((entry) => entry.id)).toEqual(["ja"]);
    expect(catalog.forLanguages(["ar"]).map((entry) => entry.id)).toEqual(["ar"]);
  });

  it("随包字体够用的语言不需要下载", () => {
    expect(catalog.forLanguages(["en", "fr", "de", "es", "pt", "it", "ru", "auto", ""])).toEqual([]);
  });

  it("同一个语言重复出现只返回一条", () => {
    expect(catalog.forLanguages(["ja", "ja", "ko"]).map((entry) => entry.id)).toEqual(["ja", "ko"]);
  });

  it("按语言取出中文名，供界面提示使用", () => {
    expect(catalog.labelOf("ko")).toBe("韩语");
    expect(catalog.labelOf("en")).toBe("");
  });
});

describe("字体栈与书写方向", () => {
  it("字体未装载时回落基础栈", () => {
    expect(catalog.stackFor("ja", [])).toBe(`(${catalog.BASE_STACK.map((name) => `"${name}"`).join(", ")})`);
  });

  it("日文字体装载后排在最前", () => {
    const stack = catalog.stackFor("ja", ["ja"]);
    expect(stack.startsWith('("Noto Serif JP", ')).toBe(true);
    expect(stack).toContain('"Noto Serif CJK SC"');
  });

  it("韩文字体装载后排在最前", () => {
    expect(catalog.stackFor("ko", ["ko"]).startsWith('("Noto Serif KR", ')).toBe(true);
  });

  it("阿拉伯文字体装载后参与排版", () => {
    expect(catalog.stackFor("ar", ["ar"]).startsWith('("Noto Naskh Arabic", ')).toBe(true);
  });

  it("中文补字字体只补缺，不进字体栈", () => {
    expect(catalog.stackFor("zh-Hans", ["zh"])).toBe(catalog.stackFor("zh-Hans", []));
  });

  it("阿拉伯语给出从右到左的方向，其他语言不给方向", () => {
    expect(catalog.directionFor("ar")).toBe("rtl");
    expect(catalog.directionFor("ja")).toBe("");
    expect(catalog.directionFor("en")).toBe("");
  });
});

describe("下载源", () => {
  it("每款字体都有两条以上域名族，且全部走 https", () => {
    for (const entry of catalog.FONTS) {
      expect(entry.sources.length).toBeGreaterThanOrEqual(2);
      for (const source of entry.sources) expect(source.startsWith("https://")).toBe(true);
      expect(families(entry.sources).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("首个源是 Google 官方中国镜像，境内可直连", () => {
    for (const entry of catalog.FONTS) {
      expect(entry.sources[0]).toContain("fonts.gstatic.cn/");
    }
  });

  it("每款字体都有完整性下限与落盘文件名", () => {
    for (const entry of catalog.FONTS) {
      expect(entry.minBytes).toBeGreaterThan(0);
      expect(entry.file.endsWith(".ttf")).toBe(true);
      expect(entry.languages.length).toBeGreaterThan(0);
    }
  });
});
