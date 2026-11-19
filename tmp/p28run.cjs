const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object,Promise,console,Date});
for(const n of ['VisionSchema','LayoutCorrect','VisionProviders','LatexText','MarkdownText','PageComposer','PageAligner']) vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});
const b64=fs.readFileSync('tmp/p28-1600.png').toString('base64');
const W=1132,H=1600;
const img={type:'image_url',image_url:{url:'data:image/png;base64,'+b64}};
const prompt=ctx.MNITVision.prompt({sourceLang:'en',targetLang:'zh'});
(async()=>{
 const res=await fetch('http://127.0.0.1:3425/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer sk-local'},body:JSON.stringify({model:'group/ds-mm',temperature:0,messages:[{role:'user',content:[img,{type:'text',text:prompt}]}]})});
 const t=await res.text();
 let content;try{content=JSON.parse(t).choices[0].message.content;}catch(e){console.log('RAW',t.slice(0,800));process.exit(1);}
 const parsed=ctx.MNITVisionSchema.parseBlocks(content);
 const blocks=parsed.blocks.map((b,i)=>({...b,rect:{x:Math.round(b.bbox.x*W),y:Math.round(b.bbox.y*H),width:Math.round(b.bbox.width*W),height:Math.round(b.bbox.height*H)}}));
 fs.writeFileSync('tmp/p28-blocks.json',JSON.stringify({page:{width:W,height:H},blocks:blocks},null,1));
 const html=ctx.MNITPageComposer.buildHtml('data:image/png;base64,'+b64,W,H,blocks);
 fs.writeFileSync('tmp/p28-composed.html',html);
 console.log('blocks',blocks.length,'html',html.length);
 console.log(blocks.map(b=>[b.type,b.level,(b.original||'').slice(0,40)].join(' | ')).join('\n'));
})();