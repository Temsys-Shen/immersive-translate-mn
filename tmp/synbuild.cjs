const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object,Promise,console,Date});
for(const n of ['LatexText','MarkdownText','PageComposer','PageAligner']) vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});
const b64=fs.readFileSync('tmp/syn-page.png').toString('base64');
const blocks=JSON.parse(fs.readFileSync('tmp/syn-blocks.json','utf8'));
const W=1640,H=2320;
const html=ctx.MNITPageComposer.buildHtml('data:image/png;base64,'+b64,W,H,blocks);
fs.writeFileSync('tmp/syn-live.html',html);
console.log('ok', blocks.length, html.length);
