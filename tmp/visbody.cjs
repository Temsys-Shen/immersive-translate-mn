
const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object,Promise,console,Date});
for(const n of ['VisionSchema','LayoutCorrect','VisionProviders']) vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});
const settings={visionApi:'openai',visionBaseUrl:'http://127.0.0.1:3425',visionModel:'group/ds-mm',visionApiKey:'sk-local',sourceLang:'en',targetLang:'zh'};
const raster={mediaType:'image/png',base64:'AAAA'};
const req=ctx.MNITVision.buildRequest('openai',settings,raster);
const body=JSON.parse(req.body);
body.messages[0].content=body.messages[0].content.map(c=>c.type==='image_url'?{type:'image_url',image_url:{url:'data:image/png;base64,AAAA'.slice(0,40)+'...'}}:c);
console.log(req.url); console.log(JSON.stringify(body,null,1).slice(0,1600));
