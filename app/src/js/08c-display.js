  // TV controls are scoped to a TV explicitly chosen by the owner.
  var sleepMinutes=30,sleepEnd=0,sleepDevice="",sleepJob=0,sleepAlert="",tvCandidate=0;
  var tokenDialog=null,localBrightness=100;
  function television(d){
    var meta=stState.meta[d.id];
    return !!meta&&(/^(tv|television|smarttv|samsung tv)$/i.test(d.kind)||/television|smart.?tv/i.test(meta.deviceTypeName||"")||
      (meta.components||[]).some(c=>(c.categories||[]).some(k=>/^(tv|television)$/i.test(k.name))||
       (c.capabilities||[]).some(x=>/^samsungvd\.(mediaInputSource|pictureMode|tvChannel)/.test(x.id))));
  }
  function myTV(){
    var d=device(prefs.controlTV);
    return d&&television(d)?d:null;
  }
  function selectableTVs(){return devices.filter(d=>television(d)&&control(d,"power"));}
  function cancelSleep(){
    clearTimeout(sleepJob);sleepJob=0;sleepEnd=0;sleepDevice="";sleepAlert="";
  }
  async function sleepTick(){
    clearTimeout(sleepJob);
    if(!sleepEnd)return;
    var ms=sleepEnd-Date.now();
    if(ms>0){
      sleepJob=setTimeout(sleepTick,Math.min(ms,1000));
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
    var tv=myTV(),c=control(tv,"level"),native=nativeLevel();
    return {value:native!=null?native:c?c.value:localBrightness,min:5,max:100,local:!c&&native==null};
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
    var tv=myTV(),choices=selectableTVs(),level=displayLevel(),connected=!!CONFIG.smartthings?.token;
    var candidate=choices[tvCandidate%Math.max(1,choices.length)];
    var out='<h3 class="hLabel">Display &amp; sleep</h3><div class="qSound">'+slider("brightness",level.local?"Home brightness":"TV brightness",level,level.value+"%")+
      '<button data-f="picture" aria-label="TV picture settings">'+glyph('M3 4h18v13H3zM8 21h8M12 17v4')+'</button></div>';
    if(level.local)out+='<p class="qNote">Launcher only. Open TV settings for full picture controls.</p>';
    out+='<div class="displayTools"><button data-f="tvselect"><b>'+(tv?"Selected TV":"Choose this TV")+'</b><small>'+safeText(tv?tv.name:candidate?"← "+candidate.name+" → · OK to select":stBusy?"Checking devices…":"Connect SmartThings")+'</small></button>'+
      '<button data-f="token">'+(connected?"Replace token":"Connect SmartThings")+'</button></div>';
    if(sleepEnd)out+='<div class="displayTools"><button data-f="sleep"><b>Cancel sleep timer</b><small id="sleepRemain">'+sleepRemaining()+'</small></button></div>';
    else if(tv&&control(tv,"power"))out+='<div class="qSound">'+slider("sleepMinutes","Sleep timer",{value:sleepMinutes,min:5,max:180},sleepMinutes+" min")+'</div><div class="displayTools"><button data-f="sleep">Turn off '+safeText(tv.name)+' in '+sleepMinutes+' min</button></div><p class="qNote">Keep Clean Home running. Other apps can suspend the timer.</p>';
    else out+='<p class="qNote">Select this TV in SmartThings for timed power off. You can also use the TV’s built-in Sleep Timer.</p>';
    var note=sleepAlert||stMessage;
    if(note)out+='<p class="qNote">'+safeText(note)+'</p>';
    return out;
  }
  function displayAction(name){
    if(name==="token"){editTVToken();return true;}
    if(name==="tvselect"){
      var choices=selectableTVs();
      if(myTV()){cancelSleep();prefs.controlTV="";}
      else if(choices.length){prefs.controlTV=choices[tvCandidate%choices.length].id;sleepAlert="";}
      else if(!CONFIG.smartthings?.token)editTVToken();
      else syncThings(false);
      savePrefs();paintSim();return true;
    }
    if(name==="sleep"){
      if(sleepEnd)cancelSleep();
      else if(myTV()&&control(myTV(),"power")){
        sleepDevice=prefs.controlTV;sleepEnd=Date.now()+sleepMinutes*60000;sleepAlert="";sleepTick();
      }
      paintSim();return true;
    }
    return name==="slide:brightness"||name==="slide:sleepMinutes";
  }
  function displayKey(k){
    if(k!==37&&k!==39)return false;
    var by=k===39?1:-1;
    if(netView.focus==="slide:brightness")setDisplay(displayLevel().value+by*5);
    else if(netView.focus==="slide:sleepMinutes"){sleepMinutes=Math.min(180,Math.max(5,sleepMinutes+by*5));paintSim();}
    else if(netView.focus==="tvselect"&&!myTV()&&selectableTVs().length){
      var n=selectableTVs().length;tvCandidate=(tvCandidate+n+by)%n;paintSim();
    }else return false;
    return true;
  }
  function editTVToken(){
    if(tokenDialog)return;
    if(stPending.size){toast("Wait for the current device change to finish.");return;}
    var box=tokenDialog=document.createElement("div");box.id="tokenEditor";
    box.innerHTML='<form><h2>SmartThings</h2><p>Enter a personal access token from account.smartthings.com/tokens. Allow device read and control. New tokens normally last 24 hours.</p><input type="password" maxlength="256" placeholder="Personal access token" autocomplete="off"><p role="status"></p><button>Connect</button><button type="button">Cancel</button></form>';
    document.body.appendChild(box);
    var field=box.querySelector("input"),form=box.querySelector("form"),buttons=box.querySelectorAll("button");
    function close(){box.remove();tokenDialog=null;paintSim();}
    buttons[1].onclick=close;
    box.onkeydown=function(e){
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
        await stApi("/v1/devices",{token:token});
        if(tokenDialog!==box)return;
        localStorage.setItem("tv-st-token",JSON.stringify({token:token,stamp:CONFIG.stamp||""}));
        CONFIG.smartthings={token:token};cancelSleep();prefs.controlTV="";savePrefs();stEpoch++;
        stState.meta={};stState.devices=[];stState.scenes=[];stState.rooms={};devices=[];stScenes=[];stAt=0;close();syncThings(false);
      }catch(err){box.querySelector("[role=status]").textContent=stError(err);buttons[0].disabled=false;}
    };
    field.focus();
  }
