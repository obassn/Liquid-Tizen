  // SmartThings: the devices, what can be changed on them, and how they are drawn.
  // The full page and the small window on Home share everything here.
  var things=document.getElementById("things"),thingsOpen=false,devices=[],stScenes=[],stAt=0,stScenesAt=0,stBusy=false,stMessage="",stEpoch=0,stPoll=0;
  var stRefreshAgain=false,stBack={},stErrorAt=0,stPending=new Set(),stQueue={},stTimers={};
  var stView={focus:"",detail:"",menu:"",moving:"",look:"",edit:false,build:"",room:"",sheet:null,shift:"",place:"",sure:false},stHold=0,stPressed=false;
  if(!Array.isArray(prefs.stOrder))prefs.stOrder=[];
  if(!Array.isArray(prefs.stHidden))prefs.stHidden=[];
  if(!prefs.stLook||typeof prefs.stLook!=="object")prefs.stLook={};

  function glyph(path){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';}
  var starShape='M12 3l2.800 5.800 6.200.9-4.500 4.400 1.100 6.300L12 17.400l-5.600 3 1.100-6.300L3 9.700l6.200-.9Z';

  // ---- model
  function device(id){return devices.find(function(d){return d.id===id;});}
  function controlsOf(d){
    if(!d)return [];
    if(d.controls)return d.controls;
    var list=[];
    if(d.can)list.push({type:"power",value:d.state});
    if(d.dim)list.push({type:"level",value:d.level,min:1,max:100,step:5});
    return d.controls=list;
  }
  function control(d,type){return controlsOf(d).find(function(c){return c.type===type;});}
  function hasMore(d){return controlsOf(d).some(function(c){return c.type!=="power";});}
  function sortedDevices(hidden){
    var list=devices.filter(d=>(prefs.stHidden.includes(d.id)||prefs.homeOut.includes(d.id))===!!hidden);
    if(!prefs.stOrder.length)return list;
    var rank=new Map(prefs.stOrder.map((id,i)=>[id,i]));
    return list.sort((a,b)=>(rank.get(a.id)??rank.size)-(rank.get(b.id)??rank.size));
  }
  function favorites(){
    var shown=sortedDevices();
    var chosen=Array.isArray(prefs.stFav)?shown.filter(function(d){return prefs.stFav.includes(d.id);}):shown.filter(function(d){return controlsOf(d).length;});
    return chosen.slice(0,6);
  }
  function isFavorite(id){return favorites().some(function(d){return d.id===id;});}
  function toggleFavorite(id){
    var list=Array.isArray(prefs.stFav)?prefs.stFav.slice():favorites().map(function(d){return d.id;});
    prefs.stFav=list.includes(id)?list.filter(function(x){return x!==id;}):list.concat(id);
    if(prefs.stFav.length>6)stMessage="The window on Home shows the first six favourites.";
    savePrefs();
  }
  // Keep the confirmed status independent from in-progress slider and toggle edits.
  function editableDevice(d){return {...d,controls:d.controls.map(c=>({...c}))};}
  function applyLocal(d,type,value){
    var c=control(d,type);if(!c)return;
    if(type==="color"){c.hue=value.hue;c.saturation=value.saturation;d.tone="color";}
    else c.value=value;
    if(type==="white")d.tone="white";
    if(type==="power")d.state=value;
    if(type==="level")d.level=value;
  }
  // Show the change at once, then send it. While a key is held, only the last value goes out.
  function stSet(id,type,value,wait){
    var d=device(id);if(!d||!control(d,type))return;
    if(!stBack[id]){stBack[id]=editableDevice(d);stEpoch++;}
    applyLocal(d,type,value);
    (stQueue[id]=stQueue[id]||{})[type]=value;
    clearTimeout(stTimers[id]);
    if(!wait&&!stPending.has(id)){stFlush(id);return;}
    var owner=CONFIG.smartthings;
    stTimers[id]=setTimeout(function(){
      if(owner===CONFIG.smartthings)stFlush(id);
      else if(!stPending.has(id)){
        delete stTimers[id];delete stBack[id];delete stQueue[id];
        if(stRefreshAgain){stRefreshAgain=false;syncThings(false);}
      }
    },wait||0);
    paintHome();
  }
  async function stFlush(id){
    var queue=stQueue[id],type=queue&&Object.keys(queue)[0];
    if(!type||stPending.has(id))return;
    var account=CONFIG.smartthings,value=queue[type];delete queue[type];
    stPending.add(id);stEpoch++;stMessage="";paintHome();
    try{
      var result=await talk(type==="power"||type==="level"?{id:id,op:value}:{id:id,op:"set",control:type,value:value});
      if(account!==CONFIG.smartthings)return;
      if(result.error)throw {text:result.error,device:result.device,code:result.code};
      if(!result.device||result.device.id!==id)throw {};
      var actual=editableDevice(result.device),old=device(id);
      actual.tone=old&&old.tone;stBack[id]=editableDevice(actual);
      devices=devices.map(function(x){return x.id===id?actual:x;});
      Object.keys(queue).forEach(function(t){applyLocal(actual,t,queue[t]);});
      stAt=Date.now();
      if(type==="shade"||type==="playback")setTimeout(function(){stAt=0;syncThings(true);},4000);
    }catch(e){
      stMessage=e&&e.text||"The device did not confirm this change.";
      stQueue[id]={};clearTimeout(stTimers[id]);stErrorAt=Date.now();
      var before=e?.device?.id===id?editableDevice(e.device):stBack[id];
      if(before)devices=devices.map(x=>x.id===id?before:x);
      if(![401,403,429].includes(e?.code))setTimeout(function(){syncThings(true);},300);
    }finally{
      stPending.delete(id);
      if(account!==CONFIG.smartthings||!Object.keys(stQueue[id]||{}).length){
        clearTimeout(stTimers[id]);delete stTimers[id];delete stBack[id];delete stQueue[id];
      }
      paintHome();
      if(Object.keys(stQueue[id]||{}).length)stFlush(id);else if(stRefreshAgain&&!stPending.size&&!stBusy){stRefreshAgain=false;syncThings(false);}paintSim();
    }
  }
  async function syncThings(quiet){
    if(stBusy||stPending.size||Object.keys(stBack).length){if(!quiet)stRefreshAgain=true;return;}
    var epoch=stEpoch;stBusy=true;
    if(!quiet){stState.roomsAt=stScenesAt=0;stMessage="";paintHome();}
    try{
      var result=await talk({op:"list"});
      if(epoch!==stEpoch){stRefreshAgain=true;return;}
      if(result.error)throw {text:result.error};
      if(!Array.isArray(result.devices))throw {};
      var tones={};devices.forEach(function(d){tones[d.id]=d.tone;});
      devices=result.devices.map(editableDevice);
      const ids=new Set(devices.map(d=>d.id));
      for(const field of ["stFav","stOrder","stHidden","homeOut"])if(Array.isArray(prefs[field]))prefs[field]=prefs[field].filter(id=>ids.has(id));
      for(const field of ["stPlace","stLook"])for(const id of Object.keys(prefs[field]||{}))if(!ids.has(id))delete prefs[field][id];
      if(stView.detail&&!ids.has(stView.detail))stView.detail=stView.look="";
      if(stView.sheet?.id&&!ids.has(stView.sheet.id)&&!prefs.homeItems.some(x=>x.id===stView.sheet.id))stView.sheet=null;
      autoMemo=null;houseFresh=false;
      if(prefs.controlTV&&!ids.has(prefs.controlTV)){prefs.controlTV="";cancelSleep();}
      devices.forEach(function(d){d.tone=tones[d.id];});
      stAt=Date.now();if(!quiet||Date.now()-stErrorAt>6000)stMessage="";
      if(result.version>=2&&Date.now()-stScenesAt>600000){
        stScenesAt=Date.now();
        talk({op:"scenes"}).then(function(x){if(epoch===stEpoch&&Array.isArray(x.scenes)){stScenes=x.scenes;paintHome();}}).catch(function(){});
      }
    }catch(e){if(epoch===stEpoch)stMessage=e&&e.text||"Could not refresh devices. Check the TV connection.";}
    finally{stBusy=false;paintHome();paintSim();if(stRefreshAgain&&!stPending.size){stRefreshAgain=false;syncThings(false);}}
  }
  onReady(function(){if(hasTizen()&&CONFIG.smartthings?.token)setTimeout(function(){if(!thingsOpen&&!document.hidden&&Date.now()-stAt>12000)syncThings(true);},4500);});
  function watchThings(on){
    clearInterval(stPoll);
    if(!on)return;
    if(!stBusy&&(!devices.length||Date.now()-stAt>3000))syncThings(false);
    stPoll=setInterval(function(){
      if(!thingsOpen&&quick!=="things"){clearInterval(stPoll);return;}
      if(!document.hidden&&Date.now()-stAt>12000&&Date.now()-lastInputAt>3000)syncThings(true);
    },15000);
  }
  async function runScene(id){
    var scene=stScenes.find(function(s){return s.id===id;});if(!scene||stPending.has(id))return;
    stPending.add(id);stEpoch++;stMessage="Starting… · "+scene.name;paintHome();
    try{var x=await talk({op:"scene",id:id});stMessage=x.error||"Started · "+scene.name;}
    catch(e){stMessage="Could not reach SmartThings.";}
    stPending.delete(id);paintHome();
    setTimeout(function(){stAt=0;syncThings(true);},1500);
  }

  // ---- drawing
  function hueColor(h,s){return "hsl("+Math.round(h*3.6)+","+Math.round(s)+"%,"+(74-Math.round(s*.18))+"%)";}
  function whiteColor(c){
    var t=Math.max(0,Math.min(1,(c.value-c.min)/Math.max(1,c.max-c.min))),mix=function(a,b){return Math.round(a+(b-a)*t);};
    return "rgb(255,"+mix(190,246)+","+mix(108,255)+")";
  }
  function lampColor(d){
    var c=control(d,"color"),w=control(d,"white");
    if(c&&d.tone!=="white"&&c.saturation>8)return hueColor(c.hue,c.saturation);
    if(w)return whiteColor(w);
    return /light|bulb|lamp/i.test(d.kind)?"#ffd778":"var(--accent)";
  }
  function lampTint(d){var c=lampColor(d);return c==="var(--accent)"?"#ffd778":c;}
  function isOn(d){
    if(!controlsOf(d).length)return false;
    if(d.state==="on")return true;
    var shade=control(d,"shade");
    return !d.state&&!!shade&&/open/i.test(shade.value);
  }
  function statusOf(d){
    if(d.state==="Offline"||d.state==="Unavailable")return d.state;
    if(!controlsOf(d).length)return d.info||"No controls";
    var level=control(d,"level"),shade=control(d,"shade"),part=control(d,"shadeLevel"),cool=control(d,"cool"),volume=control(d,"volume");
    if(shade)return part?part.value+"% open":shade.value;
    if(d.state==="off")return "Off";
    if(d.state==="on")return cool?"Cooling to "+cool.value+"°":level?level.value+"%":volume?"On · Volume "+volume.value:"On";
    return d.info||"No controls";
  }
  function deviceTile(d,extra){
    var on=isOn(d);
    return '<button class="hTile'+(on?" lit":"")+(d.state==="Offline"?" away":"")+(extra||"")+'" data-f="dev:'+safeText(d.id)+'">'+
      '<i>'+art(lookOf(d),shownOn(d),lampTint(d))+'</i>'+(hasMore(d)?'<u data-more>•••</u>':'')+
      '<strong>'+safeText(d.name)+'</strong><small>'+safeText(statusOf(d))+(stPending.has(d.id)?" …":"")+'</small>'+
      (thingsOpen&&roomNameOf(d)?'<em>'+safeText(roomNameOf(d))+'</em>':'')+'</button>';
  }
  var swatches=[[0,95],[6,95],[11,90],[16,85],[31,80],[45,80],[53,85],[63,90],[75,75],[88,75]];
  function slider(type,label,c,shown,look){
    var part=Math.max(0,Math.min(1,(c.value-c.min)/(c.max-c.min)));
    return '<div class="hSlide '+(look||"")+'" data-f="slide:'+type+'"><span>'+label+'</span><div class="hBar"'+(c.paint?' style="background:'+c.paint+'"':'')+'>'+
      (look==="dot"?'<i style="left:'+part*100+'%"></i>':'<i style="transform:scaleX('+part+')"></i>')+'</div><b>'+shown+'</b></div>';
  }
  function chips(type,c,label){
    return '<div class="hGroup"><h3>'+label+'</h3><div class="hChips">'+c.options.map(function(o){
      var id=typeof o==="string"?o:o.id,name=typeof o==="string"?o:o.name;
      return '<button data-f="pick:'+type+':'+safeText(id)+'" class="'+(c.value===id||/^(playback|shade)$/.test(type)&&String(c.value).indexOf(id)===0?"chosen":"")+'">'+safeText(name.charAt(0).toUpperCase()+name.slice(1))+'</button>';
    }).join("")+'</div></div>';
  }
  function detailView(d){
    var out='<div class="hDetailHead"><i>'+art(lookOf(d),shownOn(d),lampTint(d))+'</i><div><h2>'+safeText(d.name)+'</h2><small>'+
      safeText(stMessage||(stPending.has(d.id)?"Applying… · ":"")+[d.room,statusOf(d),d.info].filter(function(x,i,a){return x&&a.indexOf(x)===i;}).join("  ·  "))+'</small></div>'+
      '<button class="hStar'+(isFavorite(d.id)?" chosen":"")+'" data-f="fav" aria-label="Favourite">'+glyph(starShape)+'</button></div>';
    controlsOf(d).forEach(function(c){
      if(c.type==="power")out+='<button class="hPower'+(c.value==="on"?" chosen":"")+'" data-f="power"><span>'+(c.value==="on"?"On":"Off")+'</span><s></s></button>';
      if(c.type==="level")out+=slider("level","Brightness",c,c.value+"%");
      if(c.type==="white")out+=slider("white","White tone",Object.assign({},c,{paint:"linear-gradient(90deg,#ffb45e,#fff3df 55%,#cfe2ff)"}),c.value+" K","dot");
      if(c.type==="color"){
        out+='<div class="hGroup"><h3>Colour</h3><div class="hSwatches">'+swatches.map(function(w,i){
          var near=d.tone!=="white"&&Math.abs(w[0]-c.hue)<3&&c.saturation>50;
          return '<button data-f="swatch:'+i+'" class="'+(near?"chosen":"")+'" style="background:'+hueColor(w[0],w[1])+'"></button>';
        }).join("")+'</div></div>'+
        slider("hue","Shade",{value:c.hue,min:0,max:100,paint:"linear-gradient(90deg,#f66,#fd5 16%,#6e6 33%,#5ee 50%,#66f 67%,#f6f 83%,#f66)"},Math.round(c.hue*3.6)+"°","dot")+
        slider("sat","Intensity",{value:c.saturation,min:0,max:100,paint:"linear-gradient(90deg,#fff,"+hueColor(c.hue,100)+")"},Math.round(c.saturation)+"%","dot");
      }
      if(c.type==="volume")out+=slider("volume","Volume",c,c.value);
      if(c.type==="mute")out+='<button class="hPower small'+(c.value==="muted"?" chosen":"")+'" data-f="mute"><span>Mute</span><s></s></button>';
      if(c.type==="playback")out+=chips("playback",c,"Playback");
      if(c.type==="input")out+=chips("input",c,"Source");
      if(c.type==="shade")out+=chips("shade",c,"Blinds");
      if(c.type==="shadeLevel")out+=slider("shadeLevel","Opening",c,c.value+"%");
      if(c.type==="fan")out+=slider("fan","Fan speed",c,c.value||"Off");
      if(c.type==="mode")out+=chips("mode",c,"Mode");
      if(c.type==="wind")out+=chips("wind",c,"Fan");
      if(c.type==="cool")out+=slider("cool","Temperature",c,c.value+"°");
    });
    if(!controlsOf(d).length)out+='<p class="hNone">'+(d.state==="Offline"?"This device is offline.":"This device only reports its state. Locks, ovens, alarms and similar devices are never controlled from the TV.")+'</p>';
    if(thingsOpen)out+='<button class="hPower hLookRow" data-f="chooselook"><span>Appliance</span><em>'+arts[lookOf(d)][0]+'　›</em></button><button class="hPower hLookRow" data-f="nextroom"><span>Room</span><em>'+safeText(roomNameOf(d)||"–")+'　›</em></button>';
    return '<div class="hDetail">'+out+'</div>';
  }

  function lookView(d){
    return '<div class="hDetail"><div class="hDetailHead"><div><h2>What is this? · '+safeText(d.name)+'</h2><small>The house shows your choice straight away</small></div></div>'+artGroups.map(function(g){
      return '<h3 class="hLabel">'+g[0]+'</h3><div class="hLooks">'+g[1].map(function(t){
        return '<button data-f="look:'+t+'" class="'+((prefs.stLook[d.id]||"")===t?"chosen":"")+'">'+art(t,true)+'<span>'+arts[t][0]+'</span></button>';
      }).join("")+'</div>';
    }).join("")+'</div>';
  }

  // ---- focus: every reachable element carries data-f; arrows go to the nearest one in that direction
  function focusables(root){return Array.from(root.querySelectorAll("[data-f]"));}
  function setFocus(root,view,name){
    var list=focusables(root),node=list.find(function(n){return n.dataset.f===name;})||list[0];
    root.querySelectorAll(".sel").forEach(function(n){if(n!==node)n.classList.remove("sel");});
    if(!node)return;
    node.classList.add("sel");view.focus=node.dataset.f;
    var box=node.closest(".hScroll");
    if(box){
      var a=node.getBoundingClientRect(),b=box.getBoundingClientRect(),scale=b.height/box.offsetHeight||1;
      if(a.top<b.top+14*scale)box.scrollTop-=(b.top-a.top)/scale+26;
      else if(a.bottom>b.bottom-14*scale)box.scrollTop+=(a.bottom-b.bottom)/scale+26;
    }
    // The device row keeps the selected one near the middle.
    box=node.closest(".hRow");
    if(box)box.scrollLeft=node.offsetLeft-(box.clientWidth-node.offsetWidth)/2;
    if(root===things)houseLook();
  }
  function moveFocus(root,view,key){
    if(key<37||key>40)return true;
    var list=focusables(root),now=list.find(function(n){return n.dataset.f===view.focus;});
    if(!now){setFocus(root,view,"");return true;}
    var a=now.getBoundingClientRect(),best=null,score=Infinity,side=key===37||key===39,ahead=key===39||key===40;
    list.forEach(function(n){
      if(n===now)return;
      var b=n.getBoundingClientRect();
      var gap=side?(ahead?b.left-a.right:a.left-b.right):(ahead?b.top-a.bottom:a.top-b.bottom);
      if(gap<-6)return;
      var off=side?Math.max(0,Math.max(a.top-b.bottom,b.top-a.bottom)):Math.max(0,Math.max(a.left-b.right,b.left-a.right));
      if(side&&off>0)return;
      var center=side?Math.abs(a.top+a.bottom-b.top-b.bottom)/2:Math.abs(a.left+a.right-b.left-b.right)/2;
      var value=Math.max(0,gap)*2+off*3+center*.5;
      if(value<score){score=value;best=n;}
    });
    if(!best)return false;
    setFocus(root,view,best.dataset.f);
    return true;
  }

  // ---- input shared by page and window
  function slideBy(id,type,direction){
    var d=device(id),c=control(d,type==="hue"||type==="sat"?"color":type);if(!c)return;
    if(type==="hue"||type==="sat"){
      var hue=c.hue,saturation=c.saturation;
      if(type==="hue")hue=(Math.round(hue)+direction*3+100)%100;
      else saturation=Math.max(0,Math.min(100,Math.round(saturation/5)*5+direction*5));
      stSet(id,"color",{hue:hue,saturation:saturation},380);return;
    }
    var next=Math.max(c.min,Math.min(c.max,c.value+direction*(c.step||1)));
    if(next!==c.value)stSet(id,type,next,380);
  }
  function slideTo(id,type,part){
    part=Math.max(0,Math.min(1,part));
    var c=control(device(id),type==="hue"||type==="sat"?"color":type);if(!c)return;
    if(type==="hue")stSet(id,"color",{hue:Math.round(part*99),saturation:c.saturation},150);
    else if(type==="sat")stSet(id,"color",{hue:c.hue,saturation:Math.round(part*100)},150);
    else stSet(id,type,Math.round(c.min+part*(c.max-c.min)),150);
  }
  function togglePower(id){
    var d=device(id),shade=control(d,"shade");
    if(control(d,"power"))stSet(id,"power",d.state==="on"?"off":"on");
    else if(shade)stSet(id,"shade",/open/i.test(shade.value)?"close":"open");
    else openDetail(id);
  }
  function openDetail(id){stView.detail=id;stView.focus="";paintHome(true);}
  function openLook(id){var now=lookOf(device(id));stView.look=id;stView.focus="look:"+now;paintHome();}
  function homeRoot(){return thingsOpen?things:quickBox();}
  function paintHome(fresh){
    if(thingsOpen)paintThings();
    else if(quick==="things")paintQuick();
    else return;
    if(fresh)setFocus(homeRoot(),stView,stView.look?"":controlsOf(device(stView.detail)).length?focusables(homeRoot())[1]?.dataset.f:"");
  }
  function homeAct(name){
    if(name.indexOf("b:")===0){buildAct(name.slice(2));return;}
    if(name==="build"){openBuilder();return;}
    if(name==="sort"){var modes=Object.keys(sorts);prefs.stSort=modes[(modes.indexOf(sortMode())+1)%modes.length];savePrefs();paintThings();things.querySelector(".hRow").scrollLeft=0;return;}
    if(name==="nextroom"){
      // Each press puts the device into the next room; the camera goes with it.
      var all=homeEdit().rooms.map(function(r){return r.id;}).concat("garden"),at=housePlanned[stView.detail]||{};
      prefs.stPlace[stView.detail]={room:all[(all.indexOf(at.room)+1)%all.length]};
      prefs.homeOut=prefs.homeOut.filter(function(x){return x!==stView.detail;});
      savePrefs();housePlan();paintThings();return;
    }
    var id=stView.detail,part=name.split(":"),rest=name.slice(part[0].length+1);
    if(part[0]==="dev"){
      if(stView.edit){stView.menu=rest;stView.focus="menu:move";paintHome();return;}
      togglePower(rest);
    }
    if(part[0]==="scene")runScene(rest);
    if(name==="chooselook")openLook(id);
    if(part[0]==="look"){
      var changed=stView.look;prefs.stLook[changed]=rest;savePrefs();
      stView.look="";stView.focus=stView.detail?"chooselook":"dev:"+changed;paintHome();
    }
    if(name==="fav"){toggleFavorite(id);paintHome();}
    if(name==="power")togglePower(id);
    if(name==="mute")stSet(id,"mute",control(device(id),"mute").value==="muted"?"unmuted":"muted");
    if(part[0]==="swatch")stSet(id,"color",{hue:swatches[+rest][0],saturation:swatches[+rest][1]},120);
    if(part[0]==="pick")stSet(id,part[1],name.slice(6+part[1].length));
    if(name==="all"){openSim(false);showThings();}
    if(name==="choose"){openSim(false);showThings(true);}
    if(name==="refresh")syncThings();
    if(name==="edit"){stView.edit=!stView.edit;stView.moving=stView.menu="";stMessage="";paintHome();}
    if(name==="app"){closeThings();launch({name:"SmartThings",id:"com.samsung.tv.SmartThingsApp"});}
    if(part[0]==="menu"){
      var target=stView.menu;stView.menu="";stView.focus="dev:"+target;
      if(rest==="move"){prefs.stOrder=pageDevices().map(function(d){return d.id;});prefs.stSort="mine";stView.moving=target;}
      if(rest==="fav")toggleFavorite(target);
      if(rest==="look"){openLook(target);return;}
      if(rest==="hide"){
        if(prefs.homeOut.includes(target)||prefs.stHidden.includes(target)){
          prefs.homeOut=prefs.homeOut.filter(x=>x!==target);
          prefs.stHidden=prefs.stHidden.filter(x=>x!==target);
        }else prefs.stHidden.push(target);
        savePrefs();
      }
      paintHome();
    }
  }
  // OK switches a device; holding OK opens everything else it can do.
  function homePress(name){
    if(name.indexOf("dev:")||stView.edit||!hasMore(device(name.slice(4)))){homeAct(name);return;}
    stPressed=true;clearTimeout(stHold);
    stHold=setTimeout(function(){if(stPressed){stPressed=false;openDetail(name.slice(4));}},480);
  }
  document.addEventListener("keyup",function(e){
    if(e.keyCode!==13||!stPressed)return;
    stPressed=false;clearTimeout(stHold);
    if(thingsOpen||quick==="things")homeAct(stView.focus);
  });
  // Returns false when the arrow leads out of the view.
  function homeKey(k){
    if(stView.build&&thingsOpen)return buildKey(k);
    var root=homeRoot();
    stPressed=false;clearTimeout(stHold);
    if(stView.moving){
      var list=sortedDevices().map(function(d){return d.id;}),at=list.indexOf(stView.moving),step={37:-1,39:1}[k];
      if(k===13||k===10009){stView.moving="";paintHome();return true;}
      if(step&&at+step>=0&&at+step<list.length){
        list.splice(at,1);list.splice(at+step,0,stView.moving);
        prefs.stOrder=list;savePrefs();paintHome();
      }
      return true;
    }
    if(k===10009){
      if(stView.look){var was=stView.look;stView.look="";stView.focus=stView.detail?"chooselook":"dev:"+was;paintHome();return true;}
      if(stView.menu){stView.focus="dev:"+stView.menu;stView.menu="";paintHome();return true;}
      if(stView.detail){stView.focus="dev:"+stView.detail;stView.detail="";paintHome();return true;}
      if(stView.edit){stView.edit=false;paintHome();return true;}
      return false;
    }
    if(k===13){homePress(stView.focus);return true;}
    if((k===37||k===39)&&stView.focus.indexOf("slide:")===0){slideBy(stView.detail,stView.focus.slice(6),k===39?1:-1);return true;}
    return moveFocus(root,stView,k);
  }
  function homeClick(e){
    var node=e.target.closest("[data-f]"),placed=e.target.closest("[data-dev]");
    // In the house, the first click goes to a device and the second one switches it.
    if(!node&&placed&&stView.build){
      if(!stView.sheet&&!stView.menu&&!stView.place&&!stView.shift){
        stView.build="room";stView.room=(housePlanned[placed.dataset.dev]||{}).room;stView.focus="b:open:"+placed.dataset.dev;paintThings();
      }
      return true;
    }
    if(!node&&placed&&!stView.detail&&!stView.look&&!stView.menu){
      var goal="dev:"+placed.dataset.dev;
      if(stView.focus===goal)homeAct(goal);else setFocus(things,stView,goal);
      return true;
    }
    if(!node)return false;
    var name=node.dataset.f,bar=node.querySelector(".hBar");
    setFocus(homeRoot(),stView,name);
    if(bar){var q=bar.getBoundingClientRect();slideTo(stView.detail,name.slice(6),(e.clientX-q.left)/q.width);return true;}
    if(e.target.closest("[data-more]")&&!stView.edit)openDetail(name.slice(4));
    else homeAct(name);
    return true;
  }

  // ---- full page
  function paintThings(){
    if(!thingsOpen)return;
    autoMemo=null;
    var layer=things.querySelector(".hUi"),sheet=layer.querySelector(".hSheet"),top=sheet?sheet.scrollTop:0,kept=layer.querySelector(".hRow"),left=kept?kept.scrollLeft:0;
    if(stView.build){
      housePlan();
      var page=buildPage();
      if(stView.sheet)page='<div class="hBase away">'+page.replace(/data-f=/g,"data-g=")+'</div>'+buildSheet();
      else if(stView.menu)page='<div class="hBase">'+page.replace(/data-f=/g,"data-g=")+'</div>'+buildMenu();
      layer._html=layer._open="";layer.innerHTML=page;
      sheet=layer.querySelector(".hSheet");if(sheet)sheet.scrollTop=top;
      layer.querySelector(".hRow").scrollLeft=left;
      setFocus(things,stView,stView.focus);return;
    }
    var d=device(stView.look||stView.detail),open=d?(stView.look?"look:":"detail:")+d.id:"";
    // A held slider changes only this sheet. Rebuild the row when the sheet closes.
    if(open&&sheet&&layer._open===open){
      var part=stView.look?lookView(d):detailView(d);
      if(layer._part!==part)sheet.innerHTML=layer._part=part;
      sheet.scrollTop=top;setFocus(things,stView,stView.focus);return;
    }
    houseElement();housePlan();
    var starred=stView.edit?new Set(favorites().map(x=>x.id)):null;
    var shown=stView.moving?sortedDevices():pageDevices(),grouped=sortMode()==="room"&&!stView.edit,hidden=stView.edit?sortedDevices(true):[];
    var on=devices.filter(isOn).length,away=devices.filter(function(d){return d.state==="Offline";}).length;
    var note=stMessage||(stBusy?"Refreshing…":stAt?("Updated "+localClock.format(stAt)):"");
    var out='<header><div><h1>'+(stView.edit?"Edit devices":CONFIG.smartthings?.provider==="ha"?"Home Assistant":"SmartThings")+'</h1><p>'+(stView.edit?"Move, hide or change a device":devices.length?"Devices · "+devices.length+"　 On · "+on+(away?"　 Offline · "+away:""):"")+'</p></div>'+
      '<nav>'+(stView.edit?"":'<button data-f="refresh">Refresh</button><button data-f="sort">Sort: '+sorts[sortMode()]+'</button>')+'<button data-f="edit" class="'+(stView.edit?"chosen":"")+'">'+(stView.edit?"Done":"Edit list")+'</button>'+(stView.edit?"":'<button data-f="build">Edit home</button><button data-f="app">Samsung app</button>')+'</nav></header>';
    if(stScenes.length&&!stView.edit)out+='<div class="hScenes">'+stScenes.slice(0,5).map(function(s){return '<button data-f="scene:'+safeText(s.id)+'">'+glyph('M8 5l11 7-11 7Z')+'<span>'+safeText(s.name)+'</span></button>';}).join("")+'</div>';
    out+='<div class="hRow">'+shown.map(function(d,i){
      var label=grouped?roomNameOf(d):"";
      return (label&&(!i||label!==roomNameOf(shown[i-1]))?'<b>'+safeText(label)+'</b>':"")+deviceTile(d,(stView.moving===d.id?" moving":"")+(starred&&starred.has(d.id)?" starred":""));}).join("")+
      (hidden.length?'<b>Hidden</b>'+hidden.map(function(d){return deviceTile(d," ghost");}).join(""):"")+
      (!devices.length?stBusy?skeleton("skelDevice",6):'<p class="hNone">No devices to show. Select Refresh to try again.</p>':"")+'</div>';
    out+='<footer><span>'+safeText(note)+'</span><span>'+(stView.moving?"← →　Move　　 OK　Drop here":stView.look?"OK　Choose　　 Back　Cancel":stView.detail?"← →　Change　　 Back　Close":stView.edit?"OK　Options　　 Back　Done":"OK　On / off　　 Hold OK　Colour and more　　 Back　Home")+'</span></footer>';
    var behind='<div class="hBase'+(d?" away":"")+'">'+out.replace(/data-f=/g,"data-g=")+'</div>';
    if(d)out=behind+'<aside class="hSheet hScroll">'+(stView.look?lookView(d):detailView(d))+'</aside>';
    else if(stView.menu&&device(stView.menu)){
      var m=stView.menu,isHidden=prefs.stHidden.includes(m)||prefs.homeOut.includes(m);
      out=behind+'<aside class="hMenu"><h2>'+safeText(device(m).name)+'</h2>'+(isHidden?"":'<button data-f="menu:move">Move</button><button data-f="menu:look">Change appliance</button><button data-f="menu:fav">'+(isFavorite(m)?"Remove from Home":"Show on Home")+'</button>')+'<button data-f="menu:hide">'+(isHidden?"Show again":"Hide")+'</button></aside>';
    }
    if(layer._html!==out)layer.innerHTML=layer._html=out;
    layer._open=open;layer._part="";
    sheet=layer.querySelector(".hSheet");if(sheet)sheet.scrollTop=top;
    kept=layer.querySelector(".hRow");kept.scrollLeft=left;
    setFocus(things,stView,stView.focus);
  }
  function showThings(edit){
    thingsOpen=true;things.hidden=false;
    houseAt="";
    things.replaceChildren(houseElement());
    things.insertAdjacentHTML("beforeend",'<div class="hShade"></div><div class="hUi"></div>');
    // Start with the whole house; the first arrow key goes to a device.
    Object.assign(stView,{detail:"",menu:"",moving:"",look:"",build:"",sheet:null,shift:"",place:"",edit:edit===true,focus:edit===true&&sortedDevices()[0]?"dev:"+sortedDevices()[0].id:"edit"});
    paintThings();watchThings(true);
  }
  function closeThings(){thingsOpen=false;clearTimeout(houseTimer);things.hidden=true;things.replaceChildren();stView.detail=stView.menu=stView.moving=stView.look=stView.build=stView.shift=stView.place="";stView.sheet=null;stView.edit=false;watchThings(false);}
  function thingKey(k){if(!homeKey(k)&&k===10009)closeThings();}
  things.addEventListener("click",homeClick);

  var groups=["Weather","News","Appearance","Inputs","Console","TV & network","Widgets","Wallpapers","Language & region","About"];
  var groupIcons=["weather","news","theme","hdmi","ps5","gear","widgets","theme","globe","about"];
  var group=0, row=-1, notice="";
  var intervals=[0,5,10,15,20,30,60,120,300],rotationTimer=0,widgetHover=false;
  if(!intervals.includes(prefs.widgetSeconds))prefs.widgetSeconds=15;
