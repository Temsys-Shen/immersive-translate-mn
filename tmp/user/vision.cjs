// 用当前 native/VisionProviders.js 的真实提示词调用本地视觉服务，保存原始返回。
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const ctx = vm.createContext({
  Math, Number, String, Object, Array, Error, Boolean, isFinite, JSON, RegExp,
  Promise, Date, console,
});
for (const name of ["VisionPrompt", "VisionProviders"]) {
  vm.runInContext(fs.readFileSync(path.join(root, "native", name + ".js"), "utf8"), ctx, { filename: name });
}

const imagePath = process.argv[2];
const outPath = process.argv[3];
const model = process.argv[4] || "group/ds-mm";
const endpoint = process.argv[5] || "http://127.0.0.1:3425/v1/chat/completions";

const b64 = fs.readFileSync(imagePath).toString("base64");
const mime = imagePath.endsWith(".png") ? "image/png" : "image/jpeg";
const dataUrl = "data:" + mime + ";base64," + b64;

const settings = {
  sourceLang: "auto",
  targetLang: "zh",
  visionApi: "openai",
  visionBaseUrl: "http://127.0.0.1:3425/v1",
  visionApiKey: "sk-local",
  visionModel: model,
};
const prompt = ctx.MNITVision.prompt(settings, null);
if (process.env.DUMP_PROMPT) fs.writeFileSync(outPath + ".prompt.txt", prompt);

(async () => {
  const started = Date.now();
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer sk-local" },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      }],
    }),
  });
  const text = await res.text();
  const elapsed = Date.now() - started;
  let content = "";
  try {
    const json = JSON.parse(text);
    content = json.choices && json.choices[0] && json.choices[0].message
      ? json.choices[0].message.content
      : "";
  } catch (error) {
    content = text;
  }
  fs.writeFileSync(outPath, typeof content === "string" ? content : JSON.stringify(content));
  console.log("model", model, "ms", elapsed, "chars", String(content).length);
})();
