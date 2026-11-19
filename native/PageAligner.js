(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPageAligner = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 把行墨迹按段落聚合：间隔超过 gap 或在 heading 边界处切开。
  function groupRuns(runs, gap, splits) {
    var out = [];
    var cuts = splits || [];
    (runs || []).forEach(function (run) {
      if (!out.length) {
        out.push([run]);
        return;
      }
      var current = out[out.length - 1];
      var previous = current[current.length - 1];
      var broken = run.y0 - previous.y1 - 1 > gap;
      if (!broken) {
        for (var i = 0; i < cuts.length; i += 1) {
          if (previous.y1 < cuts[i] && cuts[i] <= run.y0) {
            broken = true;
            break;
          }
        }
      }
      if (broken) out.push([run]);
      else current.push(run);
    });
    return out;
  }

  function boxOf(groups, first, last) {
    var g = groups[first];
    var box = { x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1 };
    for (var i = first + 1; i <= last; i += 1) {
      box.x0 = Math.min(box.x0, groups[i].x0);
      box.x1 = Math.max(box.x1, groups[i].x1);
      box.y0 = Math.min(box.y0, groups[i].y0);
      box.y1 = Math.max(box.y1, groups[i].y1);
    }
    return box;
  }

  function mismatch(block, box, width, height) {
    var top = block.y, bottom = top + block.height, centerY = (top + bottom) / 2;
    var centerX = block.x + block.width / 2, boxCenterY = (box.y0 + box.y1) / 2;
    var boxCenterX = (box.x0 + box.x1) / 2, dyTop = (box.y0 - top) / height;
    var dyBottom = (box.y1 - bottom) / height;
    var dyCenter = (boxCenterY - centerY) / height;
    var dxCenter = (boxCenterX - centerX) / width;
    var dh = ((box.y1 - box.y0) - (bottom - top)) / height;
    return 2 * dyTop * dyTop + 2 * dyBottom * dyBottom +
      dyCenter * dyCenter + 0.5 * dxCenter * dxCenter + 2 * dh * dh;
  }

  // DP：按阅读顺序把墨迹段分配给可译块。段必须覆盖所有块；段不足时允许空块。
  function alignGroups(groups, blocks, width, height) {
    var count = (blocks || []).length;
    var groupCount = (groups || []).length;
    var w = Math.max(1, Number(width) || 1);
    var h = Math.max(1, Number(height) || 1);
    if (!count) return [];
    if (!groupCount) {
      return blocks.map(function (_block, index) {
        return { index: index, first: -1, last: -1 };
      });
    }
    var INF = 1e9;
    var EMPTY = groupCount >= count ? INF : 0.06;
    var dp = [], from = [], k, r;
    for (k = 0; k <= count; k += 1) {
      dp.push(new Array(groupCount + 1).fill(INF));
      from.push(new Array(groupCount + 1).fill(null));
    }
    dp[0][0] = 0;
    for (k = 1; k <= count; k += 1) {
      for (r = 0; r <= groupCount; r += 1) {
        if (dp[k - 1][r] + EMPTY < dp[k][r]) {
          dp[k][r] = dp[k - 1][r] + EMPTY;
          from[k][r] = { empty: true };
        }
        for (var i = 0; i < r; i += 1) {
          if (dp[k - 1][i] >= INF) continue;
          var box = boxOf(groups, i, r - 1);
          var value = dp[k - 1][i] + mismatch(blocks[k - 1], box, w, h);
          if (value < dp[k][r]) {
            dp[k][r] = value;
            from[k][r] = { empty: false, first: i, last: r - 1 };
          }
        }
      }
    }
    if (dp[count][groupCount] >= INF) {
      return blocks.map(function (_block, index) {
        return { index: index, first: -1, last: -1 };
      });
    }
    var placed = [];
    r = groupCount;
    for (k = count; k > 0; k -= 1) {
      var step = from[k][r];
      if (!step) return [];
      if (step.empty) {
        placed.push({ index: k - 1, first: -1, last: -1 });
      } else {
        placed.push({ index: k - 1, first: step.first, last: step.last });
        r = step.first;
      }
    }
    placed.reverse();
    return placed;
  }

  // 从矩形里挖掉一个保护矩形（公式/图表），返回剩余矩形块。
  function subtractRect(rect, cut) {
    var out = [], x0 = rect.x0, x1 = rect.x1, y0 = rect.y0, y1 = rect.y1;
    if (cut.x1 <= x0 || cut.x0 >= x1 || cut.y1 <= y0 || cut.y0 >= y1) return [rect];
    function add(a, b, c, d) {
      if (b - a > 0.5 && d - c > 0.5) out.push({ x0: a, x1: b, y0: c, y1: d });
    }
    add(x0, x1, y0, Math.min(y1, cut.y0));
    add(x0, x1, Math.max(y0, cut.y1), y1);
    var cy0 = Math.max(y0, cut.y0);
    var cy1 = Math.min(y1, cut.y1);
    add(x0, Math.min(x1, cut.x0), cy0, cy1);
    add(Math.max(x0, cut.x1), x1, cy0, cy1);
    return out;
  }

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
var W=${Math.round(width)},H=${Math.round(height)},BLOCKS=${JSON.stringify(meta)};
var groupRuns=${groupRuns.toString()};
var boxOf=${boxOf.toString()};
var mismatch=${mismatch.toString()};
var alignGroups=${alignGroups.toString()};
var subtractRect=${subtractRect.toString()};
function finish(){window.__mnAligned=true;}
function run(){try{
var img=document.querySelector('img.page');
if(!img||!img.complete||!img.naturalWidth){finish();return;}
var canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;var ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,W,H);
var data;try{data=ctx.getImageData(0,0,W,H).data;}catch(e){finish();return;}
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
var prot=BLOCKS.filter(function(b){return !b.translatable&&/formula|figure|table|image/.test(b.type);});
var splits=[];
for(i=1;i<BLOCKS.length;i+=1){if(/heading|title/.test(BLOCKS[i].type)){var prev=BLOCKS[i-1];splits.push((prev.y+prev.height+BLOCKS[i].y)/2);}}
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
var pageMed=median(allLines.map(function(l){return l.y1-l.y0+1;}))||Math.round(H*0.014);
var protRects=prot.map(function(b){
var bx0=b.x,by0=b.y,bx1=b.x+b.width,by1=b.y+b.height,bcy=(by0+by1)/2;
var best=null,bs=1e9;
for(var q=0;q<allLines.length;q+=1){var l=allLines[q];var s=Math.abs(l.x0-bx0)+Math.abs(l.x1-bx1)+2*Math.abs((l.y0+l.y1)/2-bcy)+Math.abs((l.y1-l.y0)-(by1-by0));if(s<bs){bs=s;best=l;}}
var pad=Math.max(2,Math.round(W*0.002));
if(best&&bs<W*0.75){var x0=best.x0,x1=best.x1,y0=best.y0,y1=best.y1,h=Math.max(4,best.y1-best.y0);
for(var q2=0;q2<allLines.length;q2+=1){var l2=allLines[q2];if(l2===best)continue;if(Math.abs((l2.y0+l2.y1)/2-((y0+y1)/2))>h*2.4)continue;if(Math.abs(l2.x0-best.x0)>W*0.12||Math.abs(l2.x1-best.x1)>W*0.12)continue;x0=Math.min(x0,l2.x0);x1=Math.max(x1,l2.x1);y0=Math.min(y0,l2.y0);y1=Math.max(y1,l2.y1);}
return {x0:Math.max(0,x0-pad),x1:Math.min(W,x1+pad),y0:Math.max(0,y0-pad),y1:Math.min(H,y1+pad)};}
return {x0:Math.max(0,bx0-pad),x1:Math.min(W,bx1+pad),y0:Math.max(0,by0-pad),y1:Math.min(H,by1+pad)};
});
function protectedLine(l){var cy=(l.y0+l.y1)/2;for(var q=0;q<protRects.length;q+=1){var pr=protRects[q];if(cy>=pr.y0&&cy<=pr.y1)return true;}return false;}
var groups=[];
colLines.forEach(function(lines){
var kept=lines.filter(function(l){return !protectedLine(l);});
var raw=groupRuns(kept,H*0.010,splits);
raw.forEach(function(part){
var box={y0:part[0].y0,y1:part[part.length-1].y1,x0:part[0].x0,x1:part[0].x1,lines:part.length};
part.forEach(function(line){box.x0=Math.min(box.x0,line.x0);box.x1=Math.max(box.x1,line.x1);});
var hs=[],adv=[],xhs=[];
for(var q=0;q<part.length;q+=1){hs.push(part[q].y1-part[q].y0);xhs.push(part[q].xh||0);if(q>0)adv.push(part[q].y0-part[q-1].y0);}
box.hMed=median(hs)||Math.max(6,box.y1-box.y0);
box.adv=median(adv)||box.hMed*1.30;box.xh=median(xhs.filter(function(v){return v>0;}))||0;
if(box.lines>1&&box.hMed>box.adv*0.98)box.hMed=box.adv*0.98;
groups.push(box);
});
});
var items=BLOCKS.filter(function(b){return b.translatable;}),placed=alignGroups(groups,items,W,H);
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
var pad=Math.max(1,Math.round(W*0.0015));recs.push({item:item,el:el,g:g,seg:seg,rect:{x0:Math.max(0,x0-pad),x1:Math.min(W,x1+pad),y0:Math.max(0,top-pad),y1:Math.min(H,bottom+pad)}});
});
var used={};recs.forEach(function(rec){if(!rec.seg)return;for(var q=rec.seg.first;q<=rec.seg.last;q+=1)used[q]=true;});
for(var gi=0;gi<groups.length;gi+=1){if(used[gi])continue;var ug=groups[gi];var best=-1,bd=1e9;for(var ri=0;ri<recs.length;ri+=1){var rec=recs[ri];if(!rec.g)continue;var cy=(ug.y0+ug.y1)/2;var d=cy<rec.rect.y0?rec.rect.y0-cy:(cy>rec.rect.y1?cy-rec.rect.y1:0);if(d<bd){bd=d;best=ri;}}if(best>=0&&bd<H*0.12){var rr=recs[best].rect;rr.x0=Math.min(rr.x0,ug.x0-2);rr.x1=Math.max(rr.x1,ug.x1+2);rr.y0=Math.min(rr.y0,ug.y0-2);rr.y1=Math.max(rr.y1,ug.y1+2);}}
// 覆写内容带内所有非保护墨迹行：只靠译文矩形做 cover 会漏掉未分配的行，留下英文残影。
function paintRect(box,color){var rest=[box];protRects.forEach(function(cut){var out=[];for(var q=0;q<rest.length;q+=1){var parts=subtractRect(rest[q],cut);for(var pi=0;pi<parts.length;pi+=1)out.push(parts[pi]);}rest=out;});rest.forEach(function(r){if(r.x1-r.x0<2||r.y1-r.y0<2)return;var d=document.createElement('div');d.className='cover';d.style.left=(r.x0)+'px';d.style.top=(r.y0)+'px';d.style.width=(r.x1-r.x0)+'px';d.style.height=(r.y1-r.y0)+'px';d.style.background=color;document.body.appendChild(d);});}
// 内容带按整页正文墨迹算，而不是按译文矩形算：模型漏掉的整行也要擦掉，否则底部会残留英文。
var bandTop=H,bandBottom=0;
colLines.forEach(function(lines){lines.forEach(function(line){if(protectedLine(line))return;if(line.x1-line.x0<W*0.12)return;var cy=(line.y0+line.y1)/2;if(cy<H*0.03||cy>H*0.97)return;bandTop=Math.min(bandTop,line.y0);bandBottom=Math.max(bandBottom,line.y1);});});
if(bandBottom>bandTop){colLines.forEach(function(lines){lines.forEach(function(line){if(protectedLine(line))return;if(line.x1-line.x0<W*0.05)return;var cy=(line.y0+line.y1)/2;if(cy<bandTop-H*0.01||cy>bandBottom+H*0.01)return;var lp=Math.max(1,Math.round(W*0.0015));var box={x0:Math.max(0,line.x0-lp),x1:Math.min(W,line.x1+lp),y0:Math.max(0,line.y0-lp),y1:Math.min(H,line.y1+lp)};paintRect(box,sample(box));});});}
recs.forEach(function(rec){
var rects=[rec.rect];protRects.forEach(function(cut){var out=[];for(var q=0;q<rects.length;q+=1){var parts=subtractRect(rects[q],cut);for(var pi=0;pi<parts.length;pi+=1)out.push(parts[pi]);}rects=out;});
var best=null,bestArea=0;rects.forEach(function(r){var a=(r.x1-r.x0)*(r.y1-r.y0);if(a>bestArea){bestArea=a;best=r;}});rec.textRect=best;
rects.forEach(function(r){if(r.x1-r.x0<2||r.y1-r.y0<2)return;var d=document.createElement('div');d.className='cover';d.style.left=(r.x0)+'px';d.style.top=(r.y0)+'px';d.style.width=(r.x1-r.x0)+'px';d.style.height=(r.y1-r.y0)+'px';d.style.background=sample(r);document.body.appendChild(d);});
});
recs.forEach(function(rec){
var el=rec.el;if(!el)return;var r=rec.textRect;if(!r){el.style.display='none';return;}
var pw=r.x1-r.x0,ph=r.y1-r.y0;el.style.left=r.x0+'px';el.style.top=r.y0+'px';el.style.width=pw+'px';el.style.height=ph+'px';el.style.background='transparent';var g=rec.g;var ink=(g&&g.hMed)||pageMed,adv=(g&&g.adv)||ink*1.3;
// 墨迹只用来估层级与基准；字号最终由「正文基准 x 层级比例」统一给，单行标题不会被自身行高带小。
rec.inkBase=Math.max(5,Math.min(H*0.06,Math.min(ink*0.95,adv*0.80)));
var type=String(rec.item.type||'');var lvl=Number(rec.item.level)||0;rec.lvl=lvl;rec.w=pw;rec.h=ph;
rec.head=/heading|title|subtitle|section/.test(type)||(lvl>=1&&lvl<=6);rec.xh=(g&&g.xh)||0;
});
var bodyBases=[];recs.forEach(function(rec){if(rec.el&&!rec.head)bodyBases.push(rec.inkBase);});var bodyBase=median(bodyBases)||pageMed*0.80;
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
base=Math.max(5,Math.min(H*0.06,base));rec.base=base;
rec.lh=g&&g.lines>1?Math.max(1.12,Math.min(1.55,(g.adv||base*1.3)/Math.max(5,base))):(rec.head?1.25:1.3);
});
// 段落下方若是空白就把译文框往下吃满：留白页不该把整页字号压小。
function blankBelow(rec){var r=rec.textRect;var limit=Math.min(H*0.97,r.y1+(r.y1-r.y0)*2.4);
recs.forEach(function(o){if(o===rec||!o.textRect)return;if(o.textRect.y0>=r.y1-1&&o.textRect.x0<r.x1&&o.textRect.x1>r.x0)limit=Math.min(limit,o.textRect.y0-2);});
allLines.forEach(function(l){var cy=(l.y0+l.y1)/2;if(cy<=r.y1+1||l.x1<r.x0||l.x0>r.x1)return;limit=Math.min(limit,l.y0-2);});
return Math.max(r.y1,limit);}
recs.forEach(function(rec){if(!rec.textRect||!rec.el)return;rec.textRect.y1=blankBelow(rec);rec.h=rec.textRect.y1-rec.textRect.y0;rec.el.style.height=rec.h+'px';});
// 标题行高按框高收紧，避免「字号对了但行框放不下」被后面的拟合步骤缩回去。
recs.forEach(function(rec){if(rec.head&&rec.base>0&&rec.h>0)rec.lh=Math.min(rec.lh,Math.max(1.0,rec.h/rec.base));});
function over(rec){return rec.el.scrollHeight>rec.h+1||rec.el.scrollWidth>rec.w+1;}
function setSize(rec,s){rec.el.style.fontSize=(rec.base*s).toFixed(2)+'px';rec.el.style.lineHeight=rec.lh.toFixed(2);}
// 每块各求最小可容纳缩放，整页取最保守值但不低于 0.85，保证同页字号统一；个别长译文再单独缩。
var fits=recs.map(function(rec){if(!rec.el)return 1;setSize(rec,1);if(!over(rec))return 1;var lo=0.2,hi=1;for(var it=0;it<12;it+=1){var mid=(lo+hi)/2;setSize(rec,mid);if(over(rec))hi=mid;else lo=mid;}return lo;});
var bodyFits=[];fits.forEach(function(f,idx){if(recs[idx].el&&!recs[idx].head)bodyFits.push(f);});
var page=Math.max(0.85,Math.min(1,Math.min.apply(null,bodyFits.concat([1]))));
recs.forEach(function(rec,idx){if(!rec.el)return;var s=Math.min(page,fits[idx]);while(s>0.3){setSize(rec,s);if(!over(rec))break;s-=0.02;}setSize(rec,s);});
recs.forEach(function(rec){if(!rec.el||!rec.el.firstChild)return;var sh=rec.el.firstChild.getBoundingClientRect().height;var pad=Math.max(0,(rec.h-sh)/2);if(pad>0.5)rec.el.style.paddingTop=pad.toFixed(1)+'px';});
finish();
}catch(e){finish();}}
var image=document.querySelector('img.page');if(image&&image.complete&&image.naturalWidth)run();else if(image){image.addEventListener('load',run);image.addEventListener('error',finish);}else finish();
})();`;
  }

  return { groupRuns: groupRuns, alignGroups: alignGroups, script: script };
});
