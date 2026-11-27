/* eslint max-lines: ["error", 360] */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageAligner = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 纯计算放在 PageAlignModel，主入口先载入该模块再载入本模块。
  var model = MNITPageAlignModel;
  function script(width, height, blocks) {
    var meta = (blocks || []).map(function (block, index) {
      var rect = (block && block.rect) || {};
      var num = function (value) { return Number(value) || 0; };
      return {
        index: index,
        type: String((block && block.type) || "text"),
        level: num(block && block.level),
        translatable: Boolean(block && block.translatable !== false && block.translation),
        x: num(rect.x),
        y: num(rect.y),
        width: num(rect.width),
        height: num(rect.height),
      };
    });
    return `(function(){
var W0=${Math.round(width)},H0=${Math.round(height)};
var SCAN_MAX=720,SCAN_SCALE=Math.min(1,SCAN_MAX/Math.max(W0,H0));
var W=Math.max(1,Math.round(W0*SCAN_SCALE)),H=Math.max(1,Math.round(H0*SCAN_SCALE));
var CSS_SCALE_X=W0/W,CSS_SCALE_Y=H0/H,FONT_SCALE=(CSS_SCALE_X+CSS_SCALE_Y)/2;
var BLOCKS=${JSON.stringify(meta)}.map(function(b){return {index:b.index,type:b.type,level:b.level,translatable:b.translatable,x:b.x*W/W0,y:b.y*H/H0,width:b.width*W/W0,height:b.height*H/H0};});
var groupRuns=${model.groupRuns.toString()};
var boxOf=${model.boxOf.toString()};
var mismatch=${model.mismatch.toString()};
var alignGroups=${model.alignGroups.toString()};
var splitIndent=${model.splitIndent.toString()};
var subtractRect=${model.subtractRect.toString()};
window.__mnAlignStage=window.__mnAlignStage||"";
window.__mnAlignError=window.__mnAlignError||"";
function stage(name){window.__mnAlignStage=name;window.__mnAlignStageAt=Date.now();}
function finish(){if(!window.__mnAlignError)stage("align.finish");window.__mnAligned=true;}
function fail(error){window.__mnAlignError=String(error&&(error.stack||error.message)||error);stage("align.error");finish();}
var __t0=Date.now();
function run(){try{stage("align.start");
var img=document.querySelector('img.page');
if(!img||!img.complete||!img.naturalWidth){fail("page image unavailable");return;}stage("image.ready");
var canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;var ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,W,H);
stage("canvas.draw.done");var data;try{data=ctx.getImageData(0,0,W,H).data;}catch(e){fail(e);return;}stage("imageData.done");
function grayAt(x,y){var i=(y*W+x)*4;return (data[i]*299+data[i+1]*587+data[i+2]*114)/1000;}
var counts=new Uint32Array(W),y0=Math.floor(H*0.08),y1=Math.floor(H*0.92),x,y;
for(y=y0;y<y1;y+=2){for(x=0;x<W;x+=1){if(grayAt(x,y)<165)counts[x]+=1;}}
var thr=Math.max(3,Math.floor((y1-y0)/2*0.02));
var spans=[],start=-1,last=-1,i;
for(x=0;x<W;x+=1){if(counts[x]>thr){if(start<0)start=x;last=x;}else if(start>=0){spans.push([start,last]);start=-1;}}if(start>=0)spans.push([start,last]);
var columns=[];
spans.forEach(function(s){if(!columns.length){columns.push([s[0],s[1]]);return;}var p=columns[columns.length-1];if(s[0]-p[1]<W*0.025){p[1]=s[1];}else{columns.push([s[0],s[1]]);}});
columns=columns.filter(function(c){return c[1]-c[0]>W*0.05;});
if(!columns.length)columns=[[0,W-1]];
stage("columns.done");
// 未翻译块都算保护区域：模型把公式标成 text 或 other 时同样不能被覆写。
var prot=BLOCKS.filter(function(b){return !b.translatable;});
function median(list){if(!list.length)return 0;var a=list.slice().sort(function(p,q){return p-q;});return a[Math.floor(a.length/2)];}
var colLines=[],allLines=[];
columns.forEach(function(col){
var rows=new Uint32Array(H),cx0=col[0],cx1=col[1];
for(y=0;y<H;y+=1){var offset=y*W;for(x=cx0;x<=cx1;x+=1){var p=(offset+x)*4;if((data[p]*299+data[p+1]*587+data[p+2]*114)/1000<165){rows[y]+=1;}}}
var rowThr=Math.max(2,Math.floor((cx1-cx0+1)*0.004));
var runs=[],rs=-1,re=-1;
for(y=0;y<H;y+=1){if(rows[y]>rowThr){if(rs<0)rs=y;re=y;}else if(rs>=0){runs.push([rs,re]);rs=-1;}}if(rs>=0)runs.push([rs,re]);
var merged=[];
runs.forEach(function(run){if(!merged.length){merged.push(run);return;}var p=merged[merged.length-1];if(run[0]-p[1]-1<=2){p[1]=run[1];}else{merged.push(run);}});
// 斜体/下伸部会把相邻两行粘成一行，按行间空隙重新切开，避免字号被拉成两倍。
var medH=median(merged.map(function(run){return run[1]-run[0]+1;}));
if(medH>0){var split2=[];
merged.forEach(function(run){var stack=[run];
while(stack.length){var cur=stack.pop();if(cur[1]-cur[0]+1<=medH*1.55||stack.length>6){split2.push(cur);continue;}
var lo=cur[0]+3,hi=cur[1]-3,best=-1,bestC=1e9;
for(var yy=lo;yy<=hi;yy+=1){if(rows[yy]<bestC){bestC=rows[yy];best=yy;}}
if(best<0||bestC>=Math.max(1,Math.floor((cx1-cx0+1)*0.002))){split2.push(cur);continue;}
stack.push([best+1,cur[1]]);stack.push([cur[0],best]);}
});merged=split2.sort(function(a,b){return a[0]-b[0];});}
var lines=[];
merged.forEach(function(run){
if(run[1]-run[0]<Math.max(2,Math.round(H*0.0015)))return;
var minX=W,maxX=0;
for(var yy=run[0];yy<=run[1];yy+=1){var off=yy*W;for(var xx=cx0;xx<=cx1;xx+=1){var pp=(off+xx)*4;if((data[pp]*299+data[pp+1]*587+data[pp+2]*114)/1000<165){if(xx<minX)minX=xx;if(xx>maxX)maxX=xx;}}}
var peak=0,q;for(q=run[0];q<=run[1];q+=1)if(rows[q]>peak)peak=rows[q];
var bandT=Math.max(2,Math.ceil(peak*0.45)),bt=-1,bb=-1;for(q=run[0];q<=run[1];q+=1)if(rows[q]>=bandT){if(bt<0)bt=q;bb=q;}
if(maxX<=minX)return;var line={y0:run[0],y1:run[1],x0:minX,x1:maxX,xh:bt<0?0:bb-bt+1};lines.push(line);allLines.push(line);
});
colLines.push(lines);
});
stage("groups.done");
var pageMed=median(allLines.map(function(l){return l.y1-l.y0+1;}))||Math.round(H*0.014);
// 纵向校准：把模型给出的块位置对齐到实测墨迹。
//
// 旧实现用「墨迹首尾跨度 ÷ 模型首尾跨度」这一个全局比例整体缩放，
// 只要模型少报一个块（表格、图表、公式），跨度就会对不上，整页译文被拉偏数百像素。
// 现在改为逐块对齐：每个块各自匹配到最近的一段墨迹，只做小幅的平移与缩放，
// 单个块的缺失不会再牵连整页。
function calibrate(){
var inkGroups=[];
colLines.forEach(function(lines){
lines.forEach(function(l){if(l.x1-l.x0<W*0.08)return;var cy=(l.y0+l.y1)/2;if(cy<H*0.02||cy>H*0.98)return;inkGroups.push(l);});
});
if(!inkGroups.length)return;
// 逐块对齐：模型框的上沿贴到最近墨迹行的上沿，块高保持不变。
// 必须对齐首行而不是对齐中心：一个段落有五六行时，把整块中心吸到某一行中心
// 会把整段向上提两行，全页累积起来就是「整体上移」。
var used={};
var ordered=BLOCKS.map(function(b,index){return {b:b,index:index};}).sort(function(p,q){return p.b.y-q.b.y;});
ordered.forEach(function(item){
var b=item.b;
if(b.y>H*0.9)return;
var best=null,bestScore=1e18;
inkGroups.forEach(function(l,li){
if(used[li])return;
var overlap=Math.min(l.x1,b.x+b.width)-Math.max(l.x0,b.x);
if(overlap<=0)return;
var score=Math.abs(l.y0-b.y);
if(score<bestScore){bestScore=score;best=li;}
});
if(best==null)return;
if(bestScore>H*0.06)return;
used[best]=true;
var ny=inkGroups[best].y0;
if(ny<0)ny=0;
if(ny+b.height>H)b.height=Math.max(4,H-ny);
b.y=ny;
});
}
calibrate();
stage("calibrate.done");
var splits=[];
for(i=1;i<BLOCKS.length;i+=1){if(/heading|title/.test(BLOCKS[i].type)){var prev=BLOCKS[i-1];splits.push((prev.y+prev.height+BLOCKS[i].y)/2);}}
var protTaken={};
var protRects=prot.map(function(b){
var bx0=b.x,by0=b.y,bx1=b.x+b.width,by1=b.y+b.height,bcy=(by0+by1)/2;
// 图与表按模型框整体保护：吸附到墨迹行会把图注一并吞掉。
if(/figure|table|image/.test(b.type)){var pp=Math.max(2,Math.round(W*0.002));return {x0:Math.max(0,bx0-pp),x1:Math.min(W,bx1+pp),y0:Math.max(0,by0-pp),y1:Math.min(H,by1+pp),soft:true};}
var best=null,bs=1e9;
// 只吸附明显高于正文的墨迹行（公式行），避免坐标漂移时抢走正文行，导致该段既不覆写也不归属。
for(var q=0;q<allLines.length;q+=1){var l=allLines[q];if(protTaken[q])continue;var lh=l.y1-l.y0+1;if(lh<pageMed*0.8)continue;var xd=Math.abs(l.x0-bx0)+Math.abs(l.x1-bx1);if(lh<pageMed*1.2&&xd>W*0.25)continue;var s=xd+2*Math.abs((l.y0+l.y1)/2-bcy)+Math.abs(lh-(by1-by0));if(s<bs){bs=s;best=q;}}
var pad=Math.max(2,Math.round(W*0.002));
if(best!=null&&bs<W*0.75){var line0=allLines[best];protTaken[best]=true;var x0=line0.x0,x1=line0.x1,y0=line0.y0,y1=line0.y1,h=Math.max(4,line0.y1-line0.y0);
for(var q2=0;q2<allLines.length;q2+=1){var l2=allLines[q2];if(l2===line0||protTaken[q2])continue;if(l2.y1-l2.y0+1<pageMed*0.8)continue;if(Math.abs((l2.y0+l2.y1)/2-((y0+y1)/2))>h*2.4)continue;if(Math.abs(l2.x0-line0.x0)>W*0.12||Math.abs(l2.x1-line0.x1)>W*0.12)continue;x0=Math.min(x0,l2.x0);x1=Math.max(x1,l2.x1);y0=Math.min(y0,l2.y0);y1=Math.max(y1,l2.y1);}
return {x0:Math.max(0,x0-pad),x1:Math.min(W,x1+pad),y0:Math.max(0,y0-pad),y1:Math.min(H,y1+pad)};}
return {x0:Math.max(0,bx0-pad),x1:Math.min(W,bx1+pad),y0:Math.max(0,by0-pad),y1:Math.min(H,by1+pad)};
});
function protectedLine(l){var cy=(l.y0+l.y1)/2;for(var q=0;q<protRects.length;q+=1){var pr=protRects[q];if(cy>=pr.y0&&cy<=pr.y1)return true;}return false;}
// 图表保护框的边缘常压到图注：覆写时把这类保护框收一点，图注才能整行替换掉。
var coverProt=protRects.map(function(r){if(!r.soft)return r;var sp=Math.max(2,Math.round(pageMed*0.6));var y0=r.y0+sp,y1=r.y1-sp;if(y1-y0<4){y0=r.y0;y1=r.y1;}return {x0:r.x0,x1:r.x1,y0:y0,y1:y1};});
function makeBox(part){
var box={y0:part[0].y0,y1:part[part.length-1].y1,x0:part[0].x0,x1:part[0].x1,lines:part.length,parts:part};
part.forEach(function(line){box.x0=Math.min(box.x0,line.x0);box.x1=Math.max(box.x1,line.x1);});
var hs=[],adv=[],xhs=[];
for(var q=0;q<part.length;q+=1){hs.push(part[q].y1-part[q].y0);xhs.push(part[q].xh||0);if(q>0)adv.push(part[q].y0-part[q-1].y0);}
box.hMed=median(hs)||Math.max(6,box.y1-box.y0);
box.adv=median(adv)||box.hMed*1.30;box.xh=median(xhs.filter(function(v){return v>0;}))||0;
if(box.lines>1&&box.hMed>box.adv*0.98)box.hMed=box.adv*0.98;
return box;
}
var groups=[];
colLines.forEach(function(lines){
var kept=lines.filter(function(l){return !protectedLine(l);});
var raw=groupRuns(kept,H*0.010,splits);
raw.forEach(function(part){splitIndent(part,W).forEach(function(seg){groups.push(makeBox(seg));});});
});
var items=BLOCKS.filter(function(b){return b.translatable;});
var splitTrace=[];
// 行距很小的时候相邻段落会聚成同一段墨迹，这里按模型块的接缝把共用墨迹段切开。
function splitGroup(g){
var hits=items.filter(function(b){return b.y<g.y1-H*0.01&&b.y+b.height>g.y0+H*0.01;});
if(hits.length<2||!g.parts||g.parts.length<2){splitTrace.push({y0:Math.round(g.y0),y1:Math.round(g.y1),parts:g.parts?g.parts.length:0,hits:hits.length,cuts:0});return [g];}
var cuts=[0];
for(var hi=1;hi<hits.length;hi+=1){
var A=hits[hi-1],B=hits[hi];
var seam=B.y>=A.y+A.height?(A.y+A.height+B.y)/2:(Math.max(A.y,B.y)+Math.min(A.y+A.height,B.y+B.height))/2;
var best=-1,bestCost=1e9;
// 接缝只看纵向：模型框的横坐标常与墨迹左边界差出一段距离，
// 横向项一旦参与主导，所有接缝都会被判成不合格，整段墨迹就不会被切开。
for(var li=cuts[cuts.length-1]+1;li<g.parts.length;li+=1){var ln=g.parts[li];var cost=Math.abs(ln.y0-seam)/Math.max(8,pageMed);if(cost<bestCost){bestCost=cost;best=li;}}
if(best>0&&bestCost<1.6)cuts.push(best);
}
if(cuts.length>1)splitTrace.push({y0:Math.round(g.y0),y1:Math.round(g.y1),parts:g.parts.length,hits:hits.length,cuts:cuts.length});
if(cuts.length<2){splitTrace.push({y0:Math.round(g.y0),y1:Math.round(g.y1),parts:g.parts.length,hits:hits.length,cuts:cuts.length});return [g];}
var out=[];
for(var ci=0;ci<cuts.length;ci+=1){var from=cuts[ci],to=(ci+1<cuts.length?cuts[ci+1]:g.parts.length);var part=g.parts.slice(from,to);if(part.length)out.push(makeBox(part));}
return out;
}
var rawGroupCount=groups.length;
var splitNow=[];groups.forEach(function(g){splitGroup(g).forEach(function(p){splitNow.push(p);});});groups=splitNow;
function mathLike(g){return Boolean(g)&&g.hMed>=pageMed*1.25;}
// 正文块不得吞并公式行：这类墨迹段留给保护逻辑，避免公式被译文框覆盖掉。
function gateBlock(block,list,first,last){if(!block)return true;if(/caption|footnote/.test(block.type)){var sb=boxOf(list,first,last);return sb.x1-sb.x0<=Math.max(block.width*1.6,W*0.5);}if(/heading|title/.test(block.type))return true;for(var q=first;q<=last;q+=1){if(mathLike(list[q]))return false;}return true;}
var placed=alignGroups(groups,items,W,H,gateBlock);
stage("alignGroups.done");
function sample(box){
var sr=0,sg=0,sb=0,n=0;function take(x,y){if(x<0||y<0||x>=W||y>=H)return;var p=(y*W+x)*4;var r=data[p],g=data[p+1],b=data[p+2];if(r>180&&g>180&&b>180){sr+=r;sg+=g;sb+=b;n+=1;}}
for(var x=Math.max(0,Math.round(box.x0));x<=Math.min(W-1,Math.round(box.x1));x+=4){take(x,Math.round(box.y0)-3);take(x,Math.round(box.y1)+3);}
for(var y=Math.max(0,Math.round(box.y0));y<=Math.min(H-1,Math.round(box.y1));y+=4){take(Math.round(box.x0)-3,y);take(Math.round(box.x1)+3,y);}
return n?('rgb('+Math.round(sr/n)+','+Math.round(sg/n)+','+Math.round(sb/n)+')'):'rgb(247,247,247)';
}
var recs=[];
placed.forEach(function(seg){
var item=items[seg.index];if(!item)return;var el=document.querySelector('.blk[data-index="'+item.index+'"]');if(!el)return;
if(seg.first<0||!groups[seg.first]){el.style.display='none';var p=Math.max(2,Math.round(W*0.002));recs.push({item:item,el:null,rect:{x0:Math.max(0,item.x-p),x1:Math.min(W,item.x+item.width+p),y0:Math.max(0,item.y-p),y1:Math.min(H,item.y+item.height+p)}});return;}
var g=groups[seg.first],hSum=g.hMed*g.lines,aSum=g.adv*Math.max(1,g.lines-1),n=g.lines;
for(var q=seg.first+1;q<=seg.last;q+=1){var pq=groups[q];g={y0:Math.min(g.y0,pq.y0),y1:Math.max(g.y1,pq.y1),x0:Math.min(g.x0,pq.x0),x1:Math.max(g.x1,pq.x1),lines:g.lines+pq.lines,xh:Math.max(g.xh||0,pq.xh||0)};hSum+=pq.hMed*pq.lines;aSum+=pq.adv*Math.max(1,pq.lines-1);n+=pq.lines;}
g.hMed=hSum/n;g.adv=n>1?aSum/(n-1):g.hMed*1.3;
var cx=(g.x0+g.x1)/2,col=null;for(var ci=0;ci<columns.length;ci+=1){var c=columns[ci];if(cx>=c[0]&&cx<=c[1]){col=c;break;}}
var wide=item.width>W*0.55;var x0=wide&&col?col[0]:g.x0;var x1=wide&&col?col[1]:g.x1;
var top=g.y0,bottom=g.y1;
if(seg.first>0){var pg=groups[seg.first-1];if(g.y0-pg.y1<H*0.05)top=(g.y0+pg.y1)/2;}
if(seg.last<groups.length-1){var ng=groups[seg.last+1];if(ng.y0-g.y1<H*0.05)bottom=(g.y1+ng.y0)/2;}
var pad=Math.max(2,Math.round(pageMed*0.2));recs.push({item:item,el:el,g:g,seg:seg,rect:{x0:Math.max(0,x0-pad),x1:Math.min(W,x1+pad),y0:Math.max(0,top-pad),y1:Math.min(H,bottom+pad)}});
});
var used={};recs.forEach(function(rec){if(!rec.seg)return;for(var q=rec.seg.first;q<=rec.seg.last;q+=1)used[q]=true;});
// 行高明显高于正文的墨迹段是公式残块：保持原样，不擦除、不被相邻译文块吞并。
for(var gi3=0;gi3<groups.length;gi3+=1){if(used[gi3])continue;var mg=groups[gi3];if(!mathLike(mg))continue;var mp=Math.max(2,Math.round(W*0.002));protRects.push({x0:Math.max(0,mg.x0-mp),x1:Math.min(W,mg.x1+mp),y0:Math.max(0,mg.y0-mp),y1:Math.min(H,mg.y1+mp)});}
for(var gi=0;gi<groups.length;gi+=1){if(used[gi])continue;var ug=groups[gi];if(mathLike(ug))continue;var best=-1,bd=1e9;for(var ri=0;ri<recs.length;ri+=1){var rec=recs[ri];if(!rec.g)continue;var cy=(ug.y0+ug.y1)/2;var d=cy<rec.rect.y0?rec.rect.y0-cy:(cy>rec.rect.y1?cy-rec.rect.y1:0);if(d<bd){bd=d;best=ri;}}if(best>=0&&bd<H*0.12){var rr=recs[best].rect;rr.x0=Math.min(rr.x0,ug.x0-2);rr.x1=Math.max(rr.x1,ug.x1+2);rr.y0=Math.min(rr.y0,ug.y0-2);rr.y1=Math.max(rr.y1,ug.y1+2);}}
// 覆写内容带内所有非保护墨迹行：只靠译文矩形做 cover 会漏掉未分配的行，留下英文残影。
function paintRect(box,color){var rest=[box];protRects.forEach(function(cut){var out=[];for(var q=0;q<rest.length;q+=1){var parts=subtractRect(rest[q],cut);for(var pi=0;pi<parts.length;pi+=1)out.push(parts[pi]);}rest=out;});rest.forEach(function(r){if(r.x1-r.x0<2||r.y1-r.y0<2)return;var d=document.createElement('div');d.className='cover';d.style.left=(r.x0*CSS_SCALE_X)+'px';d.style.top=(r.y0*CSS_SCALE_Y)+'px';d.style.width=((r.x1-r.x0)*CSS_SCALE_X)+'px';d.style.height=((r.y1-r.y0)*CSS_SCALE_Y)+'px';d.style.background=color;document.body.appendChild(d);});}
// 内容带按整页正文墨迹算，而不是按译文矩形算：模型漏掉的整行也要擦掉，否则底部会残留英文。
var bandTop=H,bandBottom=0;
colLines.forEach(function(lines){lines.forEach(function(line){if(protectedLine(line))return;if(line.x1-line.x0<W*0.12)return;var cy=(line.y0+line.y1)/2;if(cy<H*0.03||cy>H*0.97)return;bandTop=Math.min(bandTop,line.y0);bandBottom=Math.max(bandBottom,line.y1);});});
if(bandBottom>bandTop){colLines.forEach(function(lines){lines.forEach(function(line){if(protectedLine(line))return;if(line.x1-line.x0<W*0.05)return;if(line.y1-line.y0+1>pageMed*1.35)return;var cy=(line.y0+line.y1)/2;if(cy<bandTop-H*0.01||cy>bandBottom+H*0.01)return;var lp=Math.max(1,Math.round(W*0.0015));var box={x0:Math.max(0,line.x0-lp),x1:Math.min(W,line.x1+lp),y0:Math.max(0,line.y0-lp),y1:Math.min(H,line.y1+lp)};paintRect(box,sample(box));});});}
recs.forEach(function(rec){
var rects=[rec.rect];coverProt.forEach(function(cut){var out=[];for(var q=0;q<rects.length;q+=1){var parts=subtractRect(rects[q],cut);for(var pi=0;pi<parts.length;pi+=1)out.push(parts[pi]);}rects=out;});
var best=null,bestArea=0;rects.forEach(function(r){var a=(r.x1-r.x0)*(r.y1-r.y0);if(a>bestArea){bestArea=a;best=r;}});rec.textRect=best;
rects.forEach(function(r){if(r.x1-r.x0<2||r.y1-r.y0<2)return;var d=document.createElement('div');d.className='cover';d.style.left=(r.x0*CSS_SCALE_X)+'px';d.style.top=(r.y0*CSS_SCALE_Y)+'px';d.style.width=((r.x1-r.x0)*CSS_SCALE_X)+'px';d.style.height=((r.y1-r.y0)*CSS_SCALE_Y)+'px';d.style.background=sample(r);document.body.appendChild(d);});
});
recs.forEach(function(rec){
var el=rec.el;if(!el)return;var r=rec.textRect;if(!r){el.style.display='none';return;}
var pw=r.x1-r.x0,ph=r.y1-r.y0,cssPw=pw*CSS_SCALE_X,cssPh=ph*CSS_SCALE_Y;el.style.left=(r.x0*CSS_SCALE_X)+'px';el.style.top=(r.y0*CSS_SCALE_Y)+'px';el.style.width=cssPw+'px';el.style.height=cssPh+'px';el.style.background='transparent';var g=rec.g;var ink=(g&&g.hMed)||pageMed,adv=(g&&g.adv)||ink*1.3;
// 墨迹只用来估层级与基准；字号最终由「正文基准 x 层级比例」统一给，单行标题不会被自身行高带小。
rec.inkBase=Math.max(5*FONT_SCALE,Math.min(H0*0.06,Math.min(ink*0.95*FONT_SCALE,adv*0.80*FONT_SCALE)));
var type=String(rec.item.type||'');var lvl=Number(rec.item.level)||0;rec.lvl=lvl;rec.w=cssPw;rec.h=cssPh;
rec.head=/heading|title|subtitle|section/.test(type)||(lvl>=1&&lvl<=6);rec.xh=(g&&g.xh)||0;
});
var bodyBases=[];recs.forEach(function(rec){if(rec.el&&!rec.head)bodyBases.push(rec.inkBase);});var bodyBase=median(bodyBases)||pageMed*0.80*FONT_SCALE;
var xhBody=[];recs.forEach(function(rec){if(rec.el&&!rec.head&&rec.xh>0)xhBody.push(rec.xh);});var bodyXh=median(xhBody);
// 标题字号取实测 x 高度与正文的比值，缺测量时退回层级下限；下限保证标题不会缩到与正文同级。
var HEAD_MIN={1:1.25,2:1.06,3:1.00,4:0.95,5:0.90,6:0.88};
recs.forEach(function(rec){
var el=rec.el;if(!el)return;var g=rec.g,base;
if(rec.head){
if(!rec.lvl||rec.lvl>6)rec.lvl=(bodyXh>0&&rec.xh>bodyXh*1.12)||rec.inkBase>bodyBase*1.15?1:2;
var rel=bodyXh>0&&rec.xh>0?rec.xh/bodyXh:HEAD_MIN[rec.lvl];rel=Math.max(HEAD_MIN[rec.lvl],Math.min(2.2,rel));
base=bodyXh>0?bodyBase*rel:Math.max(rec.inkBase,bodyBase*HEAD_MIN[rec.lvl]);el.style.fontWeight='700';
}else{base=rec.inkBase;el.style.fontWeight='';}
base=Math.max(5,Math.min(H0*0.06,base));
// 正文块字号不超过全页正文基准：个别块被公式墨迹拉高行高时也不会突然放大。
if(!rec.head)base=Math.min(base,bodyBase*1.15);
rec.base=base;
rec.lh=g&&g.lines>1?Math.max(1.12,Math.min(1.55,((g.adv||base*1.3)*FONT_SCALE)/Math.max(5,base))):(rec.head?1.25:1.3);
});
// 段落下方若是空白就把译文框往下吃满：留白页不该把整页字号压小。
function blankBelow(rec){var r=rec.textRect;var limit=Math.min(H*0.97,r.y1+(r.y1-r.y0)*2.4);
recs.forEach(function(o){if(o===rec||!o.textRect)return;if(o.textRect.y0>=r.y1-1&&o.textRect.x0<r.x1&&o.textRect.x1>r.x0)limit=Math.min(limit,o.textRect.y0-2);});
allLines.forEach(function(l){var cy=(l.y0+l.y1)/2;if(cy<=r.y1+1||l.x1<r.x0||l.x0>r.x1)return;limit=Math.min(limit,l.y0-2);});
return Math.max(r.y1,limit);}
// 译文框先按墨迹高度落位，排不下时才向下扩展，避免中文偏短留下大片空白。
recs.forEach(function(rec){
if(!rec.textRect||!rec.el)return;
var baseH=rec.textRect.y1-rec.textRect.y0,need=0;
rec.el.style.height=(baseH*CSS_SCALE_Y)+'px';
try{need=rec.el.scrollHeight||0;}catch(error){need=0;}
var want=Math.max(baseH,Math.min(blankBelow(rec)-rec.textRect.y0,need/CSS_SCALE_Y+2/CSS_SCALE_Y));
rec.textRect.y1=rec.textRect.y0+want;rec.h=want*CSS_SCALE_Y;rec.el.style.height=rec.h+'px';
});
// 相邻译文框按阅读顺序收敛到不重叠：下沿最多延伸到后一块的上沿。
// 段落之间的空白用来容纳更长的译文，但不能压到下一段的首行。
var orderedRects=recs.filter(function(r){return r.textRect;}).sort(function(p,q){return p.textRect.y0-q.textRect.y0;});
for(var oi=1;oi<orderedRects.length;oi+=1){
var prevRect=orderedRects[oi-1].textRect,curRect=orderedRects[oi].textRect;
if(curRect.y0<prevRect.y1-0.5)prevRect.y1=Math.max(prevRect.y0+4,curRect.y0-2);
}
recs.forEach(function(rec){if(!rec.textRect||!rec.el)return;rec.h=(rec.textRect.y1-rec.textRect.y0)*CSS_SCALE_Y;rec.el.style.height=rec.h+'px';});
// 标题行高按框高收紧，避免「字号对了但行框放不下」被后面的拟合步骤缩回去。
recs.forEach(function(rec){if(rec.head&&rec.base>0&&rec.h>0)rec.lh=Math.min(rec.lh,Math.max(1.0,rec.h/rec.base));});
function over(rec){return rec.el.scrollHeight>rec.h+1||rec.el.scrollWidth>rec.w+1;}
function setSize(rec,s){rec.el.style.fontSize=(rec.base*s).toFixed(2)+'px';rec.el.style.lineHeight=rec.lh.toFixed(2);}
// 每块各求最小可容纳缩放，整页取最保守值但不低于 0.85，保证同页字号统一；个别长译文再单独缩。
var fits=recs.map(function(rec){if(!rec.el)return 1;setSize(rec,1);if(!over(rec))return 1;var lo=0.2,hi=1;for(var it=0;it<12;it+=1){var mid=(lo+hi)/2;setSize(rec,mid);if(over(rec))hi=mid;else lo=mid;}return lo;});
recs.forEach(function(rec,idx){rec.fitMin=fits[idx];});
var bodyFits=[];fits.forEach(function(f,idx){if(recs[idx].el&&!recs[idx].head)bodyFits.push(f);});
// 全页统一缩放取正文可容纳比例的中位数：单个长段落放不下时只缩它自己，
// 不用一个块把整页字号都压小。
var page=Math.max(0.85,Math.min(1,bodyFits.length?median(bodyFits):1));
recs.forEach(function(rec,idx){if(!rec.el)return;var s=Math.min(page,fits[idx]);while(s>0.3){setSize(rec,s);if(!over(rec))break;s-=0.02;}setSize(rec,s);});
// 译文顶对齐：向外扩出来的空白只用来容纳更长的译文，不把首行推离原来的基线。
recs.forEach(function(rec){if(!rec.el)return;rec.el.style.paddingTop='';});
// 落位记录：模型框与最终落位的偏差用于核对版面是否原位替换。
// 这段脚本运行在离屏网页里，诊断数据写进 DOM，由 native 侧读回并记日志。
var rows=[];
recs.forEach(function(rec){
var item=rec.item;if(!item)return;
var g=rec.g;
rows.push({index:item.index,type:item.type,modelY0:Math.round(item.y),modelY1:Math.round(item.y+item.height),finalY0:Math.round(rec.rect.y0),finalY1:Math.round(rec.rect.y1),lines:g?g.lines:0,base:rec.base?Number(rec.base.toFixed(2)):0,fit:Number((rec.fitMin||1).toFixed(3)),scale:rec.el?Number((parseFloat(rec.el.style.fontSize)/Math.max(0.01,rec.base)).toFixed(3)):0});
});
try{
var diag=document.createElement('script');
diag.id='mn-diag';
diag.type='application/json';
diag.textContent=JSON.stringify({page:{width:W0,height:H0,scanWidth:W,scanHeight:H,scanScale:SCAN_SCALE},pageMed:pageMed,bodyBase:Number(bodyBase.toFixed(2)),groups:groups.length,rawGroups:rawGroupCount,splitTrace:splitTrace,groupList:groups.map(function(g){return {y0:Math.round(g.y0),y1:Math.round(g.y1),lines:g.lines};}),alignMs:Date.now()-__t0,blocks:rows});
document.body.appendChild(diag);
}catch(diagError){}
finish();
}catch(e){fail(e);}}
var image=document.querySelector('img.page');if(image&&image.complete&&image.naturalWidth)run();else if(image){image.addEventListener('load',run);image.addEventListener('error',function(){fail("page image load error");});}else fail("page image missing");
})();`;
  }

  return { groupRuns: model.groupRuns, alignGroups: model.alignGroups, script: script };
});
