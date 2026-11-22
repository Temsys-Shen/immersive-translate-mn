// 在合成页面里注入对齐调试数据：把最终落位写到 <script id="mn-dbg"> 供 --dump-dom 读取。
const fs = require("node:fs");

const htmlPath = process.argv[2];
const outPath = process.argv[3];
let html = fs.readFileSync(htmlPath, "utf8");
const marker = "}catch(e){finish();}";
const probe = [
  ';try{',
  'var dbg={groups:groups,protRects:protRects,recs:recs,allLines:allLines,',
  'columns:columns,pageMed:pageMed,placed:placed,blocksMeta:BLOCKS,',
  'bodyBase:(typeof bodyBase!=="undefined"?bodyBase:null),',
  'calib:{top:contentTop,bottom:contentBottom,mtop:modelTop,mbottom:modelBottom}};',
  'var el=document.createElement("script");el.id="mn-dbg";el.type="application/json";',
  'el.textContent=JSON.stringify(dbg);document.body.appendChild(el);',
  '}catch(e2){}',
].join("");
html = html.replace(marker, probe + marker);
fs.writeFileSync(outPath, html);
console.log("wrote", outPath);
