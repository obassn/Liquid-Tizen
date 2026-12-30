  // The two small windows under the control bar on Home: "things" (SmartThings favourites) and
  // "devices" (network, Bluetooth, volume, inputs). They sit on a blurred piece of the wallpaper.
  var simPanel=document.getElementById("peripherals"),simOpen=false,quick="",quickGlass=null,netView={focus:""};
  var air={known:false,on:false,devices:[],asking:false,note:"",hide:""},net={type:"",name:"",ip:"",signal:null},sound={level:null,muted:false};
  if(!Array.isArray(prefs.btHidden))prefs.btHidden=[];
  function quickBox(){return simPanel.querySelector(".quickBody")||simPanel;}
  function openSim(on,which){
    stopSoundWatch();
    if(!on){
      simOpen=false;quick="";simPanel.hidden=true;simPanel.replaceChildren();stView.detail=stView.look="";quickGlass=null;air.asking=false;
      if(!thingsOpen)watchThings(false);
      return;
    }
    quick=which||"devices";simOpen=true;
    var compact=quick==="things"||quick==="devices";
    var frame=compact?{x:784,y:162,w:1040,h:598}:{x:954,y:162,w:870,h:860};
    quickGlass=window.glassPane?glassPane(frame):null;
    simPanel.innerHTML='<div class="quick'+(compact?" compact":"")+(quickGlass?"":" noPhoto")+'"><div class="quickBody"></div></div>';
    if(quickGlass)simPanel.firstChild.prepend(quickGlass);
    simPanel.hidden=false;
    if(quick==="music"){paintQuick();musicOpened();}
    else if(quick==="things"){
      var first=favorites()[0];
      Object.assign(stView,{detail:"",menu:"",moving:"",edit:false,focus:first?"dev:"+first.id:"all"});
      paintQuick();watchThings(true);
    }else{
      netView.focus="wifi";air.note="";pickSleepTV=false;watchSound();if(sleepEnd)sleepTick();
      readNetwork();readConnection();readBluetooth();readSound();paintQuick();if(CONFIG.smartthings?.token&&Date.now()-stAt>10000)syncThings(false);
    }
  }
  function paintSim(){if(quick==="devices")paintQuick();}
  function paintQuick(){
    var body=simPanel.querySelector(".quickBody");
    if(!body)return;
    var sheet=body.querySelector(".hDetail"),top=body.scrollTop;
    var picture=quick==="music"&&body.querySelector(".mTop figure"),shownArt=picture&&picture.querySelector("img");
    body.innerHTML=quick==="music"?quickMusic():quick==="things"?quickThings():quickDevices();
    // The same cover stays on screen instead of loading again.
    if(shownArt&&np&&shownArt.getAttribute("src")===np.art)body.querySelector(".mTop figure").replaceWith(picture);
    var view=quick==="music"?musicView:quick==="things"?stView:netView;
    body.classList.add("hScroll");
    if(sheet||quick==="devices")body.scrollTop=top;
    setFocus(body,view,view.focus);
  }

  // ---- SmartThings favourites
  function quickThings(){
    var d=device(stView.detail);
    if(d)return detailView(d)+'<p class="quickHint">← →　Change　　 Back　Favourites</p>';
    var list=favorites(),on=list.filter(isOn).length;
    return '<div class="quickHead"><h2>'+(CONFIG.smartthings?.provider==="ha"?"Home Assistant":"SmartThings")+'</h2><small>'+safeText(stMessage||(stBusy&&!devices.length?"Connecting…":list.length?(on?"On · "+on:"All off"):""))+'</small></div>'+
      (stScenes.length?'<div class="hScenes">'+stScenes.slice(0,3).map(function(s){return '<button data-f="scene:'+safeText(s.id)+'">'+glyph('M8 5l11 7-11 7Z')+safeText(s.name)+'</button>';}).join("")+'</div>':'')+
      '<div class="hGrid three">'+list.map(function(x){return deviceTile(x);}).join("")+(!devices.length&&stBusy?skeleton("skelDevice",6):"")+'</div>'+
      (devices.length&&!list.length?'<p class="hNone">No favourites yet.</p>':'')+
      '<div class="quickFoot"><button data-f="all">Open '+(CONFIG.smartthings?.provider==="ha"?"Home Assistant":"SmartThings")+'</button><button data-f="choose">Choose favourites</button></div>'+
      '<p class="quickHint">OK　On / off　　 Hold OK　Colour and more</p>';
  }

  // ---- network, Bluetooth, volume
  function readConnection(){
    if(!hasTizen()||!tizen.systeminfo)return;
    function ask(name,take){try{tizen.systeminfo.getPropertyValue(name,function(v){take(v||{});paintSim();},function(){});}catch(e){}}
    ask("NETWORK",function(v){net.type=String(v.networkType||"");});
    ask("WIFI_NETWORK",function(v){
      if(!/^on$/i.test(v.status))return;
      net.name=v.ssid||"";net.ip=v.ipAddress||net.ip;net.signal=typeof v.signalStrength==="number"?v.signalStrength:null;
    });
    ask("ETHERNET_NETWORK",function(v){if(/ethernet/i.test(net.type)&&v.ipAddress)net.ip=v.ipAddress;});
  }
  function adapter(){try{return window.tizen&&tizen.bluetooth?tizen.bluetooth.getDefaultAdapter():null;}catch(e){return null;}}
  function readBluetooth(){
    var a=adapter();
    air.known=!!a;if(!a)return;
    try{
      air.on=!!a.powered;
      if(!air.on){air.devices=[];return;}
      a.getKnownDevices(function(list){
        // The TV also remembers devices it only saw nearby. List only what is paired and connected now.
        air.devices=Array.from(list).filter(function(d){return d.isConnected===true&&d.isBonded!==false;})
          .map(function(d){return {id:String(d.address||d.name),name:d.name||d.address,major:d.deviceClass?d.deviceClass.major:0};})
          .sort(function(x,y){return x.name.localeCompare(y.name);});
        paintSim();
      },function(){});
    }catch(e){air.known=false;}
  }
  function switchBluetooth(){
    var a=adapter(),target=!air.on;
    if(!a){launch({id:SETTINGS_APP,name:"Settings"});return;}
    // Samsung remotes use Bluetooth themselves, so switching it off needs a second OK.
    if(!target&&!air.asking){air.asking=true;air.note="Your remote may use Bluetooth too. Press OK again to turn it off.";paintSim();return;}
    air.asking=false;air.note=target?"Turning on…":"Turning off…";paintSim();
    function check(){setTimeout(function(){readBluetooth();air.note=air.on===target?"":"The TV did not allow this. Use Settings instead.";paintSim();},1800);}
    function request(){
      // The way Samsung documents: ask the system to switch it.
      try{tizen.application.launchAppControl(new tizen.ApplicationControl("http://tizen.org/appcontrol/operation/edit",null,"application/x-bluetooth-on-off"),null,check,check);}catch(e){check();}
    }
    if(typeof a.setPowered==="function")try{a.setPowered(target,check,request);return;}catch(e){}
    request();
  }
  function readSound(){
    try{var t=tizen.tvaudiocontrol;sound.level=t.getVolume();sound.muted=t.isMute();}catch(e){sound.level=null;}
  }
  var soundCheck=0,soundWatching=false,soundTarget=null;
  function paintSound(){
    if(quick!=="devices")return;
    var row=simPanel.querySelector('[data-f="slide:tv"]');
    if(!row||sound.level==null){paintSim();return;}
    row.querySelector("i").style.transform="scaleX("+sound.level/100+")";
    row.querySelector("b").textContent=sound.muted?"Muted":sound.level;
    simPanel.querySelector('[data-f="tvmute"]').classList.toggle("chosen",sound.muted);
  }
  function stopSoundWatch(){
    clearTimeout(soundCheck);soundTarget=null;
    if(soundWatching)try{tizen.tvaudiocontrol.unsetVolumeChangeListener();}catch(e){}
    soundWatching=false;
  }
  function watchSound(){
    try{
      tizen.tvaudiocontrol.setVolumeChangeListener(function(level){
        if(quick!=="devices"||soundTarget!=null&&level!==soundTarget)return;
        sound.level=level;paintSound();
      });
      soundWatching=true;
    }catch(e){}
  }
  function setSound(level){
    var value=Math.max(0,Math.min(100,Math.round(level)));
    if(value===sound.level)return;
    soundTarget=value;
    try{tizen.tvaudiocontrol.setVolume(value);sound.level=value;}
    catch(e){soundTarget=null;readSound();toast("Use the TV volume buttons.");}
    paintSound();
    // Read back once after a burst. Immediate firmware reads may return the old value.
    clearTimeout(soundCheck);
    soundCheck=setTimeout(function(){soundTarget=null;readSound();paintSound();},350);
  }
  var airShapes={4:'M4 14v-2a8 8 0 0116 0v2M4 14h3.500v6H4zM16.500 14H20v6h-3.500z',5:'M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10',2:'M7 2h10v20H7zM11 18.500h2'};
  function pill(name,on,shape,title,text,wide){
    return '<button class="qPill'+(on?" lit":"")+(wide||"")+'" data-f="'+name+'"><i>'+glyph(shape)+'</i><div><strong>'+safeText(title)+'</strong><small>'+safeText(text)+'</small></div></button>';
  }
  function quickDevices(){
    var wired=/ethernet/i.test(net.type),linked=wired||/wifi/i.test(net.type)||(!net.type&&navigator.onLine),bars=net.signal==null?"":net.signal>.66?"Strong signal":net.signal>.33?"Medium signal":"Weak signal";
    var linkedTo=air.devices.filter(function(d){return !prefs.btHidden.includes(d.id);}),concealed=air.devices.length-linkedTo.length;
    var out='<div class="quickHead"><h2>Control Center</h2><small>'+(linked&&navigator.onLine?"Internet connected":"No internet")+'</small></div><div class="qPair">'+
      pill("wifi",linked,wired?'M9 3h6v6H9zM4 15h6v6H4zM14 15h6v6h-6zM12 9v3M7 15v-3h10v3':'M2 9a15 15 0 0120 0M5.500 12.800a10 10 0 0113 0M9 16.500a5 5 0 016 0M12 20h.01',wired?"Ethernet":net.name||"Wi‑Fi",linked?[bars,net.ip].filter(Boolean).join(" · ")||"Connected":"Not connected")+
      pill("bluetooth",air.known&&air.on,'M7 7l10 10-5 4V3l5 4L7 17',"Bluetooth",!air.known?"Open settings":air.on?(linkedTo.length?"Connected · "+linkedTo.length:"On"):"Off")+'</div>';
    if(air.note)out+='<p class="qNote">'+safeText(air.note)+'</p>';
    if(sound.level!=null)out+='<div class="qSound">'+slider("tv","Volume",{value:sound.level,min:0,max:100},sound.muted?"Muted":sound.level)+'<button data-f="tvmute" class="'+(sound.muted?"chosen":"")+'" aria-label="Mute">'+glyph('M4 9v6h4l5 4V5L8 9ZM17 9l5 6m0-6l-5 6')+'</button></div>';
    out+=displayControls();
    if(air.known&&air.on){
      out+='<h3 class="hLabel">Connected by Bluetooth</h3><div class="qList">'+(linkedTo.length?linkedTo.slice(0,4).map(function(d){
        return pill("air:"+safeText(d.id),true,airShapes[d.major]||'M7 7l10 10-5 4V3l5 4L7 17',d.name,air.hide===d.id?"OK again to hide":"Connected");
      }).join(""):'<p class="hNone">No headphones or other devices connected.</p>')+(concealed?'<button class="qMore" data-f="airshow">Show '+concealed+' hidden</button>':"")+'</div>';
    }
    out+='<h3 class="hLabel">Inputs</h3><div class="qInputs">'+ports.map(function(p){
      var main=p.n===pinned.n;
      return '<button data-f="hdmi:'+p.n+'" class="'+(main||p.on?"live":"")+'"><strong>'+safeText(main?pinned.short:"HDMI "+p.n)+'</strong><small>'+(main?"HDMI "+p.n:p.on?"Connected":"Empty")+'</small></button>';
    }).join("")+'</div><div class="quickFoot"><button data-f="network">Network settings</button><button data-f="sound">All settings</button></div>';
    return out;
  }
  function deviceAct(name){
    if(displayAction(name))return;
    if(name.indexOf("air:")===0){
      var id=name.slice(4);
      if(air.hide!==id)air.hide=id;
      else{air.hide="";prefs.btHidden=prefs.btHidden.concat(id);savePrefs();netView.focus="bluetooth";}
      paintSim();return;
    }
    if(name==="airshow"){prefs.btHidden=[];savePrefs();netView.focus="bluetooth";paintSim();return;}
    if(name!=="bluetooth"&&air.asking){air.asking=false;air.note="";}
    if(name==="bluetooth"){switchBluetooth();return;}
    if(name==="tvmute"){try{tizen.tvaudiocontrol.setMute(!sound.muted);}catch(e){}readSound();paintSound();return;}
    if(name==="slide:tv")return;
    openSim(false);
    if(name==="wifi"||name==="network")launch({id:NETWORK_SETTINGS,name:"Network"});
    else if(name==="sound"||name==="picture")launch({id:SETTINGS_APP,name:"Settings"});
    else if(name.indexOf("hdmi:")===0)switchSource("HDMI"+name.slice(5));
  }
  function simKey(k){
    var body=quickBox();
    if(quick==="music"){musicKey(k);return;}
    if(quick==="things"){if(!homeKey(k)&&(k===10009||k===38))openSim(false);return;}
    if(k===10009){openSim(false);return;}
    if(k===13){deviceAct(netView.focus);return;}
    if(displayKey(k))return;
    if((k===37||k===39)&&netView.focus==="slide:tv"){setSound(sound.level+(k===39?2:-2));return;}
    if(!moveFocus(body,netView,k)&&k===38)openSim(false);
    if(air.hide&&netView.focus!=="air:"+air.hide||air.asking&&netView.focus!=="bluetooth"){air.asking=false;air.note=air.hide="";paintSim();}
  }
  var volumeDrag=null;
  function dragVolume(e){
    if(volumeDrag&&volumeDrag.id===e.pointerId&&quick==="devices")
      setSound(100*(e.clientX-volumeDrag.left)/volumeDrag.width);
  }
  simPanel.addEventListener("pointerdown",function(e){
    if(quick!=="devices"||e.button!==0)return;
    var bar=e.target.closest('[data-f="slide:tv"] .hBar');
    if(!bar||!simPanel.setPointerCapture)return;
    var rect=bar.getBoundingClientRect();
    bar.setPointerCapture(e.pointerId);
    volumeDrag={id:e.pointerId,left:rect.left,width:rect.width};
    setFocus(quickBox(),netView,"slide:tv");dragVolume(e);
  });
  simPanel.addEventListener("pointermove",dragVolume);
  simPanel.addEventListener("lostpointercapture",function(){volumeDrag=null;});
  simPanel.addEventListener("click",function(e){
    if(!e.target.closest(".quick")){openSim(false);return;}
    if(quick==="things"){homeClick(e);return;}
    var node=e.target.closest("[data-f]");if(!node)return;
    if(quick==="music"){
      var track=node.querySelector(".hBar"),name=node.dataset.f;
      setFocus(quickBox(),musicView,name);
      if(!track)musicAct(name);
      else if(np){var t=track.getBoundingClientRect(),part=Math.max(0,Math.min(1,(e.clientX-t.left)/t.width));slideMusic(name.slice(2),part*(name==="m:seek"?np.length:100));}
      return;
    }
    netView.focus=node.dataset.f;setFocus(quickBox(),netView,netView.focus);
    var bar=node.querySelector(".hBar");
    if(bar){
      var q=bar.getBoundingClientRect(),at=Math.max(0,Math.min(1,(e.clientX-q.left)/q.width));
      if(netView.focus==="slide:brightness"){var min=displayLevel().min;setDisplay(min+(100-min)*at);}
      else setSound(Math.round(at*100));
    }
    else deviceAct(node.dataset.f);
  });
