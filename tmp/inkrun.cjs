
const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object,console});
for(const n of ['LatexText','MarkdownText','PageComposer','PageAligner']) vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});
const W=1640,H=2320;
const b64=fs.readFileSync('tmp/syn-page.png').toString('base64');
const raw=JSON.parse(fs.readFileSync('tmp/syn-blocks.json','utf8'));
// 故意把译文加长：模拟中文比英文短、但段落含公式与长句的情形。
const blocks=raw.map(function(b){
  var t=b.translation||'';
  if(b.type==='text') t=t+' 这一段的补充说明用于检验排版在译文变长时是否仍然保持版面，并且不会把整页字号压小。';
  return Object.assign({},b,{translation:t});
});
const html=ctx.MNITPageComposer.buildHtml('data:image/png;base64,'+b64,W,H,blocks);
fs.writeFileSync('tmp/ink-composed.html',html);
console.log('ok',blocks.length,html.length);
