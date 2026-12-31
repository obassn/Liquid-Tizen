  // TV controls are scoped to a TV identified by a matching hardware ID or explicitly confirmed by its owner.
  var sleepMinutes=30,sleepEnd=0,sleepDevice="",sleepJob=0,sleepAlert="",pickSleepTV=false;
  var tokenDialog=null,localBrightness=100;
  function television(d){
    var meta=stState.meta[d.id];
    return !!meta&&(/^(tv|television|smarttv|samsung tv)$/i.test(d.kind)||/television|smart.?tv/i.test(meta.deviceTypeName||"")||
      (meta.components||[]).some(c=>(c.categories||[]).some(k=>/^(tv|television)$/i.test(k.name))||
       (c.capabilities||[]).some(x=>/^samsungvd\.(mediaInputSource|pictureMode|tvChannel)/.test(x.id))));
  }
  var localDuid;
  function tvIdentity(){
    if(localDuid===undefined){
      try{localDuid=window.webapis.productinfo.getDuid();}catch(e){localDuid="";}
      if(!/^[A-Za-z0-9-]{10,64}$/.test(localDuid)||/^0+$/.test(localDuid))localDuid="";
    }
    return localDuid;
  }
  function selectableTVs(){
    return devices.filter(d=>television(d)&&control(d,"power"));
  }
  function myTV(){
    // A name, model, room or single result cannot prove this is the current TV.
    var id=tvIdentity(),choices=selectableTVs();
    if(id){
      var exact=choices.filter(d=>{
        var m=stState.meta[d.id];
        return [m.duid,m.ocf?.duid,m.ocf?.deviceUniqueId,m.deviceNetworkId].includes(id);
      });
      if(exact.length)return exact.length===1?exact[0]:null;
    }
    return choices.find(d=>d.id===prefs.controlTV)||null;
  }
  function cancelSleep(){
    clearTimeout(sleepJob);sleepJob=0;sleepEnd=0;sleepDevice="";sleepAlert="";
  }
  async function sleepTick(){
    clearTimeout(sleepJob);
    if(!sleepEnd)return;
    var ms=sleepEnd-Date.now();
    if(ms>0){
      sleepJob=setTimeout(sleepTick,typeof quick!=="undefined"&&quick==="devices"&&!document.hidden?Math.min(ms,1000):ms);
      var remaining=document.getElementById("sleepRemain");
      if(remaining)remaining.textContent=sleepRemaining();
      return;
    }
    var id=sleepDevice,tv=myTV();
    cancelSleep();
    if(ms < -60000||!tv||tv.id!==id||!control(tv,"power")){
      sleepAlert="Timer expired while unavailable. Check your TV connection.";paintSim();return;
    }
    try{
      var reply=await stApi("/v1/devices/"+encodeURIComponent(id)+"/commands",{method:"POST",body:{commands:[stCommandFor(tv,"power","off")]}});
      if(!reply.results?.some(x=>/^(ACCEPTED|COMPLETED|SUCCESS)$/i.test(x.status)))throw Error();
      sleepAlert="Power-off request accepted by SmartThings.";
    }catch(e){sleepAlert="Could not turn off the TV. "+stError(e);}
    paintSim();toast(sleepAlert);
  }
  function sleepRemaining(){
    var seconds=Math.max(0,Math.ceil((sleepEnd-Date.now())/1000));
    return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
  }
  function nativeLevel(){
    try{
      var power=window.tizen&&tizen.power;
      if(power&&power.setScreenBrightness&&power.getScreenBrightness){
        var v=power.getScreenBrightness();
        if(Number.isFinite(v)&&v>=0&&v<=1)return Math.round(v*100);
      }
    }catch(e){}
    return null;
  }
  function displayLevel(){
    var native=nativeLevel(),c=control(myTV(),"level"),local=!c&&native==null;
    return {value:native!=null?native:c?c.value:localBrightness,min:local?20:5,max:100,local:local};
  }
  function setDisplay(value){
    var level=Math.max(5,Math.min(100,Math.round(value))),tv=myTV();
    if(nativeLevel()!=null){
      try{tizen.power.setScreenBrightness(level/100);}catch(e){toast("Use the TV Picture settings to adjust brightness.");}
    }else if(control(tv,"level"))stSet(tv.id,"level",level,350);
    else{
      localBrightness=Math.max(20,level);
      var shade=document.getElementById("localDim");
      if(!shade){shade=document.createElement("div");shade.id="localDim";document.body.appendChild(shade);}
      shade.style.opacity=String(1-localBrightness/100);
    }
    paintSim();
  }
  function displayControls(){
    var tv=myTV(),level=displayLevel();
    var out='<div class="qSound">'+slider("brightness",level.local?"Home brightness":"TV brightness",level,level.value+"%")+
      '<button data-f="picture" aria-label="TV picture settings">'+glyph('M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 11-10 0 5 5 0 0110 0')+'</button></div>';
    if(["ha","nest"].includes(CONFIG.smartthings?.provider))return out;
    var label=sleepEnd?"Cancel sleep timer":"Sleep timer",time=sleepEnd?sleepRemaining():"‹　"+sleepMinutes+" min　›";
    out+='<div class="displayTools"><button data-f="sleep"><b>'+label+'</b><small>'+safeText(tv?tv.name:"")+'</small><strong id="sleepRemain">'+time+'</strong></button></div>';
    if(!tv&&pickSleepTV&&!sleepEnd){
      out+='<div class="displayTools tvChoices">'+selectableTVs().map(d=>'<button data-f="tv:'+safeText(d.id)+'">'+safeText([d.name,d.room,d.id.slice(-6)].filter(Boolean).join(" · "))+'</button>').join("")+'</div>';
    }
    if(sleepAlert||stMessage)out+='<p class="qNote">'+safeText(sleepAlert||stMessage)+'</p>';
    return out;
  }
  function displayAction(name){
    if(name.indexOf("tv:")===0){
      var selected=selectableTVs().find(d=>d.id===name.slice(3));
      if(!myTV()&&selected&&!sleepEnd){
        prefs.controlTV=selected.id;savePrefs();pickSleepTV=false;sleepAlert="";netView.focus="sleep";
      }
      paintSim();return true;
    }
    if(name==="sleep"){
      var tv=myTV();
      if(sleepEnd)cancelSleep();
      else if(tv){
        sleepDevice=tv.id;sleepEnd=Date.now()+sleepMinutes*60000;sleepAlert="";sleepTick();
      }else if(!CONFIG.smartthings?.token)editTVToken();
      else{
        var choices=selectableTVs();
        pickSleepTV=choices.length>0;
        sleepAlert=pickSleepTV?"Confirm which TV you’re using.":stBusy?"Checking SmartThings…":"No controllable TV found.";
        if(pickSleepTV)netView.focus="tv:"+choices[0].id;
        else if(!stBusy)syncThings(false);
      }
      paintSim();return true;
    }
    return name==="slide:brightness";
  }
  function displayKey(k){
    if(k!==37&&k!==39)return false;
    var by=k===39?1:-1;
    if(netView.focus==="slide:brightness")setDisplay(displayLevel().value+by*5);
    else if(netView.focus==="sleep"&&!sleepEnd){sleepMinutes=Math.min(180,Math.max(5,sleepMinutes+by*5));paintSim();}
    else return false;
    return true;
  }
  function editTVToken(){
    if(tokenDialog)return;
    if(stPending.size){toast("Wait for the current device change to finish.");return;}
    var box=tokenDialog=document.createElement("div");box.id="tokenEditor";
    box.innerHTML='<form><h2>SmartThings</h2><p>Enter a personal access token from account.smartthings.com/tokens. Allow device read and control. New tokens normally last 24 hours.</p><input type="password" maxlength="256" placeholder="Personal access token" autocomplete="off"><p role="status"></p><button>Connect</button><button type="button">Cancel</button></form>';
    if(isCloud()){
      box.querySelector("h2").textContent=homeProvider();
      box.querySelector("p").textContent="Enter the private pairing code shown in Setup. If you lost it, pair again in Connections.";
      box.querySelector("input").placeholder="Pairing code";
    }
    document.body.appendChild(box);
    var field=box.querySelector("input"),form=box.querySelector("form"),buttons=box.querySelectorAll("button");
    function close(){box.remove();tokenDialog=null;paintSim();}
    buttons[1].onclick=close;
    box.onkeydown=function(e){
      if(e.keyCode===10072||e.key==="Home"||e.key==="XF86Home")return;
      e.stopPropagation();
      if(e.keyCode===10009||e.keyCode===27){e.preventDefault();close();}
      else if(e.keyCode===40||e.keyCode===65376){e.preventDefault();buttons[0].focus();}
      else if(e.keyCode===38){e.preventDefault();field.focus();}
      else if(e.target!==field&&(e.keyCode===37||e.keyCode===39)){e.preventDefault();buttons[e.keyCode===39?1:0].focus();}
    };
    form.onsubmit=async function(e){
      e.preventDefault();var token=field.value.trim();
      if(!token||buttons[0].disabled)return;
      buttons[0].disabled=true;
      try{
        if(isCloud()){
          await cloudUnlock(token);
          if(tokenDialog===box){close();await openCloudHome();}
          return;
        }
        await stApi("/v1/devices",{token:token});
        if(tokenDialog!==box)return;
        localStorage.setItem("tv-st-token",JSON.stringify({token:token,stamp:CONFIG.stamp||""}));
        CONFIG.smartthings={token:token};cancelSleep();prefs.controlTV="";savePrefs();stEpoch++;
        stState.meta={};stState.devices=[];stState.scenes=[];stState.rooms={};devices=[];stScenes=[];stAt=0;close();syncThings(false);
      }catch(err){box.querySelector("[role=status]").textContent=stError(err);buttons[0].disabled=false;}
    };
    field.focus();
  }
