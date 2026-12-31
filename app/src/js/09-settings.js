  function rotationLabel(){
    var t=prefs.widgetSeconds;
    return !t?"Off":t<60?t+" s":t/60+" min";
  }
  function idleWidget(){
    return widget&&chosen?.length>1&&prefs.widgetSeconds>0&&!widgetHover&&!homeCovered()&&state.zone!=="widget"&&!state.reordering;
  }
  function scheduleRotation(){
    if(!idleWidget()){
      clearTimeout(rotationTimer);rotationTimer=0;return;
    }
    if(rotationTimer)return;
    rotationTimer=setTimeout(function(){
      rotationTimer=0;
      if(!idleWidget())return;
      roll(1);
      if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        widget.querySelector(".wBody").animate([{opacity:.3,transform:"translateY(6px)"},{opacity:1,transform:"translateY(0)"}],{duration:280,easing:"ease-out"});
      scheduleRotation();
    },prefs.widgetSeconds*1000);
  }
  function entries(){
    if(group===9)return [["Check for updates",homeRelease.checking?"Checking…":"GitHub   ›"]];
    if(group===7)return optionsWP();
    if(group===6)return [["Auto-rotate",rotationLabel()+"   ›"],["Edit widgets",String(chosen.length)]];
    if(group===0)return [["Location",(prefs.city||"Choose")+"   ›"],["Weather source",weatherSources.find(function(w){return w[0]===prefs.weatherModel;})?.[1]||"Automatic"],["Temperature",prefs.f?"Fahrenheit":"Celsius"],["Show on Home",prefs.show?"On":"Off"],["7-day forecast","Open"],["Refresh weather",busy?"Updating…":weatherTime?"Updated "+new Date(weatherTime).toTimeString().slice(0,5):"Refresh"]];
    if(group===1)return [["News bar on Home",prefs.news===3?"Off":"On"],["Scroll speed",prefs.pace===8?"Fast":prefs.pace===20?"Slow":"Normal"],["Refresh news",prefs.news===3?"Off":"Refresh"]];
    if(group===2)return [["Wallpaper",WALLPAPERS[wallpaperIndex].name],["Theme",themeFor(store.theme).name],["Edit Home",String(state.dock.length)],["Refresh apps","Scan TV"],["Live theme",prefs.live===false?"Off":sceneLabel()],["Visual effects",fullEffects()?"Full":"Smooth"],["Screensaver",prefs.saver?"After "+saverLabel():"Off"],["Screensaver wallpaper",saverDims[prefs.saverDim][0]],["Start screensaver","Preview"],["Import backgrounds","From Setup"]];
    if(group===4)return [["Console",pinned.name+"   ›"],["HDMI port","HDMI "+pinned.n+"   ›"],["Open console","HDMI "+pinned.n],["Preview inside Clean Home","HDMI "+pinned.n]];
    if(group===3)return CONTROLS.slice(0,5).map(function(x,i){return [x.label,i===pinned.n?pinned.name:i?(hdmiConnected(i)?"Connected":"Switch input"):"Tuner"];});
    if(group===8)return [["Language",(prefs.lang?LANGUAGES[LANG]:"Same as TV")+"   ›"],["Country",countryName(prefs.country)+"   ›"]];
    return [["Network",state.network==="ETHERNET"?"Ethernet":state.wifiSsid||"Wi-Fi"],["TV settings","Samsung"],["Ambient mode","Open"],["Samsung Home","Open"],["Smart home",homeProvider()+"   ›"]];
  }
  function renderControls(){
    if(!state.controlsOpen)return;
    var list=entries(), notes=["Forecast by Open-Meteo. Updates every 15 minutes.","Choose countries and sources in News, Edit news. Updates every 5 minutes.","Live theme follows sunrise, sunset and current weather.","Select a source to switch inputs.","Press OK to cycle options. Changes save automatically.","Open Samsung menus and device controls.","Press OK to change the interval. Rotation pauses when you select a widget or open a page."];
    notes[8]="The country is used for Where to watch.";
    var left=groups.map(function(g,i){return '<div class="cat '+(group===i?(row<0?"chosen":"current"):"")+'"><img src="icons/'+groupIcons[i]+'.svg">'+g+'</div>';}).join("");
    var right=list.map(function(item,i){return '<div class="option '+(row===i?"chosen":"")+'"><span>'+item[0]+'</span><span>'+safeText(item[1])+'</span></div>';}).join("");
    if(group===2){
      right=right.replace(/(<div class="option [^"]*)("><span>Theme<)/,'$1 themeRow$2');
      if(row===6)notes[2]="Appears after this time without input. "+saverNote();
      if(row===1)notes[2]="Press OK to switch themes. Changes save automatically.";
    }
    if(group===7){
      var countWP=rotationWP().length;
      notes[7]=countWP<2?"Choose at least two wallpapers using favorites or categories.":countWP+" wallpapers · Shuffles while Home is visible.";
      right='<div class="wallOptions">'+right+'</div>';
    }
    if(group===4)right='<div class="consolePreview"><div class="gameTile '+pinned.brand+'">'+consoleArt()+'</div><div><strong>'+pinned.name+'</strong><br>HDMI '+pinned.n+' · Pinned to Home</div></div>'+right;
    if(group===9){
      readAboutNetwork();
      right=aboutContent()+right;
      notes[9]="To install an update, open Clean Home Setup on your PC, select this TV and choose Update.";
    }
    var panelHTML='<aside><h1>Settings</h1>'+left+'</aside><section><small>'+safeText(APP_NAME)+'</small><h2>'+groups[group]+'</h2>'+right+'<p class="note">'+safeText(notice||notes[group])+'</p></section><footer>'+(row<0?"↑ ↓ &nbsp; Browse &nbsp; &nbsp; OK &nbsp; Select &nbsp; &nbsp; Back &nbsp; Close":"OK &nbsp; Select &nbsp; &nbsp; ← &nbsp; Categories &nbsp; &nbsp; Back &nbsp; Return")+'</footer>';
    if(el.controlsList._last!==panelHTML){el.controlsList.innerHTML=panelHTML;el.controlsList._last=panelHTML;}
  }
  function openControls(){group=0;row=-1;notice="";state.controlsOpen=true;el.controls.hidden=false;renderControls();}
  function closeControls(){state.controlsOpen=false;el.controls.hidden=true;}
  function settingsKey(k){
    if(group===7&&row>=0){
      if(k===39||k===37&&row>=6){row=k===39?row%6+6:row-6;renderControls();return;}
      if(k===40&&row%6===5||k===38&&row%6===0)return;
    }
    if(k===10009||k===37){if(row<0)closeControls();else row=-1;notice="";}
    else if(k===38||k===40){
      notice="";var step=k===40?1:-1;
      if(row<0)group=Math.max(0,Math.min(groups.length-1,group+step));
      else row=Math.max(0,Math.min(entries().length-1,row+step));
    }else if(k===13||k===39){
      notice="";
      if(row<0)row=0;
      else if(group===5&&row===4){smartSettings();return;}
      else if(group===9){checkHomeUpdate(true);return;}
      else if(group===0){
        if(row===0){closeControls();openPicker("place");return;}
        if(row===1){
          prefs.weatherModel=weatherSources[(weatherSources.findIndex(function(w){return w[0]===prefs.weatherModel;})+1)%weatherSources.length][0];
          busy=false;latest=null;loadWeather();
        }
        if(row===2){prefs.f=!prefs.f;weatherPaint(lastStatus);}
        if(row===3){prefs.show=!prefs.show;el.weather.hidden=!prefs.show;}
        if(row===4){closeControls();forecast(true);}
        if(row===5)loadWeather();
      }else if(group===1){
        if(row===0){prefs.news=prefs.news===3?0:3;updateNews();}
        if(row===1){prefs.pace=prefs.pace===14?20:prefs.pace===20?8:14;rotateNews();}
        if(row===2 && prefs.news!==3){notice="Refreshing…";updateNews();}
      }else if(group===2){
        if(row===4){prefs.live=prefs.live===false;scenery();displayArt(WALLPAPERS[wallpaperIndex]);}
        else if(row===5){prefs.effects=fullEffects()?"smooth":"full";artFrozen=false;scenery();displayArt(WALLPAPERS[wallpaperIndex]);notice=fullEffects()?"Full adds moving weather. It can slow down older TVs.":"Smooth keeps Home still for the fastest response.";}
        else if(row===6){prefs.saver=saverTimes[(saverTimes.indexOf(prefs.saver)+1)%saverTimes.length];samsungSaver();notice=prefs.saver?"":"Samsung’s own screensaver is used instead.";}
        else if(row===7){prefs.saverDim=(prefs.saverDim+1)%saverDims.length;notice="Press OK on Start screensaver to see it.";}
        else if(row===9){importDialog();return;}
        else if(row===8){savePrefs();closeControls();startRest();return;}
        else if(row===1){cycleTheme();el.toast.classList.remove("show");}
        else {closeControls();if(row===0)openWallPicker();if(row===2)showGrid(true);if(row===3)refreshApps();}
      }else if(group===8){closeControls();openPicker(row?"country":"language");return;
      }else if(group===7){editRotationWP();
      }else if(group===6){
        if(row===0){
          prefs.widgetSeconds=intervals[(intervals.indexOf(prefs.widgetSeconds)+1)%intervals.length];
          clearTimeout(rotationTimer);rotationTimer=0;
        }else{
          closeControls();fromConsole=false;state.zone="widget";editWidgetFocus=false;paintFocus();openWidget(true);return;
        }
      }else if(group===4){
        if(row===2||row===3){closeControls();switchSource("HDMI"+pinned.n,row===3);return;}
        if(row===0)prefs.consoleModel=(prefs.consoleModel+1)%consoles.length;
        else if(row===1)prefs.consolePort=pinned.n%4+1;
        configureConsole();applyConnections();
      }else{state.controlsIndex=group===3?row:[6,7,5,10][row];controlsActivate();}
      savePrefs();
    }
    renderControls();
  }
  var paper=document.getElementById("paper"),paperOpen=false,paperDetail=false,paperTab=0,paperIndex=0,tabFocus=false,stories=[],pendingNews=false;
  // Date formats are expensive to create, so they are made on first use, after the first frame.
  var localDate={format:function(t){return (localDate=new Intl.DateTimeFormat("sv-SE",{})).format(t);}};
  var localClock={format:function(t){return (localClock=new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit"})).format(t);}};
  var newsTopics={world:"World",business:"Business",tech:"Technology",science:"Science",health:"Health",culture:"Culture",sport:"Sports",custom:"My feeds"};
  var feeds={},editNews=false,failedFeeds=[],sources={};
  // Every country and topic with at least one chosen source becomes a section.
  function applyNews(){
    var known=newsCatalog.concat(CONFIG.newsCustom||[]);
    prefs.newsIds=(Array.isArray(prefs.newsIds)?prefs.newsIds:[]).filter(function(id){return known.some(function(n){return n.id===id;});});
    sources={};prefs.sections=[];
    prefs.newsIds.forEach(function(id){
      var n=known.find(function(x){return x.id===id;});
      if(!sources[n.group]){sources[n.group]={label:groupName(n.group),list:[]};prefs.sections.push(n.group);}
      sources[n.group].list.push(n);
    });
  }
  applyNews();
