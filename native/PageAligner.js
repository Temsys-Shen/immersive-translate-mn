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
    var box = {
      x0: groups[first].x0,
      x1: groups[first].x1,
      y0: groups[first].y0,
      y1: groups[first].y1,
    };
    for (var i = first + 1; i <= last; i += 1) {
      box.x0 = Math.min(box.x0, groups[i].x0);
      box.x1 = Math.max(box.x1, groups[i].x1);
      box.y0 = Math.min(box.y0, groups[i].y0);
      box.y1 = Math.max(box.y1, groups[i].y1);
    }
    return box;
  }

  function mismatch(block, box, width, height) {
    var top = block.y;
    var bottom = block.y + block.height;
    var centerY = (top + bottom) / 2;
    var centerX = block.x + block.width / 2;
    var boxCenterY = (box.y0 + box.y1) / 2;
    var boxCenterX = (box.x0 + box.x1) / 2;
    var dyTop = (box.y0 - top) / height;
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
    var dp = [];
    var from = [];
    var k;
    var r;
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

  function script(width, height, blocks) {
    var meta = (blocks || []).map(function (block, index) {
      var rect = (block && block.rect) || {};
      return {
        index: index,
        type: String((block && block.type) || "text"),
        translatable: Boolean(block && block.translatable !== false && block.translation),
        x: Number(rect.x) || 0,
        y: Number(rect.y) || 0,
        width: Number(rect.width) || 0,
        height: Number(rect.height) || 0,
      };
    });
    return "(function(){" +
      "var W=" + Math.round(width) + ",H=" + Math.round(height) + ",BLOCKS=" + JSON.stringify(meta) + ";" +
      "var groupRuns=" + groupRuns.toString() + ";" +
      "var boxOf=" + boxOf.toString() + ";" +
      "var mismatch=" + mismatch.toString() + ";" +
      "var alignGroups=" + alignGroups.toString() + ";" +
      "function finish(){window.__mnAligned=true;}" +
      "function run(){try{" +
      "var img=document.querySelector('img.page');" +
      "if(!img||!img.complete||!img.naturalWidth){finish();return;}" +
      "var canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;" +
      "var ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,W,H);" +
      "var data;try{data=ctx.getImageData(0,0,W,H).data;}catch(e){finish();return;}" +
      "function grayAt(x,y){var i=(y*W+x)*4;return (data[i]*299+data[i+1]*587+data[i+2]*114)/1000;}" +
      "var counts=new Uint32Array(W),y0=Math.floor(H*0.08),y1=Math.floor(H*0.92),x,y;" +
      "for(y=y0;y<y1;y+=2){for(x=0;x<W;x+=1){if(grayAt(x,y)<165)counts[x]+=1;}}" +
      "var thr=Math.max(3,Math.floor((y1-y0)/2*0.02));" +
      "var spans=[],start=-1,last=-1,i;" +
      "for(x=0;x<W;x+=1){if(counts[x]>thr){if(start<0)start=x;last=x;}else if(start>=0){spans.push([start,last]);start=-1;}}" +
      "if(start>=0)spans.push([start,last]);" +
      "var columns=[];" +
      "spans.forEach(function(s){if(!columns.length){columns.push([s[0],s[1]]);return;}var p=columns[columns.length-1];if(s[0]-p[1]<W*0.025){p[1]=s[1];}else{columns.push([s[0],s[1]]);}});" +
      "columns=columns.filter(function(c){return c[1]-c[0]>W*0.05;});" +
      "if(!columns.length)columns=[[0,W-1]];" +
      "var prot=BLOCKS.filter(function(b){return !b.translatable&&/formula|figure|table|image/.test(b.type);});" +
      "var splits=[];" +
      "for(i=1;i<BLOCKS.length;i+=1){if(/heading|title/.test(BLOCKS[i].type)){var prev=BLOCKS[i-1];splits.push((prev.y+prev.height+BLOCKS[i].y)/2);}}" +
      "var groups=[];" +
      "columns.forEach(function(col){" +
      "var rows=new Uint32Array(H),cx0=col[0],cx1=col[1];" +
      "for(y=0;y<H;y+=1){var offset=y*W;for(x=cx0;x<=cx1;x+=1){var p=(offset+x)*4;if((data[p]*299+data[p+1]*587+data[p+2]*114)/1000<165){rows[y]+=1;}}}" +
      "var rowThr=Math.max(2,Math.floor((cx1-cx0+1)*0.004));" +
      "var runs=[],rs=-1,re=-1;" +
      "for(y=0;y<H;y+=1){if(rows[y]>rowThr){if(rs<0)rs=y;re=y;}else if(rs>=0){runs.push([rs,re]);rs=-1;}}" +
      "if(rs>=0)runs.push([rs,re]);" +
      "var merged=[];" +
      "runs.forEach(function(run){if(!merged.length){merged.push(run);return;}var p=merged[merged.length-1];if(run[0]-p[1]-1<=2){p[1]=run[1];}else{merged.push(run);}});" +
      "var lines=[];" +
      "merged.forEach(function(run){" +
      "if(run[1]-run[0]<Math.max(2,Math.round(H*0.0015)))return;" +
      "var minX=W,maxX=0;" +
      "for(var yy=run[0];yy<=run[1];yy+=1){var off=yy*W;for(var xx=cx0;xx<=cx1;xx+=1){var pp=(off+xx)*4;if((data[pp]*299+data[pp+1]*587+data[pp+2]*114)/1000<165){if(xx<minX)minX=xx;if(xx>maxX)maxX=xx;}}}" +
      "if(maxX<=minX)return;" +
      "var centerX=(minX+maxX)/2,centerY=(run[0]+run[1])/2,protectedRow=false;" +
      "for(var q=0;q<prot.length;q+=1){var pb=prot[q];if(centerY>=pb.y-H*0.005&&centerY<=pb.y+pb.height+H*0.005&&centerX>=pb.x&&centerX<=pb.x+pb.width){protectedRow=true;break;}}" +
      "if(!protectedRow)lines.push({y0:run[0],y1:run[1],x0:minX,x1:maxX});" +
      "});" +
      "var raw=groupRuns(lines,H*0.010,splits);" +
      "raw.forEach(function(part){var box={y0:part[0].y0,y1:part[part.length-1].y1,x0:part[0].x0,x1:part[0].x1,lines:part.length};part.forEach(function(line){box.x0=Math.min(box.x0,line.x0);box.x1=Math.max(box.x1,line.x1);});groups.push(box);});" +
      "});" +
      "var items=BLOCKS.filter(function(b){return b.translatable;});" +
      "var placed=alignGroups(groups,items,W,H);" +
      "function sample(box){" +
      "var sr=0,sg=0,sb=0,n=0;function take(x,y){if(x<0||y<0||x>=W||y>=H)return;var p=(y*W+x)*4;var r=data[p],g=data[p+1],b=data[p+2];if(r>180&&g>180&&b>180){sr+=r;sg+=g;sb+=b;n+=1;}}" +
      "for(var x=Math.max(0,Math.round(box.x0));x<=Math.min(W-1,Math.round(box.x1));x+=4){take(x,Math.round(box.y0)-3);take(x,Math.round(box.y1)+3);}" +
      "for(var y=Math.max(0,Math.round(box.y0));y<=Math.min(H-1,Math.round(box.y1));y+=4){take(Math.round(box.x0)-3,y);take(Math.round(box.x1)+3,y);}" +
      "if(!n)return 'rgb(247,247,247)';return 'rgb('+Math.round(sr/n)+','+Math.round(sg/n)+','+Math.round(sb/n)+')';" +
      "}" +
      "placed.forEach(function(seg){" +
      "var item=items[seg.index];if(!item)return;var el=document.querySelector('.blk[data-index=\"'+item.index+'\"]');if(!el)return;" +
      "if(seg.first<0||!groups[seg.first]){el.style.display='none';return;}" +
      "var g=groups[seg.first];for(var q=seg.first+1;q<=seg.last;q+=1){var pq=groups[q];g={y0:Math.min(g.y0,pq.y0),y1:Math.max(g.y1,pq.y1),x0:Math.min(g.x0,pq.x0),x1:Math.max(g.x1,pq.x1),lines:g.lines+pq.lines};}" +
      "var pad=Math.max(1,Math.round(W*0.001));var px=Math.max(0,g.x0-pad),py=Math.max(0,g.y0-pad),pw=Math.min(W-px,g.x1-g.x0+pad*2),ph=Math.min(H-py,g.y1-g.y0+pad*2);" +
      "el.style.left=px+'px';el.style.top=py+'px';el.style.width=pw+'px';el.style.height=ph+'px';el.style.background=sample(g);" +
      "var pitch=(g.y1-g.y0+1)/Math.max(1,g.lines);var start=Math.max(8,Math.min(34,pitch*1.08));var span=el.querySelector('span');" +
      "for(var fs=Math.round(start*2)/2;fs>=8;fs-=0.5){el.style.fontSize=fs+'px';el.style.lineHeight=Math.max(1.08,Math.min(1.55,pitch/fs)).toFixed(2);if(el.scrollHeight<=ph+1)break;}" +
      "});" +
      "finish();" +
      "}catch(e){finish();}}" +
      "var image=document.querySelector('img.page');" +
      "if(image&&image.complete&&image.naturalWidth)run();else if(image){image.addEventListener('load',run);image.addEventListener('error',finish);}else finish();" +
      "})();";
  }

  return { groupRuns: groupRuns, alignGroups: alignGroups, script: script };
});