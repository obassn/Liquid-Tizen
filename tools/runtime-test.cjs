// Exercise TV API boundaries without changing a TV or sending network traffic.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const read=name=>fs.readFileSync(__dirname+"/../app/src/js/"+name+".js","utf8");
function inputs(){
  const nav=read("16-navigation"),events={},timers=new Map();
  let shows=0,hides=0,appHide=0,fallbacks=0,reads=0,ready,fail,source,failShow=false,ports=[],disconnected=[],requests=[],current=null;
  const on=(k,f)=>(events[k]??=[]).push(f);
  const c={hasTizen:()=>true,prefs:{hdmiInside:true},state:{videoSources:[]},
    setTimeout:(f,n)=>{timers.set(f,n);return f},clearTimeout:f=>timers.delete(f),
    window:{addEventListener:on},document:{addEventListener:on},syncMotion(){},paintFocus(){},
    toast(){fallbacks++},netflixWaiting:()=>false,
    tizen:{ApplicationControlData:function(k,v){this.key=k;this.value=v},
      ApplicationControl:function(op,u,m,c,data){this.data=data},
      application:{launchAppControl:(cmd,id,ok,err)=>requests.push({cmd,id,ok,err}),getCurrentApplication:()=>({hide:()=>appHide++})},
      systeminfo:{getPropertyValue:(k,ok)=>{reads++;ok({connected:ports,disconnected})}},
      tvwindow:{getSource:()=>current,setSource:(s,ok,err)=>{source=s;ready=ok;fail=err},show:(ok,err,rect,w,z)=>{
        if(failShow)return err();
        assert.equal(z,"FRONT");assert.equal(w,"MAIN");assert.equal(rect[2],"100%");shows++;ok()
      },hide:()=>hides++}}};
  c.window.tizen=c.tizen;
  vm.runInNewContext(nav.slice(0,nav.indexOf("  function activate()"))+
    nav.slice(nav.indexOf("  function returnToLauncher"),nav.indexOf("    if(restKey(event))"))+"}",c);
  c.remoteHome=c.closeVideoWindow;
  function tick(){const [f]=[...timers].sort((a,b)=>a[1]-b[1])[0];timers.delete(f);f()}
  const fire=k=>events[k].forEach(f=>f({persisted:true}));
  ports=[{type:"HDMI",number:1},{name:"HDMI 2 (ARC)"}];
  for(let i=0;i<30;i++){
    c.switchSource("HDMI2",true);c.switchSource("HDMI1");ready();
    assert.equal(source,ports[1]);assert(c.videoWindowOpen);
    if(i%3===0)fire("appcontrol");
    else if(i%3===1)c.onKeyDown({keyCode:10009,preventDefault(){}});
    else{c.document.hidden=true;fire("visibilitychange");c.document.hidden=false;fire("visibilitychange")}
    assert(!c.videoWindowOpen&&!c.sourceBusy);assert.equal(timers.size,0);
  }
  assert.equal(reads,30);assert.equal(shows,30);assert.equal(hides,30);
  c.switchSource("HDMI1",true);const late=ready;fire("pageshow");late();assert.equal(shows,30);
  failShow=true;c.switchSource("HDMI1",true);ready();assert.equal(fallbacks,1);
  // A stale preference cannot send a dock click to the in-app preview.
  for(let n=1;n<=4;n++){
    c.switchSource("HDMI"+n);c.switchSource("HDMI1");
    assert.equal(requests.length,n);
    const req=requests.at(-1),data=Object.fromEntries(req.cmd.data.map(d=>[d.key,d.value[0]]));
    assert.equal(req.id,"org.tizen.tv-viewer");
    assert.equal(data.sourceName,"HDMI "+n);
    assert.equal(data.change_source,String(12+n));assert.equal(data.sourceType,String(12+n));
    req.ok();c.document.hidden=true;fire("visibilitychange");c.document.hidden=false;fire("visibilitychange");
    req.err();assert.equal(timers.size,0);assert(!c.sourceBusy);
  }
  c.switchSource("HDMI5");assert.equal(requests.length,4);
  ports=[];disconnected=[{type:"HDMI",number:1,signal:false}];
  c.switchSource("HDMI1");requests.at(-1).err();
  assert.equal(source,disconnected[0]);ready();assert.equal(appHide,1);
  current=source;c.switchSource("HDMI1");tick();assert.equal(appHide,2);current=null;
  disconnected=[];c.switchSource("HDMI1");tick();assert.equal(source.number,1);
  fail();tick();fail();assert.equal(fallbacks,2);
  c.switchSource("HDMI1");tick();tick();ready();assert.equal(fallbacks,3);
  assert(!c.videoWindowOpen&&!c.sourceBusy);assert.equal(timers.size,0);
}
async function releases(){
  let version="1.10.0",tag="v1.1.2",requests=[],notifications=[];
  const c={bundledTVVersion:"1.7.1",onReady(){},homeCovered:()=>false,state:{},AbortController,
    document:{hidden:false,createElement:()=>({setAttribute(){},remove(){}}),
      querySelector:()=>({appendChild:e=>notifications.push(e.textContent)})},
    setTimeout(){},clearTimeout(){},
    fetch:async(url,opts)=>{
      requests.push(url);assert.equal(opts.credentials,"omit");assert.equal(opts.cache,"no-store");
      if(url==="https://api.github.com/repos/obassn/Liquid-Tizen/releases/latest")
        return {ok:true,json:async()=>({tag_name:tag,assets:[{name:"app-new.zip"},{name:"app-old.zip"}]})};
      assert.equal(url,"https://raw.githubusercontent.com/obassn/Liquid-Tizen/"+tag+"/app/static/config.xml");
      return {ok:true,text:async()=>'<widget version="'+version+'"><tizen:application id="ClnHome001.Launcher"/></widget>'};
    }};
  vm.runInNewContext(read("09a-about"),c);
  await Promise.all([c.checkHomeUpdate(false),c.checkHomeUpdate(true)]);
  assert.equal(requests.length,2);assert.equal(notifications.length,1);assert.match(notifications[0],/1\.10\.0/);
  await c.checkHomeUpdate(false);assert.equal(requests.length,2);
  await c.checkHomeUpdate(true);assert.equal(notifications.length,1);
  for(version of ["1.7.1","1.7.0"]){await c.checkHomeUpdate(true);assert.equal(c.homeRelease.version,version)}
  assert.equal(notifications.length,1);
  tag="../bad";await c.checkHomeUpdate(true);assert(c.homeRelease.error);assert(!c.homeRelease.checking);
  assert.equal(requests.length,9);
}
async function things(){
  const meta=(deviceId,kind)=>({deviceId,label:deviceId,deviceTypeName:kind,components:[{id:"main",capabilities:[{id:"switch"}]}]});
  let lamp="off",post=[],reject=false,removed=false,expired=false,brightness=.8;
  const c={URL,AbortController,CONFIG:{smartthings:{token:"fixture"}},prefs:{},stEpoch:0,
    setTimeout:(f,n)=>{if(n<3000)queueMicrotask(f)},clearTimeout(){},paintSim(){},toast(){},
    window:{tizen:true},tizen:{power:{getScreenBrightness:()=>brightness,setScreenBrightness:v=>brightness=v}},
    fetch:async(url,init)=>{
      assert(url.startsWith("https://api.smartthings.com/v1/"));assert.equal(init.cache,"no-store");
      const reply=(obj,status=200)=>({ok:status===200,status,json:async()=>obj});
      if(expired)return reply({},401);
      if(url.endsWith("/devices"))return reply({items:[meta("lamp","Light")],_links:{next:{href:"/v1/devices?page=2"}}});
      if(url.endsWith("?page=2"))return reply({items:[meta("living","TV")]});
      if(removed&&url.includes("/lamp/"))return reply({},404);
      if(url.endsWith("/health"))return reply({state:"ONLINE"});
      if(url.endsWith("/commands")){
        const cmd=JSON.parse(init.body).commands[0];post.push([url,cmd.command]);
        if(!reject)lamp=cmd.command;
        return reply({results:[{status:reject?"FAILED":"ACCEPTED"}]});
      }
      return reply({components:{main:{switch:{switch:{value:lamp}}}}});
    }};
  const home=read("08-smart-home");
  vm.runInNewContext(read("07c-smartthings")+home.slice(home.indexOf("  function device("),home.indexOf("  function hasMore("))+read("08c-display"),c);
  c.devices=await c.stList();assert.equal(c.devices.length,2);
  for(const op of ["on","off"])assert.equal((await c.stDirect({op,id:"lamp"})).device.state,op);
  reject=true;assert.match((await c.stDirect({op:"on",id:"lamp"})).error,/rejected/);reject=false;
  removed=true;c.devices=await c.stList();assert.equal(c.devices.length,1);assert(!c.stState.meta.lamp);
  assert((await c.stDirect({op:"on",id:"lamp"})).error);assert.equal(post.length,3);
  c.document={getElementById:()=>null};c.netView={focus:"sleep"};
  c.window.webapis={productinfo:{getDuid:()=>"TEST123456789"}};
  assert.equal(c.myTV(),null); // A lone TV can still be the wrong TV.
  c.stState.meta.living.duid="TEST123456789";
  assert.equal(c.myTV().id,"living");
  c.displayKey(39);assert.equal(c.sleepMinutes,35);
  c.displayAction("sleep");assert.equal(c.sleepDevice,"living");
  c.displayAction("sleep");assert.equal(c.sleepEnd,0);assert.equal(post.length,3);
  c.devices.push({...c.devices[0],id:"other"});
  c.stState.meta.other={...c.stState.meta.living,deviceId:"other"};
  assert.equal(c.myTV(),null); // Ambiguous identity must not choose either device.
  c.sleepEnd=Date.now()-1;c.sleepDevice="living";await c.sleepTick();assert.equal(post.length,3);
  c.devices.pop();delete c.stState.meta.living.duid;
  c.prefs.controlTV="living";c.setDisplay(65);assert.equal(brightness,.65);
  c.sleepEnd=Date.now()-1;c.sleepDevice="living";await c.sleepTick();await c.sleepTick();
  assert.equal(post.length,4);assert.deepEqual(post.at(-1),["https://api.smartthings.com/v1/devices/living/commands","off"]);
  c.sleepEnd=Date.now()-90000;c.sleepDevice="living";await c.sleepTick();assert.equal(post.length,4);
  expired=true;assert.match((await c.stDirect({op:"list"})).error,/expired/);
}
function tvAudio(){
  const source=read("08b-quick"),calls=[],sound={level:10,muted:false};
  let listener,readback;
  const row={style:{},querySelector(){return this},classList:{toggle(){}}};
  const c={sound,quick:"devices",simPanel:{querySelector:()=>row},clearTimeout(){},setTimeout:f=>{readback=f},
    tizen:{tvaudiocontrol:{getVolume:()=>17,isMute:()=>false,setVolume:n=>calls.push(n),
      setVolumeChangeListener:f=>listener=f,unsetVolumeChangeListener:()=>listener=null}}};
  vm.runInNewContext(source.slice(source.indexOf("  function readSound()"),source.indexOf("  var airShapes")),c);
  c.watchSound();listener(12);assert.equal(sound.level,12);
  c.setSound(14);c.setSound(16);listener(14);
  assert.deepEqual(calls,[14,16]);assert.equal(sound.level,16);assert.equal(row.textContent,16);
  readback();assert.equal(sound.level,17);c.stopSoundWatch();assert.equal(listener,null);
}
async function automation(){
  let renewals=0,commands=0,level=128,revoke=false,invalid=false;
  const cfg={provider:"ha",origin:"https://ha.example.org",client:"http://127.0.0.1:1234/",token:"test-refresh"};
  const c={CONFIG:{smartthings:cfg},stEpoch:0,AbortController,setTimeout,clearTimeout,
    fetch:async(url,init)=>{
      assert(url.startsWith(cfg.origin+"/"));assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
      const reply=(data,status=200)=>({ok:status===200,status,json:async()=>data});
      if(url.endsWith("/auth/token")){
        renewals++;assert.equal(new URLSearchParams(init.body).get("refresh_token"),cfg.token);
        return revoke?reply({},400):reply({expires_in:1800,access_token:"access-"+renewals});
      }
      assert.equal(init.headers.Authorization,"Bearer access-"+renewals);
      if(invalid){invalid=false;return reply({},401)}
      const lamp={entity_id:"light.desk",state:"on",attributes:{brightness:level,friendly_name:"Desk"}};
      if(url.endsWith("/api/states"))return reply([lamp,{entity_id:"lock.front",attributes:{}},{entity_id:"scene.sunset",attributes:{}}]);
      if(url.endsWith("/states/light.desk"))return reply(lamp);
      assert(url.endsWith("/services/light/turn_on"));
      const data=JSON.parse(init.body);assert.equal(data.entity_id,"light.desk");assert.equal(data.brightness_pct,80);
      level=204;commands++;return reply([]);
    }};
  vm.runInNewContext(read("07c-home-assistant")+read("07c-smartthings"),c);
  await Promise.all([c.haAuthorize(),c.haAuthorize()]);assert.equal(renewals,1);
  const devices=await c.stList();assert.equal(devices.length,1);assert.equal(devices[0].level,50);
  assert.equal((await c.stListScenes())[0].id,"scene.sunset");
  assert.equal((await c.stControl("light.desk","level",80)).device.level,80);assert.equal(commands,1);
  invalid=true;await c.stList();assert.equal(renewals,2);
  c.haExpires=0;await c.stList();assert.equal(renewals,3);
  revoke=true;c.haExpires=0;
  await assert.rejects(c.stList(),{code:401});await assert.rejects(c.stList(),{code:401});assert.equal(renewals,4);
}
tvAudio();
inputs();
Promise.all([things(),releases(),automation()]).then(()=>console.log("Passed hub renewal and revocation, GitHub version checks, HDMI switching and recovery, SmartThings, brightness and sleep timer")).catch(err=>{console.error(err);process.exitCode=1});
