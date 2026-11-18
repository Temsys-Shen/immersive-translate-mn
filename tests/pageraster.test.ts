import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type FakeImage = {
  size: { width: number; height: number };
  scale: number;
  jpegData(quality: number): { base64Encoding(): string };
};

function image(width: number, height: number): FakeImage {
  return {
    size: { width, height },
    scale: 1,
    jpegData: () => ({ base64Encoding: () => "AAA" }),
  };
}

function setup() {
  const calls: Array<{ width: number; height: number }> = [];
  const context = vm.createContext({
    Promise,
    Math,
    isFinite,
    String,
    MNITPageComposer: {
      snapshotHtml: (_html: string, width: number, height: number) => {
        calls.push({ width, height });
        return Promise.resolve(image(width, height));
      },
    },
  });
  const path = fileURLToPath(new URL("../native/PageRaster.js", import.meta.url));
  vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  const raster = (context as { MNITPageRaster: { toRaster(image: FakeImage, maxEdge: number, env: unknown): Promise<unknown> } }).MNITPageRaster;
  return { raster, calls };
}

describe("PageRaster 栅格化", () => {
  it("长边超过上限时等比缩放并复用缩放后的图片", async () => {
    const { raster, calls } = setup();
    const source = image(2000, 3000);
    const result = (await raster.toRaster(source, 1000, {})) as {
      width: number;
      height: number;
      image: unknown;
    };

    expect(calls).toEqual([{ width: 667, height: 1000 }]);
    expect(result.width).toBe(667);
    expect(result.height).toBe(1000);
    expect(result.image).not.toBe(source);
  });

  it("长边未超过上限时直接复用原图", async () => {
    const { raster, calls } = setup();
    const source = image(800, 1200);
    const result = (await raster.toRaster(source, 1600, {})) as { image: unknown };

    expect(calls).toEqual([]);
    expect(result.image).toBe(source);
  });
});
