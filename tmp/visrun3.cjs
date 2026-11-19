
const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object,Promise,console,Date});
for(const n of ['VisionSchema','LayoutCorrect','VisionProviders']) vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});
const settings={visionApi:'openai',visionBaseUrl:'http://127.0.0.1:3425',visionModel:'auto/deepseek-v4.1-flash',visionApiKey:'sk-local',sourceLang:'en',targetLang:'zh'};
const b64=fs.readFileSync('tmp/syn-page.png').toString('base64');
const req=ctx.MNITVision.buildRequest('openai',settings,{mediaType:'image/png',base64:b64});
(async()=>{
 const t0=Date.now();
 const res=await fetch(req.url,{method:'POST',headers:req.headers,body:req.body});
 const text=await res.text();
 fs.writeFileSync('tmp/syn-raw2.json',text);
 console.log('ms',Date.now()-t0,'bytes',text.length);
 let content='';
 try{content=JSON.parse(text).choices[0].message.content;}catch(e){content=text.slice(0,500);}
 fs.writeFileSync('tmp/syn-content.txt',content);
 const blocks=ctx.MNITVisionSchema.parseBlocks(content);
 fs.writeFileSync('tmp/syn-blocks.json',JSON.stringify(blocks,null,1));
 console.log('blocks',Array.isArray(blocks)?blocks.length:typeof blocks);
})();
