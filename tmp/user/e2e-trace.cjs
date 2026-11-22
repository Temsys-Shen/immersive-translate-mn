// 端到端验证：用真实 native 模块跑一遍 PageTranslate 链路，确认埋点输出。
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const logs = [];
const context = vm.createContext({
  console: { log: (line) => logs.push(String(line)) },
  Math, Number, String, Object, Array, Error, Boolean, isFinite, JSON, RegExp, Date,
  Promise, setTimeout,
  NSUserDefaults: { standardUserDefaults: () => ({ stringForKey: () => "1" }) },
  MNITTranslationKeys: { hash: () => "hash" },
  MNITPageRaster: {
    capture: () => ({ image: {}, width: 878, height: 1200 }),
    toRaster: () => Promise.resolve({ image: {}, width: 878, height: 1200 }),
    cropToBand: () => Promise.resolve({ image: {}, width: 878, height: 600 }),
  },
  MNITVision: {
    translate: () => Promise.resolve({
      blocks: [
        { bbox: { x: 0.1, y: 0.1, width: 0.8, height: 0.06 }, type: "text", translation: "第一段" },
        { bbox: { x: 0.1, y: 0.2, width: 0.8, height: 0.06 }, type: "text", translation: "第二段" },
      ],
      truncated: false,
    }),
  },
  MNITLayoutCorrect: { refine: (blocks) => blocks },
  MNITPageComposer: { compose: () => Promise.resolve({ composed: true }) },
});
for (const name of ["Trace", "Trace", "PageBands", "PageTranslate"]) {
  const file = path.join(root, "native", name + ".js");
  if (fs.existsSync(file)) vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: name });
}

const engine = context.MNITPageTranslate.create({
  getSettings: () => ({
    mode: "precise", visionApi: "openai", visionBaseUrl: "http://x/v1",
    visionModel: "m", visionApiKey: "k", imageMaxEdge: 1600,
    precisionLevel: "standard", sourceLang: "auto", targetLang: "zh",
  }),
  getWindow: () => null,
  imageCache: { key: () => "k", read: () => null, write: () => true },
  imageView: { show: () => undefined },
  notify: () => undefined,
});

engine.request({ docMd5: "doc", pageNo: 40, pageView: {}, bounds: {} });

setTimeout(() => {
  console.log("=== TRACE LINES ===");
  logs.forEach((line) => console.log(line));
  console.log("=== COUNT ===", logs.length);
}, 60);
