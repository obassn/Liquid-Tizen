  var dailyFresh=false,daily=WALLPAPERS[0],dailyStamp="",dailyBusy=false,dailyReady=false,dailyRetry=0;
  function updateDailyImage(src,stamp){
    var old=daily.file;
    daily.file=src;dailyStamp=stamp;
    if(WALLPAPERS[wallpaperIndex]===daily)showStill(src);
    if(state.wallOpen){
      var img=el.wallgrid.querySelector("[data-wall='0'] img");
      if(img)img.src=src;
      if(state.wallIndex===0)previewArt();
    }
    if(old.startsWith("blob:"))URL.revokeObjectURL(old);
  }
  async function refreshDaily(){
    if(dailyBusy||document.hidden||(!state.wallOpen&&WALLPAPERS[wallpaperIndex]!==daily))return;
    var stamp=dayStamp();
    if(stamp===dailyStamp||Date.now()<dailyRetry)return;
    dailyBusy=true;
    var url="",timer;
    try{
      if(!dailyReady){
        dailyReady=true;
        var cached=await wallStore.take("daily");
        if(cached&&cached.blob){
          updateDailyImage(URL.createObjectURL(cached.blob),cached.stamp);
          if(stamp===dailyStamp)return;
        }
      }
      var item=Object.assign({},await readDaily());
      item.src=item.src.replace("_UHD.jpg","_"+WALLPAPERS.photoSize+".jpg");
      var ctl=new AbortController();
      timer=setTimeout(function(){ctl.abort();},10000);
      var image=await fetch(item.src,{signal:ctl.signal,priority:"high"});
      if(!image.ok)throw Error();
      var blob=await image.blob(),probe=new Image();
      url=URL.createObjectURL(blob);probe.src=url;
      await probe.decode();
      wallStore.save("daily",{stamp:stamp,blob:blob});
      dailyFresh=true;updateDailyImage(url,stamp);url="";
    }catch(e){
      if(url)URL.revokeObjectURL(url);
      dailyRetry=Date.now()+60000;
      setTimeout(refreshDaily,61000);
    }finally{clearTimeout(timer);dailyBusy=false;}
  }
  onReady(function(){
    applyConnections();
    setInterval(refreshDaily,600000);
    document.addEventListener("visibilitychange",refreshDaily);
  });
  document.addEventListener("click",function(e){
    var node=e.target.closest(".util,.tile,.wp-tile,.guide,.option,.cat");
    if(!node)return;
    if(simOpen){
      if(!node.classList.contains("util"))return;
      openSim(false);
    }
    if(weatherOpen||thingsOpen)return;
    if(state.controlsOpen){
      if(node.classList.contains("cat")){group=Array.from(node.parentNode.querySelectorAll(".cat")).indexOf(node);row=0;renderControls();}
      if(node.classList.contains("option")){row=Array.from(node.parentNode.querySelectorAll(".option")).indexOf(node);settingsKey(13);}
      return;
    }
    if(state.wallOpen){

      return;
    }
    if(node.classList.contains("util")){state.zone="utils";state.utilIndex=+node.dataset.index;}
    else if(node.classList.contains("port")){state.zone="console";portFocus=+node.dataset.port;}
    else if(node.parentNode===el.dock){state.zone="dock";state.dockIndex=+node.dataset.index;}
    else if(node.parentNode===el.grid){storeFocus=false;state.gridIndex=+node.dataset.index;}
    else return;
    paintFocus();activate();
  });

  var utils=[
    {key:"all",label:"All apps"},{key:"stream",label:"Where to watch"},{key:"forecast",label:"Weather"},{key:"news",label:"News"},
    {key:"widgets",label:"Widgets"},{key:"audio",label:"Control Center"},{key:"devices",label:CONFIG.smartthings?.provider==="ha"?"Home Assistant":"SmartThings"},{key:"edit",label:"Edit Home"},{key:"controls",label:"Settings"}
  ];
  var CONTROLS = [
    { key: "tv", label: "TV", sub: "Tuner", icon: "icons/tv.svg" },
    { key: "hdmi1", label: "HDMI 1", icon: "icons/hdmi.svg" },
    { key: "hdmi2", label: "HDMI 2", icon: "icons/hdmi.svg" },
    { key: "hdmi3", label: "HDMI 3", icon: "icons/hdmi.svg" },
    { key: "hdmi4", label: "HDMI 4", icon: "icons/hdmi.svg" },
    { key: "ambient", label: "Ambient", icon: "icons/ambient.svg" },
    { key: "wifi", label: "Wi-Fi", icon: "icons/wifi-on.svg" },
    { key: "settings", label: "TV settings", icon: "icons/gear.svg" },
    { key: "theme", label: "Theme", icon: "icons/theme.svg" },
    { key: "diag", label: "Diag", icon: "icons/diag.svg" },
    { key: "home", label: "Samsung Home", icon: "icons/home.svg" }
  ];
  function hdmiConnected(port) {
    for (var i = 0; state.videoSources && i < state.videoSources.length; i++) {
      var source = state.videoSources[i] || {};
      if (hdmiNumber(source)===Number(port)) return true;
    }
    return false;
  }
  var prefs={city:"",region:"",lat:null,lon:null,show:true,f:false,news:0,pace:14,country:"GB",weatherModel:"",newsIds:["bbc-world","guardian-world","aljazeera","dw"]};
  try{Object.assign(prefs,JSON.parse(localStorage.getItem("home-prefs-8")||"{}"));}catch(ignore){}
  // A freshly installed setup replaces the choices it covers, once.
  if(CONFIG.stamp&&prefs.stamp!==CONFIG.stamp){
    ["city","region","lat","lon","f","country","weatherModel","newsIds","market"].forEach(function(k){if(CONFIG[k]!=null)prefs[k]=CONFIG[k];});
    prefs.stamp=CONFIG.stamp;savePrefs();
  }
  if(!Array.isArray(prefs.favoriteIds))prefs.favoriteIds=[];
  try{
    var overrideToken=JSON.parse(localStorage.getItem("tv-st-token")||"null");
    if(!CONFIG.smartthings?.provider&&overrideToken&&overrideToken.stamp===(CONFIG.stamp||"")&&overrideToken.token)CONFIG.smartthings={token:overrideToken.token};
  }catch(e){}
  if(!Array.isArray(prefs.wallSources))prefs.wallSources=raw(["Favorites"]);
  if(!wpIntervals.includes(prefs.wallMinutes))prefs.wallMinutes=15;
  var photoSet=uploadedPhotos.map(function(p){return p.id;}).join(",");
  if(photoSet!==(prefs.photoSet||"")){
    prefs.photoSet=photoSet;
    prefs.favoriteIds=prefs.favoriteIds.filter(function(id){return !id.startsWith("user-")||uploadedPhotos.some(p=>p.id===id);});
    if(photoSet){
      prefs.wallSources=["My photos"];
      prefs.rotateWalls=uploadedPhotos.length>1;
      try{localStorage.setItem("default-wallpaper-v1","1");localStorage.setItem("tv-wallpaper",uploadedPhotos[0].id);}catch(e){}
    }else{
      prefs.wallSources=prefs.wallSources.filter(x=>x!=="My photos");
      if(!prefs.wallSources.length){prefs.wallSources=raw(["Favorites"]);prefs.rotateWalls=false;}
    }
    savePrefs();
  }
  planWP(false);
  configureConsole();
