// 无头 Chrome 渲染合成页面并截图，替代原生 UIWebView 的 takeSnapshotWithWidth。
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const input = process.argv[2];
const output = process.argv[3];
const width = Number(process.argv[4] || 1000);
const height = Number(process.argv[5] || 1400);
const budget = Number(process.argv[6] || 8000);
const profile = fs.mkdtempSync("/tmp/mnchrome-");
const args = [
  "--headless=new",
  "--disable-gpu",
  "--no-sandbox",
  "--hide-scrollbars",
  "--force-device-scale-factor=1",
  "--user-data-dir=" + profile,
  "--window-size=" + width + "," + height,
  "--screenshot=" + path.resolve(output),
  "--virtual-time-budget=" + budget,
  "file://" + path.resolve(input),
];
const child = spawn(CHROME, args, { stdio: ["ignore", "pipe", "pipe"] });
let err = "";
child.stderr.on("data", (d) => { err += d.toString(); });
child.on("exit", (code) => {
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  if (code !== 0) {
    console.error("chrome exit", code, err.slice(-800));
    process.exit(1);
  }
  console.log("shot", output, fs.statSync(path.resolve(output)).size, "bytes");
});
