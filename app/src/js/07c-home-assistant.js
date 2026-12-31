  // The hub manages integrations (including SmartThings). Keep the short-lived
  // access token in memory and share one refresh across discovery and commands.
  var haAccess="",haExpires=0,haRefresh=null,haRevoked=false,haSnapshot={},haListing=null,haListedAt=0;
  function haError(code){var e=Error("Home Assistant request failed");e.code=code;return e;}
  async function haHTTP(path,init){
    var cfg=CONFIG.smartthings;
    if(!/^https:\/\/[^/?#@\\\s]+$/.test(cfg.origin))throw haError(400);
    var controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
    try{
      var res=await fetch(cfg.origin+path,{...init,signal:controller.signal,cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer"});
      if(!res.ok)throw haError(res.status);
      return res.status===204?{}:await res.json();
    }finally{clearTimeout(timeout);}
  }
  async function haAuthorize(){
    var cfg=CONFIG.smartthings;
    if(cfg.direct)return cfg.token;
    if(haRevoked)throw haError(401);
    if(haAccess&&Date.now()<haExpires)return haAccess;
    if(!haRefresh)haRefresh=(async function(){
      try{
        var grant=await haHTTP("/auth/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
          body:"grant_type=refresh_token&client_id="+encodeURIComponent(cfg.client)+"&refresh_token="+encodeURIComponent(cfg.token)});
        if(!grant.access_token||!(grant.expires_in>0))throw haError(401);
        haExpires=Date.now()+Math.max(1,grant.expires_in-60)*1000;
        return haAccess=grant.access_token;
      }catch(e){
        if([400,401,403].includes(e.code)){haRevoked=true;haAccess="";haSnapshot={};throw haError(401);}
        throw e;
      }finally{haRefresh=null;}
    })();
    return haRefresh;
  }
  async function haAPI(path,body){
    for(var attempt=0;attempt<2;attempt++){
      var access=await haAuthorize(),init={headers:{Authorization:"Bearer "+access}};
      if(body){init.method="POST";init.headers["Content-Type"]="application/json";init.body=JSON.stringify(body);}
      try{return await haHTTP("/api/"+path,init);}
      catch(e){
        if(e.code!==401||attempt)throw e;
        if(access===haAccess)haAccess="";
      }
    }
  }
  function haEntity(row){
    var id=row.entity_id,kind=id.split(".")[0],a=row.attributes||{};
    var main={switch:{switch:{value:row.state}}};
    if(kind==="light"&&(typeof a.brightness==="number"||a.supported_color_modes?.some(m=>m!=="onoff"&&m!=="unknown")))
      main.switchLevel={level:{value:Math.round((a.brightness||0)*100/255)}};
    return {deviceId:id,label:a.friendly_name||id,deviceTypeName:kind,
      components:[{id:"main",capabilities:Object.keys(main).map(key=>({id:key}))}],
      status:{components:{main:main}},health:{state:/^(on|off)$/.test(row.state)?"ONLINE":"OFFLINE"}};
  }
  async function haList(){
    if(!haListing)haListing=(async function(){
      try{
        var rows=await haAPI("states"),next={};
        for(var row of rows)if(/^(light|switch|fan|scene)\.[a-z0-9_]+$/.test(row.entity_id))next[row.entity_id]=haEntity(row);
        haListedAt=Date.now();haSnapshot=next;return Object.values(next);
      }finally{haListing=null;}
    })();
    return haListing;
  }
  async function haRequest(path,opts){
    if(path==="/v1/devices"||path==="/v1/scenes"){
      var scenes=path==="/v1/scenes";
      var rows=(scenes&&Date.now()-haListedAt<5000?Object.values(haSnapshot):await haList()).filter(row=>scenes===(row.deviceTypeName==="scene"));
      return {items:scenes?rows.map(row=>({sceneId:row.deviceId,sceneName:row.label})):rows};
    }
    var match=path.match(/^\/v1\/(devices|scenes)\/((light|switch|fan|scene)\.[a-z0-9_]+)\/(status|health|commands|execute)$/);
    if(!match||!haSnapshot[match[2]])throw haError(404);
    var id=match[2],kind=match[3],action=match[4],item=haSnapshot[id];
    if(action==="health")return item.health;
    if(action==="status"){
      if(item.dirty||stState.pending[id]){
        var updated=await haAPI("states/"+id);
        if(updated.entity_id!==id)throw haError(404);
        return haEntity(updated).status;
      }
      return item.status;
    }
    if(opts.method!=="POST")throw haError(405);
    var cmd=opts.body?.commands?.[0],args={entity_id:id},service;
    if(kind==="scene"&&action==="execute")service="turn_on";
    else if(kind!=="scene"&&action==="commands"&&cmd?.capability==="switch"&&["on","off"].includes(cmd.command))service="turn_"+cmd.command;
    else if(kind==="light"&&cmd?.command==="setLevel"&&cmd.arguments[0]>=1&&cmd.arguments[0]<=100){
      service="turn_on";args.brightness_pct=cmd.arguments[0];
    }else throw haError(400);
    await haAPI("services/"+kind+"/"+service,args);
    if(haSnapshot[id])haSnapshot[id].dirty=true;
    return {results:[{status:"ACCEPTED"}]};
  }
