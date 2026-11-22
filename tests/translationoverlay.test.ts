import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

describe("TranslationOverlay", () => {
  it("将识别块读取回调传给 OverlayEngine", () => {
    let engineConfig: { getPageBlocks?: (docMd5: string, pageNo: number) => unknown } | null = null;
    const context = vm.createContext({
      MNITOverlayEngine: {
        create: (config: typeof engineConfig) => {
          engineConfig = config;
          return { attachPeek() {} };
        },
      },
      MNITPeekControl: {
        create: () => ({ handlePanGesture() {}, handleGesture() {} }),
      },
    });
    vm.runInContext(
      readFileSync(fileURLToPath(new URL("../native/TranslationOverlay.js", import.meta.url)), "utf8"),
      context,
    );
    const source = { getPageBlocks: (docMd5: string, pageNo: number) => `${docMd5}:${pageNo}` };
    const module = context as unknown as {
      MNITOverlay: { create(config: typeof source & { getSettings: () => { peekAnchor: number } }): unknown };
    };

    module.MNITOverlay.create({ ...source, getSettings: () => ({ peekAnchor: 0 }) });
    expect(engineConfig?.getPageBlocks).toBe(source.getPageBlocks);
  });
});
