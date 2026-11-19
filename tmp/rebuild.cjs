const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object,Promise,console,Date});
for(const n of ['LatexText','MarkdownText','PageComposer','PageAligner']) vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});
const b64=fs.readFileSync('tmp/p28-1600.png').toString('base64');
const d=JSON.parse(fs.readFileSync('tmp/p28-blocks.json','utf8'));
const W=d.page.width,H=d.page.height;
const html=ctx.MNITPageComposer.buildHtml('data:image/png;base64,'+b64,W,H,d.blocks);
fs.writeFileSync('tmp/p28-live.html',html);
console.log('ok',W,H,d.blocks.length,html.length);
