import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };

type PeekStub = {
  placed: { host: unknown; region: unknown; visible: boolean }[];
  hidden: number;
  place(host: unknown, region: unknown, visible: boolean): void;
  hide(): void;
};

type PeekHost = {
  place(peek: PeekStub, getWindow: () => unknown): boolean;
  currentDoc(getWindow: () => unknown): unknown;
};

let host: PeekHost;

function makePeek(): PeekStub {
  return {
    placed: [],
    hidden: 0,
    place(h, r, v) { this.placed.push({ host: h, region: r, visible: v }); },
    hide() { this.hidden += 1; },
  };
}

const BOUNDS: Box = { x: 0, y: 0, width: 800, height: 900 };
const PAGE: Box = { x: 0, y: 0, width: 700, height: 900 };

let docAvailable = true;
let pageVisible = true;

beforeAll(() => {
  const context = vm.createContext({
    Math, Number, String, Object, Array, Boolean, isFinite, Date,
    Application: {
      sharedInstance: () => ({
        studyController: () => ({
          readerController: { currentDocumentController: docAvailable ? { document: {}, view: {} } : null },
        }),
      }),
    },
    MNITPageFinder: {
      listPages: () => (pageVisible ? [{ pageNo: 0, view: { hidden: false, window: { tag: "window" } } }] : []),
      viewport: () => BOUNDS,
    },
    MNITOverlayBounds: {
      windowRect: () => PAGE,
      windowBounds: () => BOUNDS,
      windowOf: () => ({ tag: "window" }),
    },
    MNITOverlayRegion: {
      // 文档区比窗口窄：停靠点若取文档区，按钮就会贴着文档边缘而不是窗口边缘。
      compute: () => ({
        x: 50, y: 0, width: 600, height: 900,
        blocks: [{ x: 0, y: 0, width: 200, height: 60 }],
      }),
    },
  });
  const path = fileURLToPath(new URL("../native/PeekHost.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context);
  host = (context as unknown as { MNITPeekHost: PeekHost }).MNITPeekHost;
});

describe("PeekHost", () => {
  it("文档可用时摆放按钮", () => {
    docAvailable = true;
    pageVisible = true;
    const peek = makePeek();
    expect(host.place(peek, () => ({})).ok).toBe(true);
    expect(peek.placed).toHaveLength(1);
    expect(peek.hidden).toBe(0);
  });

  it("没有文档时隐藏按钮", () => {
    docAvailable = false;
    const peek = makePeek();
    expect(host.place(peek, () => ({})).ok).toBe(false);
    expect(peek.placed).toHaveLength(0);
    expect(peek.hidden).toBe(1);
  });

  it("没有可见页面时隐藏按钮", () => {
    docAvailable = true;
    pageVisible = false;
    const peek = makePeek();
    expect(host.place(peek, () => ({})).ok).toBe(false);
    expect(peek.hidden).toBe(1);
  });

  it("落位失败时给出原因", () => {
    docAvailable = false;
    const peek = makePeek();
    expect(host.place(peek, () => ({})).reason).toBe("no-document");
  });

  it("停靠边界取窗口而不是文档区", () => {
    docAvailable = true;
    pageVisible = true;
    const peek = makePeek();
    host.place(peek, () => ({}));
    expect(peek.placed).toHaveLength(1);
    const region = peek.placed[0].region as Box & { blocks: Box[] };
    expect(region).toEqual({
      x: BOUNDS.x, y: BOUNDS.y, width: BOUNDS.width, height: BOUNDS.height,
      blocks: [{ x: 0, y: 0, width: 200, height: 60 }],
    });
  });
});
