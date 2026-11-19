
const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object,Promise,console,Date});
for(const n of ['VisionSchema','LayoutCorrect','VisionProviders']) vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});
const b64=fs.readFileSync('tmp/syn-page.png').toString('base64');
const img={type:'image_url',image_url:{url:'data:image/png;base64,'+b64}};
const base=ctx.MNITVision.prompt({sourceLang:'en',targetLang:'zh'});
const variants={
  current: base,
  attachedFirst: 'The attached image is the page to analyze. ' + base,
};
async function call(text,order){
 const content = order==='imgFirst' ? [img,{type:'text',text}] : [{type:'text',text},img];
 const res=await fetch('http://127.0.0.1:3425/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer sk-local'},body:JSON.stringify({model:'auto/deepseek-v4.1-flash',temperature:0,messages:[{role:'user',content}]})});
 const t=await res.text();
 try{return JSON.parse(t).choices[0].message.content;}catch(e){return t.slice(0,200);}
}
(async()=>{
 for(const k of Object.keys(variants)){
  for(const order of ['textFirst','imgFirst']){
   const out=await call(variants[k],order);
   let n=-1; try{n=ctx.MNITVisionSchema.parseBlocks(out).length;}catch(e){n=-2;}
   console.log('---',k,order,'len',out.length,'blocks',n);
  }
 }
})();
