// The glass behind the two bars: a small blurred copy of the wallpaper, bent along the edges.
// It is drawn once per photo or layout, at a quarter of the screen size, and never while something moves.
(function(){
  var stage=document.getElementById("stage"),host=document.getElementById("lenses");
  var surfaces=Array.from(document.querySelectorAll("#utils,#tray .dock"));
  var small=null,smallKey="",drawn="",timer=0,job=0,next=null;
  var fastGlass=false,slowFrames=0;
  var pending=null,incoming=null;
  // A resize or resume can request the same photo while its decode is still running.
  async function decode(img,key){
    var opts={resizeWidth:480,resizeHeight:270,resizeQuality:"medium"},source=img;
    if(/^(blob|data):/.test(key))try{source=await(await fetch(key)).blob();}catch(e){}
    if(img.src!==key)return null;
    try{return await createImageBitmap(source,opts);}
    catch(e){
      if(source===img||img.src!==key)throw e;
      return createImageBitmap(img,opts);
    }
  }
  async function shrink(img){
    var key=img.src;
    if(small&&smallKey===key){pending=null;return small;}
    if(pending&&pending.key===key)return pending.task;
    var request=pending={key:key};
    request.task=decode(img,key).then(function(bitmap){
      // A late decode must never close or replace the current wallpaper.
      if(pending!==request||img.src!==key||visiblePhoto()!==img){
        if(bitmap)bitmap.close();
        return null;
      }
      if(!bitmap)return null;
      if(small)small.close();
      small=bitmap;smallKey=key;
      return bitmap;
    });
    try{return await request.task;}
    finally{if(pending===request)pending=null;}
  }
  function visiblePhoto(){
    // Both photos have .on during the fade. Their DOM order alternates.
    return incoming&&incoming.isConnected&&incoming.classList.contains("on")?incoming:document.querySelector(".wallpaper-still.on");
  }
  function boxes(){
    var base=stage.getBoundingClientRect(),scale=1920/base.width;
    return surfaces.map(function(node){
      var q=node.getBoundingClientRect();
      // The tray translates during wake. Cache its layout position, never a transition frame.
      var y=0,at=node;
      while(at&&at!==stage){y+=at.offsetTop;at=at.offsetParent;}
      return {x:Math.round((q.left-base.left)*scale),y:at===stage?y:Math.round((q.top-base.top)*scale),w:node.offsetWidth,h:node.offsetHeight};
    });
  }
  function lens(photo,box){
    var divisor=fastGlass?6:4;
    var c=document.createElement("canvas"),w=c.width=Math.max(24,Math.round(box.w/divisor)),h=c.height=Math.max(18,Math.round(box.h/divisor));
    c.style.cssText="left:"+box.x+"px;top:"+box.y+"px;width:"+box.w+"px;height:"+box.h+"px";
    var g=c.getContext("2d",{willReadFrequently:true});
    g.filter="blur(1.2px) saturate(112%)";
    g.drawImage(photo,box.x/4-4,box.y/4-4,w+8,h+8,-4,-4,w+8,h+8);
    if(fastGlass)return c;
    var source;
    try{source=g.getImageData(0,0,w,h);}catch(e){return c;}
    var out=g.createImageData(w,h),a=new Uint32Array(source.data.buffer),b=new Uint32Array(out.data.buffer);
    var radius=Math.min(14,h/2),bevel=5;
    b.set(a);
    for(var y=0;y<h;y++)for(var x=0;x<w;x++){
      if(y>bevel&&y<h-bevel&&x>radius&&x<w-radius){x=Math.max(x,Math.ceil(w-radius)-1);continue;}
      var dx=x-Math.max(radius,Math.min(w-radius,x)),dy=y-Math.max(radius,Math.min(h-radius,y));
      var len=Math.sqrt(dx*dx+dy*dy),depth=radius-len;
      if(depth<0||depth>bevel||!len)continue;
      var bend=(1-depth/bevel)*(1-depth/bevel)*6/len;
      b[y*w+x]=a[Math.round(y-dy*bend)*w+Math.round(x-dx*bend)];
    }
    g.putImageData(out,0,0);
    return c;
  }
  // A strongly blurred piece of the wallpaper for a window that covers it.
  window.glassPane=function(box){
    var img=visiblePhoto();
    var photo=img?(img.src===smallKey?small:null):document.getElementById("landscape");
    if(!photo||photo.hidden||!photo.width)return null;
    var c=document.createElement("canvas"),w=c.width=Math.round(box.w/8),h=c.height=Math.round(box.h/8),k=photo.width/1920;
    var g=c.getContext("2d");
    g.filter="blur(5px) saturate(135%)";
    try{g.drawImage(photo,(box.x-80)*k,(box.y-80)*k,(box.w+160)*k,(box.h+160)*k,-10,-10,w+20,h+20);}catch(e){return null;}
    return c;
  };
  function blocked(){return document.hidden||stage.classList.contains("library")||stage.classList.contains("gallery")||stage.classList.contains("resting")||stage.classList.contains("waking");}
  function show(layer){
    if(!layer&&!host.firstChild)return;
    host.replaceChildren();
    if(layer)host.appendChild(layer);
    surfaces.forEach(function(node){if(layer)node.style.setProperty("--lens","none");else node.style.removeProperty("--lens");});
  }
  async function build(img,mine,rects){
    var started=performance.now();
    var photo=await shrink(img);
    if(!photo||mine!==job||blocked()||img.src!==smallKey)return null;
    var layer=document.createElement("div");
    rects.forEach(function(box){if(box.w>=60&&box.h>=40)layer.appendChild(lens(photo,box));});
    var elapsed=performance.now()-started;
    if(elapsed>28&&++slowFrames>=2)fastGlass=true;
    else if(elapsed<12&&slowFrames>0)slowFrames--;
    layer._key=img.src+JSON.stringify(rects);
    return layer;
  }
  async function draw(){
    if(blocked())return;
    var mine=++job,img=visiblePhoto();
    if(!img){
      pending=incoming=null;
      if(small)small.close();
      small=null;smallKey=drawn="";show(null);return;
    }
    if(!img.naturalWidth||next)return;
    var rects=boxes();
    if(drawn===img.src+JSON.stringify(rects))return;
    try{
      var layer=await build(img,mine,rects);
      if(!layer||mine!==job)return;
      drawn=layer._key;show(layer);
    }catch(e){if(mine===job){drawn="";show(null);}}
  }
  function schedule(){
    job++;next=null;clearTimeout(timer);
    var delay=Date.now()-lastInputAt<350?360:120;
    timer=setTimeout(draw,delay);
  }
  // Used by the wallpaper change: prepare the new glass unseen, then fade it in with the photo.
  window.prepareGlass=async function(img){
    var mine=++job;incoming=img;next=null;clearTimeout(timer);
    if(blocked())return;
    try{var layer=await build(img,mine,boxes());if(mine===job)next=layer;}catch(e){}
  };
  window.fadeGlass=function(timing){
    var layer=next;next=null;
    if(!layer||!layer._key.endsWith(JSON.stringify(boxes()))){schedule();return;}
    var old=host.firstChild;
    if(!old){drawn=layer._key;show(layer);return;}
    host.appendChild(layer);drawn=layer._key;
    layer.animate([{opacity:0},{opacity:1}],timing).onfinish=function(){if(layer.isConnected)while(host.firstChild!==layer)host.firstChild.remove();};
  };
  document.querySelectorAll(".wallpaper-still").forEach(function(n){n.addEventListener("load",function(){if(n.classList.contains("on"))schedule();});});
  if(window.ResizeObserver){var watch=new ResizeObserver(schedule);surfaces.forEach(function(n){watch.observe(n);});}
  new MutationObserver(function(){if(!blocked()&&!next)schedule();}).observe(stage,{attributes:true,attributeFilter:["class"]});
  document.addEventListener("visibilitychange",schedule);
  window.addEventListener("resize",schedule);
  document.getElementById("tray").addEventListener("transitionend",function(e){if(e.target===this)schedule();});
  window.refreshGlass=schedule;
  // The wallpaper may have changed while the bars were away: do not bring back glass from the old one.
  window.dropGlass=function(){
    var img=visiblePhoto();
    if(drawn&&(!img||drawn.indexOf(img.src+"[")!==0)){job++;next=null;drawn="";show(null);}
  };
  schedule();
})();
