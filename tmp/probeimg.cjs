
const fs=require('fs');
const b64=fs.readFileSync('tmp/syn-page.png').toString('base64');
(async()=>{
 for (const model of ['auto/deepseek-v4.1-flash','group/ds-mm']){
  const res=await fetch('http://127.0.0.1:3425/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer sk-local'},body:JSON.stringify({model,temperature:0,messages:[{role:'user',content:[{type:'text',text:'Reply with the first 5 words of text visible in this image.'},{type:'image_url',image_url:{url:'data:image/png;base64,'+b64}}]}]})});
  const t=await res.text();
  console.log(model, res.status, t.slice(0,300).replace(/\n/g,' '));
 }
})();
