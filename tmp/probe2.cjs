
const fs=require('fs');
const b64=fs.readFileSync('tmp/syn-page.png').toString('base64');
const img={type:'image_url',image_url:{url:'data:image/png;base64,'+b64}};
const schema='Return STRICT JSON only: {"blocks":[{"bbox":{"x":0-1,"y":0-1,"width":0-1,"height":0-1},"type":"text|heading|title|caption|list","level":0-7,"original":"...","translation":"..."}]}';
async function call(model,messages){
 const res=await fetch('http://127.0.0.1:3425/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer sk-local'},body:JSON.stringify({model,temperature:0,messages})});
 const t=await res.text();
 try{return JSON.parse(t).choices[0].message.content;}catch(e){return t.slice(0,300);}
}
(async()=>{
 const variants={
  textFirst:[{role:'user',content:[{type:'text',text:'The attached image is one page of a paper. Detect every text region and translate into Chinese. '+schema},img]}],
  imgFirst:[{role:'user',content:[img,{type:'text',text:'The attached image is one page of a paper. Detect every text region and translate into Chinese. '+schema}]}],
  roleHint:[{role:'system',content:'You are an OCR engine. You always receive one page image and return JSON blocks.'},{role:'user',content:[img,{type:'text',text:'Detect every text region and translate into Chinese. '+schema}]}],
 };
 for(const model of ['auto/deepseek-v4.1-flash']){
  for(const k of Object.keys(variants)){
   const t0=Date.now();
   const out=await call(model,variants[k]);
   console.log('---',model,k,Date.now()-t0,'ms len',out.length);
   console.log(out.slice(0,220).replace(/\n/g,' '));
  }
 }
})();
