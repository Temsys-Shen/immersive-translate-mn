
const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object,Promise,console,Date});
for(const n of ['VisionSchema','LayoutCorrect','VisionProviders']) vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});
const settings={visionApi:'openai',visionBaseUrl:'http://127.0.0.1:3425',visionModel:'group/ds-mm',visionApiKey:'sk-local',sourceLang:'en',targetLang:'zh'};
const b64=fs.readFileSync('tmp/syn-page.png').toString('base64');
const raster={mediaType:'image/png',base64:b64};
const req=ctx.MNITVision.buildRequest('openai',settings,raster);
(async()=>{
 const res=await fetch(req.url,{method:'POST',headers:req.headers,body:req.body});
 const json=await res.json();
 const text=json.choices&&json.choices[0]?json.choices[0].message.content:JSON.stringify(json).slice(0,400);
 fs.writeFileSync('tmp/syn-vision.json',text);
 const blocks=ctx.MNITVisionSchema.parseBlocks(text);
 console.log('blocks',blocks.length);
 console.log(JSON.stringify(blocks.map(b=>({t:b.type,l:b.level,tr:(b.translation||'').slice(0,40)})),null,0).slice(0,3000));
})();
