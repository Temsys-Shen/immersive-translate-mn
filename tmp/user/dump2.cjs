const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const input = path.resolve(process.argv[2]);
const outPath = path.resolve(process.argv[3]);
const id = process.argv[4] || "mn-diag";
const profile = fs.mkdtempSync("/tmp/mncdbg-");

const child = spawn(CHROME, [
  "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
  "--user-data-dir=" + profile,
  "--virtual-time-budget=10000",
  "--dump-dom",
  "file://" + input,
], { stdio: ["ignore", "pipe", "pipe"] });

const OPEN = '<script id="' + id + '" type="application/json">';
const CLOSE = "</script>";
let dom = "";
child.stdout.on("data", (d) => { dom += d.toString(); });
child.on("exit", () => {
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  const start = dom.indexOf(OPEN);
  if (start < 0) { console.error("payload not found", id, "dom", dom.length); process.exit(1); }
  const from = start + OPEN.length;
  const end = dom.indexOf(CLOSE, from);
  fs.writeFileSync(outPath, dom.slice(from, end)
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, "&"));
  console.log("wrote", outPath);
});
