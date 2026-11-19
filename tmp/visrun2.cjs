
const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object,Promise,console,Date});
for(const n of ['VisionSchema','LayoutCorrect','VisionProviders']) vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});
const settings={visionApi:'openai',visionBaseUrl:'http://127.0.0.1:3425',visionModel:'group/ds-mm',visionApiKey:'sk-local',sourceLang:'en',targetLang:'zh'};
const b64=fs.readFileSync('tmp/syn-page.png').toString('base64');
const raster={mediaType:'image/png',base64:b64};
const req=ctx.MNITVision.buildRequest('openai',settings,raster);
(async()=>{
 const res=await fetch(req.url,{method:'POST',headers:req.headers,body:req.body});
 const text=await res.text();
 fs.writeFileSync('tmp/syn-raw.json',text);
 console.log(text.slice(0,1500));
})();
