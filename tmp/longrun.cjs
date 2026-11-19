
const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object,console});
for(const n of ['LatexText','MarkdownText','PageComposer','PageAligner']) vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});
const W=1640,H=2320;
const blocks=[
 {rect:{x:110,y:110,width:1420,height:70},type:'title',level:1,translation:'关于**可交换性**与效应函数的若干结果'},
 {rect:{x:110,y:230,width:1420,height:120},type:'text',level:0,translation:'引理 38。如定义 37 那样理解，第 3.1 节中断言的每个状态等式在把 = 替换为 ≈ 后仍成立，并且从 (γ₀, id) 可达的每个状态的累加器都保持 ≈。'},
 {rect:{x:110,y:420,width:1420,height:520},type:'text',level:0,translation:'证明。累加器是若干逆的复合，每个逆都由定义 37(2) 保持 ≈；而保持 ≈ 的映射的复合仍保持 ≈，基例是 id。于是第 3.1 节的证明原样通过；这里的“保持”把关系穿过逆传递：由 g₂(δ₂)=δ₁ 和 g₁(δ₁)=γ 可得 (g₁·g₂)(δ₂)=γ，这正是每个逆的复合所采取的步骤；并且定理 7 的可靠性不变量由该步骤读作 φ(γ)=γ₀。这一论证对每个生成元逐条成立，因而对自由幺半群上的任意复合也成立，从而完成归纳。'},
 {rect:{x:110,y:1000,width:1420,height:90},type:'text',level:0,translation:'定义 19 所要求的交换性可由同一引理在 ≈ 意义下理解。'}
];
const html=ctx.MNITPageComposer.buildHtml('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',W,H,blocks);
fs.writeFileSync('tmp/long-composed.html',html);
console.log('ok',html.length);
