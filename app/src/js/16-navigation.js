  // TVWindow may expose a non-numeric port label while a console wakes up.
  var videoWindowOpen=false,sourceBusy=false,videoGeneration=0,videoTimeout,sourceRetry;
  function hdmiNumber(source){
    var type=String(source.type||"").toUpperCase(),name=String(source.name||"");
    if(!/^HDMI/.test(type)&&!/^HDMI/i.test(name))return 0;
    var m=String(source.number||"").match(/\d+/)||name.match(/HDMI[\s_-]*(\d+)/i)||type.match(/\d+/);
    return m?Number(m[m.length-1]):0;
  }
  function closeVideoWindow(){
    var active=videoWindowOpen;
    ++videoGeneration;videoWindowOpen=sourceBusy=false;
    clearTimeout(videoTimeout);clearTimeout(sourceRetry);
    if(active){
      try{tizen.tvwindow.hide(function(){},function(){});}catch(e){}
      lastInputAt=Date.now();syncMotion();if(window.refreshGlass)refreshGlass();
    }
  }
  document.addEventListener("visibilitychange",function(){if(document.hidden)closeVideoWindow();});
  window.addEventListener("pagehide",closeVideoWindow);
  // Ask the native TV viewer to switch the physical port. No device or signal
  // has to be present for a user to select that port. The target and source IDs
  // follow Samsung's viewer convention, as used in Vetro's SourceSwitch.cs.
  function requestHDMI(port,accepted,failed){
    var id=String(12+port),ext="png";
    try{
      if(parseFloat(tizen.systeminfo.getCapability("http://tizen.org/feature/platform.version"))>=9)ext="webp";
    }catch(e){}
    var art="/usr/apps/com.samsung.tv.theme-resource/shared/res/org.tizen.menu/Settings_Popup/device_icon/r_icon_device_s_hdmi"+port+"."+ext;
    var fields={change_source:id,sourceType:id,sourceName:"HDMI "+port,sourceIcon:art,mbrIndex:"-2"};
    var data=Object.keys(fields).map(k=>new tizen.ApplicationControlData(k,[fields[k]]));
    var cmd=new tizen.ApplicationControl("http://tizen.org/appcontrol/operation/default",null,null,null,data);
    tizen.application.launchAppControl(cmd,"org.tizen.tv-viewer",accepted,failed);
  }

  function switchSource(name,preview) {
    var port=Number(String(name).replace(/^HDMI\s*/i,""));
    if(!Number.isInteger(port)||port<1||port>4||sourceBusy||videoWindowOpen)return;
    if(!hasTizen()){toast("HDMI "+port);return;}
    var gen=++videoGeneration,round=0,win=tizen.tvwindow,usingWindow=false;
    sourceBusy=true;
    function valid(){return gen===videoGeneration&&!document.hidden;}
    function fail(){
      if(!valid())return;
      closeVideoWindow();
      toast("The TV could not select HDMI "+port+". Check the port in Settings → Console.");
    }
    function handOff(){
      if(!valid())return;
      try{tizen.application.getCurrentApplication().hide();closeVideoWindow();}
      catch(e){fail();}
    }
    function current(){
      try{return hdmiNumber(win.getSource("MAIN"))===port;}catch(e){return false;}
    }
    function selected(){
      if(!valid())return;
      if(!preview){handOff();return;}
      videoWindowOpen=true;syncMotion();
      try{
        win.show(function(){
          if(!valid()){
            if(!videoWindowOpen)try{win.hide(function(){},function(){});}catch(e){}
            return;
          }
          clearTimeout(videoTimeout);sourceBusy=false;
        },fail,["0%","0%","100%","100%"],"MAIN","FRONT");
      }catch(e){fail();}
    }
    function retry(){
      if(!valid())return;
      if(!preview&&current()){handOff();return;}
      if(round>=2){fail();return;}
      sourceRetry=setTimeout(resolve,450);
    }
    function resolve(){
      if(!valid())return;
      round++;
      function use(info){
        if(!valid())return;
        var match=s=>s&&hdmiNumber(s)===port;
        var src=Array.from(info?.connected||[]).find(match)||
          Array.from(info?.disconnected||[]).find(match)||(state.videoSources||[]).find(match);
        // A few firmwares return an empty inventory until a source wakes.
        if(!src)src={type:"HDMI",number:port,signal:null};
        try{win.setSource(src,selected,retry,"MAIN");}catch(e){retry();}
      }
      try{tizen.systeminfo.getPropertyValue("VIDEOSOURCE",use,()=>use(null));}
      catch(e){use(null);}
    }
    function useWindow(){
      if(!valid()||usingWindow)return;
      usingWindow=true;clearTimeout(sourceRetry);
      if(!preview&&current()){handOff();return;}
      if(!win||!win.setSource){fail();return;}
      resolve();
    }
    videoTimeout=setTimeout(fail,6000);
    if(preview){useWindow();return;}
    // An accepted launch can still be ignored by the firmware. Only retry
    // while Clean Home remains in front. Visibility changes cancel all timers.
    sourceRetry=setTimeout(useWindow,1700);
    try{requestHDMI(port,function(){},useWindow);}catch(e){useWindow();}
  }


  function activate() {
    if(state.zone==="widget"&&state.view==="home"){openWidget(editWidgetFocus);return;}
    if(state.view==="home"&&state.zone==="console"){switchSource("HDMI"+focusPort().n);return;}
    if (state.zone === "card") { openMusic(); return; }
    if (state.view === "grid") {
      if(storeFocus){launchStore();return;}
      var app = state.grid[state.gridIndex];
      if (!state.grid.length) { paintFocus(); return; }
      if (state.editing) { toggleHome(app); return; }
      launch(app);
      return;
    }
    if (state.zone === "utils") {
      var util = utils[state.utilIndex];

      if (util.key === "stream"){openCinema();return;}
      if (util.key === "widgets"){fromConsole=false;editWidgetFocus=false;state.zone="widget";paintFocus();return;}
      if (util.key === "audio"){openSim(true,"devices");return;}
      if (util.key === "devices") {if(isCloud()&&!cloudSession){openCloudHome();return;}if(!CONFIG.smartthings?.token){openSim(true,"devices");editTVToken();}else openSim(true,"things");return;}
      if (util.key === "news") {openPaper();return;}
      if (util.key === "forecast") { forecast(true); return; }
      if (util.key === "all") { showGrid(false); return; }
      if (util.key === "refresh") { refreshApps(); return; }
      if (util.key === "edit") { showGrid(true); return; }
      if (util.key === "store") { launchStore(); return; }
      if (util.key === "music") { openMusic(); return; }
      if (util.key === "wall") { openWallPicker(); return; }
      if (util.key === "controls") { openControls(); return; }
      return;
    }
    launch(state.dock[state.dockIndex]);
  }

  function showGrid(editing) {
    state.reordering = false;
    state.titleKey="";gridOrigin=state.zone;gridTop=0;gridOpening=downHeld;
    el.stage.classList.toggle("editLibrary",!!editing);
    state.view = "grid";
    el.toast.classList.remove("show"); el.stage.classList.add("library");
    fromConsole=false;storeFocus=false;state.editing = !!editing;
    state.grid = visibleApps();
    state.gridIndex = 0;
    el.dock.hidden = true;
    el.grid.hidden = false;
    el.grid.style.transform = "";
    renderGrid();
    paintFocus();
  }

  function showHome() {
    var leavingGrid=state.view==="grid";
    state.view = "home";
    el.stage.classList.remove("library","editLibrary");
    state.editing = false;
    state.zone=leavingGrid&&gridOrigin==="console"?"console":"dock";
    if(leavingGrid&&el.dock.animate&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
      document.getElementById("tray").animate([{transform:"translate(-50%,26px)"},{transform:"translate(-50%,0)"}],{duration:140,easing:"ease-out"});
    }
    el.grid.hidden = true;
    el.dock.hidden = !state.dock.length;
    el.grid.style.transform = "";
    paintFocus();
  }

  function back() {
    if(state.zone==="widget"&&state.view==="home"){if(editWidgetFocus)editWidgetFocus=false;else state.zone="dock";paintFocus();return;}
    if (state.view === "grid") { showHome(); return; }
    if(state.zone==="utils"||state.zone==="console"){state.zone=state.zone==="utils"&&fromConsole?"console":"dock";fromConsole=false;paintFocus();return;}
    try{tizen.application.getCurrentApplication().hide();}catch(e){}
  }

  // ---------------------------------------------------------------- keys
  function move(key) {
    if(state.view==="home"&&state.zone==="widget"){
      if(key===37||key===39){editWidgetFocus=false;roll(key===37?-1:1);}
      if(key===38){
        if(editWidgetFocus)editWidgetFocus=false;
        else{state.zone="utils";state.utilIndex=utils.findIndex(u=>u.key==="widgets");}
      }
      if(key===40){
        if(editWidgetFocus)state.zone="dock";
        else editWidgetFocus=true;
      }
      paintFocus();return;
    }
    if (state.reordering) {
      if (key === 37 && state.dockIndex > 0) {
        var left = state.dock[state.dockIndex - 1];
        state.dock[state.dockIndex - 1] = state.dock[state.dockIndex];
        state.dock[state.dockIndex] = left;
        state.dockIndex--;
      } else if (key === 39 && state.dockIndex < state.dock.length - 1) {
        var right = state.dock[state.dockIndex + 1];
        state.dock[state.dockIndex + 1] = state.dock[state.dockIndex];
        state.dock[state.dockIndex] = right;
        state.dockIndex++;
      } else {
        return;
      }
      // Move only the two existing nodes. Persist once, when OK commits.
      var first=key===37?state.dockIndex:state.dockIndex-1;
      var tiles=el.dock.children;
      el.dock.insertBefore(tiles[first+1],tiles[first]);
      for(var j=first;j<=first+1;j++){
        tiles[j].dataset.index=j;
        dockLabels[j]=labelFor(state.dock[j]);
        if(state.titleKey==="dock")setText(el.titleStack.children[j],dockLabels[j]);
      }
      paintFocus();
      return;
    }

    if (state.view === "grid") {
      var i = state.gridIndex;
      if (key === 37) i = Math.max(0, i - 1);
      if (key === 39) i = Math.min(state.grid.length - 1, i + 1);
      if(storeFocus){if(key===40){storeFocus=false;paintFocus();}return;}
      if(key===38&&i<state.columns){if(state.editing){storeFocus=true;paintFocus();}else showHome();return;}
      if (key === 38) i = Math.max(0, i - state.columns);
      if (key === 40 && Math.floor(i/state.columns)<Math.floor((state.grid.length-1)/state.columns)) i = Math.min(state.grid.length - 1, i + state.columns);
      state.gridIndex = i;
      paintFocus();
      return;
    }

    if (state.zone === "card") {
      if (key === 38) { state.zone = "utils"; state.utilIndex = 0; }
      if (key === 40) state.zone = "dock";
      paintFocus();
      return;
    }

    if (state.zone === "utils") {
      if (key === 37) state.utilIndex = Math.max(0, state.utilIndex - 1);
      if (key === 39) state.utilIndex = Math.min(utils.length - 1, state.utilIndex + 1);
      if (key === 40) {
        if(utils[state.utilIndex].key==="widgets"){
          fromConsole=false;state.zone="widget";editWidgetFocus=true;
        }
        else if(fromConsole){state.zone="console";fromConsole=false;}
        else if (np && np.title) state.zone = "card";
        else state.zone = "dock";
      }
      if (key === 38) state.zone = "utils";
      paintFocus();
      return;
    }

    if(state.zone==="console"){
      var active=connectedInputs(),which=active.indexOf(focusPort());
      if(key===37&&which>0)portFocus=active[which-1].n;
      if(key===39&&which<active.length-1)portFocus=active[which+1].n;
      else if(key===39&&state.dock.length){state.zone="dock";state.dockIndex=0;}
      if(key===38){fromConsole=true;state.zone="utils";state.utilIndex=0;}
      if(key===40){showGrid(false);return;}
      paintFocus();return;
    }
    fromConsole=false;
    if(key===37&&state.dockIndex===0){portFocus=connectedInputs().slice(-1)[0].n;state.zone="console";paintFocus();return;}
    if (key === 37) state.dockIndex = Math.max(0, state.dockIndex - 1);
    if(key===39&&state.dockIndex===state.dock.length-1){state.zone="widget";paintFocus();return;}
    if (key === 39) state.dockIndex = Math.min(Math.max(0, state.dock.length - 1), state.dockIndex + 1);
    if (key === 38) {
      if (np && np.title) state.zone = "card";
      else { state.zone = "utils"; state.utilIndex = 0; }
    }
    if (key === 40) { showGrid(false); return; }
    paintFocus();
  }

  function enterReorder() {
    if (state.reordering) return;
    state.reordering = true;
    state.reorderOriginal = store.dock.slice();
    state.reorderIndex=state.dockIndex;
    paintFocus();
  }

  function lockReorder() {
    state.reordering = false;
    store.dock = state.dock.map(function (a) { return a.id; });
    saveStore();
    toast("Dock order saved");
    paintFocus();
  }

  function cancelReorder() {
    if (!state.reordering) return;
    state.reordering = false;
    if (state.reorderOriginal) {
      state.dockIndex=state.reorderIndex;
      store.dock = state.reorderOriginal.slice();
      state.dock = resolveDock(state.apps, store.dock);
      renderDock();
    }
    paintFocus();
  }

  document.addEventListener("pointermove",function(){lastInputAt=Date.now();wakeHome();el.utils.classList.remove("keys");widget.classList.remove("keyMode");});
  // A real pointer movement transfers focus. A stationary mouse must not override remote navigation.
  document.getElementById("tray").addEventListener("pointermove",function(event){
    if(event.pointerType==="touch"||homeCovered()||state.reordering||event.buttons)return;
    var tile=event.target.closest(".tile");
    if(!tile||tile===state.focusedTile)return;
    if(tile.dataset.port){state.zone="console";portFocus=Number(tile.dataset.port);}
    else if(tile.dataset.index!=null){state.zone="dock";state.dockIndex=Number(tile.dataset.index);}
    else return;
    paintFocus();
  });
  function remoteHome(){
    closeVideoWindow();
    if(tokenDialog)tokenDialog.querySelector('button[type="button"]')?.click();
    stPressed=false;clearTimeout(stHold);
    downHeld=gridOpening=false;
    clearTimeout(state.holdTimer);
    state.holdFired=false;state.suppressActivate=false;
    
    if(state.reordering)cancelReorder();
    if(state.wallOpen)closeWallPicker();
    closeControls();
    if(simOpen)openSim(false);
    if(weatherOpen)forecast(false);
    if(thingsOpen)closeThings();
    endRest();
    stopArticle();paperOpen=false;paperDetail=false;editNews=false;
    paper.hidden=true;paper.replaceChildren();
    stopStockStory();clearTimeout(searchDelay);++searchSeq;
    if(mode)closeWidget();
    fromConsole=false;storeFocus=false;
    state.dockIndex=Math.max(0,Math.min(state.dockIndex,state.dock.length-1));
    clearTimeout(toast.timer);el.toast.classList.remove("show");
    showHome();tick();syncMotion();
  }
  function returnToLauncher(){
    if(!document.hidden&&!netflixWaiting())remoteHome();
  }
  document.addEventListener("visibilitychange",returnToLauncher);
  window.addEventListener("appcontrol",function(){if(!document.hidden)remoteHome();});
  window.addEventListener("pageshow",function(e){if(e.persisted)returnToLauncher();});
  function onKeyDown(event) {
    if(event.keyCode===10072||event.key==="Home"||event.key==="XF86Home"){
      event.preventDefault();if(!event.repeat)remoteHome();return;
    }
    if(videoWindowOpen||sourceBusy){
      if(event.keyCode===10009||event.keyCode===27||event.key==="Backspace"||event.key==="Escape"){
        event.preventDefault();closeVideoWindow();paintFocus();
      }
      return;
    }
    if(restKey(event))return;
    if(event.repeat&&event.keyCode===13&&state.suppressActivate){event.preventDefault();return;}
    var mediaKey={10252:"toggle",415:"toggle",19:"toggle",178:"toggle",10233:"next",417:"next",10232:"previous",412:"previous"}[event.keyCode];
    if(mediaKey){event.preventDefault();lastInputAt=Date.now();if(!event.repeat)spotifyControl(mediaKey);return;}
    if(widgetHover){widgetHover=false;scheduleRotation();}
    if(event.repeat&&event.keyCode>=37&&event.keyCode<=40&&Date.now()-lastInputAt<60){event.preventDefault();return;}
    lastInputAt=Date.now();
    if(!fullEffects())restTicker();
    if(!el.utils.classList.contains("keys")){el.utils.classList.add("keys");widget.classList.add("keyMode");}
    var key = event.keyCode;
    if (key === 27) key = 10009;
    if(key===8)key=10009;
    if(key===13&&state.zone==="widget"&&editWidgetFocus&&!homeCovered()){
      event.preventDefault();state.suppressActivate=true;clearTimeout(state.holdTimer);
      if(!event.repeat)openWidget(true);
      return;
    }
    if(state.zone==="widget"&&state.view==="home"&&!mode&&!weatherOpen&&!thingsOpen&&!paperOpen&&!state.controlsOpen&&!state.wallOpen&&!simOpen&&key===13&&event.repeat){
      event.preventDefault();state.suppressActivate=true;openWidget(true);return;
    }
    if(mode==="cinema"&&filmZone==="keys"&&!event.ctrlKey&&!event.altKey&&!event.metaKey){
      if(key===8||/^[a-zA-Z0-9 äöüÄÖÜß.,!?&:'-]$/.test(event.key)){
        event.preventDefault();movieSearch(key===8?movieTerm.slice(0,-1):movieTerm+event.key);return;
      }
    }
    if(mode==="search"&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&(key===8||/^[a-zA-Z0-9 .^-]$/.test(event.key))){
      event.preventDefault();typedSearch=true;findStock(key===8?stockQuery.slice(0,-1):stockQuery+event.key.toUpperCase());return;
    }
    if(mode){event.preventDefault();if(key===13)state.suppressActivate=true;if(!event.repeat||key!==13)widgetKey(key);return;}
    if(paperOpen){if(event.ctrlKey||event.metaKey||event.altKey)return;event.preventDefault();if(key===13)state.suppressActivate=true;if(key!==13||!event.repeat)newsKey(key);return;}
    if(simOpen){event.preventDefault();if(key===13)state.suppressActivate=true;if(!event.repeat||key!==13)simKey(key);return;}
    if(thingsOpen){event.preventDefault();if(key===13)state.suppressActivate=true;if(!event.repeat||key!==13)thingKey(key);return;}
    if (weatherOpen) {
      event.preventDefault();
      if(key===13)state.suppressActivate=true;
      if(!event.repeat||key!==13)weatherKey(key);
      return;
    }
    if (key === 13 && (state.controlsOpen || state.wallOpen)) state.suppressActivate=true;

    if (state.wallOpen) {
      if (key === 37) { wallMove(-1); event.preventDefault(); return; }
      if (key === 39) { wallMove(1); event.preventDefault(); return; }
      if (key === 38) { if(wpAction)wpAction=false;else tabsWP=true;previewArt(); event.preventDefault(); return; }
      if (key === 40) { if(tabsWP){tabsWP=false;previewArt();}else if(!wpAction&&state.wallIndex){wpAction=true;previewArt();}else pageMoveWP(1); event.preventDefault(); return; }
      if (key === 13) { if(!event.repeat)wallActivate(); event.preventDefault(); return; }
      if (key === 10009 || key === 27) { closeWallPicker(); event.preventDefault(); return; }
      event.preventDefault(); return;
    }

    if(state.controlsOpen){
      if(!event.repeat||key!==13)settingsKey(key);
      event.preventDefault();return;
    }

    if (key === 13) {
      event.preventDefault();
      if (state.reordering) {
        if (event.repeat) return;
        state.suppressActivate = true;
        lockReorder();
        return;
      }
      if (event.repeat) {
        if (state.view === "home" && state.zone === "dock") enterReorder();
        return;
      }
      state.holdFired = false;
      clearTimeout(state.holdTimer);
      state.holdTimer = setTimeout(function () {
        if (state.view === "home" && state.zone === "dock") {
          state.holdFired = true;
          enterReorder();
        }
      }, 600);
      return;
    }

    if (key === 10009) {
      event.preventDefault();
      if (state.reordering) cancelReorder(); else back();
      return;
    }

    if (key >= 37 && key <= 40) {
      event.preventDefault();
      if(key===40&&gridOpening&&state.view==="grid")return;
      if(key===40&&editWidgetFocus&&(event.repeat||downHeld))return;
      if(key===40)downHeld=true;
      move(key);
    }
  }

  var downHeld=false;
  window.addEventListener("blur",function(){gridOpening=false;downHeld=false;});
  function onKeyUp(event) {
    if(videoWindowOpen||sourceBusy||tokenDialog)return;
    if(event.keyCode===40){gridOpening=false;downHeld=false;}
    if (event.keyCode !== 13) return;
    clearTimeout(state.holdTimer);
    if (state.suppressActivate) {
      state.suppressActivate = false;
      event.preventDefault();
      return;
    }
    if (state.holdFired) { state.holdFired = false; event.preventDefault(); return; }
    if (state.reordering) return;
    activate();
    event.preventDefault();
  }
