const fs = require("node:fs");
const vm = require("node:vm");

const lines = [];
const context = vm.createContext({
  console: { log: (line) => lines.push(String(line)) },
  Math, Number, String, Object, Array, Error, Boolean, isFinite, JSON, RegExp, Date,
  NSUserDefaults: {
    standardUserDefaults: () => ({ stringForKey: () => "1" }),
  },
});
vm.runInContext(fs.readFileSync("native/Trace.js", "utf8"), context, { filename: "Trace.js" });

const trace = context.MNITTrace;
console.log("ENABLED =", trace.ENABLED);

const timer = trace.begin("translate", "page.start", { page: 40, doc: "abc123" });
timer.log("page.captured", { width: 878, height: 1200, bands: 1 });
timer.mark("page.raster", { width: 878, height: 1200 });
timer.mark("page.vision", { blocks: 10, truncated: false });
timer.mark("page.compose", { translated: 8 });
trace.write("vision", "parsed.blocks", { blocks: 10, types: "table,caption,text" });

console.log("--- logs ---");
lines.forEach((line) => console.log(line));
console.log("--- count ---", lines.length);
