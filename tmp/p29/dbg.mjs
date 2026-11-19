import { readFileSync, writeFileSync } from "node:fs";
let html = readFileSync("tmp/p29/page29.html", "utf8");
const marker = "}catch(e){finish();}";
const debugCode = ';window.__dbg={groups:groups,protRects:protRects,recs:recs,allLines:allLines,pageMed:pageMed,bodyBase:(typeof bodyBase!=="undefined"?bodyBase:null),placed:placed,blocksMeta:BLOCKS,calib:{top:contentTop,bottom:contentBottom,mtop:modelTop,mbottom:modelBottom}};finish()';
html = html.replace(marker, debugCode + marker);
writeFileSync("tmp/p29/page29dbg.html", html);
console.log("ok");