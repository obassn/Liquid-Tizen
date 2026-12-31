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
    if(group===2&&saverPage)return [
      ["Screensaver",prefs.saver?"After "+saverLabel():"Off"],
      ["Screensaver wallpaper",saverDims[prefs.saverDim][0]],
      ["Start screensaver","Preview"]
    ];
    if(group===10)return [["Edit Home",String(state.dock.length)],["Refresh apps","Scan TV"]];
    if(group===2)return [
      ["Wallpaper",WALLPAPERS[wallpaperIndex].name],["Upload from phone","QR code"],
      ["Theme",themeFor(store.theme).name],["Live theme",prefs.live===false?"Off":sceneLabel()],
      ["Visual effects",fullEffects()?"Full":"Smooth"],["Screensaver",prefs.saver?"After "+saverLabel():"Off"],
      ["Wallpaper rotation",prefs.rotateWalls?"On":"Off"],["Import backgrounds","Setup recovery"]
    ];
    if(group===4)return [["Console",pinned.name+"   ›"],["HDMI port","HDMI "+pinned.n+"   ›"],["Open console","HDMI "+pinned.n],["Preview inside Clean Home","HDMI "+pinned.n]];
    if(group===3)return CONTROLS.slice(0,5).map(function(x,i){return [x.label,i===pinned.n?pinned.name:i?(hdmiConnected(i)?"Connected":"Switch input"):"Tuner"];});
    if(group===8)return [["Language",(prefs.lang?LANGUAGES[LANG]:"Same as TV")+"   ›"],["Country",countryName(prefs.country)+"   ›"]];
    return [["Network",state.network==="ETHERNET"?"Ethernet":state.wifiSsid||"Wi-Fi"],["TV settings","Samsung"],["Ambient mode","Open"],["Samsung Home","Open"],["Smart home",homeProvider()+"   ›"]];
  }
  // Keep the category IDs used by the pickers, independent of display order.
  var settingsOrder=[0,1,2,10,6,3,4,5,8,9],saverPage=false;
  var settingsUI=null;
  function settingsShell(){
    var panel=el.controlsList;
    var categories=settingsOrder.map(function(id){
      var section=id===0?"Home":id===3?"Devices":id===8?"General":"";
      var icon=id===7?"ambient":groupIcons[id];
      return (section?'<h3>'+safeText(section)+'</h3>':'')+
        '<div role="button" class="cat" data-category="'+id+'"><i><img alt="" src="icons/'+icon+'.svg"></i><span>'+safeText(groups[id])+'</span></div>';
    }).join("");
    panel.innerHTML='<aside><h1>Settings</h1>'+categories+'</aside>'+
      '<section><header><small>'+safeText(APP_NAME)+'</small><h2></h2></header><div class="settingItems"></div>'+
      '<p class="note" role="status"></p><footer></footer></section>';
    // A single low-resolution wallpaper sample keeps the remote path free of blur work.
    var glass=window.glassPane&&glassPane({x:144,y:70,w:1632,h:940});
    if(glass)panel.prepend(glass);
    settingsUI={cats:panel.querySelectorAll(".cat"),title:panel.querySelector("h2"),
      list:panel.querySelector(".settingItems"),note:panel.querySelector(".note"),foot:panel.querySelector("footer")};
  }
  function settingsNote(){
    if(notice)return notice;
    if(group===10)return "Choose which apps appear on Home or scan for newly installed apps.";
    if(saverPage)return row===0?saverNote():"Choose how long Home stays idle before the screen dims.";
    if(group===7){
      var count=rotationWP().length;
      return count<2?"Choose at least two wallpapers using favorites or categories.":count+" wallpapers · Shuffles while Home is visible.";
    }
    if(group===2){
      if(row===1)return "Scan the QR code on your phone to add photos.";
      if(row===3)return "Live theme follows sunrise, sunset and current weather.";
      if(row===4)return "Smooth reduces motion and keeps the remote responsive.";
      if(row===7)return "Use this recovery option with the transfer code from Setup.";
      return "Choose your wallpaper, theme and Home layout.";
    }
    return ["Forecast by Open-Meteo. Updates every 15 minutes.","Choose countries and sources in News, Edit news. Updates every 5 minutes.","",
      "Select a source to switch inputs.","The console shortcut opens the selected HDMI port.",
      "Open Samsung menus and device controls.","Rotation pauses while you use a widget or open a page.","",
      "The country is used for Where to watch.","To install an update, open Clean Home Setup on your PC, select this TV and choose Update."][group];
  }
  function optionKind(i){
    if(group===7&&i>=2)return "check";
    if((group===0&&i===3)||(group===1&&i===0)||(group===7&&i===0))return "toggle";
    if(group===2&&!saverPage&&i===2)return "themeRow";
    return "";
  }
  function renderControls(){
    if(!state.controlsOpen)return;
    if(!settingsUI)settingsShell();
    if(group===9)readAboutNetwork();
    var ui=settingsUI,list=entries(),title=saverPage?"Screensaver":groups[group];
    var columns=group===7?Math.ceil(list.length/2):0;
    var rows=list.map(function(item,i){
      var kind=optionKind(i),label=safeText(item[0]),value=String(item[1]).replace(/\s*›\s*$/,"");
      var enabled=kind==="toggle"?value==="On":kind==="check"&&value==="✓";
      return '<div class="option '+kind+(enabled?' enabled':'')+'" data-row="'+i+'" role="button"><span>'+label+'</span>'+
        '<span>'+safeText(value)+'</span></div>';
    }).join("");
    if(group===4)rows='<div class="consolePreview"><div class="gameTile '+pinned.brand+'">'+consoleArt()+'</div><div><strong>'+safeText(pinned.name)+'</strong><br>HDMI '+pinned.n+' · Pinned to Home</div></div>'+rows;
    if(group===9)rows=aboutContent()+rows;
    if(ui.markup!==rows){
      ui.markup=rows;
      ui.list.className="settingItems"+(columns?" wallOptions":list.length>=7?" dense":"");
      ui.list.style.gridTemplateRows=columns?"repeat("+columns+", 76px)":"";
      ui.list.innerHTML=rows;
      ui.options=ui.list.querySelectorAll(".option");
      ui.focus=null;
    }
    if(ui.title.textContent!==title)ui.title.textContent=title;
    focusSetting();
  }
  function focusSetting(){
    var ui=settingsUI;
    if(ui.group!==group||ui.inList!==(row>=0)){
      ui.group=group;ui.inList=row>=0;
      ui.cats.forEach(function(node){
        var active=+node.dataset.category===(group===7?2:group);
        node.classList.toggle("chosen",active&&row<0);
        node.classList.toggle("current",active&&row>=0);
      });
      ui.foot.innerHTML=row<0?"<b>↑ ↓</b> Browse <b>OK</b> Select <b>Back</b> Close":"<b>↑ ↓</b> Browse <b>OK</b> Select <b>Back</b> Return";
    }
    if(ui.focus!==ui.options[row]){
      if(ui.focus)ui.focus.classList.remove("chosen");
      ui.focus=ui.options[row];
      if(ui.focus)ui.focus.classList.add("chosen");
    }
    var text=settingsNote();
    if(ui.note.textContent!==text)ui.note.textContent=text;
  }
  function openControls(){
    group=0;row=-1;notice="";saverPage=false;state.controlsOpen=true;el.controls.hidden=false;renderControls();
  }
  function closeControls(){
    state.controlsOpen=false;el.controls.hidden=true;settingsUI=null;saverPage=false;el.controlsList.replaceChildren();
  }
  function chooseSettingsCategory(id){
    saverPage=false;group=id;row=0;notice="";renderControls();
  }
  function settingsKey(k){
    if(k===27)k=10009;
    if(group===7&&row>=0){
      var length=settingsUI.options.length,split=Math.ceil(length/2);
      if(k===39||k===37&&row>=split){
        if(k===37)row-=split;
        else if(row<split)row=Math.min(length-1,row+split);
        focusSetting();return;
      }
      if(k===40&&(row===length-1||row===split-1)||k===38&&row===split)return;
    }
    if(k===10009||k===37){
      if(group===7){group=2;row=6;}
      else if(saverPage){saverPage=false;row=5;}
      else if(row<0){closeControls();return;}
      else row=-1;
      notice="";
    }
    else if(k===38||k===40){
      notice="";var step=k===40?1:-1;
      if(row<0)group=settingsOrder[Math.max(0,Math.min(settingsOrder.length-1,settingsOrder.indexOf(group)+step))];
      else{row=Math.max(0,Math.min(settingsUI.options.length-1,row+step));focusSetting();return;}
    }else if(k===13||k===39){
      notice="";
      if(row<0){row=0;focusSetting();return;}
      if(k!==13)return;
      if(group===5&&row===4){smartSettings();return;}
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
      }else if(group===2&&saverPage){
        if(row===0){prefs.saver=saverTimes[(saverTimes.indexOf(prefs.saver)+1)%saverTimes.length];samsungSaver();notice=prefs.saver?"":"Samsung’s own screensaver is used instead.";}
        else if(row===1){prefs.saverDim=(prefs.saverDim+1)%saverDims.length;notice="Press OK on Start screensaver to see it.";}
        else{savePrefs();closeControls();startRest();return;}
      }else if(group===2){
        if(row===0){closeControls();openWallPicker();return;}
        else if(row===1){phoneUpload();return;}
        else if(row===2){cycleTheme();el.toast.classList.remove("show");}
        else if(row===3){prefs.live=prefs.live===false;scenery();displayArt(WALLPAPERS[wallpaperIndex]);}
        else if(row===4){prefs.effects=fullEffects()?"smooth":"full";artFrozen=false;scenery();displayArt(WALLPAPERS[wallpaperIndex]);notice=fullEffects()?"Full adds moving weather. It can slow down older TVs.":"Smooth keeps Home still for the fastest response.";}
        else if(row===5){saverPage=true;row=0;renderControls();return;}
        else if(row===6){chooseSettingsCategory(7);return;}
        else if(row===7){importDialog();return;}
      }else if(group===10){
        closeControls();if(row===0)showGrid(true);else refreshApps();return;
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
