  // Private per-household OAuth clients. The desktop provisions an encrypted
  // envelope. Only the TV that was paired can persist and rotate this grant.
  var cloudSession=null,cloudOpening=null,cloudRefreshing=null,cloudRevoked=false;
  function cloudError(code){var e=Error("Smart home authorization");e.code=code;return e;}
  function isCloud(){return ["samsung","nest"].includes(CONFIG.smartthings?.provider);}
  function homeProvider(){return CONFIG.smartthings?.provider==="ha"?"Home Assistant":CONFIG.smartthings?.provider==="nest"?"Google Nest":"SmartThings";}
  function cloudStore(value,slot="active"){
    return new Promise(function(resolve,reject){
      var open=indexedDB.open("clean-home-accounts",1),expired=false;
      var timeout=setTimeout(()=>{expired=true;reject(cloudError("storage"));},4000);
      open.onupgradeneeded=()=>open.result.createObjectStore("keys");
      open.onerror=open.onblocked=()=>reject(cloudError("storage"));
      open.onsuccess=function(){
        var db=open.result;clearTimeout(timeout);if(expired){db.close();return;}
        try{
          var tx=db.transaction("keys",value?"readwrite":"readonly"),store=tx.objectStore("keys");
          var op=value?store.put(value,slot):store.get(slot);
          tx.oncomplete=()=>{db.close();resolve(op.result);};
          tx.onabort=()=>{db.close();reject(cloudError("storage"));};
        }catch(e){db.close();reject(cloudError("storage"));}
      };
    });
  }
  function cloudCipher(nonce){
    var cfg=CONFIG.smartthings;
    return {name:"AES-GCM",iv:nonce,additionalData:new TextEncoder().encode(cfg.provider+":"+cfg.token)};
  }
  async function cloudUnlock(code){
    if(cloudSession)return cloudSession;
    if(!window.crypto?.subtle||!window.indexedDB)throw cloudError("storage");
    var cfg=CONFIG.smartthings;
    if(cfg.direct)return cloudSession={grant:{origin:cfg.origin,device:cfg.token}};
    var stored=await cloudStore(),key,bytes;
    if(stored?.ref===cfg.token){
      if(stored.revoked){cloudRevoked=true;throw cloudError(401);}
      key=stored.key;bytes=stored.bytes;
    }else{
      if(!code)throw cloudError("pair");
      var raw=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code.toUpperCase().replace(/[\s-]/g,"")));
      key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
      bytes=Uint8Array.from(atob(cfg.sealed),c=>c.charCodeAt(0));
    }
    var plain;
    try{plain=await crypto.subtle.decrypt(cloudCipher(bytes.slice(0,12)),key,bytes.slice(12));}
    catch(e){throw cloudError("pair");}
    if(stored?.ref!==cfg.token)await cloudStore({ref:cfg.token,key,bytes});
    cloudSession={key,grant:JSON.parse(new TextDecoder().decode(plain))};
    return cloudSession;
  }
  async function cloudCurrent(){
    if(cloudRevoked)throw cloudError(401);
    if(!cloudOpening)cloudOpening=cloudUnlock().finally(()=>{cloudOpening=null;});
    return cloudOpening;
  }
  async function cloudRotate(session,rejected){
    var g=session.grant,cfg=CONFIG.smartthings;
    var ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),16000);
    try{
      var res=await fetch(g.origin+"/v1/token",{method:"POST",body:JSON.stringify({provider:cfg.provider,rejected}),
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+g.device},signal:ctrl.signal,redirect:"error",cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});
      if(res.status===401){
        cloudRevoked=true;cloudSession=null;
        if(cfg.direct)await cloudStore({revoked:true},"tv");else await cloudStore({ref:cfg.token,revoked:true});throw cloudError(401);
      }
      if(!res.ok)throw cloudError(res.status);
      var data=await res.json();
      if(data.provider!==cfg.provider||!data.access_token||!(data.expires_in>0))throw cloudError(401);
      if(cfg.provider==="nest"&&!/^[a-zA-Z0-9_-]{1,128}$/.test(data.project||""))throw cloudError(400);
      g.project=data.project;
      g.access_token=data.access_token;g.until=Date.now()+data.expires_in*1000;
      return g.access_token;
    }finally{clearTimeout(timer);}
  }
  async function openCloudHome(){
    try{await cloudCurrent();}
    catch(e){if(e.code==="pair")editTVToken();else toast(stError(e));return;}
    closeControls();openSim(true,"things");
  }
  function openConfiguredHome(){
    if(isCloud())openCloudHome();
    else if(CONFIG.smartthings?.token){closeControls();openSim(true,"things");}
    else editTVToken();
  }
  async function cloudAccess(rejected){
    var session=await cloudCurrent(),g=session.grant;
    if(cloudRefreshing)return cloudRefreshing;
    if(g.access_token!==rejected&&Date.now()+120000<g.until)return g.access_token;
    cloudRefreshing=cloudRotate(session,rejected).finally(()=>{cloudRefreshing=null;});
    return cloudRefreshing;
  }
  async function cloudAPI(path,opts){
    var nest=CONFIG.smartthings.provider==="nest";
    var base=nest?"https://smartdevicemanagement.googleapis.com":"https://api.smartthings.com";
    var rejected;
    for(var attempt=0;attempt<2;attempt++){
      var access=await cloudAccess(rejected),ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),opts.ms||10000);
      try{
        var init={method:opts.method||"GET",cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:ctrl.signal,headers:{Authorization:"Bearer "+access}};
        if(opts.body){init.body=JSON.stringify(opts.body);init.headers["Content-Type"]="application/json";}
        var res=await fetch(base+path,init);
        if(res.status===401&&!attempt){rejected=access;continue;}
        if(!res.ok)throw cloudError(res.status);
        return res.status===204?{}:await res.json();
      }finally{clearTimeout(timer);}
    }
  }
  var nestDevices={};
  function nestDevice(raw){
    var id=raw.name.split("/").pop(),trait=k=>raw.traits?.["sdm.devices.traits."+k];
    var fan=trait("Fan")?.timerMode,main={},room=raw.parentRelations?.[0]?.displayName;
    if(["ON","OFF"].includes(fan))main.switch={switch:{value:fan.toLowerCase()}};
    var temp=trait("Temperature")?.ambientTemperatureCelsius,humidity=trait("Humidity")?.ambientHumidityPercent;
    if(typeof temp==="number")main.temperatureMeasurement={temperature:{value:temp,unit:"C"}};
    if(typeof humidity==="number")main.relativeHumidityMeasurement={humidity:{value:humidity}};
    var name=trait("Info")?.customName||room||"Nest thermostat";
    return {deviceId:id,label:name+(main.switch?" · Fan (15 min)":""),deviceTypeName:"Nest",components:[{id:"main",capabilities:Object.keys(main).map(id=>({id}))}],
      status:{components:{main}},health:{state:trait("Connectivity")?.status==="OFFLINE"?"OFFLINE":"ONLINE"}};
  }
  async function nestRequest(path,opts){
    if(path==="/v1/scenes")return {items:[]};
    await cloudAccess();
    var project=(await cloudCurrent()).grant.project;
    var base="/v1/enterprises/"+encodeURIComponent(project)+"/devices";
    if(path==="/v1/devices"){
      var list=await cloudAPI(base,{}),next=Object.create(null);
      for(var raw of list.devices||[]){
        if(raw.type!=="sdm.devices.types.THERMOSTAT")continue;
        var item=nestDevice(raw);
        if(/^[\w-]+$/.test(item.deviceId))next[item.deviceId]=item;
      }
      nestDevices=next;return {items:Object.values(next)};
    }
    var parts=path.match(/^\/v1\/devices\/([\w-]+)\/(status|health|commands)$/);
    if(!parts||!Object.prototype.hasOwnProperty.call(nestDevices,parts[1]))throw cloudError(404);
    var id=parts[1],action=parts[2],d=nestDevices[id];
    if(action==="health")return d.health;
    if(action==="status"){
      if(!stState.pending[id])return d.status;
      var actual=nestDevice(await cloudAPI(base+"/"+id,{}));
      if(actual.deviceId!==id)throw cloudError(404);
      return actual.status;
    }
    var cmd=opts.body?.commands?.[0];
    if(!d.status.components.main.switch||opts.method!=="POST"||cmd?.capability!=="switch"||!["on","off"].includes(cmd.command))throw cloudError(400);
    var params={timerMode:cmd.command.toUpperCase()};
    if(cmd.command==="on")params.duration="900s";
    await cloudAPI(base+"/"+id+":executeCommand",{method:"POST",body:{command:"sdm.devices.commands.Fan.SetTimer",params}});
    return {results:[{status:"ACCEPTED"}]};
  }
