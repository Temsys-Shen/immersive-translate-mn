import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
const root="/Users/shenshichao/Projects/immersive-translate";
const ctx={console};
ctx.globalThis=ctx;
vm.createContext(ctx);
for (const f of ["LatexText","VisionSchema","PageAligner","PageComposer"]) {
  vm.runInContext(fs.readFileSync(path.join(root,"native",f+".js"),"utf8"),ctx,{filename:f+".js"});
}
const json=JSON.parse(fs.readFileSync(path.join(root,"tmp/page26-blocks.json"),"utf8"));
const norm=ctx.MNITVisionSchema.normalizeBlocks(json);
const W=json.page.width, H=json.page.height;
const blocks=norm.map(b=>({rect:{x:b.bbox.x*W,y:b.bbox.y*H,width:b.bbox.width*W,height:b.bbox.height*H},type:b.type,level:b.level,latex:b.latex,translation:b.translation,translatable:b.translatable}));
const png=fs.readFileSync(path.join(root,"tmp/page26.png")).toString("base64");
const html=ctx.MNITPageComposer.buildHtml("data:image/png;base64,"+png,W,H,blocks);
fs.writeFileSync(path.join(root,"tmp/page26-harness.html"),html);
console.log("wrote", html.length, "blocks", blocks.length, "W",W,"H",H);
console.log(JSON.stringify(blocks.map(b=>[b.type,b.level,!!b.translation])));
