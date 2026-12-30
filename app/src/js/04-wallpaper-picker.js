  var wpAction=false,wpHeart=document.getElementById("wallHeart");
  var wpSources=raw(["Favorites","Live","Mountains","Coasts","Forests","Wildlife","Cities","Waters","Winter","Night"]);
  if(uploadedPhotos.length)wpSources.unshift("My photos");
  var wpIntervals=[1,5,15,30,60,180,360,720,1440],wpTimer=0,wpBag=[];
  function favoriteWP(w){return prefs.favoriteIds.indexOf(w.id)>=0;}
  function belongsWP(w,source){
    return source===raw("Favorites")?favoriteWP(w):source===raw("Live")?w.live:w.category===source;
  }
  function rotationWP(){
    var pool=[];
    WALLPAPERS.forEach(function(w,i){
      if(i&&prefs.wallSources.some(function(source){return belongsWP(w,source);}))pool.push(i);
    });
    return pool;
  }
  var warmed=null,warmTask=null,warmTimer=0,fadeEnd=null;
  function finishFade(){if(fadeEnd)fadeEnd();}
  // The photo is decoded and its glass prepared first. Then both cross-fade together, as finished layers.
  function fadeStill(old,img){
    var fade=null,over=false;
    function done(){
      if(over)return;
      over=true;fadeEnd=null;
      releaseStill(old);img.style.zIndex=img.style.opacity="";
    }
    if(!old.classList.contains("on")||!img.animate||matchMedia("(prefers-reduced-motion: reduce)").matches){
      done();
      if(window.refreshGlass)refreshGlass();
      return;
    }
    img.style.zIndex="2";img.style.opacity="0";
    fadeEnd=function(){if(fade){fade.onfinish=null;fade.cancel();}done();if(window.refreshGlass)refreshGlass();};
    var ready=Promise.all([img.decode().catch(function(){}),window.prepareGlass?prepareGlass(img):null]);
    Promise.race([ready,new Promise(function(next){setTimeout(next,1500);})]).then(function(){
      if(over)return;
      requestAnimationFrame(function(){
        if(over)return;
        var timing={duration:700,easing:"cubic-bezier(.4,0,.6,1)"};
        fade=img.animate([{opacity:0},{opacity:1}],timing);
        img.style.opacity="";
        if(window.fadeGlass)fadeGlass(timing);
        fade.onfinish=done;
      });
    });
  }
  function stopWarm(){
    clearTimeout(warmTimer);
    if(warmTask)warmTask.abort();
    warmTask=null;
    if(warmed)releaseStill(warmed.img);
    warmed=null;
  }
  async function warmNext(i){
    var w=WALLPAPERS[i];
    if(!w||!isStillWallpaper(w)||!w.file)return;
    if(document.hidden){warmTimer=setTimeout(function(){warmNext(i);},5000);return;}
    var ctl=warmTask=new AbortController(),img=new Image(),record=null;
    var limit=setTimeout(function(){ctl.abort();},16000);
    img.decoding="async";img.fetchPriority="low";
    try{
      for(var url of [w.file,w.preview]){
        if(!url||ctl.signal.aborted)break;
        try{
          if(/^https:/.test(url)){
            var res=await fetch(url,{signal:ctl.signal,priority:"low"});
            if(!res.ok)continue;
            record={src:w.file,blob:await res.blob()};
            img.src=URL.createObjectURL(record.blob);
          }else img.src=url;
          if(img.decode)await img.decode();
          else await new Promise(function(ok,fail){img.onload=ok;img.onerror=fail;});
          if(!ctl.signal.aborted&&img.naturalWidth){
            img.onload=img.onerror=null;warmed={src:w.file,img:img,record:record};return;
          }
        }catch(e){releaseStill(img);}
      }
      releaseStill(img);
    }finally{clearTimeout(limit);if(warmTask===ctl)warmTask=null;}
  }
  function planWP(reset){
    if(reset){clearTimeout(wpTimer);wpTimer=0;wpBag=[];stopWarm();}
    if(wpTimer||!prefs.rotateWalls)return;
    var delay=prefs.wallMinutes*60000,index=-1;
    warmTimer=setTimeout(function(){
      wpBag=wpBag.filter(i=>i!==wallpaperIndex);
      if(!wpBag.length)wpBag=rotationWP().filter(i=>i!==wallpaperIndex);
      if(wpBag.length){
        index=wpBag.splice(Math.floor(Math.random()*wpBag.length),1)[0];
        warmNext(index);
      }
    },Math.max(0,delay-30000));
    wpTimer=setTimeout(function next(){
      wpTimer=0;
      if(!prefs.rotateWalls){stopWarm();return;}
      // The screensaver shows the wallpaper too, so it keeps changing there.
      var covered=homeCovered()&&!(resting&&!document.hidden);
      if(covered||warmTask){wpTimer=setTimeout(next,covered?15000:300);return;}
      if(index>=0&&index!==wallpaperIndex)setWallpaper(index);
      stopWarm();planWP(false);
    },delay);
  }

  function optionsWP(){
    var m=prefs.wallMinutes;
    return [["Auto-rotate",prefs.rotateWalls?"On":"Off"],["Change every",m===1440?"Day":m>=60?(m/60)+" h":m+" min"]].concat(wpSources.map(function(source){
      return [T(source)+(source===raw("Favorites")?" ("+prefs.favoriteIds.length+")":""),prefs.wallSources.includes(source)?"✓":"–"];
    }));
  }
  function editRotationWP(){
    if(row===0)prefs.rotateWalls=!prefs.rotateWalls;
    else if(row===1)prefs.wallMinutes=wpIntervals[(wpIntervals.indexOf(prefs.wallMinutes)+1)%wpIntervals.length];
    else{
      var src=wpSources[row-2],i=prefs.wallSources.indexOf(src);
      if(i<0)prefs.wallSources.push(src);else prefs.wallSources.splice(i,1);
    }
    planWP(true);
  }
  function markWP(){
    var w=WALLPAPERS[state.wallIndex];
    if(!state.wallIndex)return;
    var at=prefs.favoriteIds.indexOf(w.id);
    if(at<0)prefs.favoriteIds.push(w.id);else prefs.favoriteIds.splice(at,1);
    savePrefs();planWP(true);
    if(groupsWP[categoryWP]===raw("Favorites")){
      var pos=itemsWP.indexOf(state.wallIndex);
      filterWP();pageWP=Math.min(pageWP,pagesWP()-1);
      state.wallIndex=itemsWP[Math.min(pos,itemsWP.length-1)]||0;
      wpAction=false;
    }
    drawWP();previewArt();
  }
  function showHeartWP(){
    var marked=favoriteWP(WALLPAPERS[state.wallIndex]);
    wpHeart.hidden=!state.wallIndex;
    wpHeart.className=wpAction?"selected":"";
    wpHeart.textContent=marked?"♥  Saved":"♡  Favorite";
    document.getElementById("wallHint").textContent=wpAction?"↑ Return      OK Toggle favorite      ↓ Next page":tabsWP?"← → Categories      ↓ Browse wallpapers":!state.wallIndex&&visibleWP.length===1?"No favorites yet. Select a wallpaper and press ↓ then OK.":"↑ Categories      ← → Browse      "+(state.wallIndex?"↓ Favorite":"↓ Next page")+"      OK Apply      Back Cancel";
  }
  wpHeart.addEventListener("click",function(e){e.stopPropagation();tabsWP=false;markWP();});
  var groupsWP=raw(["All","Live","Favorites","Mountains","Coasts","Forests","Wildlife","Cities","Waters","Winter","Night"]);
  if(uploadedPhotos.length)groupsWP.splice(1,0,"My photos");
  var categoryWP=0,pageWP=0,tabsWP=false,itemsWP=[],visibleWP=[],previewTimer;
  var tabs=document.getElementById("wallTabs"),wallPreviewImage=document.getElementById("previewPhoto");
  function pagesWP(){return Math.max(1,Math.ceil(itemsWP.length/6));}
  function filterWP(){
    itemsWP=[];
    WALLPAPERS.forEach(function(w,i){
      if(i && (!categoryWP || belongsWP(w,groupsWP[categoryWP])))itemsWP.push(i);
    });
  }
  var liveThumbs=new Map();
  function liveThumb(id){
    var canvas=liveThumbs.get(id);
    if(!canvas){
      canvas=document.createElement("canvas");canvas.width=288;canvas.height=162;
      paintArt(canvas,id,4);liveThumbs.set(id,canvas);
    }
    return canvas;
  }
  function thumbsWP(page){
    page=(page+pagesWP())%pagesWP();
    return itemsWP.slice(page*6,page*6+6).map(function(i){return WALLPAPERS[i].thumb;});
  }
  function drawWP(){
    visibleWP=[0].concat(itemsWP.slice(pageWP*6,pageWP*6+6));
    el.wallgrid.textContent="";
    if(!tabs.firstChild)groupsWP.forEach(function(name,i){
      var tab=document.createElement("button");
      tab.textContent=T(name);tab.dataset.group=i;tab.tabIndex=-1;
      tabs.appendChild(tab);
    });
    Array.from(tabs.children).forEach(function(tab,i){tab.className=i===categoryWP?"current":"";});
    visibleWP.forEach(function(i){
      var w=WALLPAPERS[i],tile=document.createElement("div"),art=w.file?new Image():liveThumb(w.id);
      tile.className="wp-tile"+(favoriteWP(w)?" saved":"")+(i===wallpaperIndex?" sel":"");tile.dataset.wall=i;
      tile.appendChild(art);
      if(w.file){tile.classList.add("wait");art.alt="";art.decoding="async";art.src=w.thumb||w.file;}
      var label=document.createElement("span");label.textContent=w.name;tile.appendChild(label);
      el.wallgrid.appendChild(tile);
    });
    document.getElementById("wallPage").textContent=(pageWP+1)+"  /  "+pagesWP();
  }
  function previewArt(){
    var i=state.wallIndex,wp=WALLPAPERS[i];
    showHeartWP();tabs.classList.toggle("browsing",tabsWP);
    document.getElementById("previewName").textContent=wp.name;
    var type=document.getElementById("previewType");
    type.textContent=wp.category?T(wp.category).toUpperCase()+(WALLPAPERS.photoSize==="UHD"?"   /   4K UHD":""):wp.live?(prefs.live===false?"MOTION PAUSED":"LIVE WALLPAPER"):wp===daily?"CHANGES EVERY DAY":"ON DEVICE";
    Array.prototype.forEach.call(el.wallgrid.children,function(n){n.classList.toggle("focus",!tabsWP&&!wpAction&&+n.dataset.wall===i);});
    clearTimeout(previewTimer);
    wallPreviewImage.onload=wallPreviewImage.onerror=null;
    wallPreviewImage.hidden=!wp.file;
    displayArt(wp);
    if(wp.file)previewTimer=setTimeout(function(){
      wallPreviewImage.onerror=function(){wallPreviewImage.hidden=true;type.textContent="PREVIEW UNAVAILABLE";};
      wallPreviewImage.src=wp.preview||wp.file;
      // Next: the neighbour's large preview, then the thumbnails one page either way.
      var beside=WALLPAPERS[visibleWP[visibleWP.indexOf(i)+1]];
      preload([beside&&beside.preview].concat(thumbsWP(pageWP+1),thumbsWP(pageWP-1)));
    },wp.preview?175:0);
  }
  function openWallPicker(){
    state.wallOpen=true;state.wallIndex=wallpaperIndex;
    el.stage.classList.add("gallery");el.wallpicker.hidden=false;
    categoryWP=0;wpAction=tabsWP=false;filterWP();pageWP=Math.max(0,Math.floor(itemsWP.indexOf(wallpaperIndex)/6));
    drawWP();el.wallpicker.classList.add("open");previewArt();refreshDaily();
  }
  function closeWallPicker(){
    clearTimeout(previewTimer);wallPreviewImage.onerror=null;wallPreviewImage.removeAttribute("src");
    state.wallOpen=false;el.stage.classList.remove("gallery");el.wallpicker.hidden=true;el.wallpicker.classList.remove("open");
    wallPreviewImage.hidden=true;el.wallgrid.textContent="";liveThumbs.clear();displayArt(WALLPAPERS[wallpaperIndex]);
    openControls();group=2;row=0;renderControls();
  }
  function chooseWP(groupIndex,tabFocus){
    wpAction=false;categoryWP=groupIndex;pageWP=0;tabsWP=tabFocus;filterWP();drawWP();
    state.wallIndex=visibleWP[1]||0;previewArt();
  }
  function pageMoveWP(d){
    wpAction=false;pageWP=(pageWP+d+pagesWP())%pagesWP();drawWP();
    state.wallIndex=visibleWP[d<0?visibleWP.length-1:1]||0;previewArt();
  }
  function wallMove(d){
    if(wpAction)return pageMoveWP(d);
    if(tabsWP)return chooseWP((categoryWP+d+groupsWP.length)%groupsWP.length,true);
    var n=visibleWP.indexOf(state.wallIndex)+d;
    if(n<0||n>=visibleWP.length)return pageMoveWP(d);
    state.wallIndex=visibleWP[n];previewArt();
  }
  function wallActivate(){
    if(wpAction)return markWP();
    if(tabsWP){tabsWP=false;previewArt();return;}
    setWallpaper(state.wallIndex);planWP(true);closeWallPicker();closeControls();
  }
  el.wallpicker.addEventListener("click",function(e){
    e.stopPropagation();
    var node=e.target.closest("[data-wall],[data-group],[data-page]");
    if(!node)return;
    if(node.hasAttribute("data-group"))return chooseWP(+node.dataset.group,false);
    if(node.hasAttribute("data-page")){tabsWP=false;return pageMoveWP(+node.dataset.page);}
    wpAction=false;if(!tabsWP&&state.wallIndex===+node.dataset.wall)return wallActivate();
    tabsWP=false;state.wallIndex=+node.dataset.wall;previewArt();
  });
