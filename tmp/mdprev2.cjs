
const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object,console});
for(const n of ['LatexText','MarkdownText','PageComposer']) vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});
ctx.MNITPageAligner={script:function(){return '/*aligner*/';}};
const blocks=[
 {rect:{x:60,y:60,width:700,height:80},type:'title',level:1,translation:'**注意力机制**的*统一*综述'},
 {rect:{x:60,y:170,width:700,height:200},type:'text',level:0,translation:'本文提出一种**统一框架**，用于刻画 ~~旧方法~~ 与 **$\\mathcal{O}(n^2)$** 复杂度之间的关系，并给出 $x_i^2$ 的实验结果。'},
 {rect:{x:60,y:400,width:700,height:120},type:'list',level:0,translation:'- 第一点：**效率**提升\n- 第二点：使用 `softmax` 归一化'}
];
const html=ctx.MNITPageComposer.buildHtml('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',820,1160,blocks);
fs.writeFileSync('tmp/md-preview.html',html);
console.log('bytes',html.length,'hasB',html.includes('<b>'),'hasMath',html.includes('class="math"'),'hasCode',html.includes('md-code'),'hasStrike',html.includes('<s>'));
const body=html.slice(html.indexOf('<body>'));
console.log(body.replace(/<script>[\s\S]*?<\/script>/g,'[script]'));
