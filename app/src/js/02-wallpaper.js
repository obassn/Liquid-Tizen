  // ---- live wallpaper (test) ----
  var WALLPAPERS = wallpaperCatalog;
  var uploadedPhotos=(CONFIG.pictures||[]).filter(function(p){return /^user-[a-f0-9]{20}$/.test(p.id)&&p.file==="wallpapers/"+p.id+".jpg";});
  uploadedPhotos.forEach(function(p,i){
    WALLPAPERS.splice(i+1,0,{id:p.id,file:p.file,name:p.name||"My photo",category:"My photos",still:true,personal:true});
  });
  var wallpaperIndex = 0;
  var stillActive = 0;
  var stillLoadToken = 0;
  function isStillWallpaper(wp) {
    return !!(wp && (wp.still || /\.(?:jpe?g|png)$/i.test(wp.file || "")));
  }
  // Paint a small copy immediately, before the full resolution image decodes.
  function rememberPreview(img,id){
    var src=img.src;
    setTimeout(function(){
      if(document.hidden||img.src!==src||!img.naturalWidth||WALLPAPERS[wallpaperIndex].id!==id)return;
      try{
        var c=document.createElement("canvas");c.width=640;c.height=360;
        c.getContext("2d").drawImage(img,0,0,640,360);
        var data=c.toDataURL("image/jpeg",.74);
        if(data.length<170000)localStorage.setItem("home-poster",JSON.stringify({id:id,data:data}));
      }catch(e){}
    },450);
  }
  var pendingPhoto=null;
  function cancelPhoto(){
    ++stillLoadToken;
    if(pendingPhoto)pendingPhoto.abort();
    pendingPhoto=null;
  }
  var keptAt=0;
  function releaseStill(img){
    img.onload=img.onerror=null;
    img.classList.remove("on");
    if(img.src.startsWith("blob:")&&img.src!==daily.file&&!albumURLs?.has(img.src))URL.revokeObjectURL(img.src);
    img.removeAttribute("src");
  }
  function showStill(src,backup){
    cancelPhoto();
    var token=stillLoadToken,wp=WALLPAPERS[wallpaperIndex];
    var current=stillActive?el.wallpaperStillNext:el.wallpaperStill;
    var incoming=stillActive?el.wallpaperStill:el.wallpaperStillNext;
    finishFade();
    releaseStill(incoming);
    if(!current.classList.contains("on")&&liveCanvas.hidden&&/^https:/.test(src)){
      current.src="wallpapers/default.jpg";current.classList.add("on");
    }
    function present(url,record,retry){
      if(token!==stillLoadToken)return;
      var objectURL=record?URL.createObjectURL(record.blob):null;
      incoming.fetchPriority="high";
      incoming.decoding="async";
      incoming.onerror=function(){
        if(token!==stillLoadToken)return;
        releaseStill(incoming);
        if(retry)return retry();
        if(backup)return showStill(backup);
        if(wp===daily)dailyStamp="";
        if(!current.classList.contains("on")&&src!=="wallpapers/default.jpg")showStill("wallpapers/default.jpg");
      };
      incoming.onload=function(){
        if(token!==stillLoadToken)return;
        incoming.onload=incoming.onerror=null;
        if(!state.wallOpen)displayArt(wp);
        incoming.classList.add("on");stillActive=1-stillActive;
        fadeStill(current,incoming);
        if(record&&retry===null)wallStore.save("selected",record);
        if((record&&retry===null)||(wp===daily&&src.startsWith("blob:")&&dailyFresh)){
          rememberPreview(incoming,wp.id);
          if(wp===daily)dailyFresh=false;
        }
      };
      incoming.src=objectURL||url;
    }
    if(warmed&&warmed.src===src){
      var ready=warmed;warmed=null;
      incoming.onload=incoming.onerror=null;
      incoming.replaceWith(ready.img);
      if(stillActive)el.wallpaperStill=ready.img;else el.wallpaperStillNext=ready.img;
      ready.img.id=incoming.id;ready.img.className="wallpaper-still";ready.img.alt="";
      if(!state.wallOpen)displayArt(wp);
      ready.img.classList.add("on");stillActive=1-stillActive;
      fadeStill(current,ready.img);
      // A quick rotation must not write every photo to the TV's storage.
      if(ready.record&&Date.now()-keptAt>1800000){keptAt=Date.now();wallStore.save("selected",ready.record);rememberPreview(ready.img,wp.id);}
      return;
    }
    if(!backup||!wp.category)return present(src);
    async function download(){
      if(token!==stillLoadToken)return;
      var ctl=pendingPhoto=new AbortController(),timer=setTimeout(function(){ctl.abort();},12000);
      try{
        var res=await fetch(src,{signal:ctl.signal,priority:"high"});
        if(!res.ok)throw Error();
        var blob=await res.blob();
        present(src,{src:src,blob:blob},null);
      }catch(e){if(token===stillLoadToken)present(backup);}
      finally{clearTimeout(timer);if(pendingPhoto===ctl)pendingPhoto=null;}
    }
    wallStore.take("selected").then(function(record){
      if(record&&record.src===src&&record.blob)present(src,record,download);
      else download();
    }).catch(download);
  }
  function setWallpaper(i) {
    wallpaperIndex = (i + WALLPAPERS.length) % WALLPAPERS.length;
    var wp = WALLPAPERS[wallpaperIndex];
    finishFade();cancelPhoto();
    if(!isStillWallpaper(wp)){displayArt(wp);if(window.refreshGlass)refreshGlass();}
    var still = isStillWallpaper(wp);
    if (el.wallpaperStill) {
      if (still) {
        if(!(wp===daily&&wp.file==="wallpapers/default.jpg"&&el.wallpaperStill.src.startsWith("data:image/jpeg")&&el.wallpaperStill.classList.contains("on")))
          showStill(wp.file || wp.thumb, wp.preview);
      } else {
        releaseStill(el.wallpaperStill);releaseStill(el.wallpaperStillNext);
      }
    }
    if (wp.file && !still) {
      el.wallpaper.src = wp.file;
      el.wallpaper.classList.add("on");
      el.wallpaperDim.classList.add("on");
      var p = el.wallpaper.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      el.wallpaper.classList.remove("on");
      if (!still) el.wallpaperDim.classList.remove("on");
      el.wallpaper.pause();
      el.wallpaper.removeAttribute("src");
      // Detaching the source is enough for a still wallpaper. A synchronous
      // video.load() here stalls the TV's main thread during OK/selection.
      if (!still) setTimeout(function () { try { el.wallpaper.load(); } catch (e) {} }, 0);
    }
    try { localStorage.setItem("tv-wallpaper", wp.id); } catch (e) {}
    renderControls();
    if(wp===daily)refreshDaily();
    if (state.wallOpen) toast(wp.name);
  }
  function cycleWallpaper(dir) { setWallpaper(wallpaperIndex + (dir || 1)); }
  function applySavedWallpaper() {
    var id = "";
    try { id = localStorage.getItem("tv-wallpaper") || ""; } catch (e) {}
    if (!id) return false;
    for (var i = 0; i < WALLPAPERS.length; i++) {
      if (WALLPAPERS[i].id === id) { setWallpaper(i); return true; }
    }
    return false;
  }
  function loadWallpaperCatalog() {
    try {
      if (!localStorage.getItem("default-wallpaper-v1")) {
        localStorage.setItem("tv-wallpaper",CONFIG.wallpaper||"bing-ParisSunset_EN-US6532307523");
        localStorage.setItem("default-wallpaper-v1","1");
      }
    } catch (e) {}
    if (!applySavedWallpaper()) setWallpaper(0);
    refreshDaily();
  }
